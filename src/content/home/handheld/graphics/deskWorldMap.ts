import type { Group } from 'three';
import { worldMapNode } from '../look/worldMapPoster';
import { homeThreeObject } from './homeThree';

export { WORLD_MAP_POSTER, drawWorldMapPoster, tearDepth, worldMapGeometry, worldMapLift, worldMapRect } from '../look/worldMapPoster';

export interface DeskWorldMap {
  readonly group: Group;
}

/** 세계 지도 포스터 (three 길). 모양·그림·재질과 둘레 소품은 `look/worldMapPoster.ts`의 scene 노드 한 벌이다 */
export function createDeskWorldMap(): DeskWorldMap {
  return { group: homeThreeObject(worldMapNode()) as Group };
}
