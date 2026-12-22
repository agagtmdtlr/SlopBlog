import { hashString } from './hash';

/**
 * 꼭짓점 속성의 의미 (docs/plans/webgpuPort.md "데이터 구조"). 의미마다 셰이더 자리(`@location`)가 정해져 있어
 * 재질 템플릿과 지오메트리가 번호를 맞출 필요가 없다. 새 의미는 `SEMANTICS`에 한 줄 더한다.
 */
export type VertexSemantic =
  | 'position'
  | 'normal'
  | 'uv'
  | 'tangent'
  | 'color'
  | 'uv1'
  | 'skinIndex'
  | 'skinWeight'
  | 'localPosition'
  | 'localNormal'
  | 'instanceMatrix'
  | 'instanceColor'
  | 'instanceData'
  | 'instanceTag'
  | 'instanceData1';

/** 의미의 자리와 차지하는 자리 수 (행렬은 열마다 하나) */
export const SEMANTICS: Readonly<Record<VertexSemantic, { readonly location: number; readonly span?: number }>> = {
  position: { location: 0 },
  normal: { location: 1 },
  uv: { location: 2 },
  tangent: { location: 3 },
  color: { location: 4 },
  uv1: { location: 5 },
  skinIndex: { location: 6 },
  skinWeight: { location: 7 },
  /** 정적 묶음이 구운 물체 자체 좌표 × 크기·법선 (docs/lib/render/batching.md). 뼈 메시는 묶지 않으므로 뼈 자리를 같이 쓴다 */
  localPosition: { location: 6 },
  localNormal: { location: 7 },
  instanceMatrix: { location: 8, span: 4 },
  instanceColor: { location: 12 },
  instanceData: { location: 13 },
  /** 인스턴스 자유 값 둘 (번호·묶은 색처럼 정수를 담아도 된다: f32는 2^24까지 정확하다) */
  instanceTag: { location: 14 },
  /** 인스턴스 자유 값 넷, 둘째 */
  instanceData1: { location: 15 },
};

/** 꼭짓점 형식 한 개의 바이트 */
export const VERTEX_FORMAT_BYTES: Readonly<Record<string, number>> = {
  uint8x2: 2,
  uint8x4: 4,
  unorm8x2: 2,
  unorm8x4: 4,
  uint16x2: 4,
  uint16x4: 8,
  unorm16x2: 4,
  unorm16x4: 8,
  float16x2: 4,
  float16x4: 8,
  float32: 4,
  float32x2: 8,
  float32x3: 12,
  float32x4: 16,
  uint32: 4,
  uint32x2: 8,
  uint32x3: 12,
  uint32x4: 16,
  sint32: 4,
};

/** WebGPU가 늘 지원하는 한도 (`maxVertexBuffers`·`maxVertexAttributes`의 최소값) */
export const MAX_VERTEX_BUFFERS = 8;
export const MAX_VERTEX_ATTRIBUTES = 16;

export interface VertexAttributeDesc {
  readonly semantic: VertexSemantic;
  readonly format: GPUVertexFormat;
  /** 버퍼 안 바이트 위치. 빠지면 앞 속성 바로 뒤 */
  readonly offset?: number;
}

/** 버퍼 하나: 끼워 넣은(interleaved) 속성들, 또는 속성 하나 */
export interface VertexBufferDesc {
  readonly attributes: readonly VertexAttributeDesc[];
  /** `instance`면 인스턴스마다 한 칸 나아간다. 기본 `vertex` */
  readonly stepMode?: GPUVertexStepMode;
  /** 한 칸의 바이트. 빠지면 속성 끝까지 */
  readonly stride?: number;
}

/**
 * 꼭짓점 레이아웃 (docs/plans/webgpuPort.md "데이터 구조"). 버퍼 몇 개와 속성의 형식만 모은 값이라 데이터는 없다.
 * 그 키(`key`)가 파이프라인 키에 들어가, 형식이 같은 지오메트리는 파이프라인을 나눠 쓴다. 한도는 만들 때 검사한다.
 */
export class VertexLayout {
  readonly buffers: readonly GPUVertexBufferLayout[];
  /** 레이아웃을 그대로 적은 글 (캐시 키). `hash`는 그 짧은 해시 */
  readonly key: string;
  readonly hash: string;
  /** 의미 → 버퍼 번호 (지오메트리가 버퍼를 어느 자리에 꽂을지) */
  readonly slots: ReadonlyMap<VertexSemantic, number>;

  constructor(buffers: readonly VertexBufferDesc[]) {
    if (buffers.length > MAX_VERTEX_BUFFERS) throw new Error(`꼭짓점 버퍼는 ${MAX_VERTEX_BUFFERS}개까지입니다 (${buffers.length}개)`);
    const slots = new Map<VertexSemantic, number>();
    const used = new Set<number>();
    let attributeCount = 0;
    const parts: string[] = [];
    this.buffers = buffers.map((buffer, slot) => {
      const attributes: GPUVertexAttribute[] = [];
      let cursor = 0;
      for (const attribute of buffer.attributes) {
        const info = SEMANTICS[attribute.semantic];
        const bytes = VERTEX_FORMAT_BYTES[attribute.format];
        if (bytes === undefined) throw new Error(`모르는 꼭짓점 형식: ${attribute.format}`);
        if (slots.has(attribute.semantic)) throw new Error(`꼭짓점 의미가 두 번 나옵니다: ${attribute.semantic}`);
        slots.set(attribute.semantic, slot);
        let offset = attribute.offset ?? cursor;
        for (let i = 0; i < (info.span ?? 1); i++) {
          const location = info.location + i;
          if (used.has(location)) throw new Error(`셰이더 자리 ${location}이 겹칩니다`);
          used.add(location);
          attributes.push({ shaderLocation: location, offset, format: attribute.format });
          offset += bytes;
        }
        cursor = Math.max(cursor, offset);
      }
      attributeCount += attributes.length;
      const stride = buffer.stride ?? cursor;
      const stepMode = buffer.stepMode ?? 'vertex';
      parts.push(`${stepMode}/${stride}/${attributes.map((a) => `${a.shaderLocation}@${a.offset}:${a.format}`).join(',')}`);
      return { arrayStride: stride, stepMode, attributes };
    });
    if (attributeCount > MAX_VERTEX_ATTRIBUTES) throw new Error(`꼭짓점 속성은 ${MAX_VERTEX_ATTRIBUTES}개까지입니다 (${attributeCount}개)`);
    this.slots = slots;
    this.key = parts.join('|');
    this.hash = hashString(this.key);
  }
}
