/**
 * gpu 층의 장치 (docs/lib/gpu.md, 계획 docs/plans/webgpuPort.md "렌더링 계층 구조").
 * 어댑터·장치·캔버스 컨텍스트를 한 번 만들고, 장치 손실을 알린다. `navigator.gpu`를 만지는 곳은 이 파일 하나다 (계층 규칙 `src/layers.test.ts`).
 * 자원·캐시·프레임은 이 위의 `GpuContext`가 맡는다 (단계 1). 이것은 `GpuBackend`의 WebGPU 구현이다.
 */

import { gpuAvailable } from './available';
import { qualitySettings } from './quality';
import { srgbVariant } from './colorFormat';
import type { GpuBackend } from './backend';

/** 어댑터에 있으면 켜는 기능. 없어도 그린다 (`features`로 확인한다) */
export const OPTIONAL_FEATURES: readonly GPUFeatureName[] = ['timestamp-query'];

/** 캔버스 버퍼의 기기 픽셀 비율 상한. three 길(`runtime/render/renderer.ts`)과 같다 */
export const MAX_DEVICE_PIXEL_RATIO = 2;

export interface GpuDeviceOptions {
  /** GPU 고르기 힌트. 기본 `'high-performance'` */
  readonly powerPreference?: GPUPowerPreference;
  /** 장치를 잃었을 때 (드라이버 재시작, 탭이 오래 가려짐 등). 이 장치로는 더 그릴 수 없다 */
  readonly onLost?: (message: string) => void;
}

/**
 * WebGPU 장치와 캔버스 컨텍스트. 그리는 쪽(render 층, 콘텐츠 그리기)은 `device`·`format`·`currentTexture()`만 쓰고
 * 어댑터·컨텍스트 설정은 모른다. 캔버스 크기는 `resizeToDisplay`가 화면에 맞춘다.
 */
export class GpuDevice implements GpuBackend {
  /** 캔버스에 그릴 색 형식 (`getPreferredCanvasFormat`, 보통 `bgra8unorm`). sRGB가 아닌 형식이라 셰이더가 sRGB 값을 그대로 낸다 */
  readonly format: GPUTextureFormat;
  readonly viewFormats: readonly GPUTextureFormat[];
  /** 장치가 켠 기능 */
  readonly features: ReadonlySet<string>;
  private lost = false;
  private readonly lostListeners = new Set<(message: string) => void>();

  /** 장치를 얻고 캔버스를 설정한다. WebGPU가 없거나 어댑터·장치를 얻지 못하면 예외를 던진다 */
  static async create(canvas: HTMLCanvasElement, options: GpuDeviceOptions = {}): Promise<GpuDevice> {
    if (!gpuAvailable()) throw new Error('이 브라우저에는 WebGPU가 없습니다');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: options.powerPreference ?? 'high-performance' });
    if (!adapter) throw new Error('WebGPU 어댑터를 얻지 못했습니다');
    const requiredFeatures = OPTIONAL_FEATURES.filter((feature) => adapter.features.has(feature));
    const device = await adapter.requestDevice({ requiredFeatures });
    // DOM 정의의 `getContext`에 'webgpu' 갈래가 없어 형을 밝힌다
    const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext | null;
    if (!context) throw new Error('캔버스에서 WebGPU 컨텍스트를 얻지 못했습니다');
    return new GpuDevice(canvas, device, context, navigator.gpu.getPreferredCanvasFormat(), options);
  }

  /**
   * 같은 장치로 다른 캔버스에 그린다 (편집기 추상화 보기의 작업 화면과 비율 띠 칸들, docs/tools/abstractView.md). 장치를 잃으면 함께 잃는다.
   * 돌려받은 것의 `destroy`는 그 캔버스 설정만 풀고 장치는 놓지 않는다
   */
  alongside(canvas: HTMLCanvasElement): GpuDevice {
    const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext | null;
    if (!context) throw new Error('캔버스에서 WebGPU 컨텍스트를 얻지 못했습니다');
    return new GpuDevice(canvas, this.device, context, this.format, {}, false);
  }

  private constructor(
    readonly canvas: HTMLCanvasElement,
    readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    format: GPUTextureFormat,
    options: GpuDeviceOptions,
    /** 장치를 이것이 얻었나 (`alongside`로 빌린 것은 `destroy`가 장치를 놓지 않는다) */
    private readonly ownsDevice = true,
  ) {
    this.format = format;
    const srgb = srgbVariant(format);
    this.viewFormats = srgb ? [srgb] : [];
    this.features = new Set(device.features as unknown as Iterable<string>);
    context.configure({ device, format, viewFormats: [...this.viewFormats], alphaMode: 'opaque' });
    if (options.onLost) this.lostListeners.add(options.onLost);
    void device.lost.then((info) => {
      this.lost = true;
      // 우리가 `destroy`로 놓은 것은 알리지 않는다
      if (info.reason === 'destroyed') return;
      const message = info.message || '이유를 알 수 없음';
      for (const listener of [...this.lostListeners]) listener(message);
    });
    if (ownsDevice) device.onuncapturederror = (event) => console.error(`WebGPU 오류: ${event.error.message}`);
  }

  /** 장치를 잃으면 부른다 (드라이버 재시작 따위, `destroy`로 놓은 것은 빼고). 돌려받은 함수로 그만 듣는다 */
  onLost(listener: (message: string) => void): () => void {
    this.lostListeners.add(listener);
    return () => this.lostListeners.delete(listener);
  }

  /** 장치를 잃었나. 잃었으면 그리지 않는다 */
  get isLost(): boolean {
    return this.lost;
  }

  /**
   * 캔버스 버퍼를 화면 크기 × 기기 픽셀 비율(최대 2, 간소화판은 1)에 맞춘다. 크기가 바뀌었으면 `true`.
   * 깊이·MSAA 타깃(`FrameTarget`)은 다음 `begin`에서 이 크기를 따라간다.
   */
  resizeToDisplay(): boolean {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO, qualitySettings().maxPixelRatio);
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width === width && this.canvas.height === height) return false;
    this.canvas.width = width;
    this.canvas.height = height;
    return true;
  }

  /** 가로세로 비율 (캔버스 버퍼 기준) */
  get aspect(): number {
    return this.canvas.width / Math.max(1, this.canvas.height);
  }

  /** 이번 프레임에 그릴 캔버스 텍스처. 프레임마다 새로 받는다 */
  currentTexture(): GPUTexture {
    return this.context.getCurrentTexture();
  }

  /** 지금까지 보낸 GPU 일이 끝나면 풀린다 (첫 프레임 시간 재기) */
  idle(): Promise<void> {
    return this.device.queue.onSubmittedWorkDone();
  }

  destroy(): void {
    this.context.unconfigure();
    if (this.ownsDevice) this.device.destroy();
  }
}
