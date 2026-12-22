import type { Environment } from '../../../runtime/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../../runtime/content';
import { WalkFlyControls } from '../../../runtime/controls/walkFlyControls';
import { PlayScreen } from '../../../runtime/ui/playScreen';
import { ScreenPassList } from '../../../lib/shading/post';
import { FlyCamera } from '../../../lib/camera/flyCamera';
import type { SpheresGpuScene } from '../graphics/gpu/spheresGpuScene';
import { fieldSpec, splitField } from '../field';
import { buildSphereField } from '../objects/sphereField';
import { HOLO_PASS_OPTIONS, HOLO_TUNING, TUNED } from './tuning';
import { TUNED as FIELD_TUNED } from '../tuning';

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: {
  scene: typeof import('../graphics/gpu/spheresGpuScene');
  holo: typeof import('./graphics/gpu/holoTypes');
  post: typeof import('../../../lib/shading/post/gpu');
} | null = null;

/** 후처리 모듈 하나 */
interface HoloPass {
  readonly name: string;
  tick?(time: { clock: number; scene: number }): void;
  dispose(): void;
}

/**
 * 홀로그램 들판 (docs/content/spheres.md "홀로그램 들판"): 구체 들판의 배치(수십만 개 구·도형, 컬링)를 그대로 쓰고,
 * 모든 개체를 녹은 호일 같은 무지개빛 크롬으로 바꾼 씬. 검은 우주에 떠 있고, 반짝이는 점마다 렌즈 플레어(스크린 패스)가 붙는다.
 * 순수 WebGPU 길로 그린다: 구체 들판의 gpu 장면(`SpheresGpuScene`)에 홀로그램 음영 갈래(`graphics/gpu/holoTypes.ts`)를 끼운다 (WebGPU 포팅 단계 8b2).
 */
export const holoContent: ContentDefinition = {
  id: 'holo',
  engines: ['gpu'],
  async preload() {
    if (!gpuGraphics) {
      const [scene, holo, post] = await Promise.all([import('../graphics/gpu/spheresGpuScene'), import('./graphics/gpu/holoTypes'), import('../../../lib/shading/post/gpu')]);
      gpuGraphics = { scene, holo, post };
    }
  },
  create(ctx) {
    return new HoloContent(ctx);
  },
};

/** 튜닝 `environment` 페이지의 값으로 만든 빛·안개. 앰비언트는 재질이 쓰지 않는다 (반사가 대신한다). */
export function holoEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.lightDirection,
    lightColor: e.lightColor,
    skyColor: [0, 0, 0],
    groundColor: [0, 0, 0],
    background: e.background,
    fog: { near: e.fogNear, far: e.fogFar },
  };
}

class HoloContent implements ContentInstance {
  private readonly controls: WalkFlyControls;
  private readonly camera = new FlyCamera([0, 0, FIELD_TUNED.field.halfSize + 40]);
  private readonly scene: SpheresGpuScene;
  private readonly passes: ScreenPassList<HoloPass>;
  private time = 0;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    ctx.own(new PlayScreen(ctx.session));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    graphics.setSkybox(null);
    const render = graphics.renderContext;
    if (!gpuGraphics || !render) throw new Error('holo: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    const { HOLO_TYPES, applyHoloLook } = gpuGraphics.holo;
    this.scene = new gpuGraphics.scene.SpheresGpuScene(render, graphics.canvas, splitField(buildSphereField(fieldSpec())), { ...HOLO_TYPES, apply: applyHoloLook });
    this.passes = ctx.own(new ScreenPassList<HoloPass>(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false));
    // 렌즈 플레어는 스크린 패스다. 순서는 튜닝 `post.chain`이고, 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of HOLO_PASS_OPTIONS) HOLO_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    graphics.setScreenPasses(chain() as never);
    ctx.own(HOLO_TUNING.onChange(() => graphics.setScreenPasses(chain() as never), 'post', 'chain'));
    this.debug = { camera: this.camera, spheres: this.scene.spheres, shapes: this.scene.shapes };
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
    this.time += dt;
  }

  update(): void {
    // 필름 룩의 그레인은 일시 정지해도 움직이게 실제 시계를 쓴다.
    this.passes.tick({ clock: (performance.now() / 1000) % 1000, scene: this.time });
  }

  render(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    this.scene.sync(view, this.time);
    return {
      camera: view,
      environment: holoEnvironment(),
    };
  }
}
