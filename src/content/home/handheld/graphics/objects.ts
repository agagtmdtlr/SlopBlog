import { AdditiveBlending, Color, InstancedMesh, Mesh, MeshToonMaterial, type Object3D, Vector2, Vector3 } from 'three';
import type { EditableObject } from '../../../../lib/editable';
import type { PickTarget } from '../../../../lib/editable/graphics/pixelPicker';
import { pbrNodeModule, usePbrBackend } from './pbr';
import { roundTo, viewTarget, type MainCamera } from '../cameraLayout';
import { HOME_TUNING, TUNED } from '../tuning';
import { deskGroup } from './deskObjects';
import { createDeskScene, type DeskScene } from './deskScene';
import { newCanvas } from '../../canvasArt';

/**
 * 편집기의 추상화 보기(`src/layout/`, docs/tools/abstractView.md)가 가져오는 메인 페이지 등록부. 추상화 보기는 콘텐츠 중 이 파일만 가져온다 (결정 L7).
 *
 * 게임기 보기와 같은 책상 장면(`deskScene.ts`)을 만들되 가볍게 그린다: 빛·그림자·후처리·텍스처 없이 단색 툰과 외곽선이고,
 * 소품마다 색을 달리해 겹침을 읽기 쉽게 한다 (게임기·책상·시계는 옅은 회색 기준 모양). 재질 슬롯을 바꿔도 이 그림에는 보이지 않는다.
 */

/** 소품 색 (sRGB). 서로 잘 갈리게 고른다 */
const PROP_COLORS: Readonly<Record<string, number>> = {
  magazine: 0xf2a65a,
  keyboard: 0x5b8def,
  mouse: 0xe0607e,
  discs: 0x5fbf77,
  earphones: 0xb07fe0,
  deskMat: 0xe0607a,
  calendar: 0x4fc3c9,
  speaker: 0xe0b050,
  computer: 0x9a8fd8,
  chair: 0xd9785a,
  mug: 0xefe6d2,
  phone: 0x8a7fd0,
  pencilCup: 0x5fb8a8,
  pencil: 0xf0d060,
  eraser: 0x7fa0e0,
  powerStrip: 0xe0d8c8,
  fan: 0x6ab0d0,
  ringsPoster: 0xc9a040,
  heroPoster: 0xd84a4a,
  worldMap: 0x7cc4a0,
  aircon: 0x9fd3e8,
  gamepad: 0xc65a43,
  radio: 0xc2703a,
  plant: 0x6fbf5a,
  cassettes: 0xd8734a,
  cassettesCase: 0x7a4fb0,
  businessCard: 0xf38a4c,
  stickyPads: 0xf2d64b,
  diary: 0x9a4a68,
  robot: 0xc8473b,
  webcam: 0xd8344a,
};
const REFERENCE_COLOR = 0xc9c9c9;
const DESK_COLOR = 0xe9e4da;
const ROOM_COLOR = 0xdcd8d0;
const INK = [0.16, 0.15, 0.17] as const;

