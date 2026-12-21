import type { GpuDevice } from './device';
import { TextureUsage } from './flags';

/** 가장자리 계단 줄이기의 표본 수. WebGPU가 늘 지원하는 값은 1과 4뿐이다 */
export const MSAA_SAMPLES = 4;
/** 깊이 형식. three 길의 기본 깊이 버퍼와 같은 정밀도다 */
export const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';

/**
 * 캔버스에 그리는 메인 패스의 타깃: MSAA 색 텍스처와 깊이 텍스처를 캔버스 크기에 맞춰 두고, 패스 끝에 캔버스로 풀어 낸다.
 * 단계 0판이다. 단계 3의 렌더 그래프가 임시 타깃 풀과 함께 이 일을 맡는다 (docs/plans/webgpuPort.md "데이터 구조").
 */
export class FrameTarget {
  private color: GPUTexture | null = null;
  private depth: GPUTexture | null = null;

  constructor(
    private readonly gpu: GpuDevice,
    readonly samples: number = MSAA_SAMPLES,
  ) {}

  /** 지우기 색(캔버스 형식의 값, 0~1)으로 지우고 메인 패스를 연다. 패스를 닫으면 MSAA가 캔버스로 풀린다 */
  begin(encoder: GPUCommandEncoder, clear: readonly [number, number, number]): GPURenderPassEncoder {
    const canvas = this.gpu.currentTexture();
    this.fit(canvas.width, canvas.height);
    const msaa = this.samples > 1;
    return encoder.beginRenderPass({
      colorAttachments: [
        {
          view: msaa ? this.color!.createView() : canvas.createView(),
          resolveTarget: msaa ? canvas.createView() : undefined,
          clearValue: { r: clear[0], g: clear[1], b: clear[2], a: 1 },
          loadOp: 'clear',
          // MSAA 표본은 풀어 낸 뒤 버린다 (타일 GPU에서 메모리 쓰기를 아낀다)
          storeOp: msaa ? 'discard' : 'store',
        },
      ],
      depthStencilAttachment: { view: this.depth!.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
  }

  /** 타깃이 쓰는 GPU 메모리 (바이트, 대략). 디버그 패널의 메모리 줄에 쓴다 */
  get bytes(): number {
    const pixels = this.depth ? this.depth.width * this.depth.height : 0;
    return pixels * 4 * (this.samples > 1 ? this.samples * 2 : 1);
  }

  dispose(): void {
    this.color?.destroy();
    this.depth?.destroy();
    this.color = null;
    this.depth = null;
  }

  private fit(width: number, height: number): void {
    if (this.depth && this.depth.width === width && this.depth.height === height) return;
    this.dispose();
    const device = this.gpu.device;
    const size = { width, height };
    if (this.samples > 1)
      this.color = device.createTexture({ size, format: this.gpu.format, sampleCount: this.samples, usage: TextureUsage.RENDER_ATTACHMENT });
    this.depth = device.createTexture({ size, format: DEPTH_FORMAT, sampleCount: this.samples, usage: TextureUsage.RENDER_ATTACHMENT });
  }
}
