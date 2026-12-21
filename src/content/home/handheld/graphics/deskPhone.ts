import type { Group } from 'three';
import { phoneNodes } from '../look/phone';
import { homeThreeObject } from './homeThree';

export { PHONE, drawLockScreen, lockText, phoneCaseGeometry, phoneCaseSpec, phoneGlass, phoneGlassGeometry, type LockText } from '../look/phone';

export interface DeskPhone {
  readonly group: Group;
  /** 이 시각으로 잠금 화면을 맞춘다. 분·날짜가 바뀌어 다시 그렸으면 참 */
  update(time: Date): boolean;
}

/** 화면이 위를 보게 눕힌 스마트폰 (three 길). 모양·그림·재질과 잠금 화면 다시 그리기는 `look/phone.ts`의 scene 노드 한 벌이다 */
export function createDeskPhone(): DeskPhone {
  const nodes = phoneNodes();
  return { group: homeThreeObject(nodes.group) as Group, update: nodes.update };
}
