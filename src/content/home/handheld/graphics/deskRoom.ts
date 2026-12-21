import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { profiler } from '../../../../lib/profiler';
import { roomNodes } from '../look/deskRoom';
import { createDeskCurtain } from './deskCurtain';
import { createDeskWindow, type DeskWindow } from './deskWindow';
import { homeThreeFind, homeThreeMaterialOf, homeThreeObject } from './homeThree';
import { createOutsideView } from './outsideView';
import { flushWindowMask } from './windowLight';

import { DESK_ROOM } from '../look/deskRoom';

export { DESK_ROOM };

const DESK_SKY = DESK_ROOM.sky;

export interface DeskRoom {
  readonly group: Group;
  /** 미닫이 창 (끌어 여닫는다, `deskWindow.ts`) */
  readonly window: DeskWindow;
  /** 커튼 무늬 그림을 다 칠했을 때 (못 불러와도 풀린다) */
  readonly loaded: Promise<void>;
  /** 커튼·창밖 나뭇가지가 바람에 흔들린다 (초). 부르지 않으면 멈춰 있다 */
  update(seconds: number): void;
}

/**
 * 책상을 둘러싼 방 (three 길). 벽·창·커튼 봉·하늘 판은 `look/deskRoom.ts`의 scene 노드 한 벌이고,
 * 커튼 자락(`deskCurtain.ts`, 조명 단계 H4에서 옮긴다)과 창밖 풍경(`outsideView.ts`, 직접 짠 셰이더)은 three 길이 붙인다.
 */
export function createDeskRoom(): DeskRoom {
  const nodes = roomNodes();
  const group = homeThreeObject(nodes.root) as Group;
  const deskWindow = createDeskWindow(nodes.window);

  // 커튼 자락
  // 커튼 자락: 그리는 차례(묶기·반투명 차례)가 전과 같게 하늘 판 앞에 끼운다
  const curtain = createDeskCurtain();
  const skyPanel = homeThreeFind(nodes.sky) as Mesh;
  group.add(curtain.group);
  group.children.pop();
  group.children.splice(group.children.indexOf(skyPanel), 0, curtain.group);

  // 창밖 이웃 지붕·전깃줄·나뭇가지 (하늘 판 앞)
  const texture = (homeThreeMaterialOf(nodes.skyMaterial) as MeshBasicMaterial).map!;
  const view = createOutsideView({ texture, mesh: skyPanel, width: DESK_SKY.width, height: DESK_SKY.height, brightness: DESK_SKY.brightness });
  group.add(view.group);
  // 잎 그늘을 창빛 그림에 넣는다 (그림을 먼저 만들었으면 여기서 다시 합친다)
  flushWindowMask();

  group.traverse((mesh) => (mesh.castShadow = false));
  // 창밖 풍경은 추상화에서 숨기고, 와이어·노멀 보기에서는 집·나뭇가지·잎 메시를 보인다 (docs/tools/editor.md "렌더 모드")
  view.group.traverse((mesh) => Object.assign(mesh.userData, { layoutHidden: true, debugDrawn: true }));
  return {
    group,
    window: deskWindow,
    loaded: curtain.loaded,
    update(seconds) {
      profiler.time('branch', () => view.update(seconds));
      // 커튼 그늘을 다시 그리면 잎 그늘도 함께 합쳐지고, 아니면 잎 그늘만 합친다
      curtain.update(seconds);
      flushWindowMask();
    },
  };
}
