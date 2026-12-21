import {
  BackSide,
  Group,
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Scene,
  type Texture,
  Vector3,
} from 'three';
import { POSE } from '../layout';
import { TUNED } from '../tuning';
import { drawSunsetSky } from '../../sunsetSky';
import { ROOM, SUN_ON_DESK, WINDOW } from './windowLight';
import { canvasTexture } from './canvasTexture';
import { DUSK_ROOM_LIGHT, DUSK_SKY_SIZE, REFLECTION_STRIP, reflectionStripFrame } from '../look/duskEnvironment';

/**
 * 해 질 녘 방 (2026-12-13 사용자 요청: 벽으로 감싼 방의 왼쪽 벽 창으로 노을빛이 든다. 노을과 모니터 화면 빛이 비슷한 몫으로 방을 밝힌다).
 * 2026-12-10~12-13에는 해 진 밤 방(차고 옅은 창빛, 짙은 남색 방)이었고, 그 전(2026-11-30~12-06)에도 노을빛이 왼쪽 창으로 들었다.
 * 창 모양과 해 방향은 `windowLight.ts`(`WINDOW`, `SUN_ON_DESK`)에 있다. 실제 벽·창·커튼은 `deskRoom.ts`.
 * 직사광(창빛)과 환경 큐브 맵(방)의 색·밝기를 여기에 모은다. 밝기는 선형 값이다.
 */
/** 튜닝 `windowSun`의 색 × 세기 (선형 RGB) */
export function sunColorOf(sun: { readonly color: readonly number[]; readonly intensity: number }, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  for (let i = 0; i < 3; i++) out[i] = sun.color[i] * sun.intensity;
  return out;
}

export const DUSK = {
  /** 해가 비추는 방향 (월드, 왼쪽 창에서 낮게 들어온다). 그림자를 만드는 빛도 이 방향이다. 판 좌표 `SUN_ON_DESK`를 판 기울기만큼 돌린 것 */
  sunDirection: SUN_ON_DESK.clone().applyAxisAngle(new Vector3(1, 0, 0), -POSE.tiltX),
  /**
   * 노을빛의 색과 세기 (선형). 튜닝 `windowSun`의 색 × 세기이고(기본 [2.1, 0.78, 0.3], 2026-12-06까지의 노을과 같다),
   * 편집기에서 바꾸면 `handheldView`가 이 배열에 다시 넣는다. 재질·창밖·빛줄기가 이 배열을 함께 참조한다
   */
  sunColor: sunColorOf(TUNED.windowSun),
  /** 환경 맵을 넣기 전의 하늘·땅 반구 앰비언트 (노을 진 방의 따뜻한 그늘) */
  skyColor: [0.12, 0.09, 0.12] as [number, number, number],
  groundColor: [0.05, 0.035, 0.035] as [number, number, number],
  /** 조명을 받지 않는 액정·제목 그림에 곱하는 방 빛 (선형, 노을 방에 맞춰 조금 데움) */
  unlitTint: new Color(1.0, 0.93, 0.86),
} as const;

/** 환경 맵 방의 밝기 (선형, `look/duskEnvironment.ts`). 방 모양은 `look/room.ts`의 `ROOM`을 따른다 */
const ROOM_LIGHT = DUSK_ROOM_LIGHT;

export { REFLECTION_STRIP };

const panel = (width: number, height: number, color: readonly number[], map?: Texture): Mesh => {
  const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false, map: map ?? null });
  material.color.setRGB(color[0], color[1], color[2]);
  return new Mesh(new PlaneGeometry(width, height), material);
};

const skyTexture = (canvas: HTMLCanvasElement): CanvasTexture => {
  const texture = canvasTexture(canvas);
  return texture;
};

/**
 * 원점을 감싼 노을 지는 방 (환경 맵용). 실제 방(`windowLight.ts`의 `ROOM`)과 같은 상자를 책상 판 좌표로 만들어 판 기울기만큼 눕힌다.
 * 다 쓰면 `disposeRoom`으로 정리한다. `extras`는 월드 좌표 그대로 더한다.
 */
