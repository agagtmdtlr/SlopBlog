import type { Group } from 'three';
import { monitorDecalsNode } from '../look/monitorDecalMesh';
import { homeThreeObject } from './homeThree';

export { DECAL_MATERIAL } from '../look/monitorDecalMesh';

/** 배치 이름(`monitor`, `monitor2`)의 스티커 묶음 (three 길). 모양·그림·재질은 `look/monitorDecalMesh.ts`의 scene 노드다 */
export function createMonitorDecals(id: string): Group | null {
  const node = monitorDecalsNode(id);
  return node ? (homeThreeObject(node) as Group) : null;
}
