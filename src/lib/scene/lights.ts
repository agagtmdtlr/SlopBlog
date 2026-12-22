import type { Vec3 } from '../math/math';
import type { Environment } from '../../runtime/frame';

/** 판 광원 최대 수 (three 길 `PBR_SCREEN_LIGHTS`와 같다). render 층 프레임 uniform 배열 크기가 이것이다 */
export const MAX_PANEL_LIGHTS = 3;

/** 판 광원 하나: 앞쪽으로 퍼지는 빛 (스스로 빛나는 화면·천장) */
export interface PanelLight {
  /** 판 가운데 (월드) */
  readonly position: Vec3;
  /** 빛을 내는 앞쪽 (월드, 길이는 상관없다) */
  readonly normal: Vec3;
  /** 빛 색과 세기 (선형 RGB). 판 가운데에서 거리 1일 때 앞을 보는 면이 받는 세기 */
  readonly color: Vec3;
}

/** 해 그림자 설정 (그림자 기능 `ShadowFeature`가 읽는다) */
export interface SunShadow {
  /** 그림자를 드리울 둘레: 이 구를 덮는 정사영으로 깊이를 그린다 (월드) */
  readonly center: Vec3;
  readonly radius: number;
  /** 깊이 비교에서 빼는 값 (그림 깊이 0~1 단위). 기본 0.0005 */
  readonly bias?: number;
  /** 법선 쪽으로 밀어 읽는 거리 (월드). 기본 0.02 */
  readonly normalBias?: number;
  /** 빛 카메라가 둘레 가운데에서 해 쪽으로 물러난 거리 (월드). 주면 깊이 범위가 둘레 구 앞뒤(거리 ± 반지름)다. 기본: 지름만큼, 범위 넓게 */
  readonly distance?: number;
  /** 가장자리를 무르게 읽는 3 × 3 표본의 간격 (깊이 그림 텍셀). 기본 1 */
  readonly softness?: number;
  /** 빛 카메라 앞뒤 자르는 거리 `[near, far]` (`distance`와 함께, 깊이 치우침의 단위를 다른 길과 맞출 때). 기본 거리 ± 반지름 */
  readonly range?: readonly [number, number];
  /** 빛 카메라 자리를 따로 줄 때: 원점에서 해 쪽으로 이 거리 (둘레 가운데가 아니라 원점에서 잰다, three 길 콘텐츠 그림자와 맞출 때). `distance` 대신 */
  readonly fromOrigin?: number;
  /**
   * 그림자를 드리우는 해 방향 (표면에서 빛 쪽). 기본은 빛 묶음의 해 방향. 해가 천천히 돌 때 밝기는 매 프레임 따라가고
   * 깊이 그림은 가끔만 다시 그리려면 (`ShadowFeature`의 `redraw: 'changed'`) 이 방향만 띄엄띄엄 바꾼다
   */
  readonly direction?: Vec3;
}

const copy = (v: readonly number[]): Vec3 => [v[0], v[1], v[2]];

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * 장면 광원 묶음의 scene 층판 (docs/lib/scene.md "빛 묶음", 계획 "핵심 객체"의 `SceneLights`). GPU를 모르는 데이터다:
 * 해(방향·색·그림자 둘레), 하늘·땅 반구 앰비언트(위쪽 방향 포함), 판 광원(최대 `MAX_PANEL_LIGHTS`), 방 빛 세기.
 * 콘텐츠는 `RenderContext.lights`에 하나를 두고 값을 고친다. 값이 바뀌면 `version`이 올라 render 층이 프레임 uniform에 다시 쓴다
 * (모든 재질이 같은 프레임 묶음을 읽으므로 재질마다 빛을 따로 넣지 않는다). 묶음이 없으면 render 층은 `FrameView.environment`의 해·하늘·땅만 쓴다.
 * three 길의 `lib/shading/sceneLights.ts`는 단계 8까지 그대로 둔다 (텍스처·공유 uniform이 three 객체라서).
 */
export class SceneLights {
  /** 값이 바뀔 때마다 오른다 */
  version = 0;
  private sunDirection: Vec3 = [0, 1, 0];
  private sunColor: Vec3 = [1, 1, 1];
  private skyColor: Vec3 = [0.35, 0.4, 0.5];
  private groundColor: Vec3 = [0.15, 0.13, 0.1];
  private upDirection: Vec3 = [0, 1, 0];
  private panelList: PanelLight[] = [];
  private panelSize = 0.1;
  private roomIntensity = 0;
  private shadow: SunShadow | null = null;

  /** 환경(`FrameView.environment`)의 해·하늘·땅을 옮겨 담는다. 판 광원·그림자는 그대로 둔다 */
  static fromEnvironment(environment: Environment, out = new SceneLights()): SceneLights {
    return out.setSun(environment.lightDirection, environment.lightColor).setAmbient(environment.skyColor, environment.groundColor);
  }

  get sun(): { readonly direction: Vec3; readonly color: Vec3; readonly shadow: SunShadow | null } {
    return { direction: this.sunDirection, color: this.sunColor, shadow: this.shadow };
  }

  get ambient(): { readonly sky: Vec3; readonly ground: Vec3; readonly up: Vec3 } {
    return { sky: this.skyColor, ground: this.groundColor, up: this.upDirection };
  }

  get panels(): readonly PanelLight[] {
    return this.panelList;
  }

  /** 판 크기 (월드). 가까운 곳의 감쇠 1 / (거리² + 크기²)가 끝없이 커지지 않게 한다 */
  get panelExtent(): number {
    return this.panelSize;
  }

  /** 방 빛 세기 (환경 큐브 맵은 재질 텍스처로 들어온다. 0이면 반구 앰비언트) */
  get room(): number {
    return this.roomIntensity;
  }

  /** 해 방향(표면에서 빛 쪽, 길이는 상관없다)과 색 (선형 RGB) */
  setSun(direction: readonly number[], color: readonly number[]): this {
    if (same(direction, this.sunDirection) && same(color, this.sunColor)) return this;
    this.sunDirection = copy(direction);
    this.sunColor = copy(color);
    this.version++;
    return this;
  }

  setAmbient(sky: readonly number[], ground: readonly number[], up: readonly number[] = this.upDirection): this {
    if (same(sky, this.skyColor) && same(ground, this.groundColor) && same(up, this.upDirection)) return this;
    this.skyColor = copy(sky);
    this.groundColor = copy(ground);
    this.upDirection = copy(up);
    this.version++;
    return this;
  }

  /** 판 광원을 바꾼다 (최대 `MAX_PANEL_LIGHTS`, 넘으면 예외) */
  setPanels(panels: readonly PanelLight[], size = this.panelSize): this {
    if (panels.length > MAX_PANEL_LIGHTS) throw new Error(`판 광원은 ${MAX_PANEL_LIGHTS}개까지입니다 (${panels.length}개)`);
    this.panelList = panels.map((p) => ({ position: copy(p.position), normal: copy(p.normal), color: copy(p.color) }));
    this.panelSize = size;
    this.version++;
    return this;
  }

  setRoom(intensity: number): this {
    if (intensity === this.roomIntensity) return this;
    this.roomIntensity = intensity;
    this.version++;
    return this;
  }

  /** 해 그림자 둘레 (`null`이면 그림자 기능이 그리지 않는다) */
  setShadow(shadow: SunShadow | null): this {
    this.shadow = shadow ? { ...shadow, center: copy(shadow.center) } : null;
    this.version++;
    return this;
  }
}
