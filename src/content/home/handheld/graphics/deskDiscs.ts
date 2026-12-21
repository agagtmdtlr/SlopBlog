import type { Group } from 'three';
import { discsNodes } from '../look/discs';
import type { DeskPlacement } from './deskPlacement';
import { homeThreeObject, syncHomeThreeNode } from './homeThree';

export { DISCS, discPileItems, pileSupports } from '../look/discs';

/** 디스크 무더기 (책상 판 위 `floorZ`에 놓는다) */
export interface DeskDiscs {
  readonly group: Group;
  /** 라벨 사진을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 무더기 가운데와 잡지·게임기 자리로 다시 떨어뜨려 쌓는다 (편집기에서 옮길 때). 메시는 그대로 두고 자리만 바꾼다 */
  place(center: DeskPlacement, magazine: DeskPlacement, handheld?: DeskPlacement): void;
}

/** 디스크 무더기 (three 길). 모양·그림·재질과 쌓는 자리는 `look/discs.ts`의 scene 노드 한 벌이다 */
export function createDeskDiscs(floorZ: number): DeskDiscs {
  const nodes = discsNodes(floorZ);
  const group = homeThreeObject(nodes.root) as Group;
  const place = (center: DeskPlacement, magazine: DeskPlacement, handheld?: DeskPlacement) => {
    nodes.place(center, magazine, handheld);
    nodes.pieces.forEach(syncHomeThreeNode);
  };
  return { group, loaded: nodes.loaded, place };
}
