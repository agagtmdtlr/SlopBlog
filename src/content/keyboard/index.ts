import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { normalize, type Vec3 } from '../../lib/math/math';
import { ballColor, BallField } from './balls';
import { BASE_STEM, KEY_CODES, KEY_COUNT, keyAtRay, keyboardWidth, keyLayout, LOWEST_NOTE, STEP, type KeyInfo } from './keys';
import { KeyPointers } from './keyPointers';
import { PianoState } from './piano';
import { PianoSynth } from './synth';
import { TUNED } from './tuning';
import type { KeyboardGpuScene } from './graphics/gpu/keyboardGpuScene';

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: typeof import('./graphics/gpu/keyboardGpuScene') | null = null;

const SCREEN_TEXT: PlayScreenText = {
  ready: ['버섯 초원', '버섯을 누르면 공이 날아와 소리를 냅니다.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 칩니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 합니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['누르기', '끌기'], '버섯 치기, 미끄러지기'],
  [['Z', 'X', 'C', 'V', 'B', 'N', 'M'], '낮은 옥타브 (S D G H J 검은 건반)'],
  [['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I'], '높은 옥타브 (2 3 5 6 7 검은 건반)'],
  [['Esc'], '일시 정지'],
];

/** 카메라가 보는 곳: 버섯 줄 가운데 높이 */
const TARGET: Vec3 = [0, BASE_STEM + 7 * STEP, 0];
/** 공이 출발하는 곳: 건반 줄 끝에서 화면 밖으로 이만큼, 맞을 자리보다 이만큼 위·앞 */
const LAUNCH = { out: 7, up: 2.5, forward: 2.5 } as const;
/** 화면 가장자리와 건반 줄 사이 여유 (흰 건반 폭 단위) */
const FIT_MARGIN = 1.4;
const NEAR = 0.5;
const FAR = 120;

/**
 * 초원에 선 버섯 25개가 두 옥타브 건반인 콘텐츠 (docs/content/keyboard.md, 계단·공·버섯 초원은 2026-12-23 사용자 요청).
 * 마우스·손가락(여러 개)·컴퓨터 키로 버섯을 누르면 화면 옆에서 공이 날아와, 그 버섯에 맞는 순간 버섯이 눌렸다 펴지고 Web Audio 전자 피아노 소리가 난다.
 * 숲속처럼 불규칙하게 서 있지만 왼쪽에서 오른쪽 차례와 앞줄(흰 건반)·뒷줄(검은 건반)은 건반 그대로다.
 * 카메라는 버섯 줄을 비스듬히 내려다보며, 화면 비율에 맞춰 줄 전체가 들어오게 거리를 정한다.
 */
export const keyboardContent: ContentDefinition = {
  id: 'keyboard',
  async preload() {
    gpuGraphics ??= await import('./graphics/gpu/keyboardGpuScene');
  },
  create(ctx) {
    return new KeyboardContent(ctx);
  },
};

/** 건반을 내려다보는 카메라 (시작 거리는 `fitKeyboardCamera`가 정한다) */
export const keyboardCamera = (): OrbitCamera =>
  new OrbitCamera({ target: TARGET, distance: 20, minDistance: 5, maxDistance: 80, pitch: 0.9, minPitch: 0.2, maxPitch: 1.5 });

/** 화면 비율이 바뀌어도 건반 줄 전체가 가로로 들어오게 거리를 정한다 (세로 화면이면 멀어진다) */
export function fitKeyboardCamera(camera: OrbitCamera, keys: readonly KeyInfo[], aspect: number): void {
  const e = TUNED.environment;
  const half = Math.tan((e.fovDegrees * Math.PI) / 360);
  const halfWidth = keyboardWidth(keys) / 2 + FIT_MARGIN;
  const tallest = Math.max(...keys.map((k) => k.hit[1]));
  const halfDepth = tallest / 2 + FIT_MARGIN * 2;
  camera.pitch = (e.pitchDegrees * Math.PI) / 180;
  camera.distance = Math.max(halfWidth / (half * aspect), halfDepth / half) * 1.08;
}

/** 이번 프레임의 카메라와 빛 */
export function keyboardView(camera: OrbitCamera): FrameView {
  const e = TUNED.environment;
  return {
    camera: camera.view(e.fovDegrees, NEAR, FAR),
    environment: {
      lightDirection: normalize(e.lightDirection),
      lightColor: [1, 1, 1],
      skyColor: e.background,
      groundColor: TUNED.look.ground,
      background: e.background,
    },
  };
}

class KeyboardContent implements ContentInstance {
  private readonly keys = keyLayout();
  private readonly piano = new PianoState(KEY_COUNT);
  private readonly field = new BallField();
  private readonly synth = new PianoSynth(() => TUNED.sound);
  private readonly pointers: KeyPointers;
  private readonly input: Input;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera = keyboardCamera();
  private readonly scene: KeyboardGpuScene;
  private readonly codes = Object.keys(KEY_CODES);
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.input = ctx.input;
    this.canvas = ctx.canvas;
    this.pointers = ctx.own(new KeyPointers(ctx, () => this.synth.unlock()));
    ctx.own(() => this.synth.dispose());
    // 멈추면 누른 건반을 모두 뗀다. 시작 단추를 누르는 순간도 소리를 열 수 있는 때다.
    ctx.own(
      ctx.session.subscribe((phase) => {
        if (phase === 'playing') this.synth.unlock();
        else this.releaseAll();
      }),
    );
    const render = ctx.graphics.renderContext;
    if (!gpuGraphics || !render) throw new Error('keyboard: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    this.scene = new gpuGraphics.KeyboardGpuScene(render, this.keys);
    this.debug = {
      camera: this.camera,
      piano: this.piano,
      balls: this.field,
      synth: this.synth,
      keys: this.keys,
      lowestNote: LOWEST_NOTE,
      /** 화면 자리(정규 장치 좌표)가 가리키는 건반 (시험용) */
      keyAt: (x: number, y: number) => this.keyAt(x, y),
    };
  }

  beforeStep(): void {
    // 포인터: 누르고 있는 자리마다 그 밑 건반
    const live = new Set<string>();
    for (const [id, at] of this.pointers.pointers) {
      const hand = `pointer:${id}`;
      live.add(hand);
      this.piano.set(hand, this.keyAt(at.x, at.y));
    }
    this.piano.releaseExcept('pointer:', live);
    // 컴퓨터 키
    for (const code of this.codes) this.piano.set(`key:${code}`, this.input.isDown(code) ? KEY_CODES[code] : null);
    this.playChanges();
  }

  fixedStep(dt: number): void {
    for (const key of this.field.step(dt)) {
      this.piano.strike(key);
      this.synth.noteOn(this.keys[key].note);
    }
    this.piano.step(dt);
  }

  update(): void {
    fitKeyboardCamera(this.camera, this.keys, this.aspect);
  }

  render(): FrameView {
    this.scene.sync(this.piano, this.field);
    return keyboardView(this.camera);
  }

  private keyAt(x: number, y: number): number | null {
    const ray = this.camera.ray(x, y, TUNED.environment.fovDegrees, this.aspect);
    return keyAtRay(this.keys, this.camera.position, ray);
  }

  private get aspect(): number {
    return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
  }

  /** 새로 누른 버섯마다 공을 던진다. 낮은 쪽 반은 왼쪽 화면 밖에서, 높은 쪽 반은 오른쪽에서 날아온다 */
  private playChanges(): void {
    for (const { key, down } of this.piano.takeChanges()) if (down) this.launch(key);
  }

  private launch(index: number): void {
    const key = this.keys[index];
    const [x, y, z] = key.hit;
    const side = index < KEY_COUNT / 2 ? -1 : 1;
    const edge = keyboardWidth(this.keys) / 2 + LAUNCH.out;
    const ball = TUNED.ball;
    this.field.launch(index, [side * edge, y + LAUNCH.up, z + LAUNCH.forward], [x, y + ball.radius, z], ballColor(index, KEY_COUNT, ball.color, ball.rainbow));
  }

  private releaseAll(): void {
    this.pointers.clear();
    this.piano.releaseAll();
    this.piano.takeChanges();
    this.synth.allOff();
  }
}
