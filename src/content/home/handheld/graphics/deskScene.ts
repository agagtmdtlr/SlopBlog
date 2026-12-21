import { Box3, Group, Matrix4, Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import type { Bounds, EditableObject } from '../../../../lib/editable';
import type { PickTarget } from '../../../../lib/editable/graphics/pixelPicker';
import { editableObjects, followTuning, spawnLayout, type Kinds, type SpawnedObject, type Spot } from '../../../../lib/sceneObjects';
import { BODY, MODEL_SCALE, POSE } from '../layout';
import { DESK_LAYOUT, deskSpace, roomSpace, wallSpace, windowWallSpace } from '../deskLayout';
import { HOME_TUNING, TUNED } from '../tuning';
import type { DeskClock } from './deskClock';
import { deskGroup, deskKinds, deskProp, type DeskObject, type DeskProps } from './deskObjects';
import { createHandheldModel, type HandheldModel } from './handheldModel';
import { createStudentDesk } from './studentDesk';
import { createDeskRoom, type DeskRoom } from './deskRoom';
import { createCeilingLight, type CeilingLight } from './ceilingLight';
import { createMonitorDecals } from './deskMonitorDecals';
import { spaceMatrix, type DeskSpaceName } from '../look/deskSpaces';
import { intendedVisible, traverseIntended } from '../../../../lib/shading/batching/staticBatcher';

export interface DeskSceneOptions {
  /** 액정 그림 */
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리에 붙일 제목 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 블로그 제목 (책상 위 잡지의 마스트헤드) */
  readonly title: string;
}

/** 메인 페이지의 책상 장면: 눕힌 책상 판 위의 게임기·학생 책상·소품·시계 */
export interface DeskScene {
  /** 장면에 넣을 뿌리 (눕힌 책상 판. 판 좌표 z = `floorZ`가 책상 윗면) */
  readonly root: Group;
  readonly model: HandheldModel;
  /** 책상 윗면 높이 (판 좌표 z) */
  readonly floorZ: number;
  readonly desk: Object3D;
  /** 둘레 방 (벽·창·커튼). `update`로 커튼이 바람에 흔들린다 */
  readonly room: DeskRoom;
  /** 천장 가운데 등 (`ceilingLight.ts`). 방 무리 안에 있고, 빛은 보기 쪽이 화면 빛 자리에 넣는다 */
  readonly ceilingLight: CeilingLight;
  readonly clock: DeskClock;
  /** 배치 파일로 만든 책상 소품 */
  readonly deskObjects: readonly SpawnedObject<DeskObject>[];
  readonly kinds: Kinds;
  /** 종류 이름 → 소품 */
  prop<K extends DeskObject['kind']>(kind: K): DeskProps[K];
  /** 모니터 화면 가운데 (월드). 초점·먼지가 쓴다. 모니터를 옮기면 값이 바뀐다 (`follow`) */
  readonly screenCenter: Vector3;
  /** 편집기에서 고를 수 있는 것 (게임기·소품·시계·물컵은 옮기고, 책상은 고르기만) */
  readonly editables: readonly EditableObject[];
  /** 편집기 픽셀 고르기의 대상: 편집 대상 id와 그 뿌리 (소품 무리, 책상). `editables`와 id가 같다 */
  readonly pickTargets: readonly PickTarget[];
  /** 피사계 심도 초점 구간을 잴 모니터 윤곽 (월드 xyz를 이어 붙인 배열). 모니터를 옮기면 같은 배열의 값이 바뀐다 (`follow`) */
  readonly focusOutline: readonly number[];
  /** 오브젝트의 고르기 상자 (제 방향 좌표, 크기는 뺀 월드 단위) */
  boundsOf(object: Object3D): () => Bounds | null;
  /**
   * 튜닝 `objects`가 바뀌면 소품을 옮긴다 (잡지·게임기가 움직이면 디스크 무더기도 다시 쌓고, 모니터가 움직이면 `focusOutline`·`screenCenter`를 고친다).
   * 이 리스너가 먼저 돌도록 보기의 튜닝 리스너보다 먼저 부른다. 떼는 함수를 돌려준다
   */
  follow(): () => void;
}

/**
 * 메인 페이지의 책상 장면을 만든다 (docs/content/home.md). 게임기 보기(`handheldView.ts`)와 추상화 보기(`objects.ts`, docs/tools/abstractView.md)가
 * 같은 장면을 쓴다. 빛·그림자·후처리·먼지·누르기는 보기 쪽 몫이다.
 */
export function createDeskScene(options: DeskSceneOptions): DeskScene {
  // 책상 위에 눕힌다: 위쪽이 멀어지게 눕힌 판(tiltX) 위에서 게임기를 돌린다(처음 자리는 `POSE.turnZ`, 배치 파일 `handheld`).
  const root = new Group();
  root.rotation.x = -POSE.tiltX;
  const turn = new Group();
  turn.name = 'handheld';

  const model = createHandheldModel(options.lcdCanvas, options.titleCanvas);
  turn.add(model.root);

  // 책상 윗면 높이 (게임기 뒷면 바로 아래)
  const floorZ = -BODY.depth * MODEL_SCALE - 0.002;

  // 90년대 학생 책상(`studentDesk.ts`)과 그 둘레 방: 벽·창·커튼·창밖 노을 (`deskRoom.ts`, 2026-12-13)
  const { desk } = createStudentDesk();
  const room = createDeskRoom();
  desk.position.z = room.group.position.z = floorZ - 0.001;
  root.add(desk, room.group);
  // 천장 등 (2026-12-13 사용자 요청: 천장에서 비추는 조명). 방 천장 가운데에 붙는다
  const ceilingLight = createCeilingLight();
  room.group.add(ceilingLight.group);

  // 책상 소품: 배치 파일 `layout.json`의 차례대로 만든다 (`lib/sceneObjects`, 종류는 `deskObjects.ts`). 자리는 튜닝 `objects` 값이다.
  // - 게임기 (2026-12-10 사용자 요청으로 옮길 수 있게): 디스크 무더기 받침이 게임기를 따라간다.
  // - CRT 모니터 (2026-12-10 사용자 요청, 메인 장치): 피사계 심도·먼지 초점이 모니터를 따라간다 (카메라는 그대로, 2026-12-11). 화면에 지금 콘텐츠 미리 보기가 나온다.
  // - 잡지: 게임기 옆 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다.
  // - 옛 키보드 (2026-12-01 사용자 요청): 모니터 앞 장패드 위 (2026-12-11). 키캡은 누르면 눌린다 (2026-12-03 사용자 요청).
  // - 장패드 (2026-12-11 사용자 요청): 키보드 밑에 깐 긴 천 장패드. 그림은 코드로 그린 노을 풍경 (`deskMatArt.ts`, 2026-12-13).
  // - 게임 디스크 무더기 (2026-12-01 사용자 요청): 떨어뜨린 듯 어지럽게 쌓이고 잡지 아래쪽에 걸친다.
  // - 유선 이어폰 (2026-12-04 사용자 요청, 외부 모델. 저작권 표시는 `src/content/home/credits.ts`): 모델은 따로 불러온다.
  // - 컴퓨터 스피커 한 쌍 (2026-12-11 사용자 요청): 주인공 모니터 양옆에 세운 회백색 스피커 (`speakerLeft`·`speakerRight`).
  // - 가로형 컴퓨터 본체 (2026-12-13 사용자 요청): 주인공 모니터 밑. 모니터는 본체 높이만큼 들어 올려 위에 놓는다.
  // - 나무 탁상 라디오 (2026-12-13 사용자 요청): 책상 왼쪽 창가, 연필꽂이 앞 (같은 날 사용자 요청으로 왼쪽 CRT 모니터 위에서 옮김). 누르면 배경 음악을 켜고 끈다.
  // - 라디오 위 작은 화분 (2026-12-13 사용자 요청): 테라코타 화분의 필레아. 라디오 윗면 높이로 들어 올려 놓았으므로 라디오를 옮기면 함께 옮긴다.
  // - 화분 옆 카세트테이프 더미 (2026-12-13 사용자 요청·결정): 케이스 둘과 알맹이 테이프 하나를 비뚤게 쌓았다. 화분처럼 라디오 윗면 높이로 들어 올려 놓았다.
  // - 본체 위 카세트테이프 더미 (2026-12-13 사용자 요청): 컴퓨터 본체 윗면, 큰 모니터 화면 아래 받침 오른쪽 뒤 빈자리. 그림과 재질은 라디오 위 더미와 함께 쓴다.
  // - 포스트잇 더미 (2026-12-13 사용자 요청): 게임기와 명함꽂이 사이 책상 앞쪽에 묶음 셋을 비뚤게 쌓았다. 맨 위 장의 낙서는 지어낸 것이다.
  // - 명함꽂이와 내 명함 (2026-12-13 사용자 요청·결정): 마우스 오른쪽, 물컵 앞 (물컵과 자리를 바꿈). 명함에는 이미 공개된 이름·소개·주소만 영문으로 적는다 (전화·이메일·집 주소 없음).
  // - 공 모양 웹캠 (2026-12-13 사용자 결정): 왼쪽 CRT 모니터 몸통 윗면 앞쪽. 모니터 윗면 높이로 들어 올려 놓았으므로 왼쪽 모니터를 옮기면 함께 옮긴다. 표시등이 그리기 직전에 시각으로 깜빡인다.
  // - 디지털 탁상 시계 (2026-12-02 사용자 요청): 보는 사람의 기기 시각을 보인다. 화면 크기·방향과 상관없이 배치 파일 자리에 둔다
  //   (2026-12-06 사용자 요청, 가장자리에 걸치거나 안 보여도 된다).
  // - 스탠드 종이 달력 (2026-12-11 사용자 요청): 두 모니터 사이. 기기 날짜로 이번 달을 보이고 오늘에 체크 표시를 긋는다.
  // - 투명한 물컵 (2026-12-03 사용자 요청): 마우스와 달력 사이 (2026-12-13 명함꽂이와 자리를 바꿈). 전에는 시계 그룹 안에 고정이었고 2026-12-10부터 따로 옮긴다.
  // - 학생 회전의자 (2026-12-13 사용자 요청): 책상과 한 벌. 방 바닥(놓이는 곳 room)에 놓인 첫 소품이다.
  // - 바닥 선풍기 (2026-12-13 사용자 요청): 책상 밑 왼쪽 뒤(옆판과 뒤 가림판 사이), 낮은 머리를 위로 젖혀 메인 카메라에 날개가 보인다. 날개가 그리기 직전에 시각으로 돈다.
  // - 커피 머그잔 (2026-12-13 사용자 요청): 키보드 앞. 커피 위로 김이 오른다 (판 한 장, 고르기에는 걸리지 않는다).
  // - 스마트폰 (2026-12-13 사용자 요청): 머그잔 옆에 화면이 보이게 눕혔다. 잠금 화면에 기기 시각·날짜가 나온다 (시계와 함께 읽는다).
  // - 영화 포스터 두 장 (2026-12-13 사용자 요청: 컴퓨터 뒤 벽에 반지의 제왕·슈퍼맨): 뒤 벽(놓이는 곳 wall)에 붙인 팬아트. 실제 포스터 그림은 쓰지 않는다.
  // - 필기도구 (2026-12-13 사용자 요청): 창가 왼쪽 빈자리에 연필꽂이(연필·펜을 꽂음), 눕혀 둔 연필, 지우개. 팔레트 재질 하나라 소품마다 그리기 하나.
  // - 포켓 다이어리 (2026-12-13 사용자 요청): 라디오 앞 오른쪽, 책상 앞 끝에 조금 걸친 자줏빛 양장 다이어리. 연필·지우개는 그 표지 위에 놓인다.
  // - 세계 지도 포스터 (2026-12-13 사용자 요청): 창문 아래 벽, 책상 앞쪽에 테이프로 붙였다. 창 벽(놓이는 곳 windowWall)에 놓인 첫 소품이다.
  // - 모니터 스티커·포스트잇 (2026-12-13 사용자 요청): 두 모니터 겉면에 지어낸 캐릭터·카피·로고 스티커, 메인 모니터 앞 테두리에 가짜 값을 적은 포스트잇 넷. 모니터마다 그리기 하나.
  // - 벽걸이 에어컨 (2026-12-13 사용자 요청, 사진 참고): 모니터 뒤 벽 위, 영화 포스터 위쪽(놓이는 곳 wall). 메인 카메라에서는 화면 맨 위에 아랫부분만 보인다.
  const deskObjects: SpawnedObject<DeskObject>[] = [];
  const spotOf = (id: string): Spot => deskObjects.find((o) => o.id === id)?.spot ?? (TUNED.objects[id as keyof typeof TUNED.objects] as Spot);
  const boundsOf = createBounds();
  const kinds = deskKinds({
    title: options.title,
    floorZ,
    handheld: turn,
    handheldSpot: () => spotOf('handheld'),
    magazineSpot: () => spotOf('magazine'),
    matSpot: () => spotOf('deskMat'),
    diarySpot: () => spotOf('diary'),
    bounds: (object) => boundsOf(object)(),
  });
  deskObjects.push(...spawnLayout<DeskObject>(DESK_LAYOUT, kinds, TUNED.objects));
  for (const { instance } of deskObjects) root.add(deskGroup(instance));
  // 모니터 겉면 스티커·포스트잇 (2026-12-13 사용자 요청): 모니터 그룹에 붙여 모니터와 함께 움직인다. 지어낸 그림·가짜 값만 쓴다 (`deskMonitorDecals.ts`).
  for (const { id, instance } of deskObjects) {
    if (instance.kind !== 'monitor') continue;
    const decals = createMonitorDecals(id);
    if (decals) instance.prop.group.add(decals);
  }
  const prop = <K extends DeskObject['kind']>(kind: K) => deskProp(deskObjects, kind);
  const clock = prop('clock');

  // 초점은 CRT 모니터다 (2026-12-10 사용자 요청: 모니터가 메인 장치, 게임기는 책상 소품). 카메라는 모니터를 따라가지 않는다 (2026-12-11).
  // 초점 구간용 윤곽은 모니터 모양의 꼭짓점(`deskMonitor.ts`의 `outline`, 모델을 기다리지 않는다)을 월드로 옮긴 것이다.
  const monitor = prop('monitor');
  const local = monitor.outline;
  const outline = new Array<number>(local.length);
  const vertex = new Vector3();
  const screenCenter = new Vector3();
  /** 모니터 지금 자리로 윤곽·화면 가운데를 다시 구한다 */
  const refreshBody = () => {
    root.updateMatrixWorld(true);
    const frame = monitor.group.matrixWorld;
    for (let i = 0; i < local.length; i += 3) {
      vertex.set(local[i], local[i + 1], local[i + 2]).applyMatrix4(frame);
      outline[i] = vertex.x;
      outline[i + 1] = vertex.y;
      outline[i + 2] = vertex.z;
    }
    screenCenter.copy(monitor.screenCenter).applyMatrix4(frame);
  };
  refreshBody();

  // 책상 소품의 기준 자리는 튜닝 `objects`(배치 파일)에 있고 편집기가 끌어 바꾼다. 놓이는 판은 눕힌 책상 판의 바닥 면이다 (판 좌표 z = 0).
  // 의자는 방 바닥에 놓인다 (놓이는 곳 room, 판 좌표 z = 0이 장판 윗면). 영화 포스터는 뒤 벽(놓이는 곳 wall), 세계 지도 포스터는 창 벽(놓이는 곳 windowWall, 벽 안쪽 면의 책상 윗면 높이가 원점)에 붙는다.
  // 놓이는 곳마다 판 행렬 = 눕힌 판(`root`) · 공간 표의 바탕 (`look/deskSpaces.ts`의 `spaceMatrix`, 소품을 놓는 셈과 같은 표)
  const spaceFrame = (space: DeskSpaceName) => {
    const basis = new Matrix4().fromArray(spaceMatrix(space, floorZ).elements);
    const frame = new Matrix4();
    return () => {
      root.updateWorldMatrix(true, false);
      return frame.multiplyMatrices(root.matrixWorld, basis).elements;
    };
  };
  const deskSpaces = {
    desk: deskSpace(spaceFrame('desk')),
    room: roomSpace(spaceFrame('room')),
    wall: wallSpace(spaceFrame('wall')),
    windowWall: windowWallSpace(spaceFrame('windowWall')),
  };
  const editables: EditableObject[] = [
    ...editableObjects(deskObjects, { kinds, spaces: deskSpaces, page: 'objects', group: '책상 소품', materialsPage: 'materials' }),
    { id: 'desk', label: '책상', group: '바닥', bounds: boundsOf(desk) },
  ];
  // 픽셀 고르기: 소품은 그 무리 아래 메시 전부(외곽선 껍데기 포함), 책상은 책상 메시다. 게임기 몸체도 게임기 무리 안에 있다.
  const editableIds = new Set(editables.map((o) => o.id));
  const pickTargets: PickTarget[] = [...deskObjects.filter((o) => editableIds.has(o.id)).map((o) => ({ id: o.id, object: deskGroup(o.instance) })), { id: 'desk', object: desk }];

  return {
    root,
    model,
    floorZ,
    desk,
    room,
    ceilingLight,
    clock,
    deskObjects,
    kinds,
    prop,
    editables,
    pickTargets,
    focusOutline: outline,
    screenCenter,
    boundsOf,
    follow: () =>
      followTuning(HOME_TUNING, 'objects', deskObjects, kinds, ({ id }) => {
        if (id === 'monitor') refreshBody();
        if (id === 'deskMat') {
          // 장패드 위에 얹힐 수 있는 키보드·머그·스마트폰·필기도구를 다시 놓는다
          for (const o of deskObjects) if (ON_MAT_KINDS.has(o.instance.kind)) kinds[o.instance.kind].place(o.instance, o.spot);
        }
        if (id === 'diary') {
          // 표지 위에 얹힐 수 있는 연필·지우개를 다시 놓는다
          for (const o of deskObjects) if (ON_DIARY_KINDS.has(o.instance.kind)) kinds[o.instance.kind].place(o.instance, o.spot);
        }
        if (id === 'magazine' || id === 'handheld') prop('discs').place(spotOf('discs'), spotOf('magazine'), spotOf('handheld'));
      }),
  };
}

/** 장패드 위에 놓이면 두께만큼 들리는 종류: 장패드를 옮기면 다시 놓는다 */
const ON_MAT_KINDS: ReadonlySet<DeskObject['kind']> = new Set(['keyboard', 'mug', 'phone', 'pencilCup', 'pencil', 'eraser', 'powerStrip', 'gamepad', 'stickyPads', 'diary']);

/** 다이어리 표지 위에 놓이면 표지 윗면 높이로 들리는 종류: 다이어리를 옮기면 다시 놓는다 */
const ON_DIARY_KINDS: ReadonlySet<DeskObject['kind']> = new Set(['pencil', 'eraser']);

/**
 * 편집기 고르기 상자. 상자는 오브젝트 제 방향(크기는 뺀 자리·회전) 좌표로 잰다. 월드 축이나 판 축 상자는 기운 판·돌린 소품 때문에 부풀어 몸에 붙지 않는다.
 * 크기를 빼므로 상자 크기는 월드 단위다.
 */
function createBounds(): (object: Object3D) => () => Bounds | null {
  const box = new Box3();
  const part = new Box3();
  const ownFrame = new Matrix4();
  const fromFrame = new Matrix4();
  const toFrame = new Matrix4();
  const framePosition = new Vector3();
  const frameRotation = new Quaternion();
  const frameScale = new Vector3();
  const unitScale = new Vector3(1, 1, 1);
  return (object) => () => {
    // 그리기 호출을 줄이려 묶은 메시는 숨겨져 있어도(`staticBatcher.ts`) 상자에 넣는다
    if (!intendedVisible(object)) return null;
    object.updateWorldMatrix(true, true);
    object.matrixWorld.decompose(framePosition, frameRotation, frameScale);
    ownFrame.compose(framePosition, frameRotation, unitScale);
    fromFrame.copy(ownFrame).invert();
    box.makeEmpty();
    traverseIntended(object, (child) => {
      // 고르지 않는 효과(머그 김 판)는 상자에 넣지 않는다
      if (child.userData.pickable === false) return;
      const geometry = (child as Mesh).geometry;
      if (!geometry) return;
      geometry.boundingBox ?? geometry.computeBoundingBox();
      if (!geometry.boundingBox) return;
      // 부품 → 제 좌표를 한 행렬로 묶어 한 번만 옮긴다 (월드를 거치면 상자가 두 번 부푼다).
      part.copy(geometry.boundingBox).applyMatrix4(toFrame.multiplyMatrices(fromFrame, child.matrixWorld));
      box.union(part);
    });
    return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray(), matrix: ownFrame.toArray() };
  };
}
