import { Mesh, Node } from '../../../../lib/scene';
import { spawnLayout, type KindDef, type SpawnedObject, type Spot } from '../../../../lib/sceneObjects';
import { DESK_KIND_SPECS, DESK_LAYOUT, type DeskKind } from '../deskLayout';
import { BODY, MODEL_SCALE, POSE } from '../layout';
import { isLowQuality } from '../../../../lib/gpu/quality';
import { TUNED } from '../tuning';
import { airconNode } from './aircon';
import { bedNode } from './bed';
import { bedShelfNode } from './bedShelf';
import { businessCardNode } from './businessCard';
import { calendarNodes } from './calendar';
import { cassettesNode } from './cassettes';
import { ceilingLightNodes, type CeilingLightNodes } from './ceilingLight';
import { chairNodes, type ChairNodes } from './chair';
import { clockNodes } from './clock';
import { computerNode } from './computer';
import { deskMatNodes } from './deskMat';
import { roomNodes, type RoomNodes } from './deskRoom';
import { deskPose, placeNode } from './deskSpaces';
import { diaryNode } from './diary';
import { discsNodes, type DiscsNodes } from './discs';
import { fanNodes, type FanMotion } from './fan';
import { framedPrintsNode } from './frames';
import { gamepadNode } from './gamepad';
import { glassNodes } from './glass';
import { hangingPlantNode } from './hangingPlant';
import { keyboardNodes, type KeyboardNodes } from './keyboard';
import { magazineNodes } from './magazine';
import { monitorDecalsNode } from './monitorDecalMesh';
import { mouseNodes, type MouseNodes } from './mouse';
import { mugNodes, type MugNodes } from './mug';
import { pegboardNode } from './pegboard';
import { phoneNodes } from './phone';
import { plantNode } from './plant';
import { posterNode } from './poster';
import { posterWallNode, posterWallSpace } from './posterWall';
import { magazinePileNode, tvCrateParts, wallLampNode, wallShelfNode } from './mediaProps';
import { powerStripNode } from './powerStrip';
import { radioNodes } from './radio';
import { robotNodes, type RobotNodes } from './robot';
import { speakerNodes } from './speaker';
import { eraserNode, loosePencilNode, pencilCupNode } from './stationery';
import { stickyPadsNode } from './stickyPads';
import { stringLightsNode } from './stringLights';
import { studentDeskNode } from './studentDesk';
import { wallClockNodes } from './wallClock';
import { webcamNodes } from './webcam';
import { bookShelfNodes, recordShelfNode, wallCollageNode, wallHeadphonesNode } from './windowWall';
import { worldMapNode } from './worldMapPoster';

/**
 * 메인 방 장면을 scene 노드 트리 한 벌로 짓는다 (three 없음, docs/plans/webgpuPort/homePort.md "방 구성"). gpu 길(H5)이 이 트리를 그린다.
 * 트리: 눕힌 판(`root`) 아래 책상·방(천장 등 포함)과 배치 파일 차례의 소품, 자리는 공간 표(`deskSpaces.ts`의 `deskPose`).
 * glTF 모델 소품(게임기·모니터·이어폰)은 자리를 잡은 빈 노드이고 모델은 그리는 길이 불러 단다 (모니터 스티커는 이미 붙어 있다). 의자에 걸친 옷도 그리는 길이 `chair.swivel`에 단다.
 * 저절로 하는 움직임(시각·날개·김·눈빛 따위)은 소품마다 `animate`로 모았다. gpu 길 프레임 고리가 부른다. 누르기·끌기는 고르기와 함께 잇는다 (H7).
 */

