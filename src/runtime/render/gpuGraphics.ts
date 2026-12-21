import type { GpuContext } from '../../lib/gpu';
import { RenderContext, type RenderContextOptions, type ScreenPass } from '../../lib/render';
import type { Graphics } from './graphics';

/** 장치를 다시 얻는 횟수의 상한 (`RECOVERY_WINDOW_MS` 안에서). 넘으면 안내를 띄운다 */
export const MAX_RECOVERIES = 3;
export const RECOVERY_WINDOW_MS = 60_000;

/**
 * 순수 WebGPU 길의 그래픽 창구 (`?engine=gpu`, docs/plans/webgpuPort.md). three.js를 가져오지 않는다.
 * render 층 창구(`renderContext`, 단계 3)를 열어 콘텐츠가 장면을 더하면 실행 틀이 그린다. 직접 그리는 콘텐츠(`draw`)는 gpu 층 창구(`gpu`)를 쓴다.
 * three 객체를 받는 층과 three 길 후처리 모듈은 이 길에 없어 넘기면 예외를 던진다. 후처리는 gpu판 모듈(`ScreenPass`)을 받는다 (단계 5).
 *
 * 장치를 잃으면 `recover`가 같은 캔버스에 장치를 새로 얻어(`reacquire`) render 층을 옮긴다. 장면 데이터에는 GPU 핸들이 없어 다음 프레임에 다시 올라간다.
 * 짧은 사이에 되풀이되면(`MAX_RECOVERIES`) 그만둔다.
 */
export class GpuGraphics implements Graphics {
  readonly webgpu = null;
  readonly renderContext: RenderContext;
  private context: GpuContext;
  private readonly recoveries: number[] = [];

  constructor(
    gpu: GpuContext,
    private readonly reacquire: () => Promise<GpuContext>,
    options: RenderContextOptions = {},
    private readonly now: () => number = () => performance.now(),
  ) {
    this.context = gpu;
    this.renderContext = new RenderContext(gpu, options);
  }

  get gpu(): GpuContext {
    return this.context;
  }

  get canvas(): HTMLCanvasElement {
    return this.context.canvas;
  }

  /** 다시 얻은 횟수 */
  get recoveryCount(): number {
    return this.recoveries.length;
  }

  /**
   * 잃은 장치를 놓고 새 장치로 옮긴다. 됐으면 `true`. 얻지 못했거나 짧은 사이에 너무 자주 잃으면 `false` (부르는 쪽이 안내를 띄운다).
   */
  async recover(): Promise<boolean> {
    const at = this.now();
    const recent = this.recoveries.filter((t) => at - t < RECOVERY_WINDOW_MS);
    if (recent.length >= MAX_RECOVERIES) return false;
    this.recoveries.push(at);
    // 옛 장치의 캔버스 설정을 먼저 푼다 (새 장치가 같은 캔버스를 다시 설정한다)
    this.context.destroy();
    let next: GpuContext;
    try {
      next = await this.reacquire();
    } catch (error) {
      console.error(error);
      return false;
    }
    this.context = next;
    this.renderContext.attach(next);
    return true;
  }

  setSkybox(faces: readonly HTMLCanvasElement[] | null): void {
    if (faces) throw new Error('gpu 길에는 아직 하늘 상자가 없습니다');
  }

  addLayer(): void {
    throw new Error('gpu 길은 three 층을 그리지 않습니다 (장면은 renderContext.addScene으로 더한다)');
  }

  /** gpu 길의 후처리 모듈(`ScreenPass`, `lib/shading/post/gpu`)만 받는다. three 길 TSL 모듈을 넘기면 예외 */
  setScreenPasses(passes: readonly unknown[]): void {
    const gpuPasses = passes.filter((p): p is ScreenPass => typeof p === 'object' && p !== null && (p as { gpuPass?: unknown }).gpuPass === true);
    if (gpuPasses.length !== passes.length) throw new Error('gpu 길은 three 길 후처리 모듈(TSL)을 그리지 않습니다 (lib/shading/post/gpu의 모듈을 넘긴다)');
    this.renderContext.setScreenPasses(gpuPasses);
  }

  viewProjection(): readonly number[] | null {
    return this.renderContext.viewProjection();
  }
}