/** 추상화 보기가 그릴 장면 하나 */
export interface LayoutSceneView {
  /** 장면에 넣을 뿌리 */
  readonly root: Object3D;
  /** 편집기에서 고를 수 있는 것 */
  readonly editables: readonly EditableObject[];
  /** 픽셀 고르기의 대상 (편집 대상 id와 그 뿌리) */
  readonly pickTargets: readonly PickTarget[];
  /** 콘텐츠 카메라 (월드, 세로 시야각은 도). 화면 비율과 무관한 한 자리다 */
  frame(): { position: readonly [number, number, number]; target: readonly [number, number, number]; up: readonly [number, number, number]; fovY: number };
  /** 콘텐츠 카메라 값(자리·겨누는 곳·세로 시야각 도)을 그대로 넣는다. 추상화 보기의 카메라 개체를 끌 때 (바뀐 값만 튜닝에 넣는다) */
  setFrame(frame: { position: readonly [number, number, number]; target: readonly [number, number, number]; fovY: number }): void;
  /** 카메라 값을 숫자로 고칠 튜닝 페이지 id (패널의 "숫자로 고치기") */
  readonly cameraPage: string;
  /** 시점(자리와 보는 방향)을 콘텐츠 카메라 값으로 넣는다 (튜닝 값이 바뀌어 저장 대상이 된다) */
  setCamera(position: readonly [number, number, number], forward: readonly [number, number, number]): void;
  /** 구도 안내선의 가운데 표시를 둘 곳 (월드, 메인 페이지는 게임기 액정 가운데) */
  focus(): readonly [number, number, number];
  /** 평면도: 놓이는 판 가운데·판 법선·화면 위쪽 방향(월드)과 보일 반지름 */
  plan(): { center: readonly [number, number, number]; normal: readonly [number, number, number]; up: readonly [number, number, number]; radius: number };
  /** 그리기 버퍼 크기가 바뀌면 (외곽선 두께가 픽셀 단위라) */
  resize(width: number, height: number): void;
  /** 튜닝 값이 바뀌면 오브젝트를 옮기고 `redraw`를 부른다 (카메라 값이 바뀌면 `reframe`도). 떼는 함수를 돌려준다 */
  follow(redraw: () => void, reframe: () => void): () => void;
  dispose(): void;
}

/** 빛을 더하기만 하는 판 (시계·라디오 불빛)인지 */
const isGlow = (mesh: Mesh): boolean => !Array.isArray(mesh.material) && mesh.material.blending === AdditiveBlending;

/** 추상화 보기에 보일 이름 */
export const LAYOUT_LABEL = '메인 페이지';
/** 콘텐츠 id (튜닝·편집 장면) */
export const LAYOUT_CONTENT = 'home';

/** 추상화 보기는 WebGPU로 그린다: 장면을 짓기 전에 재질을 TSL판으로 정한다 */
export const ready = (): Promise<void> => usePbrBackend();

