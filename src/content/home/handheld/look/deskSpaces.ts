import { Matrix4, quatFromAxisAngle, quatFromRotationMatrix, quatMultiply, quatRotateVec3, type Quat, type Vec3 } from '../../../../lib/math';
import type { Node } from '../../../../lib/scene';
import type { DeskKind } from '../deskLayout';
import { BODY, MODEL_SCALE } from '../layout';
import { DESK_MAT } from './deskMat';
import { DIARY, diaryTop } from './diary';
import { keyboardSize } from './keyboard';
import type { DeskPlacement } from './placement';
import { ROOM, WINDOW } from './room';

/**
 * 메인 방의 공간 표 (docs/content/home/desk.md "놓이는 곳"): 놓이는 곳마다 자리 좌표(x, y, 높이)에서 눕힌 책상 판 좌표로 가는 바탕 하나.
 * 소품을 놓는 셈(`deskPose`)과 편집기 판 행렬(`deskEditing.ts`)이 이 표 하나를 쓴다. three 없음.
 * 판 좌표: x 오른쪽, y 안쪽(벽 쪽), z 위, 책상 윗면 z = `floorZ`. 바탕은 모두 단단한 이동·회전이다 (크기 없음).
 */
export type DeskSpaceName = 'desk' | 'room' | 'wall' | 'windowWall' | 'rightWall';

/** 자리 좌표 → 판 좌표 바탕: 원점과 회전 */
export interface SpaceBasis {
  readonly origin: Vec3;
  readonly rotation: Quat;
}

