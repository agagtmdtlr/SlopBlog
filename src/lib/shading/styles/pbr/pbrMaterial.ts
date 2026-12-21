import { Vector3, type Material, type Matrix4, type Side, type Texture } from 'three';
import { type FloatInput, type SharedUniform, type Vec3Input } from '../../uniforms';
import type { Node } from 'three/webgpu';
import type { PbrLook } from '../../materialPresets';
import type { RoomBoost, SceneLights } from '../../sceneLights';

/** 공용 PBR 재질인지 (`createPbrNodeMaterial`이 만든 재질) */
export function isPbrMaterial(material: Material): boolean {
  return Boolean((material.userData as { pbrNode?: unknown } | undefined)?.pbrNode);
}

export { PBR_DEFAULTS } from './pbrDefaults';

/**
 * 모든 PBR 재질이 함께 읽는 톤 매핑 (페이지 하나에 하나): x 종류(0 ACES 근사식, 1 AgX, 2 없음), y AgX 노출, z AgX 채도.
 * 기본은 ACES라 그대로 두면 화면이 바뀌지 않는다. 콘텐츠가 값을 고치면 이미 만든 재질에도 바로 반영된다 (메인 페이지는 AgX).
 * 없음(2)은 톤 매핑 전 밝기(HDR, 선형)를 그대로 내고 스크린 패스 `hdrCamera`가 노출·톤을 맡는다 (Sponza, docs/lib/screenPass.md).
 */
export const PBR_TONE: SharedUniform<Vector3> = { value: new Vector3(0, 1, 1) };

/** 모든 PBR 재질이 함께 읽는 AgX 대비 (`agxFilm`의 `contrast`). 1이면 그대로다 (2026-12-17, 메인 페이지는 튜닝 `toneMapping.contrast`) */
export const PBR_TONE_CONTRAST: SharedUniform<number> = { value: 1 };

/**
 * 편집기의 광원 보기 (개발 서버에서만, docs/tools/editor.md "렌더 모드"): 1이면 모든 PBR 재질이 바탕색·무늬·금속성을 버리고
 * 같은 회색 흙(바탕 0.6, 거칠기 0.85, 금속 0)으로 받은 빛만 보인다. 스스로 내는 빛(`emissive`)은 그대로다.
 * 배포 빌드에는 이 분기가 셰이더에 들어가지 않는다 (`import.meta.env.DEV`).
 */
export const PBR_CLAY: SharedUniform<number> = { value: 0 };

/** `PBR_TONE.value.x`에 넣는 톤 매핑 번호 */
export const TONE_MAPPINGS = { aces: 0, agx: 1, none: 2 } as const;

/** 둘레 빛 가림(`PbrOptions.occlusion`)이 받는 가장 많은 방향 수 (셰이더의 행렬 배열 길이) */
export const PBR_OCCLUSION_VIEWS = 16;

/** 화면 빛(`PbrOptions.screenLights`)의 가장 많은 수 (셰이더의 배열 길이). 메인 페이지는 모니터 둘과 천장 등 하나를 넣는다 */
export const PBR_SCREEN_LIGHTS = 3;

/** 그림자를 쓰는 화면 빛의 가장 많은 수 (`PbrScreenShadow`, 앞쪽 화면 빛부터). 메인 페이지는 모니터 둘 (2026-12-17) */
export const PBR_SCREEN_SHADOWS = 2;

