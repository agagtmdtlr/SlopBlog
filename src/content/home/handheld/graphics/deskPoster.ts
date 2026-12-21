import type { Group } from 'three';
import { posterNode, type PosterArt } from '../look/poster';
import { homeThreeObject } from './homeThree';

export { POSTER, drawHeroPoster, drawRingsPoster, posterGeometry, type PosterArt } from '../look/poster';

export interface DeskPoster {
  readonly group: Group;
}

/** 벽에 붙인 포스터 한 장 (three 길). 모양·그림·재질은 `look/poster.ts`의 scene 노드 한 벌이다 */
export function createDeskPoster(art: PosterArt): DeskPoster {
  return { group: homeThreeObject(posterNode(art)) as Group };
}
