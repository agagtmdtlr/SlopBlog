import type { Group } from 'three';
import { gamepadNode } from '../look/gamepad';
import { homeThreeObject } from './homeThree';

export { GAMEPAD, cableExit, gamepadCablePoints, gamepadGeometry, gamepadSwatchUv, gamepadTop, type GamepadSwatch } from '../look/gamepad';

export interface DeskGamepad {
  readonly group: Group;
}

/** 줄이 달린 레트로 게임 컨트롤러 (three 길). 모양·그림·재질은 `look/gamepad.ts`의 scene 노드 한 벌이다 */
export function createDeskGamepad(): DeskGamepad {
  return { group: homeThreeObject(gamepadNode()) as Group };
}
