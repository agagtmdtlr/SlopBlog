import type { Group } from 'three';
import { airconNode } from '../look/aircon';
import { homeThreeObject } from './homeThree';

export { AIRCON, airconFrontZ, airconProfile, hosePath } from '../look/aircon';

export interface DeskAircon {
  readonly group: Group;
}

/** 벽걸이 에어컨 (three 길). 모양·재질은 `look/aircon.ts`의 scene 노드 한 벌이다 */
export function createDeskAircon(): DeskAircon {
  return { group: homeThreeObject(airconNode()) as Group };
}
