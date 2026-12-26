import { UniformLayout, type BindGroupLayoutDesc } from '../gpu';
import { MAX_PANEL_LIGHTS } from '../scene';

/**
 * 바인드 그룹 0(프레임)의 uniform: 카메라·시간·빛 묶음·톤 매핑. render 층이 프레임마다 한 번 채워 모든 재질이 같이 읽는다 (`frame.<이름>`).
 * 빛은 scene 층 `SceneLights`(`RenderContext.lights`)에서, 없으면 `FrameView.environment`에서 온다 (docs/lib/render.md "빛 묶음").
 * 깊이만 그리는 보기(그림자 지도)는 같은 꼴의 묶음을 따로 갖고 투영·뷰·카메라 자리만 그 보기의 것이다.
 */
export const FRAME_LAYOUT = new UniformLayout('Frame', [
  { name: 'viewProjection', type: 'mat4x4f' },
  { name: 'view', type: 'mat4x4f' },
  { name: 'projection', type: 'mat4x4f' },
  { name: 'cameraPosition', type: 'vec3f' },
  { name: 'time', type: 'f32' },
  /** 표면에서 해를 향하는 단위 벡터 */
  { name: 'lightDirection', type: 'vec3f' },
  { name: 'near', type: 'f32' },
  /** 해 색과 세기 (선형 RGB) */
  { name: 'lightColor', type: 'vec3f' },
  { name: 'far', type: 'f32' },
  { name: 'skyColor', type: 'vec3f' },
  /** 판 광원 수 (0~`MAX_PANEL_LIGHTS`) */
  { name: 'panelCount', type: 'f32' },
  { name: 'groundColor', type: 'vec3f' },
  /** 판 크기 (월드, 가까운 곳 감쇠를 누른다) */
  { name: 'panelSize', type: 'f32' },
  /** 반구 앰비언트의 위쪽 (단위 벡터) */
  { name: 'up', type: 'vec3f' },
  /** 방 빛 세기 (환경 큐브 맵이 있는 재질이 곱한다) */
  { name: 'room', type: 'f32' },
  /** 지우기 색 (화면 값 sRGB) */
  { name: 'background', type: 'vec3f' },
  /** 거리 안개 near·far. far가 near보다 크지 않으면 안개 없음 */
  { name: 'fog', type: 'vec2f' },
  /** 그리는 타깃의 픽셀 크기 */
  { name: 'resolution', type: 'vec2f' },
  /** 1이면 재질이 선형 값을 낸다 (후처리 체인의 Half-float 선형 타깃에 그릴 때, 단계 5). 0이면 캔버스에 낼 sRGB 값 */
  { name: 'outputLinear', type: 'f32' },
  /** 1이면 공용 PBR이 같은 회색 흙으로 칠한다 (편집기 광원 렌더 모드, `DrawOverride.clay`) */
  { name: 'clay', type: 'f32' },
  /** 톤 매핑: x 종류(0 ACES 근사식, 1 AgX, 2 없음), y AgX 노출, z AgX 채도, w AgX 대비 (three 길 `PBR_TONE`·`PBR_TONE_CONTRAST`) */
  { name: 'tone', type: 'vec4f', default: [0, 1, 1, 1] },
  /** 판 광원: 자리(xyz), 법선(xyz), 색(rgb). w는 비워 둔다 */
  { name: 'panelPosition', type: 'vec4f', count: MAX_PANEL_LIGHTS },
  { name: 'panelNormal', type: 'vec4f', count: MAX_PANEL_LIGHTS },
  { name: 'panelColor', type: 'vec4f', count: MAX_PANEL_LIGHTS },
]);

/**
 * 바인드 그룹 3(객체)의 uniform: 월드 행렬과 법선 행렬 (위 3×3에 역전치, 열마다 vec4), 노드 표시(`flags.x` 그림자 받기).
 * 셰이더는 `object.world`로 읽는다. 객체마다 바인드 그룹을 만들지 않고, 버퍼 하나에 칸(`OBJECT_STRIDE`)마다 모아 동적 오프셋으로 고른다.
 */
