import type { Group, Mesh } from 'three';
import { fanNodes } from '../look/fan';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode } from './homeThree';

export { FAN, baseGeometry, fanOutline, fanSpeedStep, guardBack, guardFront, guardGeometry, rotorGeometry } from '../look/fan';

export interface DeskFan {
  readonly group: Group;
  /** 누를 수 있는 메시 (몸·철망·날개, `handheldView.ts`의 레이캐스트) */
  readonly pickables: readonly Mesh[];
  /** 켜져 있는지 (처음엔 켜져 있다) */
  readonly on: boolean;
  /** 켜고 끈다. 바뀐 뒤 켜져 있는지를 돌려준다 */
  toggle(): boolean;
}

/**
 * 작은 바닥 선풍기 (three 길). 모양·재질·날개 돌림은 `look/fan.ts`의 scene 노드 한 벌이고,
 * 날개는 그리기 직전에 자세를 고쳐 three 객체에 옮긴다 (장면 갱신 고리 없이 스스로 돈다).
 */
export function createDeskFan(): DeskFan {
  const { group: node, rotor: rotorNode, motion } = fanNodes();
  const group = homeThreeObject(node) as Group;
  const rotor = homeThreeFind(rotorNode) as Mesh;
  rotor.onBeforeRender = () => {
    motion.pose(performance.now());
    syncHomeThreeNode(rotorNode);
    rotor.updateMatrixWorld(true);
  };
  const pickables: Mesh[] = [];
  group.traverse((object) => {
    if ((object as Mesh).isMesh) pickables.push(object as Mesh);
  });
  return {
    group,
    pickables,
    get on() {
      return motion.on;
    },
    toggle: () => motion.toggle(),
  };
}
