import { bindGroupLayoutKey, type BindGroupLayoutCache, type BindGroupLayoutDesc } from './bindGroupLayout';
import { hashString } from './hash';
import type { ShaderModuleCache } from './shader';

/** 컴퓨트 파이프라인을 정하는 모든 것 */
export interface ComputePipelineDesc {
  /** 사람이 읽을 이름. 키에 들어가지 않는다 */
  readonly label?: string;
  readonly code: string;
  /** 진입 함수 (기본 `main`) */
  readonly entry?: string;
  /** `@group` 번호 차례의 레이아웃. 항목은 `visibility: ShaderStage.COMPUTE`로 적는다 */
  readonly bindGroups: readonly BindGroupLayoutDesc[];
}

export const computePipelineKey = (desc: ComputePipelineDesc): string =>
  `${hashString(desc.code)}:${desc.code.length}:${desc.entry ?? 'main'}|${desc.bindGroups.map(bindGroupLayoutKey).join(';')}`;

/**
 * `ComputePipelineDesc` → 컴퓨트 파이프라인 (docs/lib/gpu.md "컴퓨트"). 그리기 쪽 `PipelineCache`처럼 비동기로 만들고,
 * `get`은 아직 없으면 만들기를 맡기고 `null`을 돌려준다 (그 프레임은 계산을 건너뛴다). 컴파일 실패는 `get`이 예외로 알린다.
 */
export class ComputePipelineCache {
  private readonly entries = new Map<string, { pipeline: GPUComputePipeline | null; error: unknown; ready: Promise<void> }>();

  constructor(
    private readonly device: GPUDevice,
    private readonly shaders: ShaderModuleCache,
    private readonly layouts: BindGroupLayoutCache,
  ) {}

  get(desc: ComputePipelineDesc): GPUComputePipeline | null {
    const entry = this.request(desc);
    if (entry.error) throw entry.error;
    return entry.pipeline;
  }

  /** 만들기가 끝나면 풀린다 (실패도 끝난 것이다. 까닭은 `get`이 알린다) */
  ready(desc: ComputePipelineDesc): Promise<void> {
    return this.request(desc).ready;
  }

  clear(): void {
    this.entries.clear();
  }

  private request(desc: ComputePipelineDesc) {
    const key = computePipelineKey(desc);
    const existing = this.entries.get(key);
    if (existing) return existing;
    const layout = this.device.createPipelineLayout({ bindGroupLayouts: desc.bindGroups.map((group) => this.layouts.get(group)), label: desc.label });
    const entry: { pipeline: GPUComputePipeline | null; error: unknown; ready: Promise<void> } = { pipeline: null, error: null, ready: Promise.resolve() };
    this.entries.set(key, entry);
    entry.ready = this.device
      .createComputePipelineAsync({ label: desc.label, layout, compute: { module: this.shaders.get(desc.code, desc.label), entryPoint: desc.entry ?? 'main' } })
      .then(
        (pipeline) => void (entry.pipeline = pipeline),
        (error: unknown) => void (entry.error = error ?? new Error('컴퓨트 파이프라인을 만들지 못했습니다')),
      );
    return entry;
  }
}
