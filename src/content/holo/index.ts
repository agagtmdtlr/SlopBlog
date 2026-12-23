import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { CameraView, Environment, FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { ScreenPassList } from '../../lib/shading/post';
import { add, cross, normalize, scale, sub, type Vec3 } from '../../lib/math/math';
import type { ScreenPass } from '../../lib/render';
import { CrumpleCloth } from './objects/cloth';
import { Hand, type HandPress } from './objects/hand';
import { PressControls } from './press';
import type { HoloGpuScene } from './graphics/gpu/holoGpuScene';
import { HOLO_PASS_OPTIONS, HOLO_TUNING, TUNED } from './tuning';

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: {
  scene: typeof import('./graphics/gpu/holoGpuScene');
  post: typeof import('../../lib/shading/post/gpu');
} | null = null;

/** 후처리 모듈 하나 */
interface HoloPass extends ScreenPass {
  tick?(time: { clock: number; scene: number }): void;
}

const SCREEN_TEXT: PlayScreenText = {
  ready: ['홀로그래피 천', '바닥에 놓인 천을 구기고 다시 펴 보세요.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 합니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['왼쪽 끌기'], '구기기'],
  [['오른쪽 끌기'], '펴기'],
  [['두 번 누르기', 'Space'], '모두 펴기'],
  [['Esc'], '일시 정지'],
];
const FLATTEN_KEYS = ['Space', 'KeyR'];
/** 가까운 면과 먼 면 */
const NEAR = 0.05;
const FAR = 30;

/**
 * 홀로그래피 천 (docs/content/holo.md): 바닥에 깔린 무지개빛 호일 천의 일부를 가까이 보고, 마우스로 끌어 구기고 편다.
 * 2026-12-22 사용자 요청으로 구체 들판 안의 홀로그램 들판(`?content=holo`)을 떼어 내 이 씬으로 바꿨다 (주소는 그대로).
 * 천은 CPU 위치 기반 시뮬레이션(`objects/cloth.ts`), 손은 `objects/hand.ts`, 그리기는 순수 WebGPU 길(`graphics/gpu/`)이다.
 */
export const holoContent: ContentDefinition = {
  id: 'holo',
  async preload() {
    if (!gpuGraphics) {
      const [scene, post] = await Promise.all([import('./graphics/gpu/holoGpuScene'), import('../../lib/shading/post/gpu')]);
      gpuGraphics = { scene, post };
    }
  },
  create(ctx) {
    return new HoloContent(ctx);
  },
};

/** 튜닝 `environment` 페이지의 값으로 만든 빛. 둘레 빛은 재질이 스스로 정한다 */
export function holoEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: normalize(e.lightDirection),
    lightColor: e.lightColor,
    skyColor: [0, 0, 0],
    groundColor: [0, 0, 0],
    background: e.background,
  };
}

/** 장면 시각 `time`의 카메라: 튜닝 자리에서 아주 느리게 흔들린다 */
export function holoCamera(time: number): CameraView {
  const e = TUNED.environment;
  const [x, y, z] = e.cameraPosition;
  return {
    position: [x + Math.sin(time * 0.31) * e.sway, y + Math.cos(time * 0.23) * e.sway * 0.5, z],
    target: e.cameraTarget,
    up: [0, 1, 0],
    fovY: (e.fovDegrees * Math.PI) / 180,
    near: NEAR,
    far: FAR,
  };
}

/** 화면의 한 점(정규 장치 좌표)으로 카메라에서 나가는 단위 방향 */
export function screenRay(camera: CameraView, x: number, y: number, aspect: number): Vec3 {
  const forward = normalize(sub(camera.target, camera.position));
  const right = normalize(cross(forward, camera.up));
  const up = cross(right, forward);
  const half = Math.tan(camera.fovY / 2);
  return normalize(add(forward, add(scale(right, x * half * aspect), scale(up, y * half))));
}

class HoloContent implements ContentInstance {
  private readonly cloth = new CrumpleCloth();
  private readonly hand = new Hand();
  private readonly press: PressControls;
  private readonly input: Input;
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: HoloGpuScene;
  private readonly passes: ScreenPassList<HoloPass>;
  private aimed: HandPress | null = null;
  private flattenHeld = false;
  private time = 0;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.press = ctx.own(new PressControls(ctx));
    ctx.own(ctx.session.subscribe(() => this.press.clear()));
    this.input = ctx.input;
    this.canvas = ctx.canvas;
    const render = graphics.renderContext;
    if (!gpuGraphics || !render) throw new Error('holo: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    this.scene = new gpuGraphics.scene.HoloGpuScene(render, this.cloth);
    this.passes = ctx.own(new ScreenPassList<HoloPass>(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false));
    // 후처리 순서는 튜닝 `post.chain`이고, 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of HOLO_PASS_OPTIONS) HOLO_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    graphics.setScreenPasses(chain());
    ctx.own(HOLO_TUNING.onChange(() => graphics.setScreenPasses(chain()), 'post', 'chain'));
    this.debug = { cloth: this.cloth, hand: this.hand };
  }

  beforeStep(): void {
    const flatten = this.input.isDown(...FLATTEN_KEYS);
    if (this.press.takeDouble() || (flatten && !this.flattenHeld)) this.hand.flattenAll();
    this.flattenHeld = flatten;
    // 누르는 동안 손은 천 위 가리키는 자리 (천 밖이면 바닥)
    const press = this.press.press;
    this.aimed = null;
    if (!press) return;
    const camera = holoCamera(this.time);
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const direction = screenRay(camera, press.at.x, press.at.y, aspect);
    const hit = this.cloth.raycast(camera.position, direction);
    let point = hit?.point ?? null;
    if (!point && direction[1] < -1e-4) {
      const t = (this.cloth.thickness - camera.position[1]) / direction[1];
      point = add(camera.position, scale(direction, t));
    }
    if (point) this.aimed = { mode: press.button === 2 ? 'spread' : 'crumple', x: point[0], z: point[2] };
  }

  fixedStep(dt: number): void {
    this.hand.step(this.cloth, dt, this.aimed);
    this.time += dt;
  }

  update(): void {
    // 필름 룩의 그레인은 일시 정지해도 움직이게 실제 시계를 쓴다.
    this.passes.tick({ clock: (performance.now() / 1000) % 1000, scene: this.time });
  }

  render(): FrameView {
    this.scene.sync(this.time);
    return { camera: holoCamera(this.time), environment: holoEnvironment() };
  }
}
