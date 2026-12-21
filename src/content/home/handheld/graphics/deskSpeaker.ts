import type { Group, Mesh } from 'three';
import { speakerNodes } from '../look/speaker';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode } from './homeThree';

export { SPEAKER } from '../look/speaker';

export interface DeskSpeaker {
  readonly group: Group;
  /** 누르면 음악을 켜고 끄는 메시 (몸체·그릴·손잡이) */
  readonly pickables: readonly Mesh[];
  /** 음악이 켜졌는지: 음량 손잡이가 그쪽으로 돈다 */
  setOn(on: boolean): void;
  /** 손잡이를 `dt`초 돌린다. 아직 도는 중이면 `true` */
  update(dt: number): boolean;
}

/** 컴퓨터 스피커 (three 길). 모양·그림·재질과 손잡이 돌림은 `look/speaker.ts`의 scene 노드 한 벌이고, 돈 손잡이만 three 객체에 옮긴다 */
export function createDeskSpeaker(): DeskSpeaker {
  const nodes = speakerNodes();
  const group = homeThreeObject(nodes.group) as Group;
  return {
    group,
    pickables: nodes.pickables.map((mesh) => homeThreeFind(mesh) as Mesh),
    setOn: nodes.setOn,
    update(dt) {
      if (!nodes.update(dt)) return false;
      syncHomeThreeNode(nodes.knobPivot);
      return true;
    },
  };
}
