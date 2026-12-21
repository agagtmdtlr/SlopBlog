import type { Group } from 'three';
import { cassettesNode, type CassetteStack } from '../look/cassettes';
import { homeThreeObject } from './homeThree';

export { CASSETTES, CASSETTE_STACKS, cassettesGeometry, cassettesSpec, drawCassetteAtlas, stackBases, stackCorners, stackHeight } from '../look/cassettes';
export type { CassetteItem, CassetteStack } from '../look/cassettes';

export interface DeskCassettes {
  readonly group: Group;
}

/** 카세트테이프 더미 하나 (three 길). 모양·그림·재질은 `look/cassettes.ts`의 scene 노드 한 벌이다 */
export function createDeskCassettes(stack: CassetteStack = 'radio'): DeskCassettes {
  return { group: homeThreeObject(cassettesNode(stack)) as Group };
}
