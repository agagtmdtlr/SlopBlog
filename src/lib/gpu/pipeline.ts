import { bindGroupLayoutKey, type BindGroupLayoutCache, type BindGroupLayoutDesc } from './bindGroupLayout';
import { hashString } from './hash';
import type { ShaderModuleCache } from './shader';
import type { VertexLayout } from './vertexLayout';

/** 섞기 방식. 재질 타입이 고른다 */
export type BlendMode = 'opaque' | 'alpha' | 'premultiplied' | 'additive' | 'multiply';

export const BLEND_STATES: Readonly<Record<BlendMode, GPUBlendState | undefined>> = {
  opaque: undefined,
  alpha: {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  },
  premultiplied: {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  },
  additive: {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  },
  /** 곱하기: 그려진 색에 새 색을 곱한다 (알파는 그대로). 그림자 층처럼 어둡게 덧칠할 때 */
  multiply: {
    color: { srcFactor: 'dst', dstFactor: 'zero', operation: 'add' },
    alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
  },
};

export interface ColorTargetDesc {
  readonly format: GPUTextureFormat;
  readonly blend?: BlendMode;
  /** 색 쓰기 가림 (`GPUColorWrite`, 기본 모두) */
  readonly writeMask?: number;
}

export interface DepthDesc {
  readonly format: GPUTextureFormat;
  readonly write: boolean;
  readonly compare: GPUCompareFunction;
  /** 깊이 치우침 (그림자 깊이 그림) */
  readonly bias?: number;
  readonly slopeBias?: number;
}

/**
 * 그리기 파이프라인을 정하는 모든 것 (docs/plans/webgpuPort.md "데이터 구조"의 파이프라인 키).
 * 같은 키 = 같은 파이프라인이라 재질 수가 아니라 구조 수만큼만 컴파일한다.
 */
export interface PipelineDesc {
  /** 사람이 읽을 이름 (디버거·오류 메시지). 키에 들어가지 않는다 */
  readonly label?: string;
  /** 조립을 마친 WGSL 텍스트 (변형마다 다른 글) */
  readonly code: string;
  readonly vertexEntry?: string;
  /** 없으면 깊이만 그린다 */
  readonly fragmentEntry?: string | null;
  readonly vertexLayout: VertexLayout;
  /** `BIND_GROUP` 순서의 그룹 레이아웃들 */
  readonly bindGroups: readonly BindGroupLayoutDesc[];
  readonly targets: readonly ColorTargetDesc[];
  readonly depth?: DepthDesc | null;
  readonly cull?: GPUCullMode;
  readonly topology?: GPUPrimitiveTopology;
  readonly samples?: number;
}

/** 파이프라인 키: 셰이더 변형 해시 · 꼭짓점 레이아웃 해시 · 타깃 형식 · 섞기 · 깊이 · 컬링 · 기본형 · MSAA 수 · 그룹 레이아웃 */
export function pipelineKey(desc: PipelineDesc): string {
  const depth = desc.depth ? `${desc.depth.format}/${desc.depth.write ? 'w' : 'r'}/${desc.depth.compare}/${desc.depth.bias ?? 0}/${desc.depth.slopeBias ?? 0}` : 'none';
  return [
    `s:${hashString(desc.code)}:${desc.vertexEntry ?? 'vs'}:${desc.fragmentEntry === null ? '-' : (desc.fragmentEntry ?? 'fs')}`,
    `v:${desc.vertexLayout.hash}`,
    `t:${desc.targets.map((t) => `${t.format}/${t.blend ?? 'opaque'}/${t.writeMask ?? 0xf}`).join(',')}`,
    `d:${depth}`,
    `c:${desc.cull ?? 'back'}`,
    `p:${desc.topology ?? 'triangle-list'}`,
    `m:${desc.samples ?? 1}`,
    `g:${desc.bindGroups.map(bindGroupLayoutKey).join(';')}`,
  ].join('|');
}

/** WebGPU 서술자로 푼다 (레이아웃은 캐시가 만든 공용 그룹 레이아웃) */
export function pipelineDescriptor(desc: PipelineDesc, module: GPUShaderModule, layout: GPUPipelineLayout): GPURenderPipelineDescriptor {
  const fragmentEntry = desc.fragmentEntry === undefined ? 'fs' : desc.fragmentEntry;
  const descriptor: GPURenderPipelineDescriptor = {
    label: desc.label,
    layout,
    vertex: { module, entryPoint: desc.vertexEntry ?? 'vs', buffers: [...desc.vertexLayout.buffers] },
    primitive: { topology: desc.topology ?? 'triangle-list', cullMode: desc.cull ?? 'back', frontFace: 'ccw' },
    multisample: { count: desc.samples ?? 1 },
  };
  if (fragmentEntry !== null)
    descriptor.fragment = {
      module,
      entryPoint: fragmentEntry,
      targets: desc.targets.map((t) => ({ format: t.format, blend: BLEND_STATES[t.blend ?? 'opaque'], writeMask: t.writeMask ?? 0xf })),
    };
  if (desc.depth)
    descriptor.depthStencil = {
      format: desc.depth.format,
      depthWriteEnabled: desc.depth.write,
      depthCompare: desc.depth.compare,
      depthBias: desc.depth.bias,
      depthBiasSlopeScale: desc.depth.slopeBias,
    };
  return descriptor;
}