export const OBJECT_LAYOUT = new UniformLayout('ObjectData', [
  { name: 'world', type: 'mat4x4f' },
  { name: 'normalMatrix', type: 'mat4x4f' },
  { name: 'flags', type: 'vec4f' },
]);

/** 객체 칸의 바이트 간격. uniform 동적 오프셋 맞춤(`minUniformBufferOffsetAlignment`)의 최댓값이라 어느 장치에서도 맞는다 */
export const OBJECT_STRIDE = 256;

/**
 * 바인드 그룹 1(패스)의 uniform: 메인 패스가 읽는 해 그림자 (docs/lib/render/shadows.md "그림자").
 * `shadowParams` = (켬 0/1, 깊이 치우침, 법선 치우침(월드), 칸 크기 1/그림 크기). 그림자 기능이 없으면 render 층의 빈 묶음(켬 0)을 꽂는다.
 */
export const PASS_LAYOUT = new UniformLayout('PassData', [
  { name: 'shadowMatrix', type: 'mat4x4f' },
  { name: 'shadowParams', type: 'vec4f' },
]);

/** 하늘 가림이 쓰는 방향 수 (깊이 그림 층 수의 최대, three 길 `PBR_OCCLUSION_VIEWS`와 같다) */
export const SKY_OCCLUSION_VIEWS = 16;

/**
 * 하늘 가림 uniform (그룹 1 자리 5, docs/lib/render/sceneReads.md "하늘 가림"): 방향마다 월드 → 깊이 그림 자르기 공간 행렬과 방향(xyz),
 * `params` = (방향 수, 법선 쪽으로 밀어 읽는 거리, 세기, 0). 방향 수가 0이면 재질의 `skyVisibility`가 1(다 보임)을 낸다.
 */
export const OCCLUSION_LAYOUT = new UniformLayout('OcclusionData', [
  { name: 'matrices', type: 'mat4x4f', count: SKY_OCCLUSION_VIEWS },
  { name: 'directions', type: 'vec4f', count: SKY_OCCLUSION_VIEWS },
  { name: 'params', type: 'vec4f' },
]);

/** 그림자를 쓰는 판 광원의 가장 많은 수 (깊이 그림 층 수의 최대, 앞쪽 판 광원부터. three 길 `PBR_SCREEN_SHADOWS`는 2) */
export const PANEL_SHADOW_VIEWS = 4;

/**
 * 판 광원 그림자 uniform (그룹 1 자리 7, docs/lib/render/sceneReads.md "판 광원 그림자"): 판 광원 i마다 월드 → 깊이 그림 자르기 공간 행렬,
 * `params` = (그림자를 쓰는 판 수, 깊이 치우침, 법선 쪽으로 밀어 읽는 거리(월드), 칸 크기 1/그림 크기). 판 수가 0이면 `panelShadow`가 1(다 받음)을 낸다.
 */
export const PANEL_SHADOW_LAYOUT = new UniformLayout('PanelShadowData', [
  { name: 'matrices', type: 'mat4x4f', count: PANEL_SHADOW_VIEWS },
  { name: 'params', type: 'vec4f' },
]);

/**
 * 그룹 1 레이아웃: uniform 하나 + 해 그림자 깊이 텍스처 + 비교 샘플러 + 뒷배경(메인 패스를 나눈 앞부분의 밉맵 그림) + 거르는 샘플러
 * + 하늘 가림 uniform + 하늘 가림 깊이 그림 묶음 (층마다 한 방향, 비교 샘플러는 그림자 것을 같이 쓴다)
 * + 판 광원 그림자 uniform + 판 광원 그림자 깊이 그림 묶음 (층마다 판 하나)
 */
export const PASS_GROUP: BindGroupLayoutDesc = [
  { kind: 'uniform' },
  { kind: 'texture-depth' },
  { kind: 'sampler-comparison' },
  { kind: 'texture' },
  { kind: 'sampler' },
  { kind: 'uniform' },
  { kind: 'texture-depth-array' },
  { kind: 'uniform' },
  { kind: 'texture-depth-array' },
];

/** 깊이 그림의 형식 (그림자 지도). 비교 샘플러로 읽는다 */
export const SHADOW_DEPTH_FORMAT: GPUTextureFormat = 'depth32float';
