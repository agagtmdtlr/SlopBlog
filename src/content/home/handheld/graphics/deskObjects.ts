import type { Group, Object3D } from 'three';
import type { Bounds } from '../../../../lib/editable';
import type { KindDef, Spot } from '../../../../lib/sceneObjects';
import { DESK_KIND_SPECS, type DeskKind } from '../deskLayout';
import { createDeskAircon, type DeskAircon } from './deskAircon';
import { createDeskCalendar, type DeskCalendar } from './deskCalendar';
import { createDeskDiary, type DeskDiary } from './deskDiary';
import { createDeskChair, type DeskChair } from './deskChair';
import { createDeskClock, type DeskClock } from './deskClock';
import { createDeskComputer, type DeskComputer } from './deskComputer';
import { createDeskDiscs, type DeskDiscs } from './deskDiscs';
import { createDeskEarphones, type DeskEarphones } from './deskEarphones';
import { createDeskFan, type DeskFan } from './deskFan';
import { createDeskGamepad, type DeskGamepad } from './deskGamepad';
import { createDeskGlass } from './deskGlass';
import { createDeskKeyboard, type DeskKeyboard } from './deskKeyboard';
import { createDeskMagazine, type DeskMagazine } from './deskMagazine';
import { createDeskMat, type DeskMat } from './deskMat';
import { createDeskMonitor, type DeskMonitor } from './deskMonitor';
import { createDeskMouse, type DeskMouse } from './deskMouse';
import { createDeskMug, type DeskMug } from './deskMug';
import { createDeskPhone, type DeskPhone } from './deskPhone';
import { createDeskPoster, type DeskPoster } from './deskPoster';
import { createDeskPowerStrip, type DeskPowerStrip } from './deskPowerStrip';
import { applyPose, placeInSpace } from './deskPlacement';
import { deskPose } from '../look/deskSpaces';
import { createDeskWorldMap, type DeskWorldMap } from './deskWorldMap';
import { createDeskRadio, type DeskRadio } from './deskRadio';
import { createDeskPlant, type DeskPlant } from './deskPlant';
import { createDeskCassettes, type DeskCassettes } from './deskCassettes';
import { createDeskBusinessCard, type DeskBusinessCard } from './deskBusinessCard';
import { createDeskStickyPads, type DeskStickyPads } from './deskStickyPads';
import { createDeskRobot, type DeskRobot } from './deskRobot';
import { createDeskSpeaker, type DeskSpeaker } from './deskSpeaker';
import { createDeskWebcam, type DeskWebcam } from './deskWebcam';
import { createEraser, createLoosePencil, createPencilCup, type DeskStationery } from './deskStationery';

/** 책상 소품 하나 (종류가 만드는 것) */
/** 그룹 하나뿐인 소품 (게임기를 돌리는 그룹, 물컵) */
export interface DeskGroupProp {
  readonly group: Group;
}

export type DeskObject =
  | { readonly kind: 'handheld'; readonly prop: DeskGroupProp }
  | { readonly kind: 'magazine'; readonly prop: DeskMagazine }
  | { readonly kind: 'keyboard'; readonly prop: DeskKeyboard }
  | { readonly kind: 'mouse'; readonly prop: DeskMouse }
  | { readonly kind: 'discs'; readonly prop: DeskDiscs }
  | { readonly kind: 'earphones'; readonly prop: DeskEarphones }
  | { readonly kind: 'clock'; readonly prop: DeskClock }
  | { readonly kind: 'glass'; readonly prop: DeskGroupProp }
  | { readonly kind: 'monitor'; readonly prop: DeskMonitor }
  | { readonly kind: 'deskMat'; readonly prop: DeskMat }
  | { readonly kind: 'calendar'; readonly prop: DeskCalendar }
  | { readonly kind: 'speaker'; readonly prop: DeskSpeaker }
  | { readonly kind: 'computer'; readonly prop: DeskComputer }
  | { readonly kind: 'chair'; readonly prop: DeskChair }
  | { readonly kind: 'mug'; readonly prop: DeskMug }
  | { readonly kind: 'fan'; readonly prop: DeskFan }
  | { readonly kind: 'phone'; readonly prop: DeskPhone }
  | { readonly kind: 'ringsPoster'; readonly prop: DeskPoster }
  | { readonly kind: 'heroPoster'; readonly prop: DeskPoster }
  | { readonly kind: 'pencilCup'; readonly prop: DeskStationery }
  | { readonly kind: 'pencil'; readonly prop: DeskStationery }
  | { readonly kind: 'eraser'; readonly prop: DeskStationery }
  | { readonly kind: 'powerStrip'; readonly prop: DeskPowerStrip }
  | { readonly kind: 'worldMap'; readonly prop: DeskWorldMap }
  | { readonly kind: 'aircon'; readonly prop: DeskAircon }
  | { readonly kind: 'gamepad'; readonly prop: DeskGamepad }
  | { readonly kind: 'radio'; readonly prop: DeskRadio }
  | { readonly kind: 'plant'; readonly prop: DeskPlant }
  | { readonly kind: 'cassettes'; readonly prop: DeskCassettes }
  | { readonly kind: 'cassettesCase'; readonly prop: DeskCassettes }
  | { readonly kind: 'businessCard'; readonly prop: DeskBusinessCard }
  | { readonly kind: 'stickyPads'; readonly prop: DeskStickyPads }
  | { readonly kind: 'diary'; readonly prop: DeskDiary }
  | { readonly kind: 'robot'; readonly prop: DeskRobot }
  | { readonly kind: 'webcam'; readonly prop: DeskWebcam };

