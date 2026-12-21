import type { DataTexture, ImageTexture } from '../../../../lib/texture';
import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { linearHex } from '../../../../lib/math/color';

/**
 * 메인 페이지 소품 재질 한 벌 (WebGPU 포팅 6단계, docs/plans/webgpuPort/homePort.md "재질 묶음"). three도 GPU도 모르는 값 묶음이다.
 * 소품은 이것만 만들고, 그리는 길이 제 재질로 바꾼다: three 길은 `graphics/homeMaterial.ts`의 `homeMaterial`(공용 PBR TSL판),
 * gpu 길은 `gpu/homeSceneMaterial.ts`(scene 층 `Material`, 공용 PBR 타입). 방 빛·해·창 가림·화면 빛은 장면 광원 묶음이 채운다.
 *
 * 2026-12-21 정리 C: 소품마다 따로 있던 재질 감싸개(`caseMaterial`, `studentDesk.finish`, `paletteMaterial`, 파일마다의 `material()`)가
 * 같은 옵션 묶음(방 광원, 월드 1 = 9cm, 해진 느낌, 방 빛 배율)을 되풀이하던 것을 이 묶음 하나로 모았다.
 */

/** 재질 그림: 캔버스 그림(`ImageTexture`) 또는 코드로 채운 값 그림(`DataTexture`, 니트 노멀 맵) */
export type HomeTexture = ImageTexture | DataTexture;

/** 선형 RGB */
export type Rgb = readonly [number, number, number];

/** 그리는 동안 바뀌는 색 (공유 uniform 꼴: 재질이 이 객체를 함께 참조해 `value`를 고치면 바로 따른다) */
export interface LiveRgb {
  readonly value: readonly number[];
}

/** 그리는 동안 바뀌는 수 */
export interface LiveNumber {
  readonly value: number;
}

/** 해진 느낌 묶음 이름 (`WEAR_PROFILES`) */
export type WearKind = keyof typeof WEAR_PROFILES;

/** 해진 느낌 한 묶음: [긁힘, 손자국, 올·섬유, 닳음]이 가장 센 곳에서 거칠기에 더하는 값, 모서리 몫, 그림 한 장이 덮는 크기(미터) */
export interface WearProfile {
  readonly weights: readonly [number, number, number, number];
  readonly edge?: number;
  readonly tile?: number;
  /** 0보다 크면 물체 자리 대신 uv × 이 값으로 읽는다 (움직이는 천) */
  readonly uvScale?: number;
}

/**
 * 책상 소품의 해진 느낌 (2026-12-13 사용자 요청: 만든 오브제들에 roughness 디테일 맵으로 쓴 흔적을 주고, 오브제 특징에 맞게 여러 맵을 섞는다).
 * 공용 PBR의 `wear` 옵션(docs/lib/shading.md "해진 느낌")에 재질 묶음마다 채널 무게를 준다. 그림은 한 장을 모두 함께 쓰고,
 * 전체 세기는 튜닝 `wear.strength`(편집기 "해진 느낌")가 정한다. 음수 무게는 그 자리가 손때·닳음으로 반들거린다는 뜻이다.
 */