/** 소품 하나 */
export interface DeskNodeObject {
  readonly kind: DeskKind;
  /** 자리를 잡는 뿌리 노드 */
  readonly node: Node;
  /** 그림 사진을 다 칠했을 때 (잡지·디스크) */
  readonly loaded?: Promise<void>;
  /** 디스크 무더기 (잡지·게임기를 옮기면 다시 쌓는다) */
  readonly discs?: DiscsNodes;
  /** 의자 (걸친 옷 모델을 돌아가는 윗부분에 단다) */
  readonly chair?: ChairNodes;
  /** 음악 기기 (스피커·라디오): 음악이 켜졌는지에 따라 음량 손잡이·눈금판이 그쪽으로 간다 */
  readonly music?: { setOn(on: boolean): void };
  /** 제목 글자를 앞에서 가리는 메시 (로봇, 제목 가림 그림이 이것만 그린다) */
  readonly titleMask?: readonly Mesh[];
  /** 누를 수 있는 메시 (장면 누르기, gpu 길 `graphics/gpu/homeInput.ts`). 의자는 걸친 옷까지 누르도록 부르는 쪽이 무리 전체를 본다 */
  readonly pickables?: readonly Mesh[];
  /** 누르는 키캡 (키보드) */
  readonly keyboard?: KeyboardNodes;
  /** 누르고 끄는 마우스 */
  readonly mouse?: MouseNodes;
  /** 켜고 끄는 선풍기 */
  readonly fan?: FanMotion;
  /** 누르면 눈을 깜빡이는 로봇 */
  readonly robot?: RobotNodes;
  /** 한 프레임 저절로 움직인다 (노드·재질 값·그림에 적는다). 아직 움직이는 중이거나 그림이 바뀌었으면 true */
  readonly animate?: (frame: PropFrame) => boolean;
}

/** 소품 움직임 한 프레임 */
export interface PropFrame {
  /** 지난 프레임부터 (초, 길게 멈췄다 돌아와도 0.05초까지) */
  readonly dt: number;
  /** 페이지 시계 (초, `performance.now() / 1000`) */
  readonly seconds: number;
  /** 지금 시각 (시계·달력·전화 화면) */
  readonly time: Date;
  /** 시계 콜론을 깜빡일지 (움직임 줄이기면 false) */
  readonly blink: boolean;
  /** 카메라 자리 (월드, 머그 김이 이쪽을 본다) */
  readonly camera: readonly [number, number, number];
}

export interface DeskSceneNodes {
  /** 눕힌 판 (판 좌표 → 월드) */
  readonly root: Node;
  /** 책상 윗면 높이 (판 좌표 z) */
  readonly floorZ: number;
  readonly desk: Node;
  readonly room: RoomNodes;
  readonly ceilingLight: CeilingLightNodes;
  /** 배치 파일 차례의 소품 */
  readonly objects: readonly SpawnedObject<DeskNodeObject>[];
  /** 배치 이름으로 소품 */
  object(id: string): DeskNodeObject | undefined;
  /** 종류 → 짓기·놓기 (배치 값이 바뀌면 `followTuning`이 다시 놓는다, `deskEditing.ts`) */
  readonly kinds: Readonly<Record<DeskKind, KindDef<Record<string, never>, DeskNodeObject>>>;
}

/** 책상 윗면 높이 (게임기 뒷면 바로 아래) */
export const DESK_FLOOR_Z = -BODY.depth * MODEL_SCALE - 0.002;

/** 모델 소품: 자리만 잡은 빈 노드 (모델은 그리는 길이 불러 단다) */
const modelSlot = (name: string): DeskNodeObject['node'] => new Node(name);

