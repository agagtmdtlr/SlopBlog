import type { Object3D } from 'three';
import type { GpuContext } from '../../lib/gpu';
import type { RenderContext } from '../../lib/render';
import type { WebGPURenderer } from 'three/webgpu';
import type { NodeScreenPass } from '../../lib/shading/post/node/types';
import type { FrameView } from '../frame';

/** 콘텐츠 층이 메인 패스에 끼워 그리는 장면. 배경 다음에, 더한 순서대로 그린다. */
export interface RenderLayer {
  /** 이 층이 그리는 three.js 객체. 렌더러가 층마다 따로 둔 장면에 넣는다. */
  readonly object: Object3D;
  /** 그리기 직전에 프레임마다 부른다. 자기 uniform과 인스턴스 속성을 채운다. */
  update(view: FrameView): void;
  /**
   * `update` 다음, 메인 패스 전에 부른다. 층이 제 렌더 타깃(그림자 깊이 그림 같은)을 먼저 그릴 때 쓴다.
   * 그린 뒤 렌더 타깃은 아무것으로 두어도 된다 (렌더러가 메인 패스 전에 다시 정한다).
   */
  prepare?(renderer: WebGPURenderer): void;
  dispose?(): void;
  /**
   * 화면에 덧그리는 층(HUD 같은 것)이면 `true`. 스크린 패스(`setScreenPasses`)가 있으면 패스를 다 그린 뒤 화면에 바로 그려 왜곡되지 않는다.
   * 스크린 패스가 없으면 다른 층과 같이 더한 순서대로 그린다.
   */
  readonly overlay?: boolean;
}

/**
 * 렌더러가 콘텐츠에 열어 둔 등록 창구. 콘텐츠가 만들어질 때 받아 배경, 셰이더 층, 후처리를 등록한다.
 * 콘텐츠를 바꾸면 렌더러가 등록된 것을 모두 지운다 (`Renderer.resetContent`).
 */
export interface Graphics {
  /** 아주 먼 배경 큐브맵의 여섯 면(+X, -X, +Y, -Y, +Z, -Z). `null`이면 배경색만 칠한다. */
  setSkybox(faces: readonly HTMLCanvasElement[] | null): void;
  /** 콘텐츠의 셰이더로 그리는 층을 더한다. */
  addLayer(layer: RenderLayer): void;
  /**
   * 화면 전체 후처리 모듈(스크린 패스, `lib/shading/post`)을 순서대로 정한다. 빈 배열이면 끈다. 순서 규칙을 어기면 예외를 던진다.
   * 넘긴 모듈은 엔진이 맡는다: 다음 `setScreenPasses`로 빠질 때와 콘텐츠를 바꿀 때 엔진이 `dispose`를 부른다.
   * 메인 패스(배경, `overlay`가 아닌 층)를 렌더 타깃에 그린 뒤 모듈을 거쳐 화면에 내고, `overlay` 층을 그 위에 그린다.
   */
  setScreenPasses(passes: readonly NodeScreenPass[]): void;
  /**
   * 편집기 창구 (docs/tools/editor.md): 엔진이 그리는 캔버스. 콘텐츠가 편집 장면(`lib/editable`)을 올릴 때
   * 고르기를 받고 덧그릴 캔버스로 넘긴다.
   */
  readonly canvas: HTMLCanvasElement;
  /** 지난 프레임을 그린 카메라의 투영 × 뷰 행렬 (열 우선 16개). 아직 그리지 않았으면 `null` */
  viewProjection(): readonly number[] | null;
  /**
   * 층 대신 장면을 직접 그리는 콘텐츠(`ContentInstance.draw`, 메인 페이지)가 쓰는 `WebGPURenderer`. 실행 틀이 한 번 만들어 `init`을 마친 것이다.
   * WebGPU를 못 쓰는 브라우저에서는 three.js가 WebGL2 백엔드로 그린다. 둘 다 안 되거나 렌더러를 만들지 못한 채 연 콘텐츠
   * (`GraphicsOptions.optional`)에서는 `null`.
   */
  readonly webgpu: WebGPURenderer | null;
  /**
   * 순수 WebGPU 길(`RuntimeContext.engine === 'gpu'`)의 gpu 층 창구 (`lib/gpu`의 `GpuContext`, docs/lib/gpu.md). three 길과 그래픽 없이 연 콘텐츠에서는 `null`.
   * 장치를 다시 얻으면 바뀌므로 붙잡아 두지 않는다. 보통 콘텐츠는 이것 대신 `renderContext`로 그린다.
   */
  readonly gpu: GpuContext | null;
  /**
   * 순수 WebGPU 길의 render 층 창구 (`lib/render`의 `RenderContext`, docs/lib/render.md): 재질 타입 등록, 장면 더하기, 기능 켜기.
   * 콘텐츠가 장면을 더하고 `render`에서 카메라·빛(`FrameView`)을 돌려주면 실행 틀이 이것으로 그린다 (three 길의 `addLayer`와 같은 자리).
   * 장치를 잃었다 다시 얻어도 그대로 이어 그린다. three 길과 그래픽 없이 연 콘텐츠에서는 `null`.
   */
  readonly renderContext: RenderContext | null;
}

/** 콘텐츠가 실행 틀에 바라는 렌더러 (`ContentDefinition.graphics`). 렌더러를 만들 때 한 번 읽는다 */
export interface GraphicsOptions {
  /** 가장자리 계단 줄이기 (MSAA). 기본 `true` */
  readonly antialias?: boolean;
  /** GPU 고르기 힌트. 기본 `'high-performance'` */
  readonly powerPreference?: WebGLPowerPreference;
  /**
   * `true`면 WebGPU도 WebGL2도 쓸 수 없거나 렌더러를 만들지 못해도 콘텐츠를 연다. 그때 `webgpu`는 `null`이고 등록한 것은 그리지 않는다
   * (콘텐츠가 그림 없이 보일 길을 갖는다). 기본 `false`: 안내를 띄우고 콘텐츠를 열지 않는다.
   */
  readonly optional?: boolean;
}
