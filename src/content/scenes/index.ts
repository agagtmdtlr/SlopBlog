import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { defineEditScene, editSceneChanged, rayFromScreen, type CameraPose } from '../../lib/editable';
import { add, normalize, scale, sub, type Vec3 } from '../../lib/math/math';
import { SCENE_LOOK, SceneObjectBook, readSceneFile, sceneFilePath, scenePages, type SceneCamera, type SceneLight } from '../../lib/sceneFile';
import { defineTuning, type Tuning } from '../../lib/tuning';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import type { Graphics } from '../../runtime/render/graphics';
import type { Engine } from '../../runtime/engine';
import { srgbToLinear as channelToLinear } from '../../lib/math/color';
import type { SceneLayer } from './graphics/sceneLayer';
import type { SceneGpuScene } from './graphics/gpu/sceneGpuScene';
import { SceneObjects } from './objects';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: typeof import('./graphics/sceneLayer') | null = null;
let gpuGraphics: typeof import('./graphics/gpu/sceneGpuScene') | null = null;

/** sRGB 색 (튜닝 값) → 선형 RGB */
const srgbToLinear = ([r, g, b]: readonly number[]): Vec3 => [channelToLinear(r), channelToLinear(g), channelToLinear(b)];

/**
 * 씬 실행기 (docs/content/scenes.md). 편집기에서 만든 씬 파일(`scenes/<id>/scene.json`, `lib/sceneFile`) 하나를 읽어 그린다.
 * 씬마다 코드가 없다: 등록부(`content/index.ts`)가 폴더의 씬 파일을 찾아 id마다 `sceneContent`로 콘텐츠를 만든다.
 * 값(카메라·하늘과 빛·바닥)은 튜닝 페이지로 고치고 저장 단추로 씬 파일에 쓴다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6): 기본은 순수 WebGPU 길(`SceneGpuScene`), `?engine=three`면 three 길(`SceneLayer`). 편집기는 두 길 모두 연다 (단계 7).
 */

const CONTROLS: readonly ControlHint[] = [
  [['끌기', '바퀴'], '돌려 보기, 다가가기'],
  [['Esc'], '일시 정지'],
];

const screenText = (title: string): PlayScreenText => ({
  ready: [title, '끌어서 돌려 보고 바퀴로 다가갑니다.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 봅니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 봅니다.', '다시 하기'],
});

const scaleRgb = ([r, g, b]: readonly number[], k: number): Vec3 => [r * k, g * k, b * k];

const NEAR_SHARE = 0.005;
/** 시작 카메라 값이 갈 수 있는 거리 (카메라 칸의 범위와 같다) */
const CAMERA_EXTENT = 200;
/** "지금 시점을 카메라로"가 바닥 점을 겨누는 가장 먼 거리 */
const CAMERA_REACH = 400;
const FAR_SHARE = 60;

/** 씬 튜닝 (페이지는 씬 파일의 묶음마다 하나) */
export type SceneTuning = Tuning<ReturnType<typeof scenePages>>;

/** 씬 파일 하나를 콘텐츠로 만든다. 파일이 틀렸으면 예외 (어느 값인지 적는다) */
export function sceneContent(id: string, data: unknown): ContentDefinition {
  const scene = readSceneFile(data);
  const file = sceneFilePath(id);
  // 값은 모두 씬 파일에 둔다 (`tuning.json`은 쓰지 않는다). 오브젝트의 종류·색은 `book`이 들고 저장할 때 자세와 합친다
  const book = new SceneObjectBook(scene.objects);
  const tuning: SceneTuning = defineTuning(id, file.replace(/scene\.json$/, 'tuning.json'), scenePages(scene, file, book), {}, { look: SCENE_LOOK });
  return {
    id,
    engines: ['gpu', 'three'],
    async preload(engine: Engine) {
      if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/sceneGpuScene');
      else threeGraphics ??= await import('./graphics/sceneLayer');
    },
    create(ctx) {
      return new SceneRunner(ctx, id, tuning, book, scene.title);
    },
  };
}