/** 종류 → scene 노드 (자리를 잡기 전) */
function buildNode(kind: DeskKind, id: string, title: string, floorZ: number): DeskNodeObject {
  const of = (node: Node, extra: Partial<DeskNodeObject> = {}): DeskNodeObject => ({ kind, node, ...extra });
  switch (kind) {
    case 'handheld':
      return of(modelSlot('handheld'));
    case 'monitor': {
      const node = modelSlot('monitor');
      const decals = monitorDecalsNode(id);
      if (decals) node.add(decals);
      return of(node);
    }
    case 'earphones':
      return of(modelSlot('earphones'));
    case 'magazine': {
      const made = magazineNodes(title);
      return of(made.group, { loaded: made.loaded });
    }
    case 'discs': {
      const made = discsNodes(floorZ);
      return of(made.root, { loaded: made.loaded, discs: made });
    }
    case 'keyboard': {
      const made = keyboardNodes();
      return of(made.group, { keyboard: made, pickables: made.caps, animate: ({ dt }) => made.update(dt) });
    }
    case 'mouse': {
      const made = mouseNodes();
      return of(made.group, { mouse: made, pickables: made.grabbables, animate: ({ dt }) => made.update(dt) });
    }
    case 'clock': {
      const made = clockNodes(floorZ);
      return of(made.group, { animate: ({ time, blink }) => made.update(time, blink) });
    }
    case 'glass':
      return of(glassNodes().group);
    case 'deskMat':
      return of(deskMatNodes().group);
    case 'calendar': {
      const made = calendarNodes();
      return of(made.group, { animate: ({ time }) => made.update(time) });
    }
    case 'speaker': {
      const made = speakerNodes();
      return of(made.group, { music: made, pickables: made.pickables, animate: ({ dt }) => made.update(dt) });
    }
    case 'computer':
      return of(computerNode());
    case 'chair': {
      const chair = chairNodes();
      return of(chair.group, { chair });
    }
    case 'bed':
      return of(bedNode());
    case 'posterWall':
      return of(posterWallNode(id));
    case 'wallShelf':
      return of(wallShelfNode());
    case 'bedShelf':
      return of(bedShelfNode());
    case 'tvCrate': {
      const made = tvCrateParts();
      return of(made.group, { pickables: made.pickables });
    }
    case 'magazinePile':
      return of(magazinePileNode());
    case 'wallLamp':
      return of(wallLampNode());
    case 'mug': {
      const made = mugNodes();
      return of(made.group, { animate: (frame) => steamFacing(made, frame) });
    }
    case 'fan': {
      const made = fanNodes();
      return of(made.group, {
        fan: made.motion,
        pickables: meshesOf(made.group),
        animate: ({ seconds }) => {
          made.motion.pose(seconds * 1000);
          return made.motion.on;
        },
      });
    }
    case 'phone': {
      const made = phoneNodes();
      return of(made.group, { animate: ({ time }) => made.update(time) });
    }
    case 'ringsPoster':
      return of(posterNode('ring'));
    case 'heroPoster':
      return of(posterNode('launch'));
    case 'pegboard':
      return of(pegboardNode());
    case 'framedPrints':
      return of(framedPrintsNode());
    case 'hangingPlant':
      return of(hangingPlantNode());
    case 'smallPoster':
      return of(posterNode('snack'));
    case 'wallClock': {
      const made = wallClockNodes();
      return of(made.group, { animate: ({ time }) => made.update(time) });
    }
    case 'pencilCup':
      return of(pencilCupNode());
    case 'pencil':
      return of(loosePencilNode());
    case 'eraser':
      return of(eraserNode());
    case 'powerStrip':
      return of(powerStripNode());
    case 'worldMap':
      return of(worldMapNode());
    case 'stringLights':
      return of(stringLightsNode());
    case 'wallCollage':
      return of(wallCollageNode());
    case 'recordShelf':
      return of(recordShelfNode());
    case 'bookShelf': {
      const made = bookShelfNodes();
      return of(made.group, { animate: ({ time }) => made.update(time) });
    }
    case 'wallHeadphones':
      return of(wallHeadphonesNode());
    case 'aircon':
      return of(airconNode());
    case 'gamepad':
      return of(gamepadNode());
    case 'radio': {
      const made = radioNodes();
      return of(made.group, { music: made, pickables: made.pickables, animate: ({ dt }) => made.update(dt) });
    }
    case 'plant':
      return of(plantNode());
    case 'cassettes':
      return of(cassettesNode('radio'));
    case 'cassettesCase':
      return of(cassettesNode('case'));
    case 'businessCard':
      return of(businessCardNode());
    case 'stickyPads':
      return of(stickyPadsNode());
    case 'diary':
      return of(diaryNode());
    case 'robot': {
      const made = robotNodes();
      return of(made.group, {
        robot: made,
        pickables: made.meshes,
        titleMask: made.meshes,
        animate: ({ seconds }) => {
          made.pose(seconds);
          made.glow(seconds);
          return true;
        },
      });
    }
    case 'webcam': {
      const made = webcamNodes();
      return of(made.group, {
        animate: ({ seconds }) => {
          made.blink(seconds);
          return true;
        },
      });
    }
  }
}

