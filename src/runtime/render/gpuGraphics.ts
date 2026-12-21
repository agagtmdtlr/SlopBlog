import type { GpuContext } from '../../lib/gpu';
import type { Graphics } from './graphics';

/**
 * 순수 WebGPU 길의 그래픽 창구 (`?engine=gpu`, docs/plans/webgpuPort.md). three.js를 가져오지 않는다.
 * gpu 층 창구(`gpu`, 단계 1의 `GpuContext`)만 열어 주고, 콘텐츠가 `draw`에서 그린다. 층·후처리 등록(three 객체를 받는 창구)은 이 길에 없어
 * 부르면 예외를 던진다. 콘텐츠에 여는 창구(`RenderContext`)는 단계 3에서 이 자리를 잇는다.
 */
export class GpuGraphics implements Graphics {
  readonly webgpu = null;

  constructor(readonly gpu: GpuContext) {}

  get canvas(): HTMLCanvasElement {
    return this.gpu.canvas;
  }

  setSkybox(faces: readonly HTMLCanvasElement[] | null): void {
    if (faces) throw new Error('gpu 길에는 아직 하늘 상자가 없습니다');
  }

  addLayer(): void {
    throw new Error('gpu 길은 three 층을 그리지 않습니다 (콘텐츠의 draw로 그린다)');
  }

  setScreenPasses(passes: readonly unknown[]): void {
    if (passes.length > 0) throw new Error('gpu 길에는 아직 후처리가 없습니다');
  }

  viewProjection(): null {
    return null;
  }
}
