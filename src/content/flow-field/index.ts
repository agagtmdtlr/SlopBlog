import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen, WALK_SCREEN_TEXT, type PlayScreenText } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { debugControls } from '../../lib/profiler';
import type { ScreenPass } from '../../lib/render';
import { ScreenPassList } from '../../lib/shading/post';
import { FieldSequence } from './fields';
import { LifecycleOverlay } from './lifecycleOverlay';
import type { FlowFieldGpuScene } from './graphics/gpu/flowFieldGpuScene';
import { FLOW_FIELD_TUNING, FLOW_PASS_OPTIONS, TUNED } from './tuning';

const SCREEN_TEXT: PlayScreenText = {
  ...WALK_SCREEN_TEXT,
  ready: ['흐름 속으로', 'Space로 흐름의 모양을 바꾸고, F로 벡터 필드를 화살표로, G로 파티클 버퍼의 생명주기를 봅니다.', '시작하기'],
};

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: { scene: typeof import('./graphics/gpu/flowFieldGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/**
 * 3D 벡터 필드를 타고 흐르는 빛 파티클 (docs/content/flowField.md). 필드(`lib/vectorField`)를 GPU에 올리고
 * 컴퓨트 패스(`lib/particles`)가 파티클마다 제자리의 벡터를 읽어 옮긴다. 회오리·고리·난류·끌개로 필드가 차례로 바뀐다.
 */
export const flowFieldContent: ContentDefinition = {
  id: 'flow-field',
  async preload() {
    if (!gpuGraphics) {
      const [scene, post] = await Promise.all([import('./graphics/gpu/flowFieldGpuScene'), import('../../lib/shading/post/gpu')]);
      gpuGraphics = { scene, post };
    }
  },
  create(ctx) {
    return new FlowFieldContent(ctx);
  },
};

/** 시작 자리: 필드 상자 바깥에서 가운데를 조금 내려다본다 */
export const startCamera = (): FlyCamera => {
  const camera = new FlyCamera([0, 4, 31], { speed: 12 });
  camera.pitch = -0.13;
  return camera;
};

/** 이번 프레임의 카메라와 배경 */
export function flowFieldView(camera: FlyCamera, alpha: number): FrameView {
  const e = TUNED.environment;
  return {
    camera: camera.view(alpha, e.fovDegrees, 200),
    environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: e.background },
  };
}

class FlowFieldContent implements ContentInstance {
  private readonly controls: WalkFlyControls;
  private readonly camera = startCamera();
  private readonly fields = new FieldSequence();
  private readonly scene: FlowFieldGpuScene;
  private readonly lifecycle: LifecycleOverlay;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(private readonly ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('flow-field: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    const scene = new gpuGraphics.scene.FlowFieldGpuScene(ctx.graphics.renderContext, this.fields.current);
    this.scene = scene;
    const lifecycle = ctx.own(new LifecycleOverlay(scene.particles));
    this.lifecycle = lifecycle;
    ctx.own(debugControls.toggle('particle lifecycle', () => lifecycle.on, (on) => (lifecycle.on = on)));
    ctx.own(debugControls.toggle('field arrows', () => scene.arrowsVisible, (on) => (scene.arrowsVisible = on)));

    const passes = ctx.own(new ScreenPassList<ScreenPass>(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false));
    const applyChain = () => {
      const names = TUNED.post.chain;
      for (const name of FLOW_PASS_OPTIONS) FLOW_FIELD_TUNING.setActive(name, names.includes(name));
      ctx.graphics.setScreenPasses(passes.update(names));
    };
    applyChain();
    ctx.own(FLOW_FIELD_TUNING.onChange(applyChain, 'post', 'chain'));

    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || !ctx.session.playing) return;
      if (event.code === 'Space') this.fields.next();
      if (event.code === 'KeyF') scene.arrowsVisible = !scene.arrowsVisible;
      if (event.code === 'KeyG') lifecycle.on = !lifecycle.on;
    };
    window.addEventListener('keydown', onKey);
    ctx.own(() => window.removeEventListener('keydown', onKey));
    this.debug = { camera: this.camera, fields: this.fields, scene };
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
  }

  /** 흐름은 프레임 시간으로 간다. 시작 화면 뒤에서도 흐르고, 일시 정지하면 멈춘다 */
  update(seconds: number): void {
    if (this.ctx.session.phase === 'paused') return;
    this.fields.step(seconds, TUNED.flow.blendSeconds, TUNED.flow.holdSeconds);
    this.scene.advance(seconds);
    this.lifecycle.update(seconds);
  }

  render(alpha: number): FrameView {
    this.scene.sync();
    return flowFieldView(this.camera, alpha);
  }
}
