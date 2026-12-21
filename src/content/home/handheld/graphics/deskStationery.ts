import type { Group } from 'three';
import { eraserNode, loosePencilNode, pencilCupNode } from '../look/stationery';
import { homeThreeObject } from './homeThree';

export {
  CUP_ITEMS,
  STATIONERY,
  cupItemAxis,
  cupOuter,
  cupProfile,
  eraserGeometry,
  loosePencilGeometry,
  pencilCupGeometry,
  stickGeometry,
  stickLength,
  swatchUv,
  type StickKind,
  type Swatch,
} from '../look/stationery';

export interface DeskStationery {
  readonly group: Group;
}

/** 필기도구 셋 (three 길). 모양·그림·재질은 `look/stationery.ts`의 scene 노드 한 벌이다 */
const single = (node: Parameters<typeof homeThreeObject>[0]): DeskStationery => ({ group: homeThreeObject(node) as Group });

/** 연필과 펜을 꽂은 연필꽂이. 원점은 컵 바닥 가운데 */
export const createPencilCup = (): DeskStationery => single(pencilCupNode());

/** 책상에 눕혀 둔 쓰던 연필. 원점은 연필 가운데 밑, 돌림 0이면 촉이 +x(오른쪽) */
export const createLoosePencil = (): DeskStationery => single(loosePencilNode());

/** 종이 띠를 두른 흰 지우개. 원점은 바닥 가운데, 돌림 0이면 긴 쪽이 x */
export const createEraser = (): DeskStationery => single(eraserNode());