/** 무리 안의 메시 모두 */
export function meshesOf(root: Node): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) out.push(node);
  });
  return out;
}

/** 머그 김: 시간을 넣고 머그 좌표의 카메라 쪽으로 돌린다 */
function steamFacing(mug: MugNodes, frame: PropFrame): boolean {
  const parent = mug.steam.parent ?? mug.group;
  const [x, y] = parent.worldMatrix.clone().invert().transformPoint([frame.camera[0], frame.camera[1], frame.camera[2]]);
  mug.steamPose(frame.seconds, x, y);
  return true;
}

/**
 * 간소화판(휴대폰)이 짓는 주요 오브제 (docs/lib/gpu.md "품질 등급"). 나머지 소품은 짓지도 그리지도 않는다.
 * 방·책상·창·천장 등 같은 방 뼈대는 그대로다. `?quality=high`면 전부 짓는다.
 */
export const LOW_QUALITY_KINDS: ReadonlySet<DeskKind> = new Set<DeskKind>(['handheld', 'monitor', 'computer', 'keyboard', 'mouse', 'deskMat', 'chair', 'robot', 'bed', 'speaker', 'magazine', 'plant', 'fan', 'radio', 'businessCard', 'mug', 'tvCrate', 'magazinePile']);

/** 메인 방 장면 트리. `title`은 잡지 표지에 쓸 블로그 제목, `spots`는 지금 기준 자리 (기본은 튜닝 `objects`) */
export function deskSceneNodes(title: string, spots: Readonly<Record<string, unknown>> = TUNED.objects): DeskSceneNodes {
  const root = new Node('desk-scene');
  root.setRotation(-POSE.tiltX, 0, 0);
  const floorZ = DESK_FLOOR_Z;

  const desk = studentDeskNode();
  const room = roomNodes();
  desk.setPosition(0, 0, floorZ - 0.001);
  room.root.setPosition(0, 0, floorZ - 0.001);
  root.add(desk, room.root);
  const ceilingLight = ceilingLightNodes();
  room.root.add(ceilingLight.root);

  const objects: SpawnedObject<DeskNodeObject>[] = [];
  const spotOf = (id: string): Spot => objects.find((o) => o.id === id)?.spot ?? (spots[id] as Spot);
  const supports = { mat: () => spotOf('deskMat'), diary: () => spotOf('diary') };
  const place = (object: DeskNodeObject, spot: Spot) => {
    if (object.discs) object.discs.place(spot, spotOf('magazine'), spotOf('handheld'));
    else placeNode(object.node, deskPose(object.kind, spot, floorZ, supports, object.kind === 'posterWall' ? posterWallSpace(object.node.name) : undefined));
  };
  const kinds = Object.fromEntries(
    (Object.keys(DESK_KIND_SPECS) as DeskKind[]).map((kind): [DeskKind, KindDef<Record<string, never>, DeskNodeObject>] => [
      kind,
      {
        ...DESK_KIND_SPECS[kind],
        build: ({ id }, spot) => {
          const object = buildNode(kind, id, title, floorZ);
          place(object, spot);
          return object;
        },
        place,
      },
    ]),
  );
  objects.push(...spawnLayout<DeskNodeObject>(isLowQuality() ? { ...DESK_LAYOUT, objects: DESK_LAYOUT.objects.filter((o) => LOW_QUALITY_KINDS.has(o.kind as DeskKind)) } : DESK_LAYOUT, kinds, spots));
  for (const { instance } of objects) root.add(instance.node);
  return { root, floorZ, desk, room, ceilingLight, objects, object: (id) => objects.find((o) => o.id === id)?.instance, kinds: kinds as DeskSceneNodes['kinds'] };
}
