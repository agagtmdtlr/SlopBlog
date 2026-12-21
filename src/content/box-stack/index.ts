import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import type { FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { add, scale } from '../../lib/math/math';
import { TUNED } from './tuning';
import { BoxStackWorld } from './world';

/** 물리 걸음 간격. 120Hz 기본보다 가볍게 60Hz로 돌린다 (docs/lib/rapier.md "쓰는 법") */
const PHYSICS_STEP_SECONDS = 1 / 60;
/** 공을 카메라 앞 이만큼에서 내보낸다 */
const THROW_AHEAD = 1;

const SCREEN_TEXT: PlayScreenText = {
  ready: ['쌓인 상자', 'Space로 공을 던지고, R로 다시 쌓습니다.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 플레이합니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: typeof import('./graphics/boxStackLayer') | null = null;
let gpuGraphics: typeof import('./graphics/gpu/boxStackGpuView') | null = null;

/**
 * 쌓인 상자를 공으로 무너뜨리는 씬 (docs/content/boxStack.md). 물리 엔진 Rapier(`lib/rapier`)의 첫 시험 콘텐츠다.
 * 나는 카메라로 둘러보며 Space로 바라보는 쪽에 공을 던지고, R로 처음 모양으로 다시 쌓는다.
 * WebGPU 포팅 단계 0의 시험 씬이라 두 길로 그린다 (docs/plans/webgpuPort.md): 기본은 three 길(공용 툰 TSL판),
 * `?engine=gpu`면 순수 WebGPU 길(`graphics/gpu/`, 같은 툰 식의 WGSL판).
 */
export const boxStackContent: ContentDefinition = {
  id: 'box-stack',
  engines: ['three', 'gpu'],
  async preload(engine: Engine) {
    if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/boxStackGpuView');
    else threeGraphics ??= await import('./graphics/boxStackLayer');
  },
  create(ctx) {
    const play = new BoxStackPlay(ctx);
    if (ctx.engine === 'gpu') {
      if (!gpuGraphics || !ctx.graphics.gpu) throw new Error('box-stack: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      return new GpuBoxStack(play, new gpuGraphics.BoxStackGpuView(ctx.graphics.gpu, ctx.onError));
    }
    if (!threeGraphics) throw new Error('box-stack: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
    const layer = new threeGraphics.BoxStackLayer(play.world);
    ctx.graphics.setSkybox(null);
    ctx.graphics.addLayer(layer);
    play.onNewWorld = (world) => layer.setWorld(world);
    return new ThreeBoxStack(play, layer);
  },
};

/** 누른 순간만 `true`인 키 (누르고 있어도 한 번) */
class KeyPress {
  private wasDown = false;

  constructor(
    private readonly input: Input,
    private readonly codes: string[],
  ) {}

  pressed(): boolean {
    const down = this.input.isDown(...this.codes);
    const pressed = down && !this.wasDown;
    this.wasDown = down;
    return pressed;
  }
}

/** 두 길이 함께 쓰는 놀이: 카메라, 공 던지기, 다시 쌓기, 물리 걸음. 그리기는 모른다 */
class BoxStackPlay {
  private readonly controls: WalkFlyControls;
  readonly camera = new FlyCamera([0, 5, 22]);
  world: BoxStackWorld;
  private readonly throwKey: KeyPress;
  private readonly resetKey: KeyPress;
  private wantThrow = false;
  private wantReset = false;
  /** 다시 쌓아 세계를 새로 만들었을 때 (three 길의 층이 인스턴스 메시를 바꾼다) */
  onNewWorld: ((world: BoxStackWorld) => void) | null = null;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    ctx.clock.setFixedStep(PHYSICS_STEP_SECONDS);
    this.throwKey = new KeyPress(ctx.input, ['Space']);
    this.resetKey = new KeyPress(ctx.input, ['KeyR']);
    // 피라미드 쪽을 조금 내려다보며 시작한다.
    this.camera.pitch = -0.12;
    this.world = new BoxStackWorld(TUNED.stack);
    ctx.own(() => this.world.dispose());
    this.debug = { camera: this.camera, world: () => this.world, engine: ctx.engine };
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
    if (this.throwKey.pressed()) this.wantThrow = true;
    if (this.resetKey.pressed()) this.wantReset = true;
  }

  fixedStep(dt: number): void {
    if (this.wantReset) {
      this.wantReset = false;
      this.world.dispose();
      this.world = new BoxStackWorld(TUNED.stack);
      this.onNewWorld?.(this.world);
    }
    this.camera.fixedStep(dt);
    if (this.wantThrow) {
      this.wantThrow = false;
      const look = this.camera.look;
      this.world.throwBall(add(this.camera.position, scale(look, THROW_AHEAD)), look);
    }
    this.world.step(dt);
  }

  /** 이번 프레임의 카메라와 빛 */
  view(alpha: number): FrameView {
    const e = TUNED.environment;
    return {
      camera: this.camera.view(alpha, e.fovDegrees, 400),
      environment: {
        lightDirection: e.sunDirection,
        lightColor: [1, 1, 1],
        skyColor: e.sky,
        groundColor: TUNED.look.ground,
        background: e.sky,
      },
    };
  }
}

/** three 길: 실행 틀이 등록된 층(`BoxStackLayer`)을 그린다 */
class ThreeBoxStack implements ContentInstance {
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(
    private readonly play: BoxStackPlay,
    private readonly layer: { sync(world: BoxStackWorld, alpha: number): void },
  ) {
    this.debug = play.debug;
  }

  beforeStep(): void {
    this.play.beforeStep();
  }

  fixedStep(dt: number): void {
    this.play.fixedStep(dt);
  }

  update(): void {}

  render(alpha: number): FrameView {
    this.layer.sync(this.play.world, alpha);
    return this.play.view(alpha);
  }
}

/** gpu 길: 콘텐츠가 제 장면을 직접 그린다 (`draw`) */
class GpuBoxStack implements ContentInstance {
  readonly debug: Readonly<Record<string, unknown>>;
  private alpha = 1;

  constructor(
    private readonly play: BoxStackPlay,
    private readonly view: { draw(world: BoxStackWorld, alpha: number, view: FrameView): void; dispose(): void },
  ) {
    this.debug = play.debug;
  }

  beforeStep(): void {
    this.play.beforeStep();
  }

  fixedStep(dt: number): void {
    this.play.fixedStep(dt);
  }

  update(_seconds: number, alpha: number): void {
    this.alpha = alpha;
  }

  draw(): void {
    this.view.draw(this.play.world, this.alpha, this.play.view(this.alpha));
  }

  dispose(): void {
    this.view.dispose();
  }
}
