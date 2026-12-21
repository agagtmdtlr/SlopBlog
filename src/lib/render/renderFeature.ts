import type { GpuBuffer, GpuContext, GpuRenderPass, GpuTexture } from '../gpu';
import type { Camera, Scene, SceneLights } from '../scene';
import type { FrameView } from '../../runtime/frame';
import type { DrawView, DrawViewDesc } from './drawView';
import type { RenderGraph } from './renderGraph';
import type { ScenePass, SceneTarget } from './scenePass';

/** 기능이 `prepare`에서 받는 것: 그리기 목록을 모으기 전이라 보기를 부탁할 수 있다 */
export interface FeaturePrepare {
  readonly gpu: GpuContext;
  readonly scenes: readonly Scene[];
  readonly camera: Camera;
  readonly view: FrameView;
  /** 이번 프레임의 빛 묶음 (`RenderContext.lights`, 없으면 환경에서 채운 것) */
  readonly lights: SceneLights;
  /** 따로 그릴 보기를 부탁한다. 메인 그리기 목록과 함께 모으고(고르기·파이프라인·정렬), 객체 칸을 나눠 쓴다 */
  addView(desc: DrawViewDesc): DrawView;
  /** 이번 프레임 메인 패스를 캔버스 대신 이 타깃에 그린다 (후처리 체인). 색 형식이 파이프라인 변형을 가르므로 그리기 목록을 모으기 전에 정한다 */
  setSceneTarget(target: SceneTarget): void;
}

/** 패스가 보기를 그리게 하는 쪽 (`SceneRenderer`) */
export interface ViewDrawer {
  /** 보기의 그리기 목록을 이 패스에 꽂는다 (보기의 프레임 묶음, 빈 패스 묶음) */
  drawView(pass: GpuRenderPass, view: DrawView): void;
}

/** 메인 패스가 읽을 패스 묶음(그룹 1)의 입력 */
export interface ScenePassInputs {
  /** 해 그림자: `PASS_LAYOUT` 값을 쓴 버퍼와 깊이 그림. 이번 프레임에만 쓴다 (부르지 않으면 그림자 없음) */
  useShadow(shadow: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void;
  /** 하늘 가림: `OCCLUSION_LAYOUT` 값을 쓴 버퍼와 방향마다 한 층인 깊이 그림 묶음. 이번 프레임에만 쓴다 (부르지 않으면 다 보임) */
  useSkyOcclusion(occlusion: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void;
  /** 판 광원 그림자: `PANEL_SHADOW_LAYOUT` 값을 쓴 버퍼와 판마다 한 층인 깊이 그림 묶음. 이번 프레임에만 쓴다 (부르지 않으면 그림자 없음) */
  usePanelShadow(shadow: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void;
}

/** 기능이 프레임마다 받는 것 */
export interface FeatureFrame {
  readonly gpu: GpuContext;
  readonly graph: RenderGraph;
  readonly scenes: readonly Scene[];
  readonly camera: Camera;
  readonly view: FrameView;
  readonly lights: SceneLights;
  /** 메인 패스. 뒤에 잇는 기능은 `output`을 제 타깃으로 바꿀 수 있고, 앞에 둔 기능은 `read`로 제 결과를 읽게 한다 */
  readonly scenePass: ScenePass;
  readonly drawer: ViewDrawer;
  readonly passInputs: ScenePassInputs;
}

/**
 * 여러 콘텐츠가 켜는 기능 묶음 (docs/lib/render.md "기능", 계획 "핵심 객체"의 `RenderFeature`): 그림자, 후처리 체인, 렌더 모드, 고르기 따위.
 * 콘텐츠가 `RenderContext.enable`로 켜고, render 층이 프레임마다 그리기 목록을 모으기 전(`prepare`, 보기 부탁), 메인 패스 앞(`beforeScene`)과
 * 뒤(`afterScene`)에 불러 패스를 더하게 한다. GPU 자원은 `attach`에서 만들고 `detach`에서 놓는다.
 * 장치를 잃었다 다시 얻으면 render 층이 `detach` → 새 장치로 `attach`를 부른다.
 */
export interface RenderFeature {
  readonly name: string;
  attach?(gpu: GpuContext): void;
  prepare?(frame: FeaturePrepare): void;
  beforeScene?(frame: FeatureFrame): void;
  afterScene?(frame: FeatureFrame): void;
  detach?(): void;
  /** 이번 프레임에 이 기능이 파이프라인을 기다린 수 (그래프를 돌린 뒤 읽는다, `RenderStats.pending`에 더한다) */
  pending?(): number;
}
