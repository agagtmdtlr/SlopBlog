import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import type { FrameView } from '../../runtime/frame';
import { ScreenCard } from '../../runtime/ui/screenCard';
import { TUNED } from './tuning';
import { cameraView } from './world';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: typeof import('./graphics/trainLayer') | null = null;
let gpuGraphics: typeof import('./graphics/gpu/trainGpuScene') | null = null;

/**
 * 초원에 멈춰 선 기차를 고정 카메라로 내려다보는 씬 (docs/content/train.md). 지금은 배치만 한 상태다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6, docs/plans/webgpuPort.md): 기본은 순수 WebGPU 길(공용 툰 WGSL판), `?engine=three`면 three 길(공용 툰 TSL판).
 */
export const trainContent: ContentDefinition = {
  id: 'train',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/trainGpuScene');
    else threeGraphics ??= await import('./graphics/trainLayer');
  },
  create(ctx) {
    return new TrainContent(ctx);
  },
};

class TrainContent implements ContentInstance {
  private readonly canvas: HTMLCanvasElement;
  private readonly view: { update?(): void; sync?(): void };

  constructor(ctx: RuntimeContext) {
    this.canvas = ctx.canvas;
    // 조작이 없는 고정 구도라 시작 화면 없이 바로 보인다 (index.html의 "불러오는 중" 카드를 걷는다).
    new ScreenCard().hide();
    if (ctx.engine === 'gpu') {
      if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('train: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.TrainGpuScene(ctx.graphics.renderContext);
      ctx.own(() => scene.dispose());
      this.view = scene;
    } else {
      if (!threeGraphics) throw new Error('train: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      // 층은 실행 틀이 콘텐츠를 닫을 때 지운다
      const layer = new threeGraphics.TrainLayer();
      ctx.graphics.addLayer(layer);
      this.view = {};
    }
  }

  update(): void {}

  render(): FrameView {
    this.view.sync?.();
    const e = TUNED.environment;
    return {
      camera: cameraView(this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)),
      environment: {
        lightDirection: e.sunDirection,
        lightColor: [1, 1, 1],
        skyColor: e.sky,
        groundColor: e.sky,
        background: e.sky,
      },
    };
  }
}
