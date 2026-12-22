import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { assetUrl } from '../../lib/assets/assetUrl';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { normalize, sub, type Vec3 } from '../../lib/math/math';
import { hitBody, SausageActor, seatOrigin, type ActionName, type Vowel } from './actor';
import type { SausageLayer } from './graphics/sausageLayer';
import type { SausageGpuScene } from './graphics/gpu/sausageGpuScene';
import { TUNED } from './tuning';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: typeof import('./graphics/sausageLayer') | null = null;
let gpuGraphics: typeof import('./graphics/gpu/sausageGpuScene') | null = null;

/** 리소스 바이트 (gpu 길이 직접 받는다) */
const fetchAsset = (id: 'sausage/model' | 'sausage/chair') => () =>
  fetch(assetUrl(id)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${id}: ${r.status}`))));

const SCREEN_TEXT: PlayScreenText = {
  ready: ['소시지', '돌려 보고, 눌러 보고, 춤추게 해 보세요.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 봅니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['끌기', '바퀴'], '돌려 보기, 다가가기'],
  [['누르기'], '말랑하게 찌르기'],
  [['1', '2', '3', '4', '5'], '인사, 춤, 점프, 깜짝, 부끄'],
  [['A', 'I', 'U', 'E', 'O'], '누르는 동안 입 모양'],
  [['Esc'], '일시 정지'],
];

const ACTION_KEYS: readonly (readonly [codes: readonly string[], action: ActionName])[] = [
  [['Digit1', 'Numpad1'], 'wave'],
  [['Digit2', 'Numpad2'], 'dance'],
  [['Digit3', 'Numpad3', 'Space'], 'jump'],
  [['Digit4', 'Numpad4'], 'surprise'],
  [['Digit5', 'Numpad5'], 'shy'],
];
const VOWELS: readonly Vowel[] = ['A', 'I', 'U', 'E', 'O'];

/** 가까운 면과 먼 면 (미터) */
const NEAR = 0.05;
const FAR = 40;

/**
 * 접시 위 게이밍 의자에 앉은 소시지 캐릭터를 돌려 보고 누르고 몸짓을 시키는 공간 (docs/content/sausage.md).
 * 모델은 Blender 원본을 굳힌 리소스 `sausage/model`과 의자 `sausage/chair`다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6): 기본은 순수 WebGPU 길(`SausageGpuScene`, 편집기 없음), `?engine=three`면 three 길(`SausageLayer`).
 */
export const sausageContent: ContentDefinition = {
  id: 'sausage',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/sausageGpuScene');
    else threeGraphics ??= await import('./graphics/sausageLayer');
  },
  create(ctx) {
    return new SausageContent(ctx);
  },
};

class SausageContent implements ContentInstance {
  private readonly pointer: PointerControls;
  private readonly input: Input;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera = new OrbitCamera({
    target: [0, 0.98, 0.05], distance: 5.4, minDistance: 1.6, maxDistance: 8, yaw: -0.25, pitch: 0.16, minPitch: 0.03,
  });
  private readonly actor = new SausageActor();
  private readonly layer: SausageLayer | SausageGpuScene;
  private readonly gpuScene: SausageGpuScene | null = null;
  private readonly drawCanvas: { readonly height: number };
  private readonly held = new Set<ActionName>();
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    this.input = ctx.input;
    this.canvas = ctx.canvas;
    ctx.graphics.setSkybox(null);
    this.drawCanvas = ctx.graphics.canvas;
    if (ctx.engine === 'gpu') {
      const render = ctx.graphics.renderContext;
      if (!gpuGraphics || !render) throw new Error('sausage: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.SausageGpuScene(render, { model: fetchAsset('sausage/model'), chair: fetchAsset('sausage/chair') }, ctx.onError);
      this.layer = this.gpuScene = scene;
      ctx.own({ dispose: () => scene.dispose() });
    } else {
      if (!threeGraphics) throw new Error('sausage: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const layer = new threeGraphics.SausageLayer(ctx.graphics.canvas, ctx.onError);
      this.layer = layer;
      ctx.graphics.addLayer(layer);
    }
    this.debug = { camera: this.camera, actor: this.actor, layer: this.layer };
  }

  beforeStep(): void {
    const { dragX, dragY, wheel, tap } = this.pointer.read();
    this.camera.drag(dragX, dragY);
    this.camera.zoom(wheel);
    if (tap) {
      const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
      const ray = this.camera.ray(tap.x, tap.y, TUNED.environment.fovDegrees, aspect);
      const height = hitBody(sub(this.camera.position, seatOrigin(this.actor.yaw)), ray, this.actor.lift);
      if (height !== null) this.actor.poke(height, ray);
    }
    for (const [codes, action] of ACTION_KEYS) {
      const down = this.input.isDown(...codes);
      if (down && !this.held.has(action)) this.actor.play(action);
      if (down) this.held.add(action);
      else this.held.delete(action);
    }
    this.actor.sing(VOWELS.find((v) => this.input.isDown(`Key${v}`)) ?? null);
  }

  fixedStep(dt: number): void {
    this.actor.step(dt);
  }

  update(seconds: number): void {
    this.camera.update(seconds);
  }

  render(): FrameView {
    const e = TUNED.environment;
    this.layer.sync(this.actor);
    const view: FrameView = {
      camera: this.camera.view(e.fovDegrees, NEAR, FAR),
      environment: {
        lightDirection: this.light(),
        lightColor: [1, 1, 1],
        skyColor: e.background,
        groundColor: e.background,
        background: e.background,
      },
    };
    this.gpuScene?.update(view, this.drawCanvas.height);
    return view;
  }

  /** 빛은 카메라와 함께 돈다: 시트처럼 어느 쪽에서 봐도 오른쪽 아래에 그늘이 진다 */
  private light(): Vec3 {
    const [x, y, z] = TUNED.environment.lightDirection;
    const c = Math.cos(this.camera.yaw);
    const s = Math.sin(this.camera.yaw);
    return normalize([x * c + z * s, y, z * c - x * s]);
  }
}
