import type { Object3D } from 'three';
import { spotPose, type DeskPose, type DeskSpaceName } from '../look/deskSpaces';
import type { DeskPlacement } from '../look/placement';

export { deskPlacement, type DeskPlacement, type DeskPropId } from '../look/placement';

/** three 객체를 판 좌표 자리에 놓는다 (`look/deskSpaces.ts`의 `deskPose`·`spotPose`) */
export function applyPose(object: Object3D, { position, quaternion, scale }: DeskPose): void {
  object.position.set(position[0], position[1], position[2]);
  object.quaternion.set(quaternion[0], quaternion[1], quaternion[2], quaternion[3]);
  object.scale.setScalar(scale);
}

/** 기준 자리를 놓이는 곳 바탕(공간 표 `look/deskSpaces.ts`)으로 판 좌표에 놓는다 */
export function placeInSpace(object: Object3D, space: DeskSpaceName, spot: DeskPlacement, floorZ: number): void {
  applyPose(object, spotPose(space, spot, floorZ));
}

/** 소품을 바닥 판 위(`floorZ`) 기준 자리에 놓는다 (높이만큼 들어 올린다) */
export const placeOnDesk = (object: Object3D, spot: DeskPlacement, floorZ: number): void => placeInSpace(object, 'desk', spot, floorZ);
