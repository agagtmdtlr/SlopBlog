import { type Group, Vector3 } from 'three';
import { CEILING_LIGHT_CENTER as CENTER, ceilingLightNodes } from '../look/ceilingLight';
import { homeThreeObject } from './homeThree';

export { CEILING_LIGHT, CEILING_LIGHT_AREA } from '../look/ceilingLight';

/** 빛이 나오는 자리 (판 좌표): 갓 가운데쯤 */
export const CEILING_LIGHT_CENTER = new Vector3(CENTER.x, CENTER.y, CENTER.z);

export interface CeilingLight {
  readonly group: Group;
  /** 빛이 나오는 자리 (판 좌표, `group`의 부모 기준) */
  readonly center: Vector3;
  /** 유리 갓이 스스로 내는 빛 (선형 RGB, `value`에 적는다). 갓 재질이 이 객체를 함께 참조하므로 값을 고치면 바로 따른다 */
  readonly glow: { readonly value: number[] };
}

/** 천장 등 (three 길). 모양·재질은 `look/ceilingLight.ts`의 scene 노드 한 벌이다 */
export function createCeilingLight(): CeilingLight {
  const nodes = ceilingLightNodes();
  return { group: homeThreeObject(nodes.root) as Group, center: CEILING_LIGHT_CENTER, glow: nodes.glow };
}