/**
 * 만들어진 파이프라인 하나. `id`는 만든 차례로 1부터 붙는 작은 수라 정렬 키(`sortKey`)에 들어간다.
 * 기본형(`topology`)은 그리기 세기가 삼각형·선·점을 셀 때 쓴다.
 */
export interface GpuPipeline {
  readonly id: number;
  readonly key: string;
  readonly label: string;
  readonly gpu: GPURenderPipeline;
  readonly topology: GPUPrimitiveTopology;
  readonly bindGroupLayouts: readonly GPUBindGroupLayout[];
}

/** 정렬 키에 들어갈 수 있는 파이프라인 번호의 상한 (12비트) */
export const MAX_PIPELINE_ID = 0xfff;

/** 한꺼번에 컴파일을 맡기는 수. 콘텐츠를 열 때 수십 개를 한 번에 맡겨 메인 스레드·드라이버가 막히지 않게 한다 */
export const PIPELINE_CONCURRENCY = 4;

interface Job {
  readonly key: string;
  readonly desc: PipelineDesc;
  readonly promise: Promise<GpuPipeline>;
  resolve(pipeline: GpuPipeline): void;
  reject(error: unknown): void;
}

/**
 * `PipelineDesc` → 파이프라인 (docs/lib/gpu.md "캐시"). 만들기는 비동기(`createRenderPipelineAsync`)이고 맡긴 차례대로 돈다.
 * - `get`: 있으면 바로 돌려주고, 없으면 만들기를 맡기고 `null` (그 프레임은 그 그리기를 건너뛴다).
 * - `ready`: 만들어질 때 풀리는 약속. 콘텐츠를 열 때 미리 만들기(`prewarm`)에 쓴다.
 * 같은 키를 여러 번 맡겨도 한 번만 만든다.
 */
export class PipelineCache {
  private readonly done = new Map<string, GpuPipeline>();
  private readonly jobs = new Map<string, Job>();
  private readonly queue: Job[] = [];
  private running = 0;
  private nextId = 1;
  private generation = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly shaders: ShaderModuleCache,
    private readonly layouts: BindGroupLayoutCache,
    private readonly concurrency = PIPELINE_CONCURRENCY,
  ) {}

  get(desc: PipelineDesc): GpuPipeline | null {
    const key = pipelineKey(desc);
    const pipeline = this.done.get(key);
    if (pipeline) return pipeline;
    void this.request(key, desc).promise.catch(() => {});
    return null;
  }

  ready(desc: PipelineDesc): Promise<GpuPipeline> {
    const key = pipelineKey(desc);
    const pipeline = this.done.get(key);
    return pipeline ? Promise.resolve(pipeline) : this.request(key, desc).promise;
  }

  /** 여러 개를 미리 만든다. 다 되면 풀린다 */
  prewarm(descs: readonly PipelineDesc[]): Promise<GpuPipeline[]> {
    return Promise.all(descs.map((desc) => this.ready(desc)));
  }

  /** 만든 수와 기다리는 수 (프로파일러 LOAD 줄·메모 줄) */
  get stats(): { readonly ready: number; readonly pending: number } {
    return { ready: this.done.size, pending: this.jobs.size };
  }

  /** 장치를 잃었을 때: 옛 파이프라인을 버린다. 진행 중인 만들기는 결과를 버린다 */
  clear(): void {
    this.generation++;
    this.done.clear();
    for (const job of this.jobs.values()) job.reject(new Error('장치를 잃어 파이프라인 만들기를 그만둡니다'));
    this.jobs.clear();
    this.queue.length = 0;
    this.running = 0;
  }

  private request(key: string, desc: PipelineDesc): Job {
    const existing = this.jobs.get(key);
    if (existing) return existing;
    let resolve!: (pipeline: GpuPipeline) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<GpuPipeline>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const job: Job = { key, desc, promise, resolve, reject };
    this.jobs.set(key, job);
    this.queue.push(job);
    this.pump();
    return job;
  }

  private pump(): void {
    while (this.running < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.running++;
      void this.build(job, this.generation);
    }
  }

  private async build(job: Job, generation: number): Promise<void> {
    try {
      const desc = job.desc;
      const bindGroupLayouts = desc.bindGroups.map((group) => this.layouts.get(group));
      const layout = this.device.createPipelineLayout({ bindGroupLayouts, label: desc.label });
      const module = this.shaders.get(desc.code, desc.label);
      const gpu = await this.device.createRenderPipelineAsync(pipelineDescriptor(desc, module, layout));
      if (generation !== this.generation) return;
      if (this.nextId > MAX_PIPELINE_ID) throw new Error(`파이프라인이 ${MAX_PIPELINE_ID}개를 넘었습니다 (변형이 너무 많다)`);
      const pipeline: GpuPipeline = {
        id: this.nextId++,
        key: job.key,
        label: desc.label ?? job.key,
        gpu,
        topology: desc.topology ?? 'triangle-list',
        bindGroupLayouts,
      };
      this.done.set(job.key, pipeline);
      job.resolve(pipeline);
    } catch (error) {
      if (generation === this.generation) job.reject(error);
    } finally {
      if (generation === this.generation) {
        this.jobs.delete(job.key);
        this.running--;
        this.pump();
      }
    }
  }
}