export function createDuskRoom(extras: readonly Object3D[] = [], sky?: Texture): Scene {
  const scene = new Scene();
  const plate = new Group();
  plate.rotation.x = -POSE.tiltX;
  scene.add(plate);
  const light = ROOM_LIGHT;
  // 벽 상자 면 순서 (판 좌표): +x 오른쪽, -x 왼쪽(창), +y 뒤, -y 앞, +z 천장, -z 바닥
  const faces = [light.wall, light.wall, light.wall, light.wall, light.ceiling, light.floor].map((c) => {
    const material = new MeshBasicMaterial({ side: BackSide, toneMapped: false });
    material.color.setRGB(c[0], c[1], c[2]);
    return material;
  });
  const walls = new Mesh(new BoxGeometry(ROOM.right - ROOM.left, ROOM.back - ROOM.front, ROOM.ceiling - ROOM.floor), faces);
  walls.position.set((ROOM.left + ROOM.right) / 2, (ROOM.back + ROOM.front) / 2, (ROOM.ceiling + ROOM.floor) / 2);
  plate.add(walls);

  // 왼쪽 벽의 창: 노을이 들어오는 쪽 (판은 xy 면이라 세워 +x를 보게 돌린다)
  const width = WINDOW.y[1] - WINDOW.y[0];
  const height = WINDOW.z[1] - WINDOW.z[0];
  const pane = panel(width, height, [light.window, light.window, light.window], sky ?? skyTexture(drawSunsetSky(DUSK_SKY_SIZE, DUSK_SKY_SIZE)));
  pane.position.set(WINDOW.wallX + 0.05, (WINDOW.y[0] + WINDOW.y[1]) / 2, (WINDOW.z[0] + WINDOW.z[1]) / 2);
  pane.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  plate.add(pane);

  // 뒤 벽에 든 노을빛 자국 (창 구멍이 해 방향으로 뒤 벽에 비친 자리쯤)
  const patch = panel(light.patch.width, light.patch.height, light.sunPatch);
  patch.position.set(light.patch.x, ROOM.back - 0.05, light.patch.z);
  patch.rotation.set(Math.PI / 2, 0, 0);
  plate.add(patch);

  scene.add(...extras);
  return scene;
}

export function disposeRoom(scene: Scene): void {
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as MeshBasicMaterial[]) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

export interface ReflectionStripOptions {
  /** 화면 가운데에서 본 반사 방향 (월드, 정규화) */
  readonly direction: Vector3;
  /** 판의 긴 변·짧은 변 (거리 8 기준) */
  readonly length: number;
  readonly width: number;
  /** 판 가장자리가 화면을 가로지르는 각 (라디안, 0이면 가로) */
  readonly angle: number;
  /** 판 밝기 (선형) */
  readonly color: readonly number[];
}

/**
 * 화면 렌즈에 사선 반사띠를 만드는 밝은 판. 판의 한 가장자리가 화면 가운데의 반사 방향을 사선으로 지나게 놓아,
 * 렌즈의 한쪽은 밝게 비치고 다른 쪽은 액정이 그대로 보인다. 환경 맵 방에 더한다 (`createDuskRoom`의 `extras`).
 */
export function createReflectionStrip(options: ReflectionStripOptions): Object3D {
  // 판 자리는 gpu 길 환경 맵과 같은 셈 (`look/duskEnvironment.ts`의 `reflectionStripFrame`)
  const frame = reflectionStripFrame(options.direction.toArray() as [number, number, number], options);
  const strip = panel(frame.length, frame.width, options.color);
  strip.matrixAutoUpdate = false;
  strip.matrix.copy(new Matrix4().makeBasis(new Vector3(...frame.edge), new Vector3(...frame.across), new Vector3(...frame.facing)).setPosition(new Vector3(...frame.center)));
  strip.name = 'reflection-strip';
  return strip;
}