/** 추상화 보기의 메인 페이지 장면 */
export function createLayoutScene(): LayoutSceneView {
  const blank = () => {
    const canvas = newCanvas(4);
    return canvas;
  };
  const desk: DeskScene = createDeskScene({ lcdCanvas: blank(), titleCanvas: blank(), title: '' });
  const resolution = new Vector2(1, 1);
  const outlineOptions = { thickness: { value: 1.5 }, resolution, ink: { value: [...INK] } };
  const outlineMaterial = pbrNodeModule().createOutlineNodeMaterial(outlineOptions);
  const materials = new Map<number, MeshToonMaterial>();
  const toon = (color: number) => {
    let material = materials.get(color);
    if (!material) materials.set(color, (material = new MeshToonMaterial({ color: new Color(color) })));
    return material;
  };
  const replaced: { dispose(): void }[] = [];

  /** 그룹 안의 메시를 단색 툰으로 바꾸고 외곽선 껍데기를 붙인다 (이미 바꾼 것은 건너뛴다) */
  const paint = (group: Object3D, color: number) => {
    const meshes: Mesh[] = [];
    group.traverse((object) => {
      if (object instanceof Mesh && !object.userData.layoutPainted) meshes.push(object);
    });
    for (const mesh of meshes) {
      // 김·빛 번짐 같은 효과 판은 칠하지 않고 숨긴다 (배치에서는 자리만 본다)
      if (mesh.userData.layoutHidden || isGlow(mesh)) {
        mesh.visible = false;
        continue;
      }
      mesh.userData.layoutPainted = true;
      const old = mesh.material as { dispose(): void } | { dispose(): void }[];
      for (const material of Array.isArray(old) ? old : [old]) replaced.push(material);
      // 투명한 물컵·유리도 단색으로 (배치에서는 자리만 본다)
      mesh.material = toon(color);
      mesh.castShadow = mesh.receiveShadow = false;
      if (!mesh.geometry.getAttribute('normal')) continue;
      const shell = mesh instanceof InstancedMesh ? new InstancedMesh(mesh.geometry, outlineMaterial, mesh.count) : new Mesh(mesh.geometry, outlineMaterial);
      if (shell instanceof InstancedMesh) shell.instanceMatrix = (mesh as InstancedMesh).instanceMatrix;
      shell.userData.layoutPainted = true;
      shell.raycast = () => {};
      mesh.add(shell);
    }
  };
  const paintAll = () => {
    paint(desk.model.root, REFERENCE_COLOR);
    paint(desk.desk, DESK_COLOR);
    paint(desk.room.group, ROOM_COLOR);
    for (const { kind, instance } of desk.deskObjects) paint(deskGroup(instance), PROP_COLORS[kind] ?? REFERENCE_COLOR);
  };
  paintAll();

  return {
    root: desk.root,
    editables: desk.editables,
    pickTargets: desk.pickTargets,
    frame() {
      const main = TUNED.camera as unknown as MainCamera;
      desk.root.updateWorldMatrix(true, false);
      const up = new Vector3(0, 0, 1).transformDirection(desk.root.matrixWorld).toArray();
      return { position: main.position, target: main.target, up, fovY: main.fovY };
    },
    cameraPage: 'camera',
    setFrame(frame) {
      const main = TUNED.camera as unknown as MainCamera;
      const same = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);
      if (!same(frame.position, main.position)) HOME_TUNING.set('camera', 'position', [...frame.position]);
      if (!same(frame.target, main.target)) HOME_TUNING.set('camera', 'target', [...frame.target]);
      if (frame.fovY !== main.fovY) HOME_TUNING.set('camera', 'fovY', frame.fovY);
    },
    setCamera(position, forward) {
      // 겨누는 곳은 시선 위에서 모니터 화면 가운데에 가장 가까운 점 (값만 봐도 무엇을 보는지 읽히게)
      HOME_TUNING.set('camera', 'position', position.map(roundTo));
      HOME_TUNING.set('camera', 'target', viewTarget(position, forward, desk.screenCenter.toArray()));
    },
    focus() {
      const display = desk.model.root.getObjectByName('display');
      return (display ? display.getWorldPosition(new Vector3()) : new Vector3()).toArray();
    },
    plan() {
      desk.root.updateWorldMatrix(true, false);
      const center = desk.root.localToWorld(new Vector3(0, 0.6, desk.floorZ));
      const normal = new Vector3(0, 0, 1).transformDirection(desk.root.matrixWorld);
      const up = new Vector3(0, 1, 0).transformDirection(desk.root.matrixWorld);
      // 책상 판(±7) 중 소품이 놓이는 가운데 둘레
      return { center: center.toArray(), normal: normal.toArray(), up: up.toArray(), radius: 4.5 };
    },
    resize(width, height) {
      resolution.set(width, height);
    },
    follow(redraw, reframe) {
      const stopObjects = desk.follow();
      const stopTuning = HOME_TUNING.onChange((change) => {
        if (change.page === 'camera') reframe();
        // 디스크 무더기는 다시 쌓으면 새 메시가 생긴다
        paintAll();
        redraw();
      });
      // 이어폰 모델은 따로 불러온다: 다 오면 칠하고 다시 그린다
      void desk.prop('earphones').loaded.then(() => {
        paintAll();
        redraw();
      });
      // 의자에 걸친 옷도 따로 불러온다
      void desk.prop('chair').garment.then(() => {
        paintAll();
        redraw();
      });
      return () => {
        stopObjects();
        stopTuning();
      };
    },
    dispose() {
      desk.root.traverse((object) => {
        if (object instanceof Mesh && object.material !== outlineMaterial) object.geometry.dispose();
      });
      for (const material of replaced) material.dispose();
      for (const material of materials.values()) material.dispose();
      outlineMaterial.dispose();
    },
  };
}
