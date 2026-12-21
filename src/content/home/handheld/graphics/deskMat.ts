import type { Group } from 'three';
import { deskMatNodes } from '../look/deskMat';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { homeThreeMaterialOf, homeThreeObject } from './homeThree';
import type { PbrMaterial } from './pbr';

export { DESK_MAT } from '../look/deskMat';

export interface DeskMat {
  readonly group: Group;
  /** 그림을 다 칠했을 때. 지금은 만들 때 바로 칠하므로 곧 풀린다 (부르는 쪽이 다시 그린다) */
  readonly loaded: Promise<void>;
  /** 재질 슬롯: 인쇄면 (그림은 그대로) */
  readonly slots: DeskSlots;
}

/** 데스크 매트 (three 길). 모양·그림·재질은 `look/deskMat.ts`의 scene 노드 한 벌이다 */
export function createDeskMat(): DeskMat {
  const nodes = deskMatNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const loaded = Promise.resolve();
  return { group, loaded, slots: { deskMatPrint: deskSlot('deskMatPrint', homeThreeMaterialOf(nodes.print.material) as PbrMaterial) } };
}
