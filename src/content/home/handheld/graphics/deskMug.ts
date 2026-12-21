import { type Group, type Mesh, Vector3 } from 'three';
import { mugNodes } from '../look/mug';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode } from './homeThree';

export { GLAZE, MUG, glazeV, mugBodyGeometry, mugProfile, printLayout, type PrintGlyph } from '../look/mug';

export interface DeskMug {
  readonly group: Group;
  /** 김 판 (추상화 보기는 숨긴다) */
  readonly steam: Mesh;
}

/**
 * 커피 머그잔과 김 (three 길). 모양·그림·재질과 김 움직임은 `look/mug.ts`의 scene 노드 한 벌이고,
 * 김은 그릴 때마다 시간을 넣고 카메라 쪽으로 돌려 three 객체에 옮긴다.
 */
export function createDeskMug(): DeskMug {
  const nodes = mugNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const steam = homeThreeFind(nodes.steam) as Mesh;
  steam.raycast = () => {};
  const toCamera = new Vector3();
  steam.onBeforeRender = (_renderer, _scene, camera) => {
    // 원통 빌보드: 부모(머그) 좌표에서 카메라 쪽 방향으로 판 앞(−y)을 돌린다
    const parent = steam.parent;
    if (!parent) return;
    parent.worldToLocal(camera.getWorldPosition(toCamera));
    nodes.steamPose(performance.now() / 1000, toCamera.x, toCamera.y);
    syncHomeThreeNode(nodes.steam);
    steam.updateMatrixWorld();
  };
  return { group, steam };
}
