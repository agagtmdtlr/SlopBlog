import type { Group, Mesh } from 'three';
import { radioNodes } from '../look/radio';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode, syncHomeThreeUnlit } from './homeThree';

export { RADIO } from '../look/radio';

export interface DeskRadio {
  readonly group: Group;
  /** 누르면 음악을 켜고 끄는 메시 (몸통·그릴·눈금판·손잡이) */
  readonly pickables: readonly Mesh[];
  /** 음악이 켜졌는지: 눈금판 불, 바늘, 손잡이가 그쪽으로 간다 */
  setOn(on: boolean): void;
  /** `dt`초 움직인다. 아직 움직이는 중이면 `true` */
  update(dt: number): boolean;
}

/** 나무 탁상 라디오 (three 길). 모양·그림·재질과 움직임은 `look/radio.ts`의 scene 노드 한 벌이고, 움직인 노드·불빛 색만 three 객체에 옮긴다 */
export function createDeskRadio(): DeskRadio {
  const nodes = radioNodes();
  const group = homeThreeObject(nodes.group) as Group;
  return {
    group,
    pickables: nodes.pickables.map((mesh) => homeThreeFind(mesh) as Mesh),
    setOn: nodes.setOn,
    update(dt) {
      if (!nodes.update(dt)) return false;
      for (const node of nodes.moving) syncHomeThreeNode(node);
      syncHomeThreeUnlit(nodes.glow);
      return true;
    },
  };
}
