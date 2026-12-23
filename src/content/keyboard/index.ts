import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import type { Input } from '../../runtime/input';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { mat4LookAt, mat4Multiply, mat4Perspective, mat4TransformPoint, normalize, type Vec3 } from '../../lib/math/math';
import { ballColor, BallField } from './balls';
import { arrangementFor, KEY_CODES, KEY_COUNT, keyAtRay, keyLayout, LOWEST_NOTE, type Arrangement, type KeyInfo } from './keys';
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
  [['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';'], '왼쪽 버섯부터 차례로 (숫자 1~0도)'],
  [['Esc'], '일시 정지'],
];

/** 공이 출발하는 곳: 건반 줄 끝에서 화면 밖으로 이만큼, 맞을 자리보다 이만큼 위·앞 */
const LAUNCH = { out: 8, up: 2.5, forward: 2 } as const;
const NEAR = 0.5;
const FAR = 120;

/**
 * 숲속 땅에 선 버섯 10개가 건반인 콘텐츠 (docs/content/keyboard.md, 공·버섯 숲·단순한 그림체는 2026-12-23 사용자 요청).
 * 마우스·손가락(여러 개)·컴퓨터 키로 버섯을 누르면 화면 옆에서 공이 날아와, 그 버섯에 맞는 순간 버섯이 눌렸다 펴지고 Web Audio 전자 피아노 소리가 난다.
 * 숲속처럼 불규칙하게 서 있지만 왼쪽(낮은 음)에서 오른쪽(높은 음) 차례는 건반 그대로다.
 * 카메라는 버섯을 비스듬히 위에서 내려다보며, 화면 비율에 맞춰 버섯이 모두 한 화면에 들어오게 거리를 정한다.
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
  new OrbitCamera({ target: [0, 0.5, 0], distance: 20, minDistance: 5, maxDistance: 80, pitch: 0.9, minPitch: 0.2, maxPitch: 1.5 });

/**
 * 화면 비율이 바뀌어도 버섯이 모두 한 화면에 크게 들어오게 카메라를 맞춘다: 버섯들의 가운데를 보고,
 * 밑동·갓 끝이 모두 화면 안 `fill` 비율 안쪽에 드는 가장 가까운 거리를 찾는다 (반 나누기).
 */
export function fitKeyboardCamera(camera: OrbitCamera, keys: readonly KeyInfo[], aspect: number): void {
  const e = TUNED.environment;
  const field = arrangementFor(aspect) === 'field';
  camera.pitch = ((field ? e.portraitPitchDegrees : e.pitchDegrees) * Math.PI) / 180;
  // 세로 화면은 옆으로 돌리지 않고 똑바로 본다 (돌리면 줄이 비스듬해져 좁은 가로를 낭비한다)
  camera.yaw = field ? 0 : (e.yawDegrees * Math.PI) / 180;
  const points: Vec3[] = [];
  for (const k of keys) {
    const [x, y, z] = k.hit;
    const r = k.capRadius;
    points.push(k.foot, [x - r, y - k.capHeight, z], [x + r, y - k.capHeight, z], [x, y - k.capHeight, z - r], [x, y - k.capHeight, z + r], k.hit);
  }
  const lo = points.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.min(m[2], p[2])], [Infinity, Infinity, Infinity]);
  const hi = points.reduce((m, p) => [Math.max(m[0], p[0]), Math.max(m[1], p[1]), Math.max(m[2], p[2])], [-Infinity, -Infinity, -Infinity]);
  camera.settings.target = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const fits = (distance: number) => {
    camera.distance = distance;
    const view = camera.view(e.fovDegrees, NEAR, FAR);
    const project = mat4Multiply(mat4Perspective(view.fovY, aspect, view.near, view.far), mat4LookAt(view.position, view.target, view.up));
    return points.every((p) => {
      const [px, py] = mat4TransformPoint(project, p);
      return Math.abs(px) <= e.fill && Math.abs(py) <= e.fill;
    });
  };
  let near = 1;
  let far = 200;
  for (let i = 0; i < 40; i++) {
    const mid = (near + far) / 2;
    if (fits(mid)) far = mid;
    else near = mid;
  }
  camera.distance = far;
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
  private arrangement: Arrangement = 'row';
  private keys = keyLayout(this.arrangement);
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
    this.arrangement = arrangementFor(this.aspect);
    this.keys = keyLayout(this.arrangement);
    this.scene = new gpuGraphics.KeyboardGpuScene(render, this.keys);
    this.debug = {
      camera: this.camera,
      piano: this.piano,
      balls: this.field,
      synth: this.synth,
      keys: () => this.keys,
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
    // 화면을 돌려 가로·세로가 바뀌면 버섯을 다시 놓는다 (누르던 것은 뗀다)
    const arrangement = arrangementFor(this.aspect);
    if (arrangement !== this.arrangement) {
      this.arrangement = arrangement;
      this.keys = keyLayout(arrangement);
      this.scene.setKeys(this.keys);
      this.pointers.clear();
      this.piano.releaseAll();
      this.piano.takeChanges();
    }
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

  /** 새로 누른 버섯마다 공을 던진다. 화면 왼쪽에 선 버섯에는 왼쪽 밖에서, 오른쪽 버섯에는 오른쪽 밖에서 날아온다 */
  private playChanges(): void {
    for (const { key, down } of this.piano.takeChanges()) if (down) this.launch(key);
  }

  private launch(index: number): void {
    const key = this.keys[index];
    const [x, y, z] = key.hit;
    // 왼쪽에 선 버섯은 왼쪽 화면 밖에서, 오른쪽 버섯은 오른쪽에서
    const side = x < this.camera.settings.target[0] ? -1 : 1;
    const edge = Math.max(...this.keys.map((k) => Math.abs(k.hit[0]))) + LAUNCH.out;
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
