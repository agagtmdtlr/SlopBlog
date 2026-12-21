import type { Group } from 'three';
import { plantNode } from '../look/plant';
import { homeThreeObject } from './homeThree';

export { PLANT, PLANT_LEAVES, leafBase, leafCenter, plantGeometry, plantSwatchUv, potHeight, potOuter, potProfile, type PlantLeaf, type PlantSwatch } from '../look/plant';

export interface DeskPlant {
  readonly group: Group;
}

/** 라디오 위 작은 화분 (three 길). 모양·그림·재질은 `look/plant.ts`의 scene 노드 한 벌이다 */
export function createDeskPlant(): DeskPlant {
  return { group: homeThreeObject(plantNode()) as Group };
}