export const WEAR_PROFILES = {
  /** 결 있는 무광 플라스틱 (컴퓨터·모니터·키보드·마우스·스피커·게임기 몸체): 손 닿는 곳과 모서리가 반들반들해지고 잔긁힘은 하얗게 거칠다 */
  plasticMatte: { weights: [0.14, -0.3, 0, -0.28], edge: -0.35, tile: 0.12 },
  /** 매끈한 사출 플라스틱 (키캡·폰·시계 판·CD 케이스·이어폰): 잔긁힘과 지문으로 광이 뿌예진다 */
  plasticGlossy: { weights: [0.45, 0.32, 0.04, 0.12], edge: 0.25, tile: 0.1 },
  /** 유약 바른 도자기 (머그): 지문·물 자국, 입술·밑동 모서리의 유약이 닳아 거칠다 */
  ceramic: { weights: [0.28, 0.3, 0, 0.1], edge: 0.45, tile: 0.1 },
  /** 금속 (선풍기 철망·날개·몸, 창틀 쇠, 달력 철사, 자물쇠): 긁힘과 손자국, 모서리는 닳아 반들거린다 */
  metal: { weights: [0.4, 0.25, 0, 0.12], edge: -0.12, tile: 0.14 },
  /** 칠한 쇠·나무 (책상·의자 틀, 창틀 칠, 커튼 봉): 긁힘, 모서리 칠이 벗겨져 거칠다 */
  painted: { weights: [0.35, 0.12, 0, 0.16], edge: 0.45, tile: 0.14 },
  /** 책상 상판 무늬목 합판: 긁힘과 컵 자국, 팔 닿는 자리는 반들반들 */
  laminate: { weights: [0.32, 0.22, 0, -0.16], edge: 0.3, tile: 0.25 },
  /** 천 (커튼·의자 천·장패드): 보풀, 눌리고 쓸려 번들거리는 자리 */
  fabric: { weights: [0, -0.12, 0.12, -0.35], edge: -0.2, tile: 0.06 },
  /** 종이 (포스터·세계 지도·달력·잡지): 섬유결, 손때로 반들거리는 자리, 해진 가장자리 */
  paper: { weights: [0.06, -0.3, 0.1, -0.2], edge: 0.2, tile: 0.2 },
  /** 유리·아크릴 (창유리·시계 유리·컵·게임기 렌즈): 지문과 물 마른 자국, 잔긁힘 */
  glass: { weights: [0.2, 0.4, 0, 0.15], edge: 0.1, tile: 0.12 },
  /** 고무·펠트 받침 (발, 구멍 바닥): 닿는 곳이 눌려 반들거린다 */
  rubber: { weights: [0.05, -0.2, 0.05, -0.25], edge: -0.2, tile: 0.08 },
  /** 필기구 (색칠한 연필 나무·쇠 꼭지·지우개·연필꽂이를 한 재질로): 칠 긁힘, 모서리 칠 벗겨짐 */
  stationery: { weights: [0.3, 0.15, 0, 0.12], edge: 0.35, tile: 0.06 },
} as const satisfies Record<string, WearProfile>;

/** 표면 무늬로 고르는 기본 묶음. 무늬가 없으면(-1) 해진 느낌을 넣지 않는다 (재질이 따로 고른다) */
const BY_SURFACE: Partial<Record<number, WearKind>> = {
  [SURFACE_KINDS.plastic]: 'plasticMatte',
  [SURFACE_KINDS.glossyPlastic]: 'plasticGlossy',
  [SURFACE_KINDS.metal]: 'metal',
  [SURFACE_KINDS.paper]: 'paper',
  [SURFACE_KINDS.fabric]: 'fabric',
  [SURFACE_KINDS.glass]: 'glass',
  [SURFACE_KINDS.wood]: 'laminate',
  [SURFACE_KINDS.clay]: 'ceramic',
};

/** 재질이 고른 묶음(`kind`)이 있으면 그것, 없으면 표면 무늬로 고른 묶음 */
export function wearKindFor(surface: number | undefined, kind?: WearKind): WearKind | undefined {
  return kind ?? (surface === undefined ? undefined : BY_SURFACE[surface]);
}

/** 해진 느낌 고르기: 묶음 이름, 또는 묶음에 그 재질만 바꿀 값(`extra`, 예: 천의 `uvScale`)을 얹은 것 */
export type HomeWear = WearKind | { readonly kind: WearKind; readonly extra: Partial<WearProfile> };

/** 월드 단위 1(게임기 몸체 너비)이 실제 몇 미터인지. 표면 결과 해진 느낌의 크기를 실제 소품에 맞춘다 */
export const HOME_METERS_PER_UNIT = 0.09;

/**
 * 소품 재질 값 묶음 (공용 PBR 옵션 이름을 따른다, docs/lib/shading.md). 빠진 값은 공용 PBR 기본값이다.
 * 빛은 모두 메인 방 광원 묶음에서 오고, 재질은 그 빛을 얼마나 받는지(`roomBoost`·`sunBoost`)만 정한다.
 */