/** 종류 이름 → 소품 */
export interface DeskProps {
  handheld: DeskGroupProp;
  magazine: DeskMagazine;
  keyboard: DeskKeyboard;
  mouse: DeskMouse;
  discs: DeskDiscs;
  earphones: DeskEarphones;
  clock: DeskClock;
  glass: DeskGroupProp;
  monitor: DeskMonitor;
  deskMat: DeskMat;
  calendar: DeskCalendar;
  speaker: DeskSpeaker;
  computer: DeskComputer;
  chair: DeskChair;
  mug: DeskMug;
  fan: DeskFan;
  phone: DeskPhone;
  ringsPoster: DeskPoster;
  heroPoster: DeskPoster;
  pencilCup: DeskStationery;
  pencil: DeskStationery;
  eraser: DeskStationery;
  powerStrip: DeskPowerStrip;
  worldMap: DeskWorldMap;
  aircon: DeskAircon;
  gamepad: DeskGamepad;
  radio: DeskRadio;
  plant: DeskPlant;
  cassettes: DeskCassettes;
  cassettesCase: DeskCassettes;
  businessCard: DeskBusinessCard;
  stickyPads: DeskStickyPads;
  diary: DeskDiary;
  robot: DeskRobot;
  webcam: DeskWebcam;
}

/** 만든 소품들 중 그 종류의 것 */
export function deskProp<K extends DeskKind>(objects: readonly { readonly instance: DeskObject }[], kind: K): DeskProps[K] {
  const found = objects.find((o) => o.instance.kind === kind);
  if (!found) throw new Error(`배치 파일에 ${kind} 종류의 소품이 없다`);
  return found.instance.prop as DeskProps[K];
}

/** 소품의 three.js 그룹 (책상 판에 붙인다) */
export const deskGroup = (object: DeskObject): Object3D => object.prop.group;

export interface DeskKindsOptions {
  /** 잡지 표지에 쓸 블로그 제목 */
  readonly title: string;
  /** 책상 윗면 높이 (눕힌 판 좌표 z) */
  readonly floorZ: number;
  /** 게임기 모델을 담은 그룹. 게임기 종류가 이 그룹을 책상 판 위에서 옮기고 돌린다 */
  readonly handheld: Group;
  /** 지금 게임기 자리. 디스크 무더기는 게임기 위로도 떨어뜨려 쌓는다 */
  handheldSpot(): Spot;
  /** 지금 잡지 자리. 디스크 무더기는 잡지 위로도 떨어뜨려 쌓는다 */
  magazineSpot(): Spot;
  /** 지금 장패드 자리. 키보드가 그 위에 있으면 두께만큼 들어 올린다 */
  matSpot(): Spot;
  /** 지금 다이어리 자리. 연필·지우개가 그 표지 위에 있으면 표지 윗면에 놓는다 */
  diarySpot(): Spot;
  /** 소품 그룹의 편집기 고르기 상자 */
  bounds(object: Object3D): Bounds | null;
}

/**
 * 책상 소품의 종류 (종류 명세 `deskLayout.ts`에 만들기·옮기기·고르기 상자를 붙인 것, `lib/sceneObjects`).
 * 배치 파일의 자리로 만들고 공간 표(`look/deskSpaces.ts`의 `deskPose`)로 판 좌표에 놓는다. 디스크 무더기는 자리가 바뀌면 잡지·게임기와 함께 다시 떨어뜨려 쌓는다.
 * 게임기는 뒷면이 책상에 닿게(원점이 판 좌표 z = 0) 놓는다.
 */
