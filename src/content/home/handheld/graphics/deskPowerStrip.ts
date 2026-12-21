import type { Group } from 'three';
import { powerStripNode } from '../look/powerStrip';
import { homeThreeObject } from './homeThree';

export { POWER_STRIP, chargerCablePoints, cordPoints, powerStripGeometry, powerSwatchUv, type PowerSwatch } from '../look/powerStrip';

export interface DeskPowerStrip {
  readonly group: Group;
}

/** 충전기가 꽂힌 2구 멀티탭과 감긴 충전 케이블 (three 길). 모양·재질은 `look/powerStrip.ts`의 scene 노드 한 벌이다 */
export function createDeskPowerStrip(): DeskPowerStrip {
  return { group: homeThreeObject(powerStripNode()) as Group };
}
