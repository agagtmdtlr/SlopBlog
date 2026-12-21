import { Matrix4, type Object3D } from 'three';
import type { DeskPlacement } from '../look/placement';

export { deskPlacement, type DeskPlacement, type DeskPropId } from '../look/placement';

/** 소품을 바닥 판 위(`floorZ`) 기준 자리에 놓는다 (높이만큼 들어 올린다) */
export function placeOnDesk(object: Object3D, [x, y, turn, scale, lift]: DeskPlacement, floorZ: number): void {
  object.position.set(x, y, floorZ + lift);
  object.rotation.set(0, 0, turn);
  object.scale.setScalar(scale);
}

/**
 * 창 벽 좌표 → 판 좌표 (z는 책상 윗면 기준): 벽 x축은 판 +y(방 안에서 창 벽을 볼 때 오른쪽), 벽 y축은 판 +z(위), 벽 법선은 판 +x(방 쪽)이고
 * 원점은 창 벽 안쪽 면의 책상 윗면 높이다 (`deskLayout.ts`의 `windowWallSpace`).
 */
export function windowWallBasis(wallX: number): Matrix4 {
  return new Matrix4().set(0, 0, 1, wallX, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
}

const wallLocal = new Matrix4();
const wallTurn = new Matrix4();

/** 벽에 붙이는 소품을 창 벽 위 기준 자리에 세운다 (높이는 벽에서 띄운 거리, 돌림은 벽 면 안에서 기울인 각) */
export function placeOnWindowWall(object: Object3D, [x, y, turn, scale, lift]: DeskPlacement, floorZ: number, wallX: number): void {
  wallLocal
    .copy(windowWallBasis(wallX))
    .multiply(wallTurn.makeTranslation(x, y, lift))
    .multiply(wallTurn.makeRotationZ(turn));
  wallLocal.elements[14] += floorZ;
  object.matrixAutoUpdate = true;
  wallLocal.decompose(object.position, object.quaternion, object.scale);
  object.scale.setScalar(scale);
}
