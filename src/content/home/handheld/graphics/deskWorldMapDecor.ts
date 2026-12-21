import type { Group } from 'three';
import { worldMapDecorNode } from '../look/worldMapDecor';
import { homeThreeObject } from './homeThree';

export { DECOR, DECOR_CELLS, bulbGeometry, bulbSpots, decorGeometry, drawDecorAtlas, photoCorners, wireAt, wirePoint, type PhotoScene } from '../look/worldMapDecor';

export interface WorldMapDecor {
  readonly group: Group;
}

/** 포스터 둘레 소품 한 무리 (three 길). 모양·그림·재질은 `look/worldMapDecor.ts`의 scene 노드 한 벌이다 */
export function createWorldMapDecor(): WorldMapDecor {
  return { group: homeThreeObject(worldMapDecorNode()) as Group };
}
