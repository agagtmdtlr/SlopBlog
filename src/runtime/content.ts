import type { FrameView } from './frame';
import type { Input } from './input';
import type { Owned } from './owned';
import type { Graphics, GraphicsOptions } from './render/graphics';
import type { PlaySession } from './session';

/**
 * 실행 틀과 콘텐츠 사이의 약속 (docs/engine/architecture.md "실행 틀과 콘텐츠의 약속").
 * 콘텐츠 층(`content/`)은 콘텐츠마다 `ContentDefinition` 하나를 내놓고, 실행 틀(`runtime/app.ts`)은 그것을 만들어
 * 고정 간격으로 진행하고, 프레임마다 갱신하고 그린다. 실행 틀은 콘텐츠 안에 무엇이 있는지, 어떻게 조작하는지 모른다.
 * 조작(`controls/`)과 시작·멈춤 화면(`ui/playScreen.ts`)은 콘텐츠가 `create`에서 골라 만드는 모듈이다.
 */

/** 고정 간격 진행의 시계. 콘텐츠가 간격을 정한다 (기본 120Hz, `DEFAULT_FIXED_STEP_SECONDS`) */
export interface Clock {
  readonly fixedStepSeconds: number;
  /** `fixedStep(dt)`의 간격을 바꾼다. 느린 박자는 이 간격을 그대로 두고 `Ticker`로 센다 */
  setFixedStep(seconds: number): void;
}

/** 실행 틀이 콘텐츠를 만들 때 넘기는 것 */
export interface RuntimeContext {
  /** 그리는 캔버스. 포인터 잠금, 터치를 받는 곳이다 */
  readonly canvas: HTMLCanvasElement;
  /**
   * 그래픽 창구 (docs/lib/render.md): render 층 창구 `renderContext`에 장면을 더하고 `render`에서 카메라·빛을 돌려준다. 후처리는 `setScreenPasses`.
   * 등록한 것은 콘텐츠를 바꿀 때 실행 틀이 지운다.
   */
  readonly graphics: Graphics;
  /** 원시 입력 (키·포인터·터치). 조작 모듈이 읽는다 */
  readonly input: Input;
  readonly clock: Clock;
  /** 놀이 상태 (`ready → playing ⇄ paused → over → ready`) */
  readonly session: PlaySession;
  /** 비동기로 불러오다 실패해 더 그릴 수 없을 때 부른다. 실행 틀이 안내를 띄우고 멈춘다 */
  onError(error: unknown): void;
  /**
   * 콘텐츠를 떠날 때 끊을 것을 맡긴다 (조작·화면 모듈, 패널, 튜닝 `onChange`의 끊는 함수 등). 넣은 것을 그대로 돌려준다.
   * 실행 틀이 `ContentInstance.dispose` 다음에 넣은 반대 차례로 끊는다 (`runtime/owned.ts`).
   */
  own<T extends Owned>(item: T): T;
}

/** 만들어진 콘텐츠. 놀이 상태 말고는 콘텐츠가 모두 가진다. 실행 틀이 프레임마다 부르는 순서는 아래 차례다 */
export interface ContentInstance {
  /** 1. 플레이 중(`session.playing`)에만, 고정 걸음 전에 한 번 부른다. 조작 모듈을 읽어 시점을 돌리고 이동 방향을 정한다 */
  beforeStep?(seconds: number): void;
  /** 2. 플레이 중에만, 고정 간격(`dt`초, `clock`)으로 놀이 규칙과 물리를 진행한다 */
  fixedStep?(dt: number): void;
  /**
   * 3. 프레임마다 부른다 (멈춘 동안에도). `alpha`는 지난 고정 걸음과 다음 걸음 사이의 보간 비율이다.
   * 카메라 따라가기, 소리처럼 프레임 단위로 바뀌는 것을 여기서 한다.
   */
  update(seconds: number, alpha: number): void;
  /** 4. 이번 프레임을 그릴 카메라와 빛. 실행 틀이 render 층 창구(`graphics.renderContext`)로 장면을 그린다 */
  render(alpha: number): FrameView;
  /**
   * 콘텐츠를 떠날 때 부른다. `ctx.own`에 맡기지 않은 것만 여기서 끊는다 (맡긴 것은 이 다음에 실행 틀이 끊는다).
   * `graphics`에 등록한 것은 실행 틀이 지운다.
   */
  dispose?(): void;
  /** 개발 서버에서 `window.__content`에 더해 둘 값 */
  readonly debug?: Readonly<Record<string, unknown>>;
}

/** 콘텐츠가 실행 틀에 등록하는 것 */
export interface ContentDefinition {
  /** 콘텐츠 이름. 주소의 `?content=` 값이고, 등록부(`content/index.ts`)에서 겹치지 않는다 (테스트) */
  readonly id: string;
  /** 바라는 그래픽 (없으면 기본값). 실행 틀이 처음 콘텐츠를 열 때 장치를 얻으며 읽는다 */
  readonly graphics?: GraphicsOptions;
  /** `create` 전에 한 번 부른다. 그림 코드를 따로 내려받을 때 쓴다. 실행 틀이 기다린 뒤 `create`를 부른다 */
  preload?(): Promise<void>;
  create(ctx: RuntimeContext): ContentInstance;
}
