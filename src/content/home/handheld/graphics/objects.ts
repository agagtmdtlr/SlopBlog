import type { EditableObject } from '../../../../lib/editable';
import type { ScenePickTarget } from '../../../../lib/editable/gpu/scenePicker';
import { InstanceSet, Material, Mesh, type Node } from '../../../../lib/scene';
import { OUTLINE_MATERIAL, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { roundTo, viewTarget, type MainCamera } from '../cameraLayout';
import { deskEditing } from '../look/deskEditing';
import { deskSceneNodes } from '../look/deskNodes';
import type { HomeUnlitSpec } from '../look/homeUnlit';
import { MONITOR, MONITOR_SCREEN_CENTER } from '../look/monitor';
import { HOME_TUNING, TUNED } from '../tuning';
import { blankLcd, homeHandheld, loadBedding, loadEarphones, loadGarment, loadMonitor, loadSitter } from './gpu/homeModels';
import { SITTER } from '../look/chairSitter';

/**
 * 편집기의 추상화 보기(`src/layout/`, docs/tools/abstractView.md)가 가져오는 메인 페이지 등록부. 추상화 보기는 콘텐츠 중 이 파일만 가져온다 (결정 L7).
 *
 * 게임기 보기와 같은 책상 장면(scene 노드 `look/deskNodes.ts`)을 만들되 가볍게 그린다: 빛·그림자·후처리·텍스처 없이 단색 툰과 외곽선이고,
 * 소품마다 색을 달리해 겹침을 읽기 쉽게 한다 (게임기·책상·시계는 옅은 회색 기준 모양). 재질 슬롯을 바꿔도 이 그림에는 보이지 않는다.
 * gpu 길 render 층이 그린다 (WebGPU 포팅 단계 7). three.js를 가져오지 않는다.
 */

/** 소품 색 (sRGB 0xRRGGBB). 서로 잘 갈리게 고른다 */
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
  bed: 0x8fb36a,
  posterWall: 0xe07fb0,
  wallShelf: 0xb08050,
  bedShelf: 0xa87848,
  tvCrate: 0x6a7080,
  magazinePile: 0xe0c060,
  wallLamp: 0xf09050,
  ringsPoster: 0xc9a040,
  heroPoster: 0xd84a4a,
  pegboard: 0xd2a066,
  framedPrints: 0xb0584a,
  hangingPlant: 0x4f9a50,
  smallPoster: 0x5aa0a0,
  wallClock: 0xd8cfae,
  worldMap: 0x7cc4a0,
  stringLights: 0xf6d27a,
  wallCollage: 0xd98a4a,
  recordShelf: 0xa8603a,
  bookShelf: 0x8a6a44,
  wallHeadphones: 0x6f6258,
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
const INK: readonly [number, number, number] = [0.16, 0.15, 0.17];
/** 외곽선 두께 (그리는 타깃 픽셀, three 길 추상화 보기와 같다) */
const OUTLINE_PIXELS = 1.5;

/** 추상화 보기가 그릴 장면 하나 */
export interface LayoutSceneView {
  /** 장면에 넣을 뿌리 */
  readonly root: Node;
  /** 편집기에서 고를 수 있는 것 */
  readonly editables: readonly EditableObject[];
  /** 고르기의 대상 (편집 대상 id와 그 뿌리) */
  readonly pickTargets: readonly ScenePickTarget[];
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
  /** 튜닝 값이 바뀌면 오브젝트를 옮기고 `redraw`를 부른다 (카메라 값이 바뀌면 `reframe`도). 떼는 함수를 돌려준다 */
  follow(redraw: () => void, reframe: () => void): () => void;
  dispose(): void;
}

/** 빛을 더하기만 하는 판 (시계·라디오 불빛)인지 */
const isGlow = (material: Material): boolean => (material.userData.homeUnlit as HomeUnlitSpec | undefined)?.blending === 'additive';

/** 0xRRGGBB → sRGB 0~1 */
const rgb = (hex: number): [number, number, number] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

/** 추상화 보기에 보일 이름 */
export const LAYOUT_LABEL = '메인 페이지';
/** 콘텐츠 id (튜닝·편집 장면) */
export const LAYOUT_CONTENT = 'home';

/** 장면을 짓기 전에 기다릴 것 (gpu 길은 따로 준비할 것이 없다) */
export const ready = (): Promise<void> => Promise.resolve();

/** 추상화 보기의 메인 페이지 장면 */
export function createLayoutScene(): LayoutSceneView {
  const nodes = deskSceneNodes('');
  const editing = deskEditing(nodes);
  const handheld = homeHandheld(blankLcd(), blankLcd()).model;
  nodes.object('handheld')?.node.add(handheld.root);
  const outline = new Material(OUTLINE_MATERIAL.name, { thickness: OUTLINE_PIXELS, ink: [...INK] }, 'layout outline');
  const materials = new Map<number, Material>();
  const toon = (color: number) => {
    let material = materials.get(color);
    if (!material) materials.set(color, (material = new Material(TOON_MATERIAL.name, { color: rgb(color) }, `layout ${color.toString(16)}`)));
    return material;
  };
  const painted = new WeakSet<Node>();

  /** 무리 안의 메시를 단색 툰으로 바꾸고 외곽선 껍데기를 붙인다 (이미 바꾼 것은 건너뛴다) */
  const paint = (group: Node, color: number) => {
    const meshes: (Mesh | InstanceSet)[] = [];
    group.traverse((node) => {
      if ((node instanceof Mesh || node instanceof InstanceSet) && !painted.has(node)) meshes.push(node);
    });
    for (const mesh of meshes) {
      painted.add(mesh);
      // 김·빛 번짐 같은 효과 판은 칠하지 않고 숨긴다 (배치에서는 자리만 본다)
      if (mesh.userData.layoutHidden || isGlow(mesh.material)) {
        mesh.visible = false;
        continue;
      }
      // 투명한 물컵·유리도 단색으로 (배치에서는 자리만 본다)
      mesh.material = toon(color);
      mesh.castShadow = mesh.receiveShadow = false;
      if (!(mesh instanceof Mesh) || !mesh.geometry.hasAttribute('normal') || mesh.geometry.topology !== 'triangle-list') continue;
      const shell = new Mesh(mesh.geometry, outline, `${mesh.name} outline`);
      shell.userData.pickable = false;
      painted.add(shell);
      mesh.add(shell);
    }
  };
  const paintAll = () => {
    paint(handheld.root, REFERENCE_COLOR);
    paint(nodes.desk, DESK_COLOR);
    paint(nodes.room.root, ROOM_COLOR);
    for (const { instance } of nodes.objects) {
      if (instance.kind === 'handheld') continue;
      paint(instance.node, PROP_COLORS[instance.kind] ?? REFERENCE_COLOR);
    }
  };
  paintAll();

  // 모델 소품은 따로 불러온다: 다 오면 칠한다 (추상화 보기는 프레임마다 그린다)
  const loads: Promise<unknown>[] = [];
  const attach = (slot: Node | undefined, load: () => Promise<Node>) => {
    if (slot) loads.push(load().then((model) => (slot.add(model), paintAll())));
  };
  for (const { instance } of nodes.objects) {
    if (instance.kind === 'monitor') attach(instance.node, () => loadMonitor().then(({ root }) => root));
    if (instance.kind === 'earphones') attach(instance.node, loadEarphones);
    if (instance.kind === 'bed') attach(instance.node, loadBedding);
    if (instance.kind === 'chair' && instance.chair) {
      const chair = instance.chair;
      attach(chair.swivel, () => (SITTER.enabled ? loadSitter().then(({ root }) => root) : loadGarment(chair.pvc)));
    }
  }

  const pickTargets: ScenePickTarget[] = [
    ...nodes.objects.map(({ id, instance }) => ({ id, node: instance.node })),
    { id: 'desk', node: nodes.desk },
  ].filter((t) => editing.editables.some((e) => e.id === t.id));

  const world = (local: readonly [number, number, number], node: Node = nodes.root) => {
    nodes.root.updateWorld();
    return node.worldMatrix.transformPoint([local[0], local[1], local[2]]);
  };
  const deskDirection = (v: readonly [number, number, number]) => {
    nodes.root.updateWorld();
    return nodes.root.worldMatrix.transformDirection([v[0], v[1], v[2]]);
  };
  /** 모니터 화면 가운데 (월드, 카메라가 무엇을 보는지 읽히게 겨누는 곳을 맞춘다) */
  const screenCenter = () => {
    const monitor = nodes.object('monitor');
    const s = MONITOR.scale;
    return monitor ? world([MONITOR_SCREEN_CENTER[0] * s, MONITOR_SCREEN_CENTER[1] * s, MONITOR_SCREEN_CENTER[2] * s], monitor.node) : world([0, 0, 0]);
  };

  return {
    root: nodes.root,
    editables: editing.editables,
    pickTargets,
    frame() {
      const main = TUNED.camera as unknown as MainCamera;
      return { position: main.position, target: main.target, up: deskDirection([0, 0, 1]), fovY: main.fovY };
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
      HOME_TUNING.set('camera', 'target', viewTarget(position, forward, screenCenter()));
    },
    focus() {
      let display: Node | null = null;
      handheld.root.traverse((node) => {
        if (!display && node.name === 'display') display = node;
      });
      return world([0, 0, 0], display ?? handheld.root);
    },
    plan() {
      // 책상 판(±7) 중 소품이 놓이는 가운데 둘레
      return { center: world([0, 0.6, nodes.floorZ]), normal: deskDirection([0, 0, 1]), up: deskDirection([0, 1, 0]), radius: 4.5 };
    },
    follow(redraw, reframe) {
      const stopObjects = editing.follow();
      const stopTuning = HOME_TUNING.onChange((change) => {
        if (change.page === 'camera') reframe();
        // 디스크 무더기는 다시 쌓으면 새 메시가 생긴다
        paintAll();
        redraw();
      });
      void Promise.all(loads).then(redraw);
      return () => {
        stopObjects();
        stopTuning();
      };
    },
    dispose() {},
  };
}
