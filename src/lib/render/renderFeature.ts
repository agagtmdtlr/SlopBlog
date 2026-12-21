import type { GpuContext } from '../gpu';
import type { Camera, Scene } from '../scene';
import type { FrameView } from '../../runtime/frame';
import type { RenderGraph } from './renderGraph';
import type { ScenePass } from './scenePass';

/** 기능이 프레임마다 받는 것 */
export interface FeatureFrame {
  readonly gpu: GpuContext;
  readonly graph: RenderGraph;
  readonly scenes: readonly Scene[];
  readonly camera: Camera;
  readonly view: FrameView;
  /** 메인 패스. 뒤에 잇는 기능은 `output`을 제 타깃으로 바꿀 수 있다 */
  readonly scenePass: ScenePass;
}

/**
 * 여러 콘텐츠가 켜는 기능 묶음 (docs/lib/render.md "기능", 계획 "핵심 객체"의 `RenderFeature`): 그림자, 후처리 체인, 렌더 모드, 고르기 따위.
 * 콘텐츠가 `RenderContext.enable`로 켜고, render 층이 프레임마다 메인 패스 앞(`beforeScene`)과 뒤(`afterScene`)에 패스를 더하게 한다.
 * GPU 자원은 `attach`에서 만들고 `detach`에서 놓는다. 장치를 잃었다 다시 얻으면 render 층이 `detach` → 새 장치로 `attach`를 부른다.
 */
export interface RenderFeature {
  readonly name: string;
  attach?(gpu: GpuContext): void;
  beforeScene?(frame: FeatureFrame): void;
  afterScene?(frame: FeatureFrame): void;
  detach?(): void;
}