export interface PbrOptions {
  /** 바탕색 (선형 RGB). `InstancedMesh`에 `instanceColor`가 있으면 그 색을 쓴다. */
  baseColor?: Vec3Input;
  /** 0 유전체 ~ 1 금속 */
  metallic?: FloatInput;
  /** 0 매끈 ~ 1 거침 (0.04 아래는 0.04로 본다) */
  roughness?: FloatInput;
  /** 스스로 내는 빛 (선형 RGB) */
  emissive?: Vec3Input;
  /**
   * 장면 광원 묶음 (`SceneLights`, docs/lib/sceneLights.md). 주면 빛 옵션(아래 `lightDir`부터 방 빛·그림자·가림 그림·화면 빛까지)을
   * 묶음에서 채운다. 따로 준 빛 옵션이 묶음보다 이긴다.
   */
  lights?: SceneLights;
  /** 묶음의 방 빛 세기에 곱하는 이 재질의 배율 (그늘에 묻히는 소품을 띄운다). `lights`의 방 빛이 있을 때만 쓴다. 기본 1 */
  roomBoost?: RoomBoost;
  /** 표면에서 빛 쪽을 가리키는 방향 (월드 공간, 길이는 상관없다). `lights`가 없으면 꼭 준다 */
  lightDir?: Vec3Input;
  /** 직사광 색과 세기 (선형 RGB) */
  lightColor?: Vec3Input;
  /** 위를 보는 면이 받는 앰비언트 (선형 RGB) */
  skyColor?: Vec3Input;
  /** 아래를 보는 면이 받는 앰비언트 (선형 RGB) */
  groundColor?: Vec3Input;
  /** 반구 앰비언트의 위쪽. 행성 위라면 그 자리의 위쪽을 준다. */
  up?: Vec3Input;
  /** 톤 매핑 전에 곱하는 노출 */
  exposure?: FloatInput;
  /**
   * 표면 무늬 번호 (`SURFACE_KINDS`, 공용 조각 shading/surface). 고르면 무늬가 밝기·요철·거칠기·금속성을 정하고
   * `roughness`·`metallic`은 쓰지 않는다. 기본 -1(무늬 없음)
   */
  surface?: number;
  /** 월드 단위 1이 몇 미터인지. 표면 무늬의 크기와 요철 높이를 맞춘다. 기본 1 */
  metersPerUnit?: number;
  /** 1보다 작으면 반투명하다 (유리·아크릴: 반사는 그대로, 퍼지는 빛만 이만큼 덮음, 비스듬히 볼수록 불투명). 기본 1 */
  opacity?: number;
  /**
   * 환경 큐브 맵 (선형 RGB, 밉맵 있음. `createRoomEnvironment`). 공유 uniform으로 넘기면 맵을 나중에 만들어 넣어도 된다.
   * `envIntensity`가 0보다 크면 반구 앰비언트(`skyColor`·`groundColor`·`up`) 대신 이 맵의 빛으로 비춘다.
   */
  envMap?: Texture | SharedUniform<Texture | null>;
  /** 환경 빛 세기. 기본 0(환경 맵을 쓰지 않음) */
  envIntensity?: FloatInput;
  /** 환경 맵의 가장 흐린 밉 단계 (보통 log2(면 크기)). 기본 8 */
  envMaxLod?: FloatInput;
  /**
   * 바탕 그림 (sRGB 텍스처, 예: 캔버스 그림). 바탕색에 곱한다. 메시의 `uv`를 쓴다.
   * 표면 무늬(`surface`)와 함께 쓰면 무늬의 밝기도 곱해진다.
   */
  map?: Texture | null;
  /** 바탕 그림의 밝기를 요철로 쓰는 높이 (미터, 예: 나무 결 0.0004). 기본 0(요철 없음) */
  mapBump?: number;
  /**
   * 직사광을 가리는 그림 (창 틈새·나뭇잎 사이로 드는 빛 같은 무늬). 빨강 값(0 가림 ~ 1 다 받음)을 직사광에 곱한다.
   * `matrix`는 월드 자리를 그림 자리(xy 0~1)로 옮기는 행렬이고, 그 밖은 가려진다. 기본 없음(가리지 않음)
   */
  lightMask?: LightMask;
  /** 접선 공간 노멀 맵 (선형 텍스처, glTF 방향). 메시의 `uv`로 읽고 접선은 화면 미분으로 만든다. 기본 없음 */
  normalMap?: Texture | null;
  /** 노멀 맵 세기. 기본 1 */
  normalScale?: FloatInput;
  /** 금속성·거칠기 그림 (선형 텍스처, glTF 규약: 초록 거칠기, 파랑 금속성). `roughness`·`metallic`에 곱한다. 기본 없음 */
  metalRoughMap?: Texture | null;
  /** 바탕 그림의 알파가 이 값보다 작은 픽셀을 버린다 (glTF alphaMode MASK). 기본 0(버리지 않음) */
  alphaTest?: number;
  /** 직사광 그림자 (빛 쪽에서 그린 깊이 그림). 기본 없음(가리지 않음) */
  shadow?: PbrShadow;
  /** 둘레 빛 가림 (하늘 여러 방향의 깊이 그림 묶음으로 구한 하늘이 보이는 몫). 기본 없음 */
  occlusion?: PbrOcclusion;
  /** 스스로 빛나는 화면이 앞을 비추는 빛 (모니터 화면 같은). 기본 없음 */
  screenLights?: PbrScreenLights;
  /**
   * 천의 보풀 광택 색과 세기 (선형 RGB, Charlie 분포). 면·벨벳처럼 윤곽 쪽이 부옇게 밝아진다.
   * 직사광·화면 빛·둘레 빛(어림값)에 더한다. 기본 0(없음)
   */
  sheen?: Vec3Input;
  /** 보풀 광택이 퍼지는 정도 (0 좁은 띠 ~ 1 넓게). 기본 0.5 */
  sheenRoughness?: FloatInput;
  /**
   * 얇은 천·종이의 비침 (선형 RGB, 0 ~ 1 둘레). 뒤에서 든 직사광이 바탕색 × 이 값 × 뒤에서 든 몫(-N·L)만큼 앞으로 배어 나온다.
   * 직사광의 빛 가림 그림·그림자를 그대로 받는다. 양면(`DoubleSide`) 판에 쓴다. 기본 0(없음)
   */
  translucency?: Vec3Input;
  /** 해진 느낌 거칠기 (긁힘·손자국·올·닳음 그림과 모서리 닳음, `createWearTexture`). 기본 없음 */
  wear?: PbrWear;
  /**
   * 겉에 덧입히는 막 (이끼, 녹물, 먼지): 표면 무늬 다음, 빛 계산 앞에서 바탕색·거칠기·금속성을 고친다. 노드 재질만 받는다.
   * 같은 함수 객체를 준 재질끼리만 셰이더를 나눠 쓰므로 재질마다 새로 만들지 말고 하나를 함께 준다.
   */
  coat?: PbrCoat;
  /** 정점을 옮기는 노드 (바람 등, 인스턴스 행렬을 곱한 뒤의 물체 좌표). 노드 재질만 받는다. 그림자 깊이 그림에는 들어가지 않는다 */
  position?: Node<'vec3'>;
  side?: Side;
}

