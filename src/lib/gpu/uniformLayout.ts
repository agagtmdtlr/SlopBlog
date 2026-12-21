/**
 * uniform 값의 형. WGSL 이름 그대로다.
 * 배열은 스키마 한 줄의 `count`로 만든다 (`array<vec4f, 4>`). uniform 배열은 원소마다 16바이트로 맞춰야 해서 `vec4f`·`mat4x4f`만 받는다.
 */
export type UniformType = 'f32' | 'i32' | 'u32' | 'vec2f' | 'vec3f' | 'vec4f' | 'mat3x3f' | 'mat4x4f';

/** WGSL 정렬 규칙 (명세 "Alignment and Size"): 맞춤 바이트와 크기 바이트 */
export const UNIFORM_TYPES: Readonly<Record<UniformType, { readonly align: number; readonly size: number }>> = {
  f32: { align: 4, size: 4 },
  i32: { align: 4, size: 4 },
  u32: { align: 4, size: 4 },
  vec2f: { align: 8, size: 8 },
  vec3f: { align: 16, size: 12 },
  vec4f: { align: 16, size: 16 },
  // 열 셋, 열마다 vec3f라 16바이트씩
  mat3x3f: { align: 16, size: 48 },
  mat4x4f: { align: 16, size: 64 },
};

/** 파라미터 스키마 한 줄 (docs/plans/webgpuPort.md "데이터 구조": `{ name, type, default }`) */
export interface UniformField {
  readonly name: string;
  readonly type: UniformType;
  readonly default?: number | ArrayLike<number>;
  /** 배열 원소 수 (`array<type, count>`). `vec4f`·`mat4x4f`만. 값은 원소를 이어 붙인 수 목록이다 */
  readonly count?: number;
}

export interface UniformSlot {
  readonly name: string;
  readonly type: UniformType;
  /** 바이트 위치 */
  readonly offset: number;
  /** 배열이면 원소 수, 아니면 1 */
  readonly count: number;
}

/** 배열로 둘 수 있는 형: 원소 크기가 16바이트 배수라 uniform 배열 보폭 규칙을 저절로 지킨다 */
const ARRAY_TYPES: ReadonlySet<UniformType> = new Set(['vec4f', 'mat4x4f']);

/** 칸 하나의 바이트 크기 (배열이면 원소 크기 × 수) */
const slotBytes = (slot: { type: UniformType; count: number }): number => UNIFORM_TYPES[slot.type].size * slot.count;

/** 칸 하나에 드는 수 개수 (`mat3x3f`는 열마다 빈 칸을 두므로 9) */
const slotValues = (slot: { type: UniformType; count: number }): number => (slot.type === 'mat3x3f' ? 9 : UNIFORM_TYPES[slot.type].size / 4) * slot.count;

/** WGSL 이름으로 쓸 수 있나 */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * 스키마에서 WGSL `struct` 글과 바이트 위치를 만든다 (docs/lib/gpu.md "uniform 레이아웃").
 * 셰이더는 이름으로 읽고(`material.roughness`), 튜닝·편집기는 같은 이름으로 값을 넣는다. 크기는 16바이트 배수로 올린다.
 * 정렬 때문에 생긴 빈자리는 struct 글에서는 WGSL이 저절로 두므로 적지 않는다 (바이트 위치가 같다).
 */
export class UniformLayout {
  readonly slots: readonly UniformSlot[];
  readonly size: number;
  private readonly byName: ReadonlyMap<string, UniformSlot>;

  constructor(
    readonly structName: string,
    readonly fields: readonly UniformField[],
  ) {
    if (!IDENTIFIER.test(structName)) throw new Error(`struct 이름이 WGSL 이름이 아닙니다: ${structName}`);
    const slots: UniformSlot[] = [];
    const byName = new Map<string, UniformSlot>();
    let cursor = 0;
    let maxAlign = 4;
    for (const field of fields) {
      if (!IDENTIFIER.test(field.name)) throw new Error(`uniform 이름이 WGSL 이름이 아닙니다: ${field.name}`);
      if (byName.has(field.name)) throw new Error(`uniform 이름이 두 번 나옵니다: ${field.name}`);
      const count = field.count ?? 1;
      if (field.count !== undefined) {
        if (!ARRAY_TYPES.has(field.type)) throw new Error(`uniform 배열은 vec4f·mat4x4f만 됩니다: ${field.name}(${field.type})`);
        if (!(Number.isInteger(count) && count >= 1)) throw new Error(`uniform 배열 수가 1 이상 정수가 아닙니다: ${field.name}(${count})`);
      }
      const { align } = UNIFORM_TYPES[field.type];
      const offset = Math.ceil(cursor / align) * align;
      const slot = { name: field.name, type: field.type, offset, count };
      slots.push(slot);
      byName.set(field.name, slot);
      cursor = offset + slotBytes(slot);
      maxAlign = Math.max(maxAlign, align);
    }
    this.slots = slots;
    this.byName = byName;
    this.size = Math.max(16, Math.ceil(Math.ceil(cursor / maxAlign) * maxAlign / 16) * 16);
  }