export function deskKinds({
  title,
  floorZ,
  handheld,
  handheldSpot,
  magazineSpot,
  matSpot,
  diarySpot,
  bounds,
}: DeskKindsOptions): Readonly<Record<DeskKind, KindDef<Record<string, never>, DeskObject>>> {
  // 놓이는 곳·받침은 공간 표(`look/deskSpaces.ts`의 `DESK_PLACES`)가 종류마다 정한다: 장패드·다이어리 위면 그 윗면에, 게임기는 뒷면이 책상에 닿게, 의자·선풍기는 방 바닥, 포스터·에어컨은 뒤 벽, 세계 지도는 창 벽
  const supports = { mat: matSpot, diary: diarySpot };
  const placeGroup = (object: DeskObject, spot: Spot) => applyPose(deskGroup(object), deskPose(object.kind, spot, floorZ, supports));
  const kind = (name: DeskKind, create: () => DeskObject, place: (object: DeskObject, spot: Spot) => void = placeGroup) => ({
    ...DESK_KIND_SPECS[name],
    build: (_: unknown, spot: Spot) => {
      const object = create();
      place(object, spot);
      return object;
    },
    place,
    bounds: (object: DeskObject) => bounds(deskGroup(object)),
  });
  const placeDiscs = (object: DeskObject, spot: Spot) => {
    if (object.kind === 'discs') object.prop.place(spot, magazineSpot(), handheldSpot());
  };
  return {
    handheld: kind('handheld', () => ({ kind: 'handheld', prop: { group: handheld } })),
    magazine: kind('magazine', () => ({ kind: 'magazine', prop: createDeskMagazine(title) })),
    keyboard: kind('keyboard', () => ({ kind: 'keyboard', prop: createDeskKeyboard() })),
    mouse: kind('mouse', () => ({ kind: 'mouse', prop: createDeskMouse() })),
    discs: kind('discs', () => ({ kind: 'discs', prop: createDeskDiscs(floorZ) }), placeDiscs),
    earphones: kind('earphones', () => ({ kind: 'earphones', prop: createDeskEarphones() })),
    clock: kind('clock', () => ({ kind: 'clock', prop: createDeskClock(floorZ) })),
    glass: kind('glass', () => ({ kind: 'glass', prop: { group: createDeskGlass() } })),
    monitor: kind('monitor', () => ({ kind: 'monitor', prop: createDeskMonitor() })),
    deskMat: kind('deskMat', () => ({ kind: 'deskMat', prop: createDeskMat() })),
    calendar: kind('calendar', () => ({ kind: 'calendar', prop: createDeskCalendar() })),
    speaker: kind('speaker', () => ({ kind: 'speaker', prop: createDeskSpeaker() })),
    computer: kind('computer', () => ({ kind: 'computer', prop: createDeskComputer() })),
    chair: kind('chair', () => ({ kind: 'chair', prop: createDeskChair() })),
    mug: kind('mug', () => ({ kind: 'mug', prop: createDeskMug() })),
    fan: kind('fan', () => ({ kind: 'fan', prop: createDeskFan() })),
    phone: kind('phone', () => ({ kind: 'phone', prop: createDeskPhone() })),
    ringsPoster: kind('ringsPoster', () => ({ kind: 'ringsPoster', prop: createDeskPoster('rings') })),
    heroPoster: kind('heroPoster', () => ({ kind: 'heroPoster', prop: createDeskPoster('hero') })),
    pencilCup: kind('pencilCup', () => ({ kind: 'pencilCup', prop: createPencilCup() })),
    pencil: kind('pencil', () => ({ kind: 'pencil', prop: createLoosePencil() })),
    eraser: kind('eraser', () => ({ kind: 'eraser', prop: createEraser() })),
    powerStrip: kind('powerStrip', () => ({ kind: 'powerStrip', prop: createDeskPowerStrip() })),
    worldMap: kind('worldMap', () => ({ kind: 'worldMap', prop: createDeskWorldMap() })),
    aircon: kind('aircon', () => ({ kind: 'aircon', prop: createDeskAircon() })),
    gamepad: kind('gamepad', () => ({ kind: 'gamepad', prop: createDeskGamepad() })),
    radio: kind('radio', () => ({ kind: 'radio', prop: createDeskRadio() })),
    plant: kind('plant', () => ({ kind: 'plant', prop: createDeskPlant() })),
    cassettes: kind('cassettes', () => ({ kind: 'cassettes', prop: createDeskCassettes('radio') })),
    cassettesCase: kind('cassettesCase', () => ({ kind: 'cassettesCase', prop: createDeskCassettes('case') })),
    businessCard: kind('businessCard', () => ({ kind: 'businessCard', prop: createDeskBusinessCard() })),
    stickyPads: kind('stickyPads', () => ({ kind: 'stickyPads', prop: createDeskStickyPads() })),
    diary: kind('diary', () => ({ kind: 'diary', prop: createDeskDiary() })),
    robot: kind('robot', () => ({ kind: 'robot', prop: createDeskRobot() })),
    webcam: kind('webcam', () => ({ kind: 'webcam', prop: createDeskWebcam() })),
  };
}

/** 뒤 벽 자리 → 눕힌 판 좌표 (놓이는 곳 wall, 공간 표 `look/deskSpaces.ts`) */
export const placeOnWall = (object: Object3D, spot: Spot, floorZ: number): void => placeInSpace(object, 'wall', spot, floorZ);

export { diarySurface, onDiary, onMat } from '../look/deskSpaces';