/** 카메라 값(자리·겨누는 곳)을 도는 카메라로. 두 점이 겹치면 겨누는 곳 앞 한 칸에서 본다 */
export function orbitOf(camera: SceneCamera): OrbitCamera {
  let offset = sub(camera.position, camera.target);
  if (Math.hypot(...offset) < 1e-6) offset = [0, 0, 1];
  const distance = Math.hypot(...offset);
  const [x, y, z] = normalize(offset);
  return new OrbitCamera({
    target: [...camera.target] as Vec3,
    distance,
    minDistance: Math.max(0.05, distance * 0.05),
    maxDistance: distance * 20,
    yaw: Math.atan2(x, z),
    pitch: Math.asin(Math.max(-1, Math.min(1, y))),
    minPitch: -1.45,
    maxPitch: 1.45,
  });
}

/** 하늘과 빛 값 → 프레임 환경 (두 길이 같은 값을 받는다) */
export function sceneEnvironment(light: SceneLight): FrameView['environment'] {
  const ambient = (color: readonly number[]): Vec3 => scaleRgb(srgbToLinear(color), light.ambient);
  return {
    lightDirection: normalize(light.sunDirection),
    lightColor: scaleRgb(srgbToLinear(light.sunColor), light.sunIntensity),
    skyColor: ambient(light.sky),
    groundColor: ambient(light.ground),
    background: [...light.background] as Vec3,
  };
}

/** 사원수로 벡터를 돌린다 */
function rotateByQuat([x, y, z, w]: readonly number[], v: Vec3): Vec3 {
  // v + 2w(q × v) + 2 q × (q × v)
  const q: Vec3 = [x, y, z];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const t = scale(cross(q, v), 2);
  return add(add(v, scale(t, w)), cross(q, t));
}

