import { GpuRenderPass } from './renderPass';
import type { GpuDrawStats } from './stats';
import type { GpuTimestamps } from './timestamps';

/** 프레임이 쓰는 것 (`GpuContext`가 이 모양이다). 테스트는 가짜를 넣는다 */
export interface GpuFrameHost {
  readonly device: GPUDevice;
  readonly stats: GpuDrawStats;
  readonly timestamps: GpuTimestamps;
}

/**
 * 한 번 보내는 GPU 일 (docs/lib/gpu.md "프레임"): 명령 인코더 하나와 그 안의 렌더 패스들.
 * 패스를 열면(`beginRenderPass`) 타임스탬프 자리를 넣고 세는 패스(`GpuRenderPass`)를 돌려주며, `submit`이 타임스탬프를 풀고 보낸다.
 * 그리는 프레임마다 하나만 만든다 (GPU 시간은 보내기마다 하나로 센다).
 */
export class GpuFrame {
  readonly encoder: GPUCommandEncoder;
  private open: GpuRenderPass | null = null;
  private submittedOnce = false;

  constructor(private readonly host: GpuFrameHost) {
    this.encoder = host.device.createCommandEncoder();
    host.timestamps.beginFrame();
  }

  /** 패스를 연다. 앞 패스가 열려 있으면 닫는다 */
  beginRenderPass(desc: GPURenderPassDescriptor): GpuRenderPass {
    this.open?.end();
    const timestampWrites = this.host.timestamps.passWrites(desc.label);
    const encoder = this.encoder.beginRenderPass(timestampWrites ? { ...desc, timestampWrites } : desc);
    this.host.stats.passes++;
    this.host.stats.beginPass(desc.label);
    this.open = new GpuRenderPass(encoder, this.host.stats);
    return this.open;
  }

  /** 컴퓨트 패스를 연다 (그리기 전에 GPU에서 값을 계산하는 일). 앞 렌더 패스가 열려 있으면 닫는다. 부른 쪽이 `end()`로 닫는다 */
  beginComputePass(label: string): GPUComputePassEncoder {
    this.open?.end();
    this.open = null;
    const timestampWrites = this.host.timestamps.passWrites(label);
    this.host.stats.passes++;
    return this.encoder.beginComputePass(timestampWrites ? { label, timestampWrites } : { label });
  }

  /** 열린 패스를 닫고, 타임스탬프를 풀고, 보낸다. 한 번만 부른다 */
  submit(): void {
    if (this.submittedOnce) throw new Error('GpuFrame은 한 번만 보냅니다');
    this.submittedOnce = true;
    this.open?.end();
    this.open = null;
    this.host.timestamps.resolve(this.encoder);
    this.host.device.queue.submit([this.encoder.finish()]);
    this.host.timestamps.submitted();
  }
}
