import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { defineEditScene, editSceneChanged, rayFromScreen, type CameraPose } from '../../lib/editable';
import { add, normalize, scale, sub, type Vec3 } from '../../lib/math/math';
import { SCENE_LOOK, SceneObjectBook, readSceneFile, sceneFilePath, scenePages, type SceneCamera } from '../../lib/sceneFile';
import { defineTuning, type Tuning } from '../../lib/tuning';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import type { Graphics } from '../../runtime/render/graphics';
import { SceneLayer, srgbToLinear } from './graphics/sceneLayer';
import { SceneObjects } from './objects';

/**
 * 씬 실행기 (docs/content/scenes.md). 편집기에서 만든 씬 파일(`scenes/<id>/scene.json`, `lib/sceneFile`) 하나를 읽어 그린다.
 * 씬마다 코드가 없다: 등록부(`content/index.ts`)가 폴더의 씬 파일을 찾아 id마다 `sceneContent`로 콘텐츠를 만든다.
 * 값(카메라·하늘과 빛·바닥)은 튜닝 페이지로 고치고 씬 파일에 저절로 저장된다.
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
    create(ctx) {
      return new SceneRunner(ctx, id, tuning, book, scene.title);
    },
  };
}

/** 카메라 값(자리·겨누는 곳)을 도는 카메라로 */
export function orbitOf(camera: SceneCamera): OrbitCamera {
  const offset = sub(camera.position, camera.target);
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
  private readonly layer: SceneLayer;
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
    this.layer = new SceneLayer(tuning);
    ctx.graphics.addLayer(this.layer);
    this.objects = new SceneObjects(tuning, book, this.layer, () => editSceneChanged());
    ctx.own(() => this.objects.dispose());
    this.camera = orbitOf(tuning.values.camera);
    // 카메라 값을 고치면 그 자리에서 다시 본다
    ctx.own(tuning.onChange(() => (this.camera = orbitOf(tuning.values.camera)), 'camera'));
    if (import.meta.env.DEV) ctx.own(this.editScene(ctx.graphics));
    this.debug = { tuning, layer: this.layer, objects: this.objects };
  }

  /** 편집기 장면: 놓인 오브젝트(3D 자세), 더하기·복제·빼기, 자유 카메라 (개발 서버에서만) */
  private editScene(graphics: Graphics): () => void {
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
        return this.layer.pick(x, y, limit, clientWidth / Math.max(1, clientHeight));
      },
      objects: () => listed,
      camera: {
        current: () => {
          const view = this.cameraView();
          return { position: view.position, forward: sub(view.target, view.position) };
        },
        override: (pose) => (this.editorPose = pose),
        fovY: () => (this.tuning.values.camera.fovY * Math.PI) / 180,
      },
      objectList: this.objects.list(center),
    });
    return () => {
      stopList();
      stop();
    };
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
    const { light } = this.tuning.values;
    const ambient = (color: readonly number[]): Vec3 => scaleRgb(srgbToLinear(color), light.ambient);
    return {
      camera: this.cameraView(),
      environment: {
        lightDirection: normalize(light.sunDirection),
        lightColor: scaleRgb(srgbToLinear(light.sunColor), light.sunIntensity),
        skyColor: ambient(light.sky),
        groundColor: ambient(light.ground),
        background: [...light.background] as Vec3,
      },
    };
  }
}
