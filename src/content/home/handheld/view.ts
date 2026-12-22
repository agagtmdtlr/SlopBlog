import type { HandheldControl as ModelControl } from '../../../lib/handheld/model';

/**
 * 메인 페이지 게임기 보기의 짝 (페이지 흐름 `../handheldPage.ts`와 3D 보기 `graphics/gpu/homeGpuView.ts` 사이).
 * three.js 없는 타입만 둔다 (WebGPU 포팅 단계 8d에 three 길 `graphics/handheldView.ts`에서 옮겼다).
 */

/** 누를 수 있는 곳. `play`는 오른쪽 모니터 화면 오른쪽 아래 플레이 버튼 (`playButton.ts`) */
export type HandheldControl = ModelControl | 'play';

/**
 * 직접 그리는 작은 4:3 픽셀 그림 (왼쪽 모니터의 로파이, `graphics/lofiLoop.ts`). 큰 화면 캔버스에 다시 그리지 않고 이 캔버스를 그대로
 * 텍스처로 올려 CRT 셰이더가 가장 가까운 픽셀로 키워 읽는다. 화면 평균색도 그림을 읽지 않고 `average`로 받는다 (docs/lib/profiler/bottlenecks.md)
 */
export interface MonitorPixels {
  readonly canvas: HTMLCanvasElement;
  /** 지금 그림의 평균색 (선형 RGB) */
  average(): readonly [number, number, number];
}

/** 화면에 띄울 미리 보기 (그림, 영상, 직접 그리는 캔버스·픽셀 그림). 없으면 빈 화면 */
export type MonitorSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | MonitorPixels | null;

export interface HandheldViewOptions {
  /** 액정 그림. 다시 그리면 `lcdChanged`를 부른다. */
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리에 붙일 제목 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 블로그 제목 (책상 위 잡지의 마스트헤드) */
  readonly title: string;
  /** 버튼을 눌렀을 때 (화면은 밀지 않고 눌렀다 뗐을 때) */
  onPress(control: HandheldControl): void;
  /** 화면을 좌우로 밀었을 때. 오른쪽으로 밀면 +1 */
  onSwipe(direction: number): void;
  /** 옆 모니터(`monitor2`) 화면을 눌렀을 때 (다음 콘텐츠로 넘어간다). 옆 모니터는 로파이 반복 그림을 보여 준다 */
  onSideScreen(): void;
  /** 책상 스피커나 라디오를 눌렀을 때 (음악 켜고 끄기, `../music.ts`) */
  onSpeaker(): void;
  /** 책상 위 키보드 키·마우스·게임기·모니터 버튼을 누르거나 뗄 때 (효과음, `../clickSounds.ts`) */
  onDeskClick(kind: 'key' | 'mouse' | 'button' | 'monitor', down: boolean): void;
  /** 모니터 위 태엽 로봇을 눌렀을 때 ("위융위융", `../clickSounds.ts`) */
  onRobot(): void;
  /** 의자를 잡았을 때 ("끼익끼익"을 낼 수 있게, `../chairCreak.ts`) */
  onChairGrab(): void;
  /** 의자가 돈 프레임마다: 돈 각(rad)과 걸린 시간(초) ("끼익끼익", `../chairCreak.ts`) */
  onChairTurn(delta: number, dt: number): void;
  /** 책상 밑 선풍기를 켜거나 껐을 때 (바람 소리, `../fanWind.ts`) */
  onFan(on: boolean): void;
  /** 창이 열린 몫이 바뀐 프레임마다 (0 닫힘 ~ 1 끝까지, 창밖 소리, `../outsideAmbience.ts`) */
  onWindowOpen(open: number): void;
}

export interface HandheldView {
  lcdChanged(): void;
  /** CRT 모니터 화면에 지금 콘텐츠의 미리 보기를 띄운다 (`graphics/gpu/homeScreens.ts`) */
  showOnMonitor(source: MonitorSource): void;
  /** 모니터에 띄운 영상의 새 장면을 다시 그린다 */
  monitorFrameChanged(): void;
  /** 음악이 켜졌는지: 스피커 음량 손잡이와 라디오 눈금판이 그쪽으로 간다 */
  setMusic(on: boolean): void;
  /** 키보드 등으로 누른 버튼을 잠깐 눌린 모양으로 보여 준다. */
  flash(control: HandheldControl): void;
  /**
   * 그리기를 멈추거나 다시 한다. 로딩 덮개가 장면을 다 가린 동안 멈춰 둔다 (가려진 장면을 계속 그리면 느린 기기·GPU 없는 브라우저에서
   * 프레임이 넘어가지 않아 로딩 연출이 멈춘다). 멈춰도 이미 잡힌 한 장은 그린다.
   */
  setPaused(paused: boolean): void;
  /**
   * 장면의 재질(파이프라인)을 미리 컴파일한다 (파이프라인 미리 만들기). 첫 그리기가 컴파일을 몰아서 해 멈추는 것을
   * 로딩 막 뒤로 옮긴다 (휴대폰 트레이스에서 첫 약 24초가 거의 멈춰 있었다). 실패해도 그리기는 그대로 컴파일한다.
   */
  warmUp(): Promise<void>;
  /**
   * 점진 공개의 2단: `warmUp`이 건너뛴 작은 소품을 하나씩 컴파일해 나타낸다 (docs/plans/progressiveLoad.md). 그리기는 멈추지 않는다.
   * 끝나면 풀린다. 주소 `?progressive=off`면 처음부터 다 보이고 `warmUp`이 다 컴파일하므로 바로 풀린다.
   */
  revealRest(): Promise<void>;
  /** 프레임마다 실행 틀이 부른다 (`now`: ms). 움직일 것이 있을 때만 그린다 */
  draw(now: number): void;
  /** 입력·타이머를 끊고 장면을 지운다. 렌더러는 실행 틀의 것이라 그대로 둔다 (캔버스만 뗀다) */
  dispose(): void;
}
