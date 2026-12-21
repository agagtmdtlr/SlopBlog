/** 꼭짓점 속성이 담길 수 있는 배열 */
export type AttributeArray = Float32Array | Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array;

/**
 * 표준 꼭짓점 의미. 셰이더 자리가 정해져 있다 (gpu 층 `SEMANTICS`, docs/lib/gpu.md "꼭짓점 레이아웃").
 * 콘텐츠만의 속성(`aSeed` 같은 이름)도 같은 지도에 담고, 그 자리는 재질 템플릿이 정한다 (단계 4).
 * 인스턴스 속성(`instanceMatrix`…)은 지오메트리가 아니라 인스턴스 묶음(`lib/scene`의 `InstanceSet`)이 갖는다.
 */
export type GeometrySemantic = 'position' | 'normal' | 'uv' | 'tangent' | 'color' | 'uv1' | 'skinIndex' | 'skinWeight';

/** 속성 이름: 표준 의미이거나 콘텐츠가 정한 이름 */
export type AttributeName = GeometrySemantic | (string & {});

/**
 * 꼭짓점 형식 이름. WebGPU `GPUVertexFormat`과 같은 낱말이지만 GPU 없이 정해지는 데이터다 (배열 종류 × 칸 수 × 정규화).
 * gpu 층의 `VertexLayout`이 이 이름을 그대로 받는다.
 */
export type AttributeFormat =
  | 'float32' | 'float32x2' | 'float32x3' | 'float32x4'
  | 'uint8x2' | 'uint8x4' | 'unorm8x2' | 'unorm8x4' | 'sint8x2' | 'sint8x4' | 'snorm8x2' | 'snorm8x4'
  | 'uint16x2' | 'uint16x4' | 'unorm16x2' | 'unorm16x4' | 'sint16x2' | 'sint16x4' | 'snorm16x2' | 'snorm16x4'
  | 'uint32' | 'uint32x2' | 'uint32x3' | 'uint32x4' | 'sint32' | 'sint32x2' | 'sint32x3' | 'sint32x4';

/** 배열 종류의 이름 조각과 정규화 이름 (WebGPU는 8·16비트에 x1·x3이 없다) */
const KIND: ReadonlyArray<[new (n: number) => AttributeArray, string, string | null]> = [
  [Float32Array, 'float32', null],
  [Uint8Array, 'uint8', 'unorm8'],
  [Int8Array, 'sint8', 'snorm8'],
  [Uint16Array, 'uint16', 'unorm16'],
  [Int16Array, 'sint16', 'snorm16'],
  [Uint32Array, 'uint32', null],
  [Int32Array, 'sint32', null],
];

/** 배열·칸 수·정규화에서 형식 이름. 없는 조합이면 오류 (예: `Uint8Array` 칸 3) */
export function attributeFormat(array: AttributeArray, itemSize: number, normalized: boolean): AttributeFormat {
  const kind = KIND.find(([ctor]) => array instanceof ctor);
  if (!kind) throw new Error('모르는 속성 배열');
  const base = normalized && kind[2] ? kind[2] : kind[1];
  const format = itemSize === 1 ? base : `${base}x${itemSize}`;
  const wide = base.endsWith('32');
  if (itemSize < 1 || itemSize > 4 || (!wide && (itemSize === 1 || itemSize === 3))) throw new Error(`꼭짓점 형식이 없습니다: ${format}`);
  return format as AttributeFormat;
}

/**
 * 꼭짓점 속성 하나: 배열과 한 꼭짓점의 칸 수 (docs/plans/webgpuPort.md "데이터 구조"의 `{ format, data, offset, stride }`).
 * 보통은 제 배열을 혼자 쓰고(`stride` = `itemSize`), 끼워 넣은 배열에서 왔으면 `stride`·`offset`이 수 단위로 그 자리를 가리킨다.
 * 값을 고치면 `markChanged()`로 `version`을 올린다 (GPU 쪽이 다시 올릴 신호). GPU와 DOM에 의존하지 않는다.
 */
export class GeometryAttribute<T extends AttributeArray = AttributeArray> {
  readonly format: AttributeFormat;
  version = 0;

  constructor(
    readonly array: T,
    readonly itemSize: number,
    readonly normalized = false,
    /** 한 꼭짓점이 배열에서 차지하는 수 개수 */
    readonly stride = itemSize,
    /** 첫 꼭짓점의 이 속성이 시작하는 수 위치 */
    readonly offset = 0,
  ) {
    this.format = attributeFormat(array, itemSize, normalized);
  }

  /** `number[]`에서 `Float32Array` 속성 */
  static float(values: ArrayLike<number>, itemSize: number): GeometryAttribute<Float32Array> {
    return new GeometryAttribute(Float32Array.from(values), itemSize);
  }

  get count(): number {
    return Math.floor((this.array.length - this.offset + this.stride - this.itemSize) / this.stride);
  }

  get interleaved(): boolean {
    return this.stride !== this.itemSize || this.offset !== 0;
  }

  get(index: number, component = 0): number {
    return this.array[index * this.stride + this.offset + component];
  }

  set(index: number, component: number, value: number): void {
    this.array[index * this.stride + this.offset + component] = value;
  }

  setXYZ(index: number, x: number, y: number, z: number): void {
    const i = index * this.stride + this.offset;
    this.array[i] = x;
    this.array[i + 1] = y;
    this.array[i + 2] = z;
  }

  markChanged(): void {
    this.version++;
  }

  /** 제 배열을 혼자 쓰는 같은 값의 속성 (끼워 넣기를 푼다) */
  compact(): GeometryAttribute<T> {
    if (!this.interleaved) return this.clone();
    const ctor = this.array.constructor as new (n: number) => T;
    const out = new ctor(this.count * this.itemSize);
    for (let i = 0; i < this.count; i++) for (let k = 0; k < this.itemSize; k++) out[i * this.itemSize + k] = this.get(i, k);
    return new GeometryAttribute(out, this.itemSize, this.normalized);
  }

  clone(): GeometryAttribute<T> {
    return new GeometryAttribute(this.array.slice() as T, this.itemSize, this.normalized, this.stride, this.offset);
  }

  /** 꼭짓점 차례 `indices`대로 고른 새 속성 (색인을 풀 때) */
  gather(indices: ArrayLike<number>): GeometryAttribute<T> {
    const ctor = this.array.constructor as new (n: number) => T;
    const out = new ctor(indices.length * this.itemSize);
    for (let i = 0; i < indices.length; i++) for (let k = 0; k < this.itemSize; k++) out[i * this.itemSize + k] = this.get(indices[i], k);
    return new GeometryAttribute(out, this.itemSize, this.normalized);
  }
}

/** 한 꼭짓점의 바이트 */
export const attributeBytes = (attribute: GeometryAttribute): number => attribute.array.BYTES_PER_ELEMENT * attribute.itemSize;
