import type { Group } from 'three';
import { stickyPadsNode } from '../look/stickyPads';
import { homeThreeObject } from './homeThree';

export { PAD_DOODLE, STICKY_PADS, drawStickyPadsAtlas, stickyPadLayers, stickyPadsGeometry, stickyPadsSpec } from '../look/stickyPads';

export interface DeskStickyPads {
  readonly group: Group;
}

/** 포스트잇 더미 (three 길). 모양·그림·재질은 `look/stickyPads.ts`의 scene 노드 한 벌이다 */
export function createDeskStickyPads(): DeskStickyPads {
  return { group: homeThreeObject(stickyPadsNode()) as Group };
}
