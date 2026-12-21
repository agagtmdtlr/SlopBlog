import type { GpuPipeline } from './pipeline';
import type { GpuDrawStats } from './stats';

/** 꽂을 수 있는 바인드 그룹 자리 수 (`maxBindGroups` 최소값) */
const BIND_SLOTS = 4;
const VERTEX_SLOTS = 8;

/**
 * 렌더 패스 하나 (docs/lib/gpu.md "프레임"). `GPURenderPassEncoder`를 감싸
 * - 같은 파이프라인·바인드 그룹·꼭짓점 버퍼를 다시 꽂으면 건너뛰고 (상태 바꾸기를 줄인다)
 * - 그리기 호출·정점·삼각형 수를 센다 (디버그 패널 DRAW·GEOM, 기본형은 파이프라인이 안다).
 * 파이프라인을 꽂기 전에 그리면 예외를 던진다. 감싸지 않은 일은 `encoder`로 바로 한다.
 */
export class GpuRenderPass {
  private pipeline: GpuPipeline | null = null;
  private readonly groups: (GPUBindGroup | null)[] = new Array(BIND_SLOTS).fill(null);
  private readonly vertexBuffers: (GPUBuffer | null)[] = new Array(VERTEX_SLOTS).fill(null);
  private readonly vertexOffsets = new Float64Array(VERTEX_SLOTS);
  private indexBuffer: GPUBuffer | null = null;
  private indexOffset = 0;
  private ended = false;

  constructor(
    readonly encoder: GPURenderPassEncoder,
    private readonly stats: GpuDrawStats,
  ) {}

  setPipeline(pipeline: GpuPipeline): void {
    if (this.pipeline === pipeline) return;
    this.pipeline = pipeline;
    this.encoder.setPipeline(pipeline.gpu);
    this.stats.pipelines++;
  }

  /** 동적 오프셋을 주면 늘 꽂는다 (오프셋이 그리기마다 다르다) */
  setBindGroup(index: number, group: GPUBindGroup, dynamicOffsets?: readonly number[]): void {
    if (!dynamicOffsets && this.groups[index] === group) return;
    this.groups[index] = group;
    if (dynamicOffsets) this.encoder.setBindGroup(index, group, dynamicOffsets);
    else this.encoder.setBindGroup(index, group);
    this.stats.bindGroups++;
  }

  setVertexBuffer(slot: number, buffer: GPUBuffer, offset = 0): void {
    if (this.vertexBuffers[slot] === buffer && this.vertexOffsets[slot] === offset) return;
    this.vertexBuffers[slot] = buffer;
    this.vertexOffsets[slot] = offset;
    this.encoder.setVertexBuffer(slot, buffer, offset);
  }

  setIndexBuffer(buffer: GPUBuffer, format: GPUIndexFormat, offset = 0): void {
    if (this.indexBuffer === buffer && this.indexOffset === offset) return;
    this.indexBuffer = buffer;
    this.indexOffset = offset;
    this.encoder.setIndexBuffer(buffer, format, offset);
  }

  draw(vertexCount: number, instanceCount = 1, firstVertex = 0, firstInstance = 0): void {
    if (vertexCount <= 0 || instanceCount <= 0) return;
    this.stats.record(this.requirePipeline().topology, vertexCount, instanceCount);
    this.encoder.draw(vertexCount, instanceCount, firstVertex, firstInstance);
  }

  drawIndexed(indexCount: number, instanceCount = 1, firstIndex = 0, baseVertex = 0, firstInstance = 0): void {
    if (indexCount <= 0 || instanceCount <= 0) return;
    this.stats.record(this.requirePipeline().topology, indexCount, instanceCount);
    this.encoder.drawIndexed(indexCount, instanceCount, firstIndex, baseVertex, firstInstance);
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.encoder.end();
  }

  private requirePipeline(): GpuPipeline {
    if (!this.pipeline) throw new Error('파이프라인을 꽂기 전에 그렸습니다');
    return this.pipeline;
  }
}
