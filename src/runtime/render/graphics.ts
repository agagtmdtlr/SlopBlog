import type { GpuContext } from '../../lib/gpu';
import type { RenderContext, ScreenPass } from '../../lib/render';

/**
 * 실행 틀이 콘텐츠에 열어 둔 그래픽 창구 (순수 WebGPU, docs/lib/render.md). 콘텐츠가 만들어질 때 받아 장면과 후처리를 등록한다.
 * 콘텐츠를 바꾸면 실행 틀이 등록된 것을 모두 지운다.
 */
export interface Graphics {
  /**
   * 화면 전체 후처리 모듈(스크린 패스, `lib/shading/post/gpu`)을 순서대로 정한다. 빈 배열이면 끈다.
   * 넘긴 모듈은 엔진이 맡는다: 다음 `setScreenPasses`로 빠질 때와 콘텐츠를 바꿀 때 엔진이 `dispose`를 부른다.
   */
  setScreenPasses(passes: readonly ScreenPass[]): void;
  /**
   * 편집기 창구 (docs/tools/editor.md): 엔진이 그리는 캔버스. 콘텐츠가 편집 장면(`lib/editable`)을 올릴 때
   * 고르기를 받고 덧그릴 캔버스로 넘긴다.
   */
  readonly canvas: HTMLCanvasElement;
  /** 지난 프레임을 그린 카메라의 투영 × 뷰 행렬 (열 우선 16개). 아직 그리지 않았으면 `null` */
  viewProjection(): readonly number[] | null;
  /**
   * gpu 층 창구 (`lib/gpu`의 `GpuContext`, docs/lib/gpu.md). 그래픽 없이 연 콘텐츠에서는 `null`.
   * 장치를 다시 얻으면 바뀌므로 붙잡아 두지 않는다. 보통 콘텐츠는 이것 대신 `renderContext`로 그린다.
   */
  readonly gpu: GpuContext | null;
  /**
   * render 층 창구 (`lib/render`의 `RenderContext`, docs/lib/render.md): 재질 타입 등록, 장면 더하기, 기능 켜기.
   * 콘텐츠가 장면을 더하고 `render`에서 카메라·빛(`FrameView`)을 돌려주면 실행 틀이 이것으로 그린다.
   * 장치를 잃었다 다시 얻어도 그대로 이어 그린다. 그래픽 없이 연 콘텐츠에서는 `null`.
   */
  readonly renderContext: RenderContext | null;
}

/** 콘텐츠가 실행 틀에 바라는 그래픽 (`ContentDefinition.graphics`). 장치를 얻을 때 한 번 읽는다 */
export interface GraphicsOptions {
  /** 가장자리 계단 줄이기 (MSAA). 기본 `true` */
  readonly antialias?: boolean;
  /** GPU 고르기 힌트. 기본 `'high-performance'` */
  readonly powerPreference?: 'default' | 'high-performance' | 'low-power';
  /**
   * `true`면 WebGPU를 쓸 수 없어도 콘텐츠를 연다. 그때 `gpu`·`renderContext`는 `null`이고 아무것도 그리지 않는다
   * (콘텐츠가 그림 없이 보일 길을 갖는다, 메인 페이지의 평면 액정). 기본 `false`: 안내를 띄우고 콘텐츠를 열지 않는다.
   */
  readonly optional?: boolean;
}
