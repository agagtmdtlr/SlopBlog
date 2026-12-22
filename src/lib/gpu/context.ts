import type { GpuBackend } from './backend';
import { BindGroupLayoutCache } from './bindGroupLayout';
import { srgbVariant } from './colorFormat';
import { GpuBuffer } from './buffer';
import { GpuFrame, type GpuFrameHost } from './frame';
import { GpuMemory, type GpuMemoryTotals } from './memory';
import { PipelineCache } from './pipeline';
import { ComputePipelineCache } from './computePipeline';
import { SamplerCache } from './sampler';
import { ShaderModuleCache } from './shader';
import { GpuDrawStats } from './stats';
import { GpuTexture, type GpuTextureDesc } from './texture';
import { GpuTimestamps, type GpuTimeListener, type GpuTimingState } from './timestamps';

/**
 * gpu 층의 창구 (docs/lib/gpu.md): 장치(`GpuBackend`) 위에 자원 만들기, 캐시 넷(샘플러·셰이더 모듈·바인드 그룹 레이아웃·파이프라인),
 * 메모리 표, 그리기 세기, 타임스탬프를 한데 둔다. render 층(`lib/render`)과 직접 그리는 gpu 길 콘텐츠는 이것만 받는다.
 *
 * 프로파일러(`lib/profiler`)가 읽는 모양(`GpuLayerProfiledRenderer`)을 그대로 갖췄다: `isGpuLayer`, `info.memory`,
 * `resetFrameStats`·`frameTotals`(그리기 세기), `setGpuTimeListener`·`gpuTimeState`(타임스탬프). gpu 층은 프로파일러를 가져오지 않는다.
 *
 * 장치를 잃으면 캐시를 비우고 더 그리지 않는다 (`isLost`). 실행 틀이 안내를 띄운다.
 */
export class GpuContext implements GpuFrameHost {
  readonly isGpuLayer = true as const;
  readonly memory = new GpuMemory();
  readonly stats = new GpuDrawStats();
  readonly samplers: SamplerCache;
  readonly shaders: ShaderModuleCache;
  readonly bindGroupLayouts: BindGroupLayoutCache;
  readonly pipelines: PipelineCache;
  readonly computePipelines: ComputePipelineCache;
  readonly timestamps: GpuTimestamps;
  private readonly stopLost: () => void;

  constructor(
    readonly backend: GpuBackend,
    onShaderError?: (text: string) => void,
  ) {
    const device = backend.device;
    this.samplers = new SamplerCache(device);
    this.shaders = new ShaderModuleCache(device, onShaderError);
    this.bindGroupLayouts = new BindGroupLayoutCache(device);
    this.pipelines = new PipelineCache(device, this.shaders, this.bindGroupLayouts);
    this.computePipelines = new ComputePipelineCache(device, this.shaders, this.bindGroupLayouts);
    this.timestamps = new GpuTimestamps(device, backend.features.has('timestamp-query'));
    this.stopLost = backend.onLost(() => this.forget());
  }

  get device(): GPUDevice {
    return this.backend.device;
  }

  get canvas(): HTMLCanvasElement {
    return this.backend.canvas;
  }

  /** 캔버스 색 형식 */
  get format(): GPUTextureFormat {
    return this.backend.format;
  }

  get isLost(): boolean {
    return this.backend.isLost;
  }

  get aspect(): number {
    return this.backend.aspect;
  }

  resizeToDisplay(): boolean {
    return this.backend.resizeToDisplay();
  }

  currentTexture(): GPUTexture {
    return this.backend.currentTexture();
  }

  /** 캔버스를 sRGB 보기로 열 수 있으면 그 형식 (`srgbVariant`, 장치가 `viewFormats`에 넣었을 때만). 아니면 `null` */
  get canvasSrgbFormat(): GPUTextureFormat | null {
    const srgb = srgbVariant(this.backend.format);
    return srgb && this.backend.viewFormats?.includes(srgb) ? srgb : null;
  }

  /** 지금까지 보낸 GPU 일이 끝나면 풀린다 */
  idle(): Promise<void> {
    return this.backend.idle();
  }

  /** 한 번 보낼 GPU 일을 시작한다 (그리는 프레임마다 하나) */
  beginFrame(): GpuFrame {
    return new GpuFrame(this);
  }

  buffer(usage: GPUBufferUsageFlags, bytes: number, label?: string): GpuBuffer {
    return new GpuBuffer(this, usage, bytes, label);
  }

  bufferWithData(usage: GPUBufferUsageFlags, data: ArrayBufferView, label?: string): GpuBuffer {
    return GpuBuffer.withData(this, usage, data, label);
  }

  texture(desc: GpuTextureDesc): GpuTexture {
    return new GpuTexture(this, desc);
  }

  // --- 프로파일러가 읽는 것 (`GpuLayerProfiledRenderer`) ---

  get info(): { readonly memory: GpuMemoryTotals } {
    return { memory: this.memory.totals };
  }

  /** 실행 틀 프레임 처음에 프로파일러가 부른다 */
  resetFrameStats(): void {
    this.stats.reset();
    this.timestamps.nextFrame();
  }

  /** 이번 프레임의 그리기 세기 */
  get frameTotals(): GpuDrawStats {
    return this.stats;
  }

  /** GPU 시간을 받을 곳 (`null`이면 끈다). 잴 수 있으면 `true` */
  setGpuTimeListener(listener: GpuTimeListener | null): boolean {
    return this.timestamps.setListener(listener);
  }

  get gpuTimeState(): GpuTimingState {
    return this.isLost ? 'lost' : this.timestamps.state;
  }

  destroy(): void {
    this.stopLost();
    this.timestamps.destroy();
    this.forget();
    this.backend.destroy();
  }

  /** 장치와 함께 사라진 GPU 객체를 버린다 */
  private forget(): void {
    this.timestamps.markLost();
    this.pipelines.clear();
    this.computePipelines.clear();
    this.bindGroupLayouts.clear();
    this.shaders.clear();
    this.samplers.clear();
  }
}
