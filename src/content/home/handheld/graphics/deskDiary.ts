import type { Group } from 'three';
import { diaryNode } from '../look/diary';
import { homeThreeObject } from './homeThree';

export { DIARY, DIARY_COLORS, DIARY_YEAR, diaryCorners, diaryGeometry, diarySpec, diaryTop, drawDiaryAtlas, drawDiaryRoughness } from '../look/diary';

export interface DeskDiary {
  readonly group: Group;
}

/** 포켓 다이어리 (three 길). 모양·그림·재질은 `look/diary.ts`의 scene 노드 한 벌이다 */
export function createDeskDiary(): DeskDiary {
  return { group: homeThreeObject(diaryNode()) as Group };
}
