import { TUNED } from '../tuning';

/**
 * 책상 소품의 기준 자리 (튜닝 `objects`, 배치 파일 `layout.json`, docs/lib/sceneObjects.md): 눕힌 책상 판 좌표의 x·y, 판 법선 둘레로 돌린 각, 고른 크기, 책상 윗면에서 들어 올린 높이.
 * 편집기의 오브젝트 모드에서 끌어 바꾸고 배치 파일에 저장한다.
 */
export type DeskPlacement = readonly [x: number, y: number, turn: number, scale: number, lift: number];

/** 배치 파일에 둔 책상 소품 id (종류 이름과 같다) */
export type DeskPropId = 'magazine' | 'keyboard' | 'discs' | 'earphones';

/** 지금 튜닝의 기준 자리 */
export const deskPlacement = (id: DeskPropId): DeskPlacement => TUNED.objects[id] as unknown as DeskPlacement;