  slot(name: string): UniformSlot {
    const slot = this.byName.get(name);
    if (!slot) throw new Error(`${this.structName}에 uniform ${name}이 없습니다`);
    return slot;
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  /** WGSL struct 글 */
  get wgsl(): string {
    const lines = this.fields.map((f) => `  ${f.name}: ${f.count !== undefined ? `array<${f.type}, ${f.count}>` : f.type},`);
    return `struct ${this.structName} {\n${lines.join('\n')}\n}`;
  }
}

/** 값을 GPU에 올릴 곳 (`GpuBuffer.write`와 같은 꼴, 테스트는 가짜를 넣는다) */
export interface UniformSink {
  write(data: ArrayBufferView, offset: number): void;
}

/**
 * uniform 값 한 벌 (재질 하나·프레임 하나). 값은 `Float32Array` 하나에 쓰고, 바뀐 바이트 범위만 기억했다가 `flush`로 그 범위만 올린다.
 * 정수형은 같은 메모리를 정수로 본 배열에 쓴다.
 */
export class UniformBlock {
  readonly data: Float32Array;
  private readonly ints: Int32Array;
  private readonly uints: Uint32Array;
  private dirtyStart: number;
  private dirtyEnd: number;
  /** 값이 바뀔 때마다 오른다 (`scene`의 `version`처럼 읽는 쪽이 바뀜을 안다) */
  version = 0;

  constructor(readonly layout: UniformLayout) {
    this.data = new Float32Array(layout.size / 4);
    this.ints = new Int32Array(this.data.buffer);
    this.uints = new Uint32Array(this.data.buffer);
    for (const field of layout.fields) if (field.default !== undefined) this.set(field.name, field.default);
    // 처음에는 모두 올린다
    this.dirtyStart = 0;
    this.dirtyEnd = layout.size;
  }

  /** 이름으로 값을 넣는다. `mat3x3f`는 열 우선 9개를 받아 열마다 빈 칸을 둔다 */
  set(name: string, value: number | ArrayLike<number>): void {
    const slot = this.layout.slot(name);
    const at = slot.offset / 4;
    const values = typeof value === 'number' ? [value] : value;
    const count = slotValues(slot);
    if (values.length !== count) throw new Error(`uniform ${name}(${slot.type})에는 수 ${count}개가 필요합니다 (${values.length}개)`);
    let changed = false;
    for (let i = 0; i < count; i++) {
      const index = slot.type === 'mat3x3f' ? at + Math.floor(i / 3) * 4 + (i % 3) : at + i;
      if (slot.type === 'i32') {
        if (this.ints[index] !== (values[i] | 0)) changed = true;
        this.ints[index] = values[i];
      } else if (slot.type === 'u32') {
        if (this.uints[index] !== values[i] >>> 0) changed = true;
        this.uints[index] = values[i];
      } else {
        if (this.data[index] !== Math.fround(values[i])) changed = true;
        this.data[index] = values[i];
      }
    }
    if (!changed) return;
    this.version++;
    const end = slot.offset + slotBytes(slot);
    this.dirtyStart = Math.min(this.dirtyStart, slot.offset);
    this.dirtyEnd = Math.max(this.dirtyEnd, end);
  }

  /** 이름의 값 (시험·편집기) */
  get(name: string): number[] {
    const slot = this.layout.slot(name);
    const at = slot.offset / 4;
    const count = slotValues(slot);
    const view = slot.type === 'i32' ? this.ints : slot.type === 'u32' ? this.uints : this.data;
    return Array.from({ length: count }, (_, i) => view[slot.type === 'mat3x3f' ? at + Math.floor(i / 3) * 4 + (i % 3) : at + i]);
  }

  get dirty(): boolean {
    return this.dirtyEnd > this.dirtyStart;
  }

  /** 바뀐 범위만 올린다 (4바이트 맞춤). 올렸으면 `true` */
  flush(sink: UniformSink): boolean {
    if (!this.dirty) return false;
    const start = Math.floor(this.dirtyStart / 4) * 4;
    const end = Math.ceil(this.dirtyEnd / 4) * 4;
    sink.write(new Uint8Array(this.data.buffer, start, end - start), start);
    this.dirtyStart = Number.POSITIVE_INFINITY;
    this.dirtyEnd = 0;
    return true;
  }
}
