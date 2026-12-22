import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { CAMERA, FRAME, at } from './objects/view';
import { TUNED } from './tuning';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: typeof import('./graphics/blockoutLayer') | null = null;
let gpuGraphics: typeof import('./graphics/gpu/blockoutGpuScene') | null = null;

/**
 * 거인의 손이 물을 받쳐 든 산비탈: 원화 구도를 큐브와 지형으로 잡아 보는 씬 (docs/content/giantHand.md).
 * 카메라는 고정이고, 원화 비율(736:1308) 밖의 양옆은 어둡게 가린다 (F로 걷는다).
 * 두 길로 그린다 (WebGPU 포팅 단계 6, docs/plans/webgpuPort.md): 기본은 순수 WebGPU 길(공용 툰 WGSL판), `?engine=three`면 three 길(공용 툰 TSL판).
 */
export const giantHandContent: ContentDefinition = {
  id: 'giant-hand',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/blockoutGpuScene');
    else threeGraphics ??= await import('./graphics/blockoutLayer');
  },
  create(ctx) {
    return new GiantHandContent(ctx);
  },
};

/** 원화 비율의 바깥 양옆을 덮는 가림막. 끊는 함수를 돌려준다. */
function frameMask(): () => void {
  const side = `max(0px, calc((100vw - 100vh * ${FRAME.width} / ${FRAME.height}) / 2))`;
  const shades = ['left', 'right'].map((edge) => {
    const shade = document.createElement('div');
    shade.style.cssText = `position:fixed;top:0;bottom:0;${edge}:0;width:${side};background:rgba(0,0,0,0.82);pointer-events:none`;
    document.body.append(shade);
    return shade;
  });
  const onKey = (event: KeyboardEvent) => {
    if (event.code === 'KeyF' && !event.repeat) for (const shade of shades) shade.hidden = !shade.hidden;
  };
  window.addEventListener('keydown', onKey);
  return () => {
    window.removeEventListener('keydown', onKey);
    for (const shade of shades) shade.remove();
  };
}

class GiantHandContent implements ContentInstance {
  private readonly view: { sync?(): void } = {};

  constructor(ctx: RuntimeContext) {
    // Esc로 멈추면 "메인으로"가 있는 카드가 뜬다. 처음에는 구도를 바로 보이게 시작한다.
    ctx.own(new PlayScreen(ctx.session));
    ctx.own(frameMask());
    if (ctx.engine === 'gpu') {
      if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('giant-hand: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      this.view = new gpuGraphics.BlockoutGpuScene(ctx.graphics.renderContext);
    } else {
      if (!threeGraphics) throw new Error('giant-hand: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      ctx.graphics.addLayer(new threeGraphics.BlockoutLayer());
    }
    ctx.session.play();
  }

  update(): void {}

  render(): FrameView {
    this.view.sync?.();
    return giantHandView();
  }
}

/** 고정 카메라와 빛 (두 길이 같다) */
export function giantHandView(): FrameView {
  return {
    camera: {
      position: CAMERA.position,
      target: at(FRAME.width / 2, FRAME.height / 2, 10),
      up: [0, 1, 0],
      fovY: (CAMERA.fovDegrees * Math.PI) / 180,
      near: 0.1,
      far: 200,
    },
    environment: {
      lightDirection: TUNED.blockout.lightDirection,
      lightColor: [1, 1, 1],
      skyColor: TUNED.blockout.sky,
      groundColor: TUNED.blockout.grass,
      background: TUNED.blockout.sky,
    },
  };
}
