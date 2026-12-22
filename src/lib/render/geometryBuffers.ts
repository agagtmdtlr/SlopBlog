import { BufferUsage, type GpuBuffer, type GpuContext, type VertexBufferDesc } from '../gpu';
import { wireframeIndex, type AttributeName, type Geometry } from '../geometry';
import type { InstanceSet } from '../scene';

/** GPU에 올린 지오메트리 하나 (속성 고르기 하나마다) */
export interface GpuGeometry {
  readonly vertices: GpuBuffer;
  readonly index: GpuBuffer | null;
  readonly indexFormat: GPUIndexFormat;
  /** 그릴 색인(없으면 꼭짓점) 수 */
  readonly count: number;
  readonly topology: GPUPrimitiveTopology;
  /** 흐름의 꼴 (꼭짓점 레이아웃) */
  readonly stream: VertexBufferDesc;
  /** 흐름 꼴 키 (파이프라인 고르기) */
  readonly streamKey: string;
}

interface GeometryEntry {
  version: number;
  gpu: GpuGeometry;
  lastFrame: number;
}

interface InstanceEntry {
  version: number;
  count: number;
  buffer: GpuBuffer;
  readonly stream: VertexBufferDesc;
  readonly streamKey: string;
  lastFrame: number;
}

/** 쓰지 않은 지 이만큼 프레임이 지나면 GPU 짝을 놓는다 */
export const EVICT_AFTER_FRAMES = 300;

const INSTANCE_FORMAT = { instanceMatrix: 'float32x4', instanceColor: 'float32x3', instanceData: 'float32x4', instanceTag: 'float32x2', instanceData1: 'float32x4' } as const;

const describe = (stream: VertexBufferDesc): string =>
  `${stream.stepMode ?? 'vertex'}:${stream.stride}:${stream.attributes.map((a) => `${a.semantic}/${a.format}/${a.offset ?? ''}`).join(',')}`;

/**
 * scene 데이터의 GPU 짝: 지오메트리 꼭짓점·색인 버퍼와 인스턴스 버퍼 (docs/lib/render.md "GPU 짝").
 * 객체와 고른 속성으로 찾고, 객체의 `version`이 바뀌면 다시 올린다. 몇 프레임 쓰지 않으면 놓는다 (`sweep`).
 * 장치를 잃으면 render 층이 이것을 통째로 버리고 새 장치로 다시 만든다: 장면 데이터에는 GPU 핸들이 없어 그대로 다시 올라간다.
 */
export class GeometryBuffers {
  private readonly geometries = new Map<Geometry, Map<string, GeometryEntry>>();
  private readonly instances = new Map<InstanceSet, InstanceEntry>();
  private frame = 0;

  constructor(private readonly gpu: GpuContext) {}

  /** 프레임 처음에 */
  beginFrame(frame: number): void {
    this.frame = frame;
  }

  /**
   * `semantics` 속성만 끼운 흐름 하나로 올린 지오메트리. 지오메트리에 속성이 없으면 예외를 던진다.
   * `lines`면 삼각형의 변을 `line-list`로 그리는 색인을 따로 올린다 (편집기 와이어 렌더 모드, `wireframeIndex`)
   */
  geometry(geometry: Geometry, semantics: readonly AttributeName[], lines = false): GpuGeometry {
    let byKey = this.geometries.get(geometry);
    if (!byKey) this.geometries.set(geometry, (byKey = new Map()));
    const key = lines ? `${semantics.join(',')}|lines` : semantics.join(',');
    let entry = byKey.get(key);
    if (!entry || entry.version !== geometry.version) {
      if (entry) destroyGeometry(entry.gpu);
      entry = { version: geometry.version, gpu: this.upload(geometry, semantics, lines), lastFrame: this.frame };
      byKey.set(key, entry);
    }
    entry.lastFrame = this.frame;
    return entry.gpu;
  }

  /** 인스턴스 버퍼. 바뀐 칸(앞 `count`칸)만 다시 올린다 */
  instanceSet(set: InstanceSet): InstanceEntry {
    let entry = this.instances.get(set);
    if (!entry) {
      let offset = 0;
      const attributes = [];
      for (const a of set.attributes) {
        attributes.push({ semantic: a.semantic, format: INSTANCE_FORMAT[a.semantic], offset });
        offset += a.size * 4;
      }
      const stream: VertexBufferDesc = { stepMode: 'instance', stride: set.stride * 4, attributes };
      const buffer = this.gpu.buffer(BufferUsage.VERTEX, set.data.byteLength, `${set.name || 'instances'} instances`);
      entry = { version: -1, count: 0, buffer, stream, streamKey: describe(stream), lastFrame: this.frame };
      this.instances.set(set, entry);
    }
    if (entry.version !== set.version || entry.count !== set.count) {
      if (set.count > 0) entry.buffer.write(set.data.subarray(0, set.count * set.stride));
      entry.version = set.version;
      entry.count = set.count;
    }
    entry.lastFrame = this.frame;
    return entry;
  }

  /** 오래 쓰지 않은 짝을 놓는다 */
  sweep(): void {
    for (const [geometry, byKey] of this.geometries) {
      for (const [key, entry] of byKey) {
        if (this.frame - entry.lastFrame <= EVICT_AFTER_FRAMES) continue;
        destroyGeometry(entry.gpu);
        byKey.delete(key);
      }
      if (byKey.size === 0) this.geometries.delete(geometry);
    }
    for (const [set, entry] of this.instances) {
      if (this.frame - entry.lastFrame <= EVICT_AFTER_FRAMES) continue;
      entry.buffer.destroy();
      this.instances.delete(set);
    }
  }

  /** 올린 지오메트리(속성 고르기) 수와 인스턴스 버퍼 수 */
  get size(): { readonly geometries: number; readonly instances: number } {
    let geometries = 0;
    for (const byKey of this.geometries.values()) geometries += byKey.size;
    return { geometries, instances: this.instances.size };
  }

  dispose(): void {
    for (const byKey of this.geometries.values()) for (const entry of byKey.values()) destroyGeometry(entry.gpu);
    for (const entry of this.instances.values()) entry.buffer.destroy();
    this.geometries.clear();
    this.instances.clear();
  }

  private upload(geometry: Geometry, semantics: readonly AttributeName[], lines: boolean): GpuGeometry {
    for (const name of semantics) {
      if (!geometry.hasAttribute(name)) throw new Error(`지오메트리 ${geometry.label || '(이름 없음)'}에 ${name} 속성이 없습니다`);
    }
    const [stream] = geometry.vertexStreams([semantics]);
    const label = geometry.label || 'geometry';
    const index = lines ? wireframeIndex(geometry) : geometry.index;
    const desc: VertexBufferDesc = { stride: stream.stride, attributes: stream.attributes as VertexBufferDesc['attributes'] };
    return {
      vertices: this.gpu.bufferWithData(BufferUsage.VERTEX, stream.data, `${label} vertices`),
      index: index ? this.gpu.bufferWithData(BufferUsage.INDEX, index, `${label} ${lines ? 'wire ' : ''}indices`) : null,
      indexFormat: index instanceof Uint32Array ? 'uint32' : 'uint16',
      count: index ? index.length : geometry.vertexCount,
      topology: lines ? 'line-list' : geometry.topology,
      stream: desc,
      streamKey: describe(desc),
    };
  }
}

function destroyGeometry(gpu: GpuGeometry): void {
  gpu.vertices.destroy();
  gpu.index?.destroy();
}

export type { InstanceEntry };