const IDENTITY: Quat = [0, 0, 0, 1];
/** 뒤 벽: 자리 x는 판 x, y는 위(판 z), 높이는 방 쪽(판 −y). x축으로 90° 세운 판 */
const WALL_TURN = quatFromAxisAngle([1, 0, 0], Math.PI / 2);
/** 창 벽: 자리 x는 판 +y(창 벽을 볼 때 오른쪽), y는 위(판 z), 높이는 방 쪽(판 +x) */
const WINDOW_WALL_TURN = quatFromRotationMatrix(new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
/** 오른쪽 벽: 자리 x는 판 −y(오른쪽 벽을 볼 때 오른쪽, 앞 벽 쪽), y는 위(판 z), 높이는 방 쪽(판 −x) */
const RIGHT_WALL_TURN = quatFromRotationMatrix(new Matrix4().set(0, 0, -1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));

/** 놓이는 곳의 바탕. `floorZ`는 책상 윗면 높이 (판 좌표 z) */
export function spaceBasis(space: DeskSpaceName, floorZ: number): SpaceBasis {
  switch (space) {
    case 'desk':
      return { origin: [0, 0, floorZ], rotation: IDENTITY };
    case 'room':
      // 방 바닥: 책상 판과 같은 축, z = 0이 장판 윗면
      return { origin: [0, 0, floorZ + ROOM.floor], rotation: IDENTITY };
    case 'wall':
      return { origin: [0, ROOM.back, floorZ], rotation: WALL_TURN };
    case 'windowWall':
      // 원점은 창 벽 안쪽 면의 책상 윗면 높이
      return { origin: [WINDOW.wallX, 0, floorZ], rotation: WINDOW_WALL_TURN };
    case 'rightWall':
      // 원점은 오른쪽 벽 안쪽 면의 책상 윗면 높이 (2026-12-23, 침대 쪽 포스터 무더기부터)
      return { origin: [ROOM.right, 0, floorZ], rotation: RIGHT_WALL_TURN };
  }
}

/** 바탕을 행렬로 (자리 좌표 → 판 좌표, 편집기 판 `frame`에 곱한다) */
export function spaceMatrix(space: DeskSpaceName, floorZ: number): Matrix4 {
  const { origin, rotation } = spaceBasis(space, floorZ);
  return new Matrix4().compose(origin, rotation, [1, 1, 1]);
}

/** 소품의 자리 (판 좌표): 이동·회전·고른 크기 */
export interface DeskPose {
  readonly position: Vec3;
  readonly quaternion: Quat;
  readonly scale: number;
}

/** 기준 자리를 놓이는 곳 바탕으로 판 좌표에 놓는다: 자리 (x, y, 높이)로 옮기고 바탕 면의 법선 둘레로 `turn`만큼 돌린다 */
export function spotPose(space: DeskSpaceName, [x, y, turn, scale, lift]: DeskPlacement, floorZ: number): DeskPose {
  const { origin, rotation } = spaceBasis(space, floorZ);
  const offset = quatRotateVec3(rotation, [x, y, lift]);
  return {
    position: [origin[0] + offset[0], origin[1] + offset[1], origin[2] + offset[2]],
    quaternion: quatMultiply(rotation, quatFromAxisAngle([0, 0, 1], turn)),
    scale,
  };
}

/** scene 노드를 자리에 놓는다 */
export function placeNode(node: Node, pose: DeskPose): void {
  node.setPosition(pose.position[0], pose.position[1], pose.position[2]);
  node.setQuaternion(pose.quaternion);
  node.setScale(pose.scale, pose.scale, pose.scale);
}

/**
 * 놓는 법: 놓이는 곳과 얹히는 받침. `mat`은 바닥 가운데가 장패드 안이면 장패드 윗면에, `keyboard`는 키보드 가운데(앞 가장자리에서 반 깊이 뒤)로 같은 셈,
 * `diary`는 다이어리 표지 안이면 표지 윗면에(아니면 `mat`), `handheld`는 뒷면이 책상에 닿게 (모델 원점이 몸체 앞면 쪽이다).
 * 디스크 무더기는 잡지·게임기 위로 떨어뜨려 쌓으므로 따로 놓는다 (`look/discs.ts`의 `place`).
 */
export type DeskRest = 'none' | 'mat' | 'keyboard' | 'diary' | 'handheld';

export const DESK_PLACES: Readonly<Record<DeskKind, { readonly space: DeskSpaceName; readonly rest: DeskRest }>> = {
  handheld: { space: 'desk', rest: 'handheld' },
  magazine: { space: 'desk', rest: 'none' },
  keyboard: { space: 'desk', rest: 'keyboard' },
  mouse: { space: 'desk', rest: 'none' },
  discs: { space: 'desk', rest: 'none' },
  earphones: { space: 'desk', rest: 'none' },
  clock: { space: 'desk', rest: 'none' },
  glass: { space: 'desk', rest: 'none' },
  monitor: { space: 'desk', rest: 'none' },
  deskMat: { space: 'desk', rest: 'none' },
  calendar: { space: 'desk', rest: 'none' },
  speaker: { space: 'desk', rest: 'none' },
  computer: { space: 'desk', rest: 'none' },
  chair: { space: 'room', rest: 'none' },
  mug: { space: 'desk', rest: 'mat' },
  fan: { space: 'room', rest: 'none' },
  bed: { space: 'room', rest: 'none' },
  posterWall: { space: 'rightWall', rest: 'none' },
  wallShelf: { space: 'wall', rest: 'none' },
  bedShelf: { space: 'wall', rest: 'none' },
  tvCrate: { space: 'room', rest: 'none' },
  magazinePile: { space: 'room', rest: 'none' },
  wallLamp: { space: 'wall', rest: 'none' },
  phone: { space: 'desk', rest: 'mat' },
  ringsPoster: { space: 'wall', rest: 'none' },
  heroPoster: { space: 'wall', rest: 'none' },
  pegboard: { space: 'wall', rest: 'none' },
  framedPrints: { space: 'wall', rest: 'none' },
  hangingPlant: { space: 'wall', rest: 'none' },
  smallPoster: { space: 'wall', rest: 'none' },
  wallClock: { space: 'wall', rest: 'none' },
  pencilCup: { space: 'desk', rest: 'mat' },
  pencil: { space: 'desk', rest: 'diary' },
  eraser: { space: 'desk', rest: 'diary' },
  powerStrip: { space: 'desk', rest: 'mat' },
  worldMap: { space: 'windowWall', rest: 'none' },
  stringLights: { space: 'windowWall', rest: 'none' },
  wallCollage: { space: 'windowWall', rest: 'none' },
  recordShelf: { space: 'windowWall', rest: 'none' },
  bookShelf: { space: 'windowWall', rest: 'none' },
  wallHeadphones: { space: 'windowWall', rest: 'none' },
  aircon: { space: 'wall', rest: 'none' },
  gamepad: { space: 'desk', rest: 'mat' },
  radio: { space: 'desk', rest: 'none' },
  robot: { space: 'desk', rest: 'none' },
  plant: { space: 'desk', rest: 'none' },
  webcam: { space: 'desk', rest: 'none' },
  cassettes: { space: 'desk', rest: 'none' },
  cassettesCase: { space: 'desk', rest: 'none' },
  businessCard: { space: 'desk', rest: 'mat' },
  stickyPads: { space: 'desk', rest: 'mat' },
  diary: { space: 'desk', rest: 'mat' },
};

/** 받침이 되는 소품의 지금 자리 */
export interface DeskSupports {
  mat(): DeskPlacement;
  diary(): DeskPlacement;
}

/** 소품 종류의 자리 (판 좌표): 놓이는 곳 바탕에 놓고 받침 높이만큼 들어 올린다 */
export function deskPose(kind: DeskKind, spot: DeskPlacement, floorZ: number, supports: DeskSupports, spaceOverride?: DeskSpaceName): DeskPose {
  const { space: kindSpace, rest } = DESK_PLACES[kind];
  const space = spaceOverride ?? kindSpace;
  const pose = spotPose(space, spot, floorZ);
  const [x, y, turn, scale, lift] = spot;
  const raise = (z: number): DeskPose => ({ ...pose, position: [pose.position[0], pose.position[1], z] });
  switch (rest) {
    case 'none':
      return pose;
    case 'handheld':
      return raise(-BODY.depth * MODEL_SCALE * (1 - scale) + lift);
    case 'keyboard': {
      const half = (keyboardSize().depth * scale) / 2;
      const mat = supports.mat();
      return onMat(x - Math.sin(turn) * half, y + Math.cos(turn) * half, mat) ? raise(pose.position[2] + matTop(mat)) : pose;
    }
    case 'mat':
    case 'diary': {
      const diary = rest === 'diary' ? supports.diary() : null;
      if (diary && onDiary(x, y, diary)) return raise(pose.position[2] + diarySurface(diary, supports.mat()));
      const mat = supports.mat();
      return onMat(x, y, mat) ? raise(pose.position[2] + matTop(mat)) : pose;
    }
  }
}

/** 장패드 윗면 높이 (책상 윗면에서): 들어 올림과 크기만큼 두께 */
const matTop = (mat: readonly number[]) => mat[4] + DESK_MAT.thickness * mat[3];

/** 책상 판의 점 (x, y)가 장패드 자리 `mat` 위에 있는지 (장패드 제 좌표로 돌려 잰다) */
export function onMat(x: number, y: number, [mx, my, turn, scale]: readonly number[]): boolean {
  const dx = x - mx;
  const dy = y - my;
  const u = dx * Math.cos(turn) + dy * Math.sin(turn);
  const v = -dx * Math.sin(turn) + dy * Math.cos(turn);
  return Math.abs(u) <= (DESK_MAT.width * scale) / 2 && Math.abs(v) <= (DESK_MAT.depth * scale) / 2;
}

/** 책상 판의 점 (x, y)가 다이어리 자리 `diary`의 표지 안에 있는지 (다이어리 제 좌표로 돌려 잰다) */
export function onDiary(x: number, y: number, [dx, dy, turn, scale]: readonly number[]): boolean {
  const ox = x - dx;
  const oy = y - dy;
  const u = ox * Math.cos(turn) + oy * Math.sin(turn);
  const v = -ox * Math.sin(turn) + oy * Math.cos(turn);
  return Math.abs(u) <= (DIARY.width * scale) / 2 && Math.abs(v) <= (DIARY.length * scale) / 2;
}

/** 다이어리 표지 윗면의 높이 (책상 윗면에서): 다이어리 들어 올림, 장패드 위면 장패드 윗면, 크기만큼 다이어리 두께 */
export function diarySurface(diary: readonly number[], mat: readonly number[]): number {
  const [x, y, , scale, lift = 0] = diary;
  const top = onMat(x, y, mat) ? (mat[4] ?? 0) + DESK_MAT.thickness * (mat[3] ?? 1) : 0;
  return lift + top + diaryTop() * scale;
}
