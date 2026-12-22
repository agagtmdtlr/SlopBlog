import type { GpuContext } from './context';
import type { GpuFrame } from './frame';
import { TextureUsage } from './flags';
import type { GpuRenderPass } from './renderPass';
import { GpuTexture } from './texture';

/** 가장자리 계단 줄이기의 표본 수. WebGPU가 늘 지원하는 값은 1과 4뿐이다 */
export const MSAA_SAMPLES = 4;
/** 깊이 형식. three 길의 기본 깊이 버퍼와 같은 정밀도다 */
export const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';

/**
 * 캔버스에 그리는 메인 패스의 타깃: MSAA 색 텍스처와 깊이 텍스처를 캔버스 크기에 맞춰 두고, 패스 끝에 캔버스로 풀어 낸다.
 * 크기가 바뀌면 다음 `begin`에서 다시 만든다. render 층은 렌더 그래프의 `ScenePass`(임시 타깃 풀)로 이 일을 하고, 이것은 직접 그리는 길에 남았다.
 */
export class FrameTarget {
  private color: GpuTexture | null = null;
  private depth: GpuTexture | null = null;

  constructor(
    private readonly gpu: GpuContext,
    readonly samples: number = MSAA_SAMPLES,
  ) {}

  /** 지우기 색(캔버스 형식의 값, 0~1)으로 지우고 메인 패스를 연다. 패스를 닫으면 MSAA가 캔버스로 풀린다 */
  begin(frame: GpuFrame, clear: readonly [number, number, number]): GpuRenderPass {
    const canvas = this.gpu.currentTexture();
    this.fit(canvas.width, canvas.height);
    const msaa = this.samples > 1;
    return frame.beginRenderPass({
      label: 'scene',
      colorAttachments: [
        {
          view: msaa ? this.color!.view : canvas.createView(),
          resolveTarget: msaa ? canvas.createView() : undefined,
          clearValue: { r: clear[0], g: clear[1], b: clear[2], a: 1 },
          loadOp: 'clear',
          // MSAA 표본은 풀어 낸 뒤 버린다 (타일 GPU에서 메모리 쓰기를 아낀다)
          storeOp: msaa ? 'discard' : 'store',
        },
      ],
      depthStencilAttachment: { view: this.depth!.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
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
    const common = { width, height, sampleCount: this.samples, usage: TextureUsage.RENDER_ATTACHMENT };
    if (this.samples > 1) this.color = this.gpu.texture({ ...common, format: this.gpu.format, label: 'frame msaa color' });
    this.depth = this.gpu.texture({ ...common, format: DEPTH_FORMAT, label: 'frame depth' });
  }
}
