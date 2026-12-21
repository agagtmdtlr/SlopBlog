import type { Group } from 'three';
import { magazineNodes } from '../look/magazine';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { homeThreeMaterialOf, homeThreeObject } from './homeThree';
import type { PbrMaterial } from './pbr';

export { MAGAZINE, drawMagazineCover } from '../look/magazine';

export interface DeskMagazine {
  readonly group: Group;
  /** 표지 사진을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 재질 슬롯: 표지(그림은 그대로), 종이 옆면 */
  readonly slots: DeskSlots;
}

/** 책상 위 잡지 (three 길). 모양·그림·재질은 `look/magazine.ts`의 scene 노드 한 벌이다 */
export function createDeskMagazine(title: string): DeskMagazine {
  const nodes = magazineNodes(title);
  const group = homeThreeObject(nodes.group) as Group;
  const slots: DeskSlots = {
    magazineCover: deskSlot('magazineCover', homeThreeMaterialOf(nodes.cover.material) as PbrMaterial),
    magazinePages: deskSlot('magazinePages', homeThreeMaterialOf(nodes.pages.material) as PbrMaterial),
  };
  return { group, loaded: nodes.loaded, slots };
}
