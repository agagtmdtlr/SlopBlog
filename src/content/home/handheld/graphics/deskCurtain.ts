import type { Group } from 'three';
import type { CurtainNodes } from '../look/curtain';
import { homeThreeFind } from './homeThree';
import { animateCurtainShadow } from './windowLight';

export { CURTAIN, PRINT, curtainNodes, curtainPanel, gust, windAt, type CurtainNodes, type CurtainPanel } from '../look/curtain';

/**
 * 창가 커튼의 three 길 짝 (모양·재질·바람은 `look/curtain.ts` 한 벌, 방 노드에 든다): 커튼 노드의 three 무리를 쥐고, 천이 움직이면 책상에 비친 커튼 그늘을
 * 창빛 가림 그림에 다시 그린다 (`animateCurtainShadow`). 꼭짓점은 보기가 그리기 전에 `syncHomeThree`로 옮긴다.
 */
export interface DeskCurtain {
  readonly group: Group;
  /** 무늬 그림을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 바람에 흔들린다 (초). 부르지 않으면 바람 없이 늘어진 모양 그대로다 */
  update(seconds: number): void;
}

export function createDeskCurtain(nodes: CurtainNodes): DeskCurtain {
  return {
    group: homeThreeFind(nodes.root) as Group,
    loaded: nodes.loaded,
    update(seconds) {
      const shadows = nodes.update(seconds);
      if (shadows) animateCurtainShadow(shadows);
    },
  };
}
