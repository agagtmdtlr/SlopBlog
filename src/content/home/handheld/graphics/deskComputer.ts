import type { Group } from 'three';
import { computerNode } from '../look/computer';
import { homeThreeObject } from './homeThree';

export { COMPUTER } from '../look/computer';

export interface DeskComputer {
  readonly group: Group;
}

/** 가로형 컴퓨터 본체 (three 길). 모양·그림·재질은 `look/computer.ts`의 scene 노드 한 벌이다 */
export function createDeskComputer(): DeskComputer {
  return { group: homeThreeObject(computerNode()) as Group };
}
