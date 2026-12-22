import { defineEditScene } from '../../lib/editable';
import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { normalize } from '../../lib/math/math';
import { ScreenPassList } from '../../lib/shading/post';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { Input } from '../../runtime/input';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import type { HandheldControl } from '../../lib/handheld/model';
import { createRansomCanvas } from '../../lib/ransomText';
import type { OvergrownLayer } from './graphics/overgrownLayer';
import type { OvergrownGpuScene } from './graphics/gpu/overgrownGpuScene';
import { createLcdCanvas, paintLcd } from './graphics/lcd';
import { OVERGROWN_PASS_OPTIONS, OVERGROWN_TUNING, TUNED } from './tuning';

const SCREEN_TEXT: PlayScreenText = {
  ready: ['이끼 낀 게임기', '풀밭에 묻힌 게임기를 돌려 보고, 버튼으로 화분을 키워 보세요.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 봅니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['끌기', '바퀴'], '돌려 보기, 다가가기'],
  [['클릭'], '게임기 버튼 누르기'],
  [['←', '↑', '↓', '→', 'X', 'Z'], '십자 버튼, A, B'],
  [['Esc'], '일시 정지'],
];

const KEYS: readonly (readonly [code: string, control: HandheldControl])[] = [
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
  ['KeyX', 'a'],
  ['KeyZ', 'b'],
  ['Enter', 'start'],
  ['ShiftRight', 'select'],
];
/** 눌렀다 뗀 버튼이 들어가 있는 시간 (초) */
const TAP_SECONDS = 0.14;

const NEAR = 1;
const FAR = 30;

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: { layer: typeof import('./graphics/overgrownLayer'); post: typeof import('../../lib/shading/post/node') } | null = null;
let gpuGraphics: { scene: typeof import('./graphics/gpu/overgrownGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/** 후처리 모듈 하나 (두 길이 같은 꼴) */
interface OvergrownPass {
  readonly name: string;
  dispose(): void;
}

/**
 * 돌·통나무·식물과 한 몸이 된 게임기의 작은 풀밭 섬 (docs/content/overgrown.md).
 * 두 길로 그린다 (WebGPU 포팅 단계 6): 기본은 순수 WebGPU 길(`OvergrownGpuScene`), `?engine=three`면 three 길(`OvergrownLayer`). 편집기 오브젝트 모드는 두 길 모두 연다 (단계 7).
 */
export const overgrownContent: ContentDefinition = {
  id: 'overgrown',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') {
      if (!gpuGraphics) {
        const [scene, post] = await Promise.all([import('./graphics/gpu/overgrownGpuScene'), import('../../lib/shading/post/gpu')]);
        gpuGraphics = { scene, post };
      }
    } else if (!threeGraphics) {
      const [layer, post] = await Promise.all([import('./graphics/overgrownLayer'), import('../../lib/shading/post/node')]);
      threeGraphics = { layer, post };
    }
  },
  create(ctx) {
    return new OvergrownContent(ctx);
  },
};

class OvergrownContent implements ContentInstance {
  private readonly pointer: PointerControls;
  private readonly camera = new OrbitCamera({
    target: [0, 0.71, 0], distance: 7.9, minDistance: 3, maxDistance: 11, yaw: -0.68, pitch: 0.46, minPitch: 0.06, maxPitch: 1.3,
  });
  private readonly passes: ScreenPassList<OvergrownPass>;
  /** 그리는 쪽 (three 길 층 또는 gpu 길 장면). 둘 다 같은 꼴로 누르기·나아가기를 받는다 */
  private readonly layer: OvergrownLayer | OvergrownGpuScene;
  private readonly gpuScene: OvergrownGpuScene | null = null;
  private readonly input: Input;
  private readonly held = new Set<HandheldControl>();
  private tapped: { control: HandheldControl; left: number } | null = null;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    ctx.graphics.setSkybox(null);
    this.input = ctx.input;
    if (ctx.engine === 'gpu') {
      if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('overgrown: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const lcd = createLcdCanvas();
      const pictures = { lcd, title: createRansomCanvas('Slop Blog', { letterSize: 72 }), paintLcd: (toy: Parameters<typeof paintLcd>[1]) => paintLcd(lcd, toy) };
      const scene = new gpuGraphics.scene.OvergrownGpuScene(ctx.graphics.renderContext, pictures);
      this.layer = this.gpuScene = scene;
      ctx.own({ dispose: () => scene.dispose() });
      // 편집기 오브젝트 모드 (개발 서버에서만, 포팅 단계 7). three 길은 `OvergrownLayer`가 스스로 연다
      if (import.meta.env.DEV) {
        const graphics = ctx.graphics;
        ctx.own(
          defineEditScene({
            content: 'overgrown',
            canvas: () => (graphics.canvas.isConnected ? graphics.canvas : null),
            viewProjection: () => graphics.viewProjection(),
            pick: (x, y, limit) => scene.pick(x, y, limit, graphics.viewProjection()),
            objects: () => scene.editables,
          }),
        );
      }
      this.passes = new ScreenPassList<OvergrownPass>(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false);
    } else {
      if (!threeGraphics) throw new Error('overgrown: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const layer = new threeGraphics.layer.OvergrownLayer(ctx.graphics);
      this.layer = layer;
      ctx.graphics.addLayer(layer);
      this.passes = new ScreenPassList<OvergrownPass>(threeGraphics.post.standaloneNodePassFactories(TUNED), false);
    }
    ctx.own(this.passes);
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of OVERGROWN_PASS_OPTIONS) OVERGROWN_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    ctx.graphics.setScreenPasses(chain() as never);
    ctx.own(OVERGROWN_TUNING.onChange(() => ctx.graphics.setScreenPasses(chain() as never), 'post', 'chain'));
    this.debug = { camera: this.camera, layer: this.layer };
  }

  beforeStep(): void {
    const { dragX, dragY, wheel, tap } = this.pointer.read();
    this.camera.drag(dragX, dragY);
    this.camera.zoom(wheel);
    const control = tap && this.layer.controlAt(tap.x, tap.y);
    if (control) {
      this.releaseTap();
      this.layer.hold(control, true);
      this.tapped = { control, left: TAP_SECONDS };
    }
    for (const [code, key] of KEYS) {
      const down = this.input.isDown(code);
      if (down === this.held.has(key)) continue;
      if (down) this.held.add(key);
      else this.held.delete(key);
      this.layer.hold(key, down);
    }
  }

  private releaseTap(): void {
    if (this.tapped) this.layer.hold(this.tapped.control, false);
    this.tapped = null;
  }

  update(seconds: number): void {
    this.camera.update(seconds);
    if (this.tapped && (this.tapped.left -= seconds) <= 0) this.releaseTap();
    this.layer.step(seconds, this.calm.matches);
  }

  render(): FrameView {
    const l = TUNED.light;
    const view: FrameView = {
      camera: this.camera.view(TUNED.camera.fovDegrees, NEAR, FAR),
      environment: {
        lightDirection: normalize(l.sunDirection),
        lightColor: l.sunColor,
        skyColor: l.sky,
        groundColor: l.ground,
        background: l.background,
      },
    };
    this.gpuScene?.sync(view);
    return view;
  }
}