/** 막이 고치는 표면. `base`·`roughness`·`metallic`은 변수라 `assign`으로 바꾼다. 자리와 법선은 월드 좌표다 */
export interface PbrCoatSurface {
  readonly base: Node<'vec3'>;
  readonly roughness: Node<'float'>;
  readonly metallic: Node<'float'>;
  readonly worldPos: Node<'vec3'>;
  readonly normal: Node<'vec3'>;
}
export type PbrCoat = (surface: PbrCoatSurface) => void;

/**
 * 해진 느낌 거칠기 (`PbrOptions.wear`, docs/lib/shading.md "해진 느낌"). 그림(`createWearTexture`)의 네 채널
 * (긁힘, 손자국, 올·섬유, 닳음)을 물체 자체 좌표(미터)에 세 축으로 깔아 읽고, 채널마다 무게를 곱해 거칠기에 더한다.
 * 음수 무게는 그 흔적이 있는 곳을 반들반들하게 한다 (손때 묻어 번들거리는 무광 플라스틱·천).
 */
export interface PbrWear {
  /** 해진 느낌 그림 (`createWearTexture`, 반복·선형). 공유 uniform이면 나중에 넣어도 된다 */
  readonly map: Texture | SharedUniform<Texture | null>;
  /** 채널(긁힘, 손자국, 올, 닳음)마다 거칠기에 더하는 몫. 흔적이 가장 센 곳(1)에서의 값이다 */
  readonly weights: readonly [number, number, number, number];
  /** 둥근 모서리에서 거칠기에 더하는 몫 (음수면 모서리가 닳아 반들거린다). 기본 0 */
  readonly edge?: number;
  /** 그림 한 장이 덮는 크기 (미터). 작을수록 흔적이 잘다. 기본 0.15 */
  readonly tile?: number;
  /**
   * 0보다 크면 물체 자리 대신 메시 `uv` × 이 값으로 그림을 읽는다 (`tile`은 쓰지 않는다). 정점이 매 프레임 옮겨 가는 천처럼
   * 자리로 읽으면 흔적이 미끄러져 보이는 메시에 쓴다. 기본 0(물체 자리로 세 축)
   */
  readonly uvScale?: number;
  /** 전체 세기 (0 끔 ~ 1 그대로 ~ 2). 공유 uniform으로 넘기면 여러 재질이 함께 따른다. 기본 1 */
  readonly strength?: FloatInput;
}

/**
 * 직사광 그림자 (`PbrOptions.shadow`). `texture`는 비교 함수를 단 깊이 텍스처(`DepthTexture.compareFunction`)이고,
 * `matrix`는 월드 자리를 그림 자리(xyz 0~1)로 옮긴다. 행렬·숫자 uniform은 그 객체를 함께 참조한다.
 */
