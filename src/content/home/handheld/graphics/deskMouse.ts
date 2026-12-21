import { type Group, Matrix4, type Mesh, Plane, Ray, Vector3 } from 'three';
import type { Mesh as SceneMesh } from '../../../../lib/scene';
import { mouseNodes } from '../look/mouse';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { homeThreeFind, homeThreeMaterialOf, homeThreeObject, syncHomeThreeNode } from './homeThree';
import type { PbrMaterial } from './pbr';

export {
  MOUSE,
  bodyWallProfile,
  bootProfile,
  buttonEdgeDistance,
  buttonFront,
  buttonGeometry,
  buttonTopHeight,
  cablePoints,
  clampSlide,
  grimeAt,
  grimePixels,
  halfWidthAt,
  outlinePoint,
  outlineRadius,
  screenToSlide,
  slideToScreen,
  surfaceHeight,
} from '../look/mouse';

/** 책상 위 볼 마우스와 누를 수 있는 버튼 둘 */
export interface DeskMouse {
  readonly group: Group;
  /** 누를 수 있는 버튼 메시 (레이캐스트 대상) */
  readonly buttons: readonly Mesh[];
  /** 잡아 끌 수 있는 메시: 몸체·바닥 판·버튼·꼭지 (레이캐스트 대상, 버튼 포함) */
  readonly grabbables: readonly Mesh[];
  /** 버튼을 누르고 있는지 정한다. 움직임은 `update`가 따라간다 */
  hold(button: Mesh, held: boolean): void;
  /** 잡기: 포인터가 마우스에 닿은 자리(월드)를 기억한다. 끄는 동안 그 높이의 책상과 나란한 면 위로 움직인다 */
  grab(point: Vector3): void;
  /** 끌기: 잡은 자리에서 광선(월드)이 옮겨 간 만큼 마우스를 옮긴다 (범위 안으로 자른다). 자리가 바뀌었으면 true */
  drag(ray: Ray): boolean;
  /** 놓기: 지금 자리에 그대로 둔다 */
  drop(): void;
  /** 끌어 옮긴 자리를 바로 정한다 (범위 안으로 자른다). 자리가 바뀌었으면 true */
  place(x: number, y: number): boolean;
  /** 놓인 자리에서 끌어 옮긴 거리 (마우스 제 좌표 x, y) */
  readonly slide: { readonly x: number; readonly y: number };
  /** 버튼 움직임을 한 프레임 나아간다. 아직 움직이는 중이면 true */
  update(dt: number): boolean;
  /** 재질 슬롯: 몸체와 버튼이 함께 쓴다 */
  readonly slots: DeskSlots;
}

/**
 * 책상 위 볼 마우스 (three 길). 모양·그림·재질과 끌기·누르기는 `look/mouse.ts`의 scene 노드 한 벌이고,
 * 잡은 자리와 광선을 마우스 좌표로 바꾸는 셈만 three로 하고 움직인 노드·선 관을 three 객체에 옮긴다.
 */
export function createDeskMouse(): DeskMouse {
  const nodes = mouseNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const buttons = nodes.buttons.map((button) => homeThreeFind(button) as Mesh);
  const sceneButton = new Map<Mesh, SceneMesh>(buttons.map((button, i) => [button, nodes.buttons[i]]));
  const moveTo = (x: number, y: number): boolean => {
    if (!nodes.moveTo(x, y)) return false;
    syncHomeThreeNode(nodes.body);
    syncHomeThreeNode(nodes.cable);
    return true;
  };

  // 끌기: 잡은 자리를 마우스 놓인 자리(`group`) 좌표로 두고, 그 높이의 면(z = 잡은 높이)과 광선이 만나는 곳까지 옮긴다
  const grabAt = new Vector3();
  const grabSlide = { x: 0, y: 0 };
  const toLocal = new Matrix4();
  const localRay = new Ray();
  const plane = new Plane(new Vector3(0, 0, 1), 0);
  const hit = new Vector3();
  let grabbing = false;
  return {
    group,
    buttons,
    grabbables: nodes.grabbables.map((mesh) => homeThreeFind(mesh) as Mesh),
    slide: nodes.slide,
    slots: { mouseBody: deskSlot('mouseBody', homeThreeMaterialOf(nodes.bodyMaterial) as PbrMaterial, homeThreeMaterialOf(nodes.buttonMaterial) as PbrMaterial) },
    hold(button, isHeld) {
      const scene = sceneButton.get(button);
      if (scene) nodes.hold(scene, isHeld);
    },
    grab(point) {
      group.updateWorldMatrix(true, false);
      grabAt.copy(point).applyMatrix4(toLocal.copy(group.matrixWorld).invert());
      grabSlide.x = nodes.slide.x;
      grabSlide.y = nodes.slide.y;
      plane.constant = -grabAt.z;
      grabbing = true;
    },
    drag(ray) {
      if (!grabbing) return false;
      group.updateWorldMatrix(true, false);
      localRay.copy(ray).applyMatrix4(toLocal.copy(group.matrixWorld).invert());
      if (!localRay.intersectPlane(plane, hit)) return false;
      return moveTo(grabSlide.x + hit.x - grabAt.x, grabSlide.y + hit.y - grabAt.y);
    },
    place: moveTo,
    drop() {
      grabbing = false;
    },
    update: (dt) => nodes.update(dt, syncHomeThreeNode),
  };
}