class SceneRunner implements ContentInstance {
  private readonly pointer: PointerControls;
  private camera: OrbitCamera;
  private readonly layer: SceneLayer | null = null;
  private readonly gpuScene: SceneGpuScene | null = null;
  private readonly objects: SceneObjects;
  /** 편집기 자유 카메라가 덮어쓴 자리 (없으면 도는 카메라) */
  private editorPose: CameraPose | null = null;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(
    ctx: RuntimeContext,
    private readonly id: string,
    private readonly tuning: SceneTuning,
    book: SceneObjectBook,
    title: string,
  ) {
    ctx.own(new PlayScreen(ctx.session, screenText(title), CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    ctx.graphics.setSkybox(null);
    let view: SceneLayer | SceneGpuScene;
    if (ctx.engine === 'gpu') {
      const render = ctx.graphics.renderContext;
      if (!gpuGraphics || !render) throw new Error('scenes: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.SceneGpuScene(render, () => tuning.values.ground);
      view = this.gpuScene = scene;
      ctx.own({ dispose: () => scene.dispose() });
    } else {
      if (!threeGraphics) throw new Error('scenes: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const layer = new threeGraphics.SceneLayer(tuning);
      view = this.layer = layer;
      ctx.graphics.addLayer(layer);
    }
    this.objects = new SceneObjects(tuning, book, view, () => editSceneChanged());
    ctx.own(() => this.objects.dispose());
    this.camera = orbitOf(tuning.values.camera);
    // 카메라 값을 고치면 그 자리에서 다시 본다
    ctx.own(tuning.onChange(() => (this.camera = orbitOf(tuning.values.camera)), 'camera'));
    // 편집기(고르기·자유 카메라, 개발 서버에서만)는 두 길 모두 연다 (포팅 단계 7)
    if (import.meta.env.DEV) {
      const pick = (x: number, y: number, limit: number, aspect: number) =>
        this.layer ? this.layer.pick(x, y, limit, aspect) : (this.gpuScene?.pick(x, y, limit, ctx.graphics.viewProjection()) ?? []);
      ctx.own(this.editScene(ctx.graphics, pick));
    }
    this.debug = { tuning, layer: view, objects: this.objects };
  }

  /** 편집기 장면: 놓인 오브젝트(3D 자세), 더하기·복제·빼기, 자유 카메라 (개발 서버에서만) */
  private editScene(graphics: Graphics, pickAt: (ndcX: number, ndcY: number, limit: number, aspect: number) => string[]): () => void {
    const editables = () => this.objects.editables();
    let listed = editables();
    const refresh = () => (listed = editables());
    const stopList = this.tuning.onParamsChanged(refresh);
    // 새 오브젝트는 화면 가운데가 보는 바닥 점에 놓는다 (바닥을 보지 않으면 카메라가 겨누는 곳 아래)
    const center = (): Vec3 => {
      const viewProjection = graphics.viewProjection();
      const ray = viewProjection && rayFromScreen(viewProjection, 0, 0);
      if (ray && ray.direction[1] < -1e-3) {
        const t = -ray.origin[1] / ray.direction[1];
        const limit = this.tuning.values.ground.size / 2;
        const clamp = (v: number) => Math.round(Math.max(-limit, Math.min(limit, v)) * 100) / 100;
        return [clamp(ray.origin[0] + ray.direction[0] * t), 0, clamp(ray.origin[2] + ray.direction[2] * t)];
      }
      const [x, , z] = this.tuning.values.camera.target;
      return [x, 0, z];
    };
    const stop = defineEditScene({
      content: this.id,
      canvas: () => (graphics.canvas.isConnected ? graphics.canvas : null),
      viewProjection: () => graphics.viewProjection(),
      pick: (x, y, limit) => {
        const { clientWidth, clientHeight } = graphics.canvas;
        return pickAt(x, y, limit, clientWidth / Math.max(1, clientHeight));
      },
      objects: () => listed,
      camera: {
        current: () => {
          const view = this.cameraView();
          return { position: view.position, forward: sub(view.target, view.position) };
        },
        override: (pose) => (this.editorPose = pose),
        fovY: () => (this.tuning.values.camera.fovY * Math.PI) / 180,
        saveStart: () => this.saveStart(),
      },
      objectList: this.objects.list(center),
      materials: this.objects.materials(),
    });
    return () => {
      stopList();
      stop();
    };
  }

  /**
   * 시작 카메라를 지금 보는 자리로 (편집기의 "지금 시점을 카메라로", docs/content/scenes.md "카메라").
   * 겨누는 곳은 보는 방향으로 바닥(y = 0)에 닿는 점이고, 바닥을 보지 않으면 지금 도는 거리만큼 앞이다. 두 값을 한 번에 바꿔 실행 취소 한 번으로 되돌린다
   */
  private saveStart(): { ok: boolean; text: string } {
    const view = this.cameraView();
    const forward = normalize(sub(view.target, view.position));
    if (!forward.every(Number.isFinite)) return { ok: false, text: '보는 방향을 알 수 없다.' };
    let distance = this.camera.distance;
    if (forward[1] < -1e-3) {
      const t = -view.position[1] / forward[1];
      if (t > 0.05 && t < CAMERA_REACH) distance = t;
    }
    const round = (c: number) => Math.round(Math.max(-CAMERA_EXTENT, Math.min(CAMERA_EXTENT, c)) * 100) / 100;
    const fit = ([x, y, z]: readonly number[]): Vec3 => [round(x), round(y), round(z)];
    const position = fit(view.position);
    const target = fit(add(view.position, scale(forward, distance)));
    if (position.every((c, i) => c === target[i])) return { ok: false, text: '카메라 자리와 겨누는 곳이 같아 정하지 못했다.' };
    this.tuning.set('camera', 'position', position);
    this.tuning.set('camera', 'target', target);
    return { ok: true, text: `시작 카메라를 지금 보는 자리 (${position.join(', ')})로 정했다. 저장 단추로 씬 파일에 쓴다.` };
  }

  /** 이번 프레임의 카메라: 편집기 자유 카메라가 있으면 그 자리, 아니면 도는 카메라 */
  private cameraView(): FrameView['camera'] {
    const { camera, ground } = this.tuning.values;
    const distance = this.camera.distance;
    const near = distance * NEAR_SHARE;
    const far = Math.max(distance, ground.size) * FAR_SHARE;
    const pose = this.editorPose;
    if (!pose) return this.camera.view(camera.fovY, near, far);
    const forward = rotateByQuat(pose.orientation, [0, 0, -1]);
    return { position: [...pose.position], target: add(pose.position, forward), up: rotateByQuat(pose.orientation, [0, 1, 0]), fovY: (camera.fovY * Math.PI) / 180, near, far };
  }

  beforeStep(): void {
    const { dragX, dragY, wheel } = this.pointer.read();
    this.camera.drag(dragX, dragY);
    this.camera.zoom(wheel);
  }

  update(seconds: number): void {
    this.camera.update(seconds);
  }

  render(): FrameView {
    this.gpuScene?.sync();
    return { camera: this.cameraView(), environment: sceneEnvironment(this.tuning.values.light) };
  }
}
