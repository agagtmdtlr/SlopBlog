import type { Group, Object3D } from 'three';
import { clockNodes } from '../look/clock';
import { homeThreeFind, homeThreeObject } from './homeThree';

export { CLOCK, drawClockDisplay } from '../look/clock';

export interface DeskClock {
  readonly group: Group;
  /** 숫자 창 (피사계 심도가 이 자리를 선명하게 둔다) */
  readonly display: Object3D;
  /** 이 시각으로 숫자 창을 맞춘다. 보이는 것이 바뀌었으면 참이다 (그때만 다시 그리면 된다). `blink`가 거짓이면 콜론이 깜빡이지 않는다. */
  update(time: Date, blink: boolean): boolean;
}

/** 책상 위 디지털 탁상 시계 (three 길). 모양·그림·재질과 숫자 창 다시 그리기는 `look/clock.ts`의 scene 노드 한 벌이다 */
export function createDeskClock(floorZ: number): DeskClock {
  const nodes = clockNodes(floorZ);
  const group = homeThreeObject(nodes.group) as Group;
  return { group, display: homeThreeFind(nodes.display), update: nodes.update };
}
