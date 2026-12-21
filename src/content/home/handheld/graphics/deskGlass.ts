import type { Group, Mesh } from 'three';
import { glassNodes } from '../look/glass';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode } from './homeThree';

export { GLASS, ICE, glassProfile, iceBob, iceGeometry, waterLevel } from '../look/glass';

/**
 * 물컵 (three 길). 모양·재질과 얼음 출렁임은 `look/glass.ts`의 scene 노드 한 벌이고,
 * 얼음은 그리기 직전에 시각으로 자세를 정해 three 객체에 옮긴다 (머그 김·선풍기처럼).
 */
export function createDeskGlass(): Group {
  const nodes = glassNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const ice = homeThreeFind(nodes.ice) as Mesh;
  ice.onBeforeRender = () => {
    nodes.iceTick(performance.now() / 1000);
    syncHomeThreeNode(nodes.ice);
    ice.updateMatrixWorld();
  };
  return group;
}
