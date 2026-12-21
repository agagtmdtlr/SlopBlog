import { OrbitCamera } from '../../lib/camera/orbitCamera';
import { normalize, sub, type Vec3 } from '../../lib/math/math';
import { SCENE_LOOK, readSceneFile, sceneFilePath, scenePages, type SceneCamera } from '../../lib/sceneFile';
import { defineTuning, type Tuning } from '../../lib/tuning';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { PointerControls } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import { SceneLayer, srgbToLinear } from './graphics/sceneLayer';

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
  // 값은 모두 씬 파일에 둔다 (`tuning.json`은 쓰지 않는다)
  const tuning: SceneTuning = defineTuning(id, file.replace(/scene\.json$/, 'tuning.json'), scenePages(scene, file), {}, { look: SCENE_LOOK });
  return {
    id,
    create(ctx) {
      return new SceneRunner(ctx, tuning, scene.title);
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

class SceneRunner implements ContentInstance {
  private readonly pointer: PointerControls;
  private camera: OrbitCamera;
  private readonly layer: SceneLayer;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(
    ctx: RuntimeContext,
    private readonly tuning: SceneTuning,
    title: string,
  ) {
    ctx.own(new PlayScreen(ctx.session, screenText(title), CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    ctx.graphics.setSkybox(null);
    this.layer = new SceneLayer(tuning);
    ctx.graphics.addLayer(this.layer);
    this.camera = orbitOf(tuning.values.camera);
    // 카메라 값을 고치면 그 자리에서 다시 본다
    ctx.own(tuning.onChange(() => (this.camera = orbitOf(tuning.values.camera)), 'camera'));
    this.debug = { tuning, layer: this.layer };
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
    const { camera, light } = this.tuning.values;
    const distance = this.camera.distance;
    const ambient = (color: readonly number[]): Vec3 => scaleRgb(srgbToLinear(color), light.ambient);
    return {
      camera: this.camera.view(camera.fovY, distance * NEAR_SHARE, Math.max(distance, this.tuning.values.ground.size) * FAR_SHARE),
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
