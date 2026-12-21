import type { Group } from 'three';
import { calendarNodes } from '../look/calendar';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { homeThreeMaterialOf, homeThreeObject } from './homeThree';
import type { PbrMaterial } from './pbr';

export { CALENDAR, drawCalendarSheet } from '../look/calendar';

export interface DeskCalendar {
  readonly group: Group;
  /** 재질 슬롯: 달력 종이 (그림은 그대로) */
  readonly slots: DeskSlots;
  /** 이 시각의 날짜로 장을 고친다. 날이 바뀌어 다시 그렸으면 참 */
  update(time: Date): boolean;
}

/** 책상 위 스탠드 달력 (three 길). 모양·그림·재질과 장 고치기는 `look/calendar.ts`의 scene 노드 한 벌이다 */
export function createDeskCalendar(): DeskCalendar {
  const nodes = calendarNodes();
  const group = homeThreeObject(nodes.group) as Group;
  return { group, update: nodes.update, slots: { calendarPaper: deskSlot('calendarPaper', homeThreeMaterialOf(nodes.paper) as PbrMaterial) } };
}
