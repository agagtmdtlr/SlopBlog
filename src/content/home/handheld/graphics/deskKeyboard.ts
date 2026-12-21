import type { Group, Mesh } from 'three';
import type { Mesh as SceneMesh } from '../../../../lib/scene';
import { keyboardNodes } from '../look/keyboard';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { homeThreeFind, homeThreeMaterialOf, homeThreeObject, syncHomeThreeNode } from './homeThree';
import type { PbrMaterial } from './pbr';

export { KEYBOARD, KEY_AREA, drawKeycaps, keyboardLayout, keyboardSize, keycapGeometry, topCaseOpening } from '../look/keyboard';

/** 책상 위 옛 키보드와 누를 수 있는 키캡 */
export interface DeskKeyboard {
  readonly group: Group;
  /** 누를 수 있는 키캡 메시 (레이캐스트 대상). `userData.key`에 키가 있다. */
  readonly keys: readonly Mesh[];
  /** 키캡을 누르고 있는지 정한다. 움직임은 `update`가 따라간다. */
  hold(key: Mesh, held: boolean): void;
  /** 키 움직임을 한 프레임 나아간다. 아직 움직이는 중이면 true */
  update(dt: number): boolean;
  /** 재질 슬롯: 몸통 케이스, 키캡(글자 그림은 그대로) */
  readonly slots: DeskSlots;
}

/** 책상 위 옛 키보드 (three 길). 모양·그림·재질과 키 누르기는 `look/keyboard.ts`의 scene 노드 한 벌이고, 움직인 키캡만 three 객체에 옮긴다 */
export function createDeskKeyboard(): DeskKeyboard {
  const nodes = keyboardNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const keys = nodes.caps.map((cap) => homeThreeFind(cap) as Mesh);
  const sceneCap = new Map<Mesh, SceneMesh>(keys.map((key, i) => [key, nodes.caps[i]]));
  return {
    group,
    keys,
    slots: {
      keyboardCase: deskSlot('keyboardCase', homeThreeMaterialOf(nodes.caseMaterial) as PbrMaterial),
      keyboardKeys: deskSlot('keyboardKeys', homeThreeMaterialOf(nodes.capMaterial) as PbrMaterial),
    },
    hold(key, held) {
      const cap = sceneCap.get(key);
      if (cap) nodes.hold(cap, held);
    },
    update: (dt) => nodes.update(dt, syncHomeThreeNode),
  };
}
