import type { Graphics } from './graphics';

/**
 * 그래픽 없이 연 콘텐츠의 창구 (`GraphicsOptions.optional`, WebGPU 장치를 얻지 못했을 때).
 * 등록한 것은 그리지 않고, `gpu`·`renderContext`는 `null`이다. 콘텐츠는 이것을 보고 그림 없이 보일 길(메인 페이지의 평면 액정)로 간다.
 */
export class NoGraphics implements Graphics {
  readonly gpu = null;
  readonly renderContext = null;

  constructor(readonly canvas: HTMLCanvasElement) {}

  setScreenPasses(): void {}
  viewProjection(): null {
    return null;
  }
}
