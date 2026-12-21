/**
 * 실제 WebGPU를 Node에서 돌리는 확인 도구 (docs/lib/render.md "확인", 포팅 단계 5).
 * Dawn의 Node 바인딩(npm `webgpu`)과 소프트웨어 Vulkan(Mesa lavapipe)으로 브라우저 없이 셰이더를 컴파일하고 그려 픽셀을 읽는다.
 * `npm run test:gpu`가 이 폴더의 `*.gpucheck.ts`를 돌린다. 준비가 없으면 그 시험들은 건너뛴다:
 *
 *   npm install --no-save webgpu        # 저장소 의존성에 넣지 않는다 (확인 도구)
 *   sudo apt-get install mesa-vulkan-drivers   # 리눅스: 소프트웨어 Vulkan (GPU가 있으면 없어도 된다)
 *
 * three 길(WebGPURenderer)과 gpu 길(`lib/gpu`·`lib/render`)을 같은 장치 종류에 그려 견준다 (결정 N8: 같은 입력에서 픽셀이 허용 오차 안).
 */
import { existsSync } from 'node:fs';
import { GpuContext, srgbVariant, type GpuBackend } from '../../src/lib/gpu';

const LAVAPIPE = '/usr/share/vulkan/icd.d/lvp_icd.json';

let entry: GPU | null | undefined;

/** Dawn을 불러 `navigator.gpu`와 WebGPU 전역(`GPUBufferUsage` 따위)을 채운다. 없으면 `null` */
export async function loadDawn(): Promise<GPU | null> {
  if (entry !== undefined) return entry;
  try {
    if (!process.env.VK_ICD_FILENAMES && existsSync(LAVAPIPE)) process.env.VK_ICD_FILENAMES = LAVAPIPE;
    const name = 'webgpu';
    const dawn = (await import(/* @vite-ignore */ name)) as { create(flags: string[]): GPU; globals: Record<string, unknown> };
    Object.assign(globalThis, dawn.globals);
    const gpu = dawn.create([]);
    const adapter = await gpu.requestAdapter();
    if (!adapter) throw new Error('어댑터 없음');
    Object.defineProperty(globalThis, 'navigator', { value: { gpu, userAgent: 'node' }, configurable: true });
    (globalThis as { self?: unknown }).self = globalThis;
    (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 0);
    (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = (id: number) => clearTimeout(id);
    entry = gpu;
  } catch (error) {
    console.warn(`실제 WebGPU 확인을 건너뜁니다 (${(error as Error).message}). tools/gpu/headless.ts의 준비를 보세요`);
    entry = null;
  }
  return entry;
}

/** 캔버스 없는 장치: 캔버스 자리에 우리가 만든 텍스처를 그린다 (읽어 견주려고 COPY_SRC를 둔다) */
class HeadlessBackend implements GpuBackend {
  readonly features: ReadonlySet<string>;
  readonly viewFormats: readonly GPUTextureFormat[];
  readonly isLost = false;
  readonly canvas: HTMLCanvasElement;
  private target: GPUTexture;

  constructor(
    readonly device: GPUDevice,
    readonly format: GPUTextureFormat,
    width: number,
    height: number,
  ) {
    this.features = new Set(device.features as unknown as Iterable<string>);
    const srgb = srgbVariant(format);
    this.viewFormats = srgb ? [srgb] : [];
    this.canvas = { width, height, clientWidth: width, clientHeight: height } as unknown as HTMLCanvasElement;
    this.target = this.make();
  }

  private make(): GPUTexture {
    return this.device.createTexture({
      size: [this.canvas.width, this.canvas.height],
      format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING,
      viewFormats: [...this.viewFormats],
      label: 'headless canvas',
    });
  }

  get aspect(): number {
    return this.canvas.width / this.canvas.height;
  }

  resizeToDisplay(): boolean {
    return false;
  }

  currentTexture(): GPUTexture {
    return this.target;
  }

  idle(): Promise<void> {
    return this.device.queue.onSubmittedWorkDone();
  }

  onLost(): () => void {
    return () => {};
  }

  destroy(): void {
    this.target.destroy();
  }
}

/** gpu 길 창구 (`GpuContext`)를 화면 없는 장치로. 셰이더 오류는 예외로 모은다 */
export async function headlessGpu(width: number, height: number, errors: string[] = []): Promise<GpuContext> {
  const gpu = await loadDawn();
  if (!gpu) throw new Error('Dawn 없음');
  const adapter = (await gpu.requestAdapter())!;
  const device = await adapter.requestDevice();
  device.onuncapturederror = (event) => errors.push(event.error.message);
  return new GpuContext(new HeadlessBackend(device, gpu.getPreferredCanvasFormat(), width, height), (text) => errors.push(text));
}

/** 텍스처 하나를 RGBA 바이트로 읽는다 (bgra는 바꿔 놓는다. 8비트 형식만) */
export async function readTexture(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
  const width = texture.width;
  const height = texture.height;
  const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
  const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const raw = new Uint8Array(buffer.getMappedRange());
  const out = new Uint8Array(width * height * 4);
  const bgra = texture.format.startsWith('bgra');
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = y * bytesPerRow + x * 4;
      const d = (y * width + x) * 4;
      out[d] = raw[s + (bgra ? 2 : 0)];
      out[d + 1] = raw[s + 1];
      out[d + 2] = raw[s + (bgra ? 0 : 2)];
      out[d + 3] = raw[s + 3];
    }
  }
  buffer.unmap();
  buffer.destroy();
  return out;
}

/** 두 그림(RGBA 바이트, 같은 크기)의 RGB 차이: 평균과 최댓값 (0~255), 그리고 차이가 `tolerance`를 넘는 픽셀 몫 */
export function compareImages(a: Uint8Array, b: Uint8Array, tolerance = 8): { mean: number; max: number; over: number; level: number } {
  let sum = 0;
  let level = 0;
  let max = 0;
  let over = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < pixels; i++) {
    let worst = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a[i * 4 + c] - b[i * 4 + c]);
      level += a[i * 4 + c];
      sum += d;
      worst = Math.max(worst, d);
    }
    max = Math.max(max, worst);
    if (worst > tolerance) over++;
  }
  return { mean: sum / (pixels * 3), max, over: over / pixels, level: level / (pixels * 3) };
}

/** three 길 렌더러를 화면 없는 장치로 (캔버스 컨텍스트 자리를 흉내 낸다). `canvasTexture()`가 마지막으로 그린 캔버스 */
export async function headlessThree(width: number, height: number, options: { antialias?: boolean } = {}) {
  await loadDawn();
  const THREE = await import('three/webgpu');
  let texture: GPUTexture | null = null;
  const context = {
    configure(config: GPUCanvasConfiguration) {
      texture?.destroy();
      texture = config.device.createTexture({ size: [width, height], format: config.format, usage: (config.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC });
    },
    getCurrentTexture: () => texture!,
    unconfigure() {},
  };
  const canvas = { width, height, style: {}, getContext: () => context, addEventListener() {}, removeEventListener() {} };
  const renderer = new THREE.WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement, antialias: options.antialias ?? false });
  await renderer.init();
  renderer.setSize(width, height, false);
  const backend = renderer.backend as unknown as { device: GPUDevice };
  return { THREE, renderer, device: backend.device, canvasTexture: () => texture! };
}