export interface HomeMaterialSpec {
  /** 바탕색 (선형 RGB). 그림(`map`)이 있으면 그 색에 곱한다 */
  readonly baseColor?: Rgb | LiveRgb;
  readonly roughness?: number;
  readonly metallic?: number;
  /** 스스로 내는 빛 (선형 RGB) */
  readonly emissive?: Rgb | LiveRgb;
  /** 톤 매핑 전 노출 */
  readonly exposure?: number;
  /** 표면 무늬 번호 (`SURFACE_KINDS`, -1 없음) */
  readonly surface?: number;
  readonly wear?: HomeWear;
  readonly metersPerUnit?: number;
  /** 바탕 그림 (sRGB) */
  readonly map?: HomeTexture | null;
  /** 바탕 그림 밝기를 요철로 쓰는 높이 (미터) */
  readonly mapBump?: number;
  /** 금속성·거칠기 그림 (선형, glTF 규약) */
  readonly metalRoughMap?: HomeTexture | null;
  readonly normalMap?: HomeTexture | null;
  /** 노멀 맵 세기 (바뀌는 값이면 그리기마다 따른다: 튜닝 uniform) */
  readonly normalScale?: number | LiveNumber;
  /** 천의 보풀 광택 (선형 RGB) */
  readonly sheen?: Rgb;
  readonly sheenRoughness?: number;
  /** 뒤에서 든 빛이 배어 나오는 몫 (선형 RGB, 얇은 천) */
  readonly translucency?: Rgb;
  /** 직사광 가림 그림: 기본 창빛 가림 그림(`window`), 커튼은 커튼 뒤 창 구멍 그림(`curtain`, `homeLights.ts`의 `HOME_CURTAIN_MASK`) */
  readonly lightMask?: 'window' | 'curtain';
  /** 1보다 작으면 반투명 */
  readonly opacity?: number;
  /** 그림 알파가 이보다 작은 곳은 버린다 */
  readonly alphaTest?: number;
  /** 앞뒤를 모두 그린다 (얇은 판) */
  readonly doubleSided?: boolean;
  /** 반투명이어도 깊이를 쓴다 (물에 잠긴 얼음: 물낯·유리가 그 위를 덮는다) */
  readonly depthWrite?: boolean;
  /** 깊이를 카메라 쪽(음수)으로 당기는 몫 (겉면에 바로 붙은 스티커가 깊이 싸움을 하지 않게, three `polygonOffset` 기울기·단위) */
  readonly depthOffset?: number;
  /** 방 빛(환경 맵)을 더 받는 배율 (그늘에 묻히는 소품을 띄운다). 기본 1 */
  readonly roomBoost?: number | LiveNumber;
  /** 노을 창빛(해)에 곱하는 배율 (책상·방·벽 소품). 없으면 해를 그대로 받는다 */
  readonly sunBoost?: number;
  /**
   * 편집기 재질 슬롯(튜닝 `materials`)에 넣는 재질이다. 프리셋의 표면 무늬를 켤 수 있게 무늬 코드를 늘 넣으므로
   * 셰이더가 커서 슬롯이 있는 소품에만 쓴다 (2026-12-15 휴대폰 트레이스: 소품 전체에 넣으면 컴파일이 약 3분의 1 더 걸렸다)
   */
  readonly slotted?: boolean;
  /** 이름표 (편집기·디버그) */
  readonly label?: string;
}

/** `homeMaterialSpec`이 받는 편한 꼴: 색은 16진 sRGB(`srgb`)로도 주고, 해진 느낌은 비우면 표면 무늬로 고른다 */
export interface HomeMaterialOptions extends Omit<HomeMaterialSpec, 'baseColor'> {
  /** 선형 바탕색. 없으면 `srgb`, 그것도 없으면 `fallback` */
  readonly color?: Rgb | LiveRgb;
  /** sRGB 바탕색 (16진) */
  readonly srgb?: number;
}

/**
 * 소품 재질 값 묶음을 만든다. 표면 무늬로 해진 느낌을 고르고(`wearKindFor`), 월드 잣대는 기본 9cm다.
 * `fallback`은 색을 하나도 주지 않았을 때의 바탕색이다 (케이스는 회색, 그림 재질은 흰색).
 */
export function homeMaterialSpec(options: HomeMaterialOptions, fallback: Rgb = [1, 1, 1]): HomeMaterialSpec {
  const { color, srgb, ...rest } = options;
  const kind = typeof options.wear === 'object' ? options.wear : wearKindFor(options.surface, options.wear);
  return {
    ...rest,
    baseColor: color ?? (srgb !== undefined ? linearHex(srgb) : fallback),
    wear: kind,
    metersPerUnit: options.metersPerUnit ?? HOME_METERS_PER_UNIT,
  };
}
