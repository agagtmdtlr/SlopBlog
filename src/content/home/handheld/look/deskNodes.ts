import { Node } from '../../../../lib/scene';
import { spawnLayout, type KindDef, type SpawnedObject, type Spot } from '../../../../lib/sceneObjects';
import { DESK_KIND_SPECS, DESK_LAYOUT, type DeskKind } from '../deskLayout';
import { BODY, MODEL_SCALE, POSE } from '../layout';
import { TUNED } from '../tuning';
import { airconNode } from './aircon';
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
import { fanNodes } from './fan';
import { gamepadNode } from './gamepad';
import { glassNodes } from './glass';
import { keyboardNodes } from './keyboard';
import { magazineNodes } from './magazine';
import { monitorDecalsNode } from './monitorDecalMesh';
import { mouseNodes } from './mouse';
import { mugNodes } from './mug';
import { phoneNodes } from './phone';
import { plantNode } from './plant';
import { posterNode } from './poster';
import { powerStripNode } from './powerStrip';
import { radioNodes } from './radio';
import { robotNodes } from './robot';
import { speakerNodes } from './speaker';
import { eraserNode, loosePencilNode, pencilCupNode } from './stationery';
import { stickyPadsNode } from './stickyPads';
import { studentDeskNode } from './studentDesk';
import { webcamNodes } from './webcam';
import { worldMapNode } from './worldMapPoster';

/**
 * 메인 방 장면을 scene 노드 트리 한 벌로 짓는다 (three 없음, docs/plans/webgpuPort/homePort.md "방 구성"). gpu 길(H5)이 이 트리를 그린다.
 * 트리는 three 길(`graphics/deskScene.ts`)과 같다: 눕힌 판(`root`) 아래 책상·방(천장 등 포함)과 배치 파일 차례의 소품, 자리는 공간 표(`deskSpaces.ts`의 `deskPose`).
 * glTF 모델 소품(게임기·모니터·이어폰)은 자리를 잡은 빈 노드이고 모델은 그리는 길이 불러 단다 (모니터 스티커는 이미 붙어 있다). 의자에 걸친 옷도 그리는 길이 `chair.swivel`에 단다.
 * 움직임(시각·누르기)은 아직 없다: 소품 노드 함수가 돌려준 움직임 함수를 gpu 길 프레임 고리가 부른다 (H5).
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
}

/** 책상 윗면 높이 (게임기 뒷면 바로 아래, `graphics/deskScene.ts`와 같다) */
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
    case 'keyboard':
      return of(keyboardNodes().group);
    case 'mouse':
      return of(mouseNodes().group);
    case 'clock':
      return of(clockNodes(floorZ).group);
    case 'glass':
      return of(glassNodes().group);
    case 'deskMat':
      return of(deskMatNodes().group);
    case 'calendar':
      return of(calendarNodes().group);
    case 'speaker':
      return of(speakerNodes().group);
    case 'computer':
      return of(computerNode());
    case 'chair': {
      const chair = chairNodes();
      return of(chair.group, { chair });
    }
    case 'mug':
      return of(mugNodes().group);
    case 'fan':
      return of(fanNodes().group);
    case 'phone':
      return of(phoneNodes().group);
    case 'ringsPoster':
      return of(posterNode('rings'));
    case 'heroPoster':
      return of(posterNode('hero'));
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
    case 'aircon':
      return of(airconNode());
    case 'gamepad':
      return of(gamepadNode());
    case 'radio':
      return of(radioNodes().group);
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
    case 'robot':
      return of(robotNodes().group);
    case 'webcam':
      return of(webcamNodes().group);
  }
}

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
    else placeNode(object.node, deskPose(object.kind, spot, floorZ, supports));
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
  objects.push(...spawnLayout<DeskNodeObject>(DESK_LAYOUT, kinds, spots));
  for (const { instance } of objects) root.add(instance.node);
  return { root, floorZ, desk, room, ceilingLight, objects, object: (id) => objects.find((o) => o.id === id)?.instance };
}