export interface PbrShadow {
  readonly texture: Texture | SharedUniform<Texture | null>;
  readonly matrix: Matrix4;
  /** 깊이 비교에서 빼는 값 (그림 깊이 0~1 단위). 기본 0.0005 */
  readonly bias?: FloatInput;
  /** 법선 쪽으로 밀어 읽는 거리 (월드 단위). 기본 0.02 */
  readonly normalBias?: FloatInput;
  /** 그림 한 칸 크기 (1 / 그림 크기) */
  readonly texel: FloatInput;
}

/**
 * 둘레 빛 가림 (`PbrOptions.occlusion`): 하늘 여러 방향에서 그린 깊이 그림을 한 텍스처(비교 함수 단 깊이 텍스처)에 모으고,
 * `matrices[i]`가 월드 자리를 i번째 그림의 자리(xyz 0~1, 칸 자리까지)로 옮긴다. 보이는 몫을 둘레 빛(앰비언트·환경 맵)에 곱한다.
 */
export interface PbrOcclusion {
  readonly texture: Texture | SharedUniform<Texture | null>;
  /** 길이 `PBR_OCCLUSION_VIEWS`. 앞 `views`개만 쓴다 */
  readonly matrices: readonly Matrix4[];
  /** 그림마다 하늘 쪽 방향 (단위 벡터, 길이 `PBR_OCCLUSION_VIEWS`). 법선 쪽 방향을 크게 센다 */
  readonly directions: readonly Vector3[];
  readonly views: FloatInput;
  /** 법선 쪽으로 밀어 읽는 거리 (월드 단위). 기본 0.05 */
  readonly bias?: FloatInput;
  /** 0 가리지 않음 ~ 1 다 가림. 기본 1 */
  readonly strength?: FloatInput;
}

/**
 * 화면 빛 (`PbrOptions.screenLights`): 스스로 빛나는 판(모니터 화면)을 앞쪽으로만 퍼지는 작은 면 광원으로 본다.
 * 배열은 길이 `PBR_SCREEN_LIGHTS`이고 앞 `count`개만 쓴다. 재질이 그 배열·객체를 함께 참조하므로 값을 고쳐 넣으면 바로 따른다.
 */
export interface PbrScreenLights {
  readonly count: FloatInput;
  /** 판 가운데 (월드) */
  readonly positions: readonly Vector3[];
  /** 판이 빛을 내는 앞쪽 (월드, 길이는 상관없다) */
  readonly normals: readonly Vector3[];
  /** 빛 색과 세기 (선형 RGB). 판 가운데에서 거리 1일 때 앞을 보는 면이 받는 세기다 */
  readonly colors: readonly Vector3[];
  /** 판 크기 (월드). 가까운 곳의 감쇠 1 / (거리² + 크기²)가 끝없이 커지지 않게 한다 */
  readonly size: FloatInput;
  /** 앞쪽 화면 빛의 그림자 (없으면 그림자 없이 비춘다) */
  readonly shadow?: PbrScreenShadow;
}

/**
 * 화면 빛 그림자 (`PbrScreenLights.shadow`, 2026-12-17): 화면 빛 i(앞 `count`개, 최대 `PBR_SCREEN_SHADOWS`)의 원근 깊이 그림.
 * 깊이 그림 한 장을 가로로 `PBR_SCREEN_SHADOWS`칸으로 나눠 i번째 칸에 그린다. `matrices[i]`는 월드 자리를 그 그림 자리(x는 칸 자리까지,
 * xyz를 w로 나누면 0~1)로 옮긴다. 재질은 그 배열·객체를 함께 참조한다.
 */
export interface PbrScreenShadow {
  readonly texture: Texture | SharedUniform<Texture | null>;
  readonly matrices: readonly Matrix4[];
  readonly count: FloatInput;
  /** 깊이 비교에서 빼는 값 (그림 깊이 0~1 단위) */
  readonly bias: FloatInput;
  /** 법선 쪽으로 밀어 읽는 거리 (월드 단위) */
  readonly normalBias: FloatInput;
  /** 칸 한 픽셀 크기 (1 / 칸 한 변) */
  readonly texel: FloatInput;
}

/** 직사광을 가리는 그림과 그 자리를 정하는 행렬 (`PbrOptions.lightMask`). 행렬은 그 객체를 함께 참조한다. */
export interface LightMask {
  readonly texture: Texture;
  readonly matrix: Matrix4;
}

/** 재질 슬롯 하나 (편집기의 재질 바꾸기, 결정 C6): 프리셋의 보이는 값을 넣거나 처음 재질로 되돌린다 */
export interface PbrLookSlot {
  /** 프리셋 값을 넣는다. `null`이면 처음 재질(만든 때의 uniform)로 되돌린다 */
  apply(look: PbrLook | null): void;
}
