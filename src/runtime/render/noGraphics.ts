import type { Graphics } from './graphics';

/**
 * 렌더러 없이 연 콘텐츠의 그래픽 창구 (`GraphicsOptions.optional`, 렌더러를 만들지 못했을 때).
 * 등록한 것은 그리지 않고, `webgpu`는 `null`이다. 콘텐츠는 이것을 보고 그림 없이 보일 길(메인 페이지의 평면 액정)로 간다.
 */
export class NoGraphics implements Graphics {
  readonly webgpu = null;
  readonly gpu = null;
  readonly renderContext = null;

  constructor(readonly canvas: HTMLCanvasElement) {}

  setSkybox(): void {}
  addLayer(): void {}
  setScreenPasses(): void {}
  viewProjection(): null {
    return null;
  }
}
