import { DoubleSide, type Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { WindowNodes } from '../look/window';
import { WINDOW } from '../look/room';
import { homeThreeFind, syncHomeThreeNode } from './homeThree';

export { SASH_MOTION, WINDOW_TRIM, stepSash, sweep, windowGeometries, type SashState } from '../look/window';

/** 미닫이 창 한 벌과 끌어 여닫기 */
export interface DeskWindow {
  readonly group: Group;
  /**
   * 끌어 여닫을 때 레이캐스트로 고르는 판: 창 구멍 전체를 덮는 보이지 않는 판 (창틀 방 쪽 끝). 창이 열려 오른쪽 짝이 앞 짝 뒤에 숨어도,
   * 커튼 너머여도 창 어디를 눌러도 잡힌다.
   */
  readonly handle: Mesh;
  /** 움직이는 짝 가운데가 닫힘(0)·끝까지 열림(1)일 때 자리 (창 그룹 좌표). 끄는 방향을 화면에서 잴 때 쓴다 */
  readonly track: readonly [Vector3, Vector3];
  /** 지금 열린 몫 (0 닫힘 ~ 1) */
  readonly open: number;
  /** 열린 몫 `target`으로 끈다 (0~1 밖은 끝에 맞춘다) */
  drag(target: number): void;
  /** 손을 놓는다 (남은 빠르기로 조금 미끄러진다) */
  release(): void;
  /** 움직임을 `dt`초 푼다. 아직 움직이면 true */
  update(dt: number): boolean;
}

/** 미닫이 창 한 벌 (three 길). 모양·재질·여닫기는 `look/window.ts`의 scene 노드 한 벌(방 트리 안, 거울이 이미 지었다)이고, 끌기 고르기 판만 three 길에 있다 */
export function createDeskWindow(nodes: WindowNodes): DeskWindow {
  const group = homeThreeFind(nodes.root) as Group;

  // 고르기 판: 판 좌표 x를 보는 판 (판의 가로 → 판 y, 세로 → 판 z, 법선 → 판 x)
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  const toBoard = new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const handleShape = new PlaneGeometry(y1 - y0, z1 - z0).applyMatrix4(toBoard).translate(WINDOW.wallX - WINDOW.frame.depth[0], (y0 + y1) / 2, (z0 + z1) / 2);
  const handle = new Mesh(handleShape, new MeshBasicMaterial({ side: DoubleSide }));
  handle.name = 'window-handle';
  // 그리지 않는다 (레이캐스트는 `visible`을 보지 않는다)
  handle.visible = false;
  group.add(handle);

  const track = [new Vector3(...nodes.track[0].toTuple()), new Vector3(...nodes.track[1].toTuple())] as const;
  return {
    group,
    handle,
    track,
    get open() {
      return nodes.open;
    },
    drag: (target) => nodes.drag(target),
    release: () => nodes.release(),
    update(dt) {
      const moving = nodes.update(dt);
      syncHomeThreeNode(nodes.sash);
      return moving;
    },
  };
}
