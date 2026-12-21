import type { Vec3 } from '../../../lib/math/math';
import type { Environment } from '../../../runtime/frame';
import { TV_CABINET_BOTTOM, TV_SHAPE, tvScreenDepths } from '../../../lib/tv/tvShape';
import { RAIN, rainVelocity } from '../objects/rain';
import type { LightningStrike } from '../objects/lightning';
import type { WindFrame } from '../objects/wind';
import { TUNED } from '../tuning';

/**
 * 초원 그림의 두 길(three `graphics/*Layer.ts`, gpu `graphics/gpu/`)이 함께 쓰는 모양·값 (docs/content/meadow.md "두 그리기 길").
 * three.js도 GPU도 모른다: 격자·잎·빗줄기·번개 마디의 꼭짓점 배열, 잎 색이 녹아드는 땅 색, 비가 흐른 거리.
 */

/**
 * 땅 격자: 칸 크기와 한 변의 칸 수. 카메라 둘레 ±150을 덮어 안개 끝(125) 너머까지 간다.
 * 그 밖은 하늘색(안개 색)이라 땅이 끝나는 곳이 보이지 않는다.
 */
export const GROUND_GRID = { spacing: 1.25, size: 240 };

/** 칸 번호 격자: 꼭짓점마다 칸 번호 (x, z)와 위에서 보아 반시계 방향 삼각형 색인. 정점 셰이더가 칸 번호를 월드 좌표와 너울 높이로 옮긴다 */
export function groundGridArrays(): { positions: Float32Array; indices: Uint32Array } {
  const { size } = GROUND_GRID;
  const row = size + 1;
  const half = size / 2;
  const positions = new Float32Array(row * row * 2);
  for (let j = 0; j <= size; j++) {
    for (let i = 0; i <= size; i++) positions.set([i - half, j - half], (j * row + i) * 2);
  }
  const indices = new Uint32Array(size * size * 6);
  let k = 0;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const a = j * row + i;
      // 위에서 보아 반시계 방향이 앞면이다 (+Z가 아래쪽 줄).
      indices.set([a, a + row, a + 1, a + 1, a + row, a + row + 1], k);
      k += 6;
    }
  }
  return { positions, indices };
}

/**
 * 잎의 모양. 키는 캐릭터 몸(중심 높이 약 1.3)에 닿는 풀숲 높이다 (2026-11-28 사용자 요청, 0.35~0.8에서 키움).
 * `pushReach`는 몸이 잎을 눕히는 수평 거리(몸 반지름의 배수)로, 캐릭터 둘레가 풀숲 속에서 트여 보이게 한다.
 * 잎 색의 채도(`saturation`)는 흐린 날의 회색 빛에 맞춰 낮춘다. 먼 잎이 녹아드는 땅 색도 같이 낮춘다.
 * 값은 튜닝(`tuning.ts`의 grass: 키·폭·밀어내기·색·채도·녹는 거리)이고, 층이 프레임마다 재질 값으로 옮긴다.
 */
export const GRASS_BLADE = TUNED.grass;

/** 잎 하나의 마디 수. 마디마다 정점 두 개, 끝에 하나다. 키가 커서 휜 모양이 매끄럽도록 5마디다. */
export const GRASS_SEGMENTS = 5;

/**
 * 잔디 격자. 가까울수록 촘촘하고, 멀수록 성기고 잎이 넓다. 이웃 격자는 카메라 거리 `band`로 몫을 나눠 맞물린다.
 * 격자 가운데는 카메라에서 바라보는 쪽으로 `ahead`만큼 앞이다.
 */
export const GRASS_RINGS = [
  { spacing: 0.13, size: 320, ahead: 15, band: [-2, -1, 16, 21], widthScale: 1 },
  { spacing: 0.4, size: 260, ahead: 40, band: [16, 21, 46, 54], widthScale: 2.6 },
  { spacing: 1.0, size: 220, ahead: 90, band: [46, 54, 110, 130], widthScale: 6 },
] as const;

/** 밑동에서 끝으로 가며 가늘어지는 잎 하나: 자리 (x 폭 방향 -0.5~0.5, y 밑동 0~끝 1, z 0)와 색인 */
export function bladeArrays(): { positions: Float32Array; indices: Uint16Array } {
  const position: number[] = [];
  for (let i = 0; i < GRASS_SEGMENTS; i++) {
    const t = i / GRASS_SEGMENTS;
    position.push(-0.5, t, 0, 0.5, t, 0);
  }
  position.push(0, 1, 0);
  const index: number[] = [];
  for (let i = 0; i < GRASS_SEGMENTS - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const last = (GRASS_SEGMENTS - 1) * 2;
  index.push(last, last + 1, GRASS_SEGMENTS * 2);
  return { positions: new Float32Array(position), indices: new Uint16Array(index) };
}

/** 격자 가운데 칸 (월드 칸 번호): 카메라에서 보는 쪽으로 `ahead`만큼 앞. 칸에 맞춰 옮겨야 잎이 카메라를 따라 미끄러지지 않는다 */
export function grassGridCenter(ring: (typeof GRASS_RINGS)[number], position: readonly number[], forward: readonly [number, number]): [number, number] {
  return [Math.round((position[0] + forward[0] * ring.ahead) / ring.spacing), Math.round((position[2] + forward[1] * ring.ahead) / ring.spacing)];
}

/** 카메라가 보는 수평 방향 (x, z 단위 벡터) */
export function cameraForward(position: readonly number[], target: readonly number[]): [number, number] {
  const fx = target[0] - position[0];
  const fz = target[2] - position[2];
  const fl = Math.hypot(fx, fz) || 1;
  return [fx / fl, fz / fl];
}

/** 먼 잎이 녹아드는 색: 해를 정면으로 받은 땅의 툰 색 (밝은 단계 + 앰비언트)을 잎과 같은 채도로 (선형) */
export function grassFadeColor(groundColor: Vec3, environment: Environment): Vec3 {
  const lit = [0, 1, 2].map((i) => groundColor[i] * (environment.lightColor[i] / Math.PI + (environment.groundColor[i] * 0.4 + environment.skyColor[i] * 0.6)));
  const luma = 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2];
  const fade = (c: number) => luma + (c - luma) * GRASS_BLADE.saturation;
  return [fade(lit[0]), fade(lit[1]), fade(lit[2])];
}

/** 프레임 사이 시간이 이보다 길면(탭을 숨겼다 돌아옴 등) 이만큼만 흐른 것으로 친다. */
const MAX_FRAME_SECONDS = 0.1;

/** 빗줄기 사각형 (폭 방향, 머리→꼬리) 두 삼각형 */
export const RAIN_CORNERS = new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]);

/**
 * 비가 흐른 거리: 떨어진 거리와 바람에 밀린 수평 거리를 프레임마다 쌓는다 (바람 방향이 바뀌어도 줄기가 튀지 않게, 밀린 거리는 그때의 바람 속도로 더한다).
 * 상자 크기로 되감아 수가 커지지 않게 한다. 셰이더가 상자 크기로 나머지를 구하고, 떨어지는 빠르기 몫이 1/60 단위라 결과는 같다.
 */
export class RainMotion {
  fall = 0;
  readonly drift: [number, number] = [0, 0];
  velocity: Vec3 = [0, 0, 0];
  private lastTime: number | undefined;

  advance(wind: WindFrame): void {
    const dt = this.lastTime === undefined ? 0 : Math.max(0, Math.min(MAX_FRAME_SECONDS, wind.time - this.lastTime));
    this.lastTime = wind.time;
    const velocity = rainVelocity(wind);
    const size = RAIN.radius * 2;
    const height = RAIN.below + RAIN.above;
    this.fall = (this.fall + RAIN.fallSpeed * dt) % (height * 60);
    this.drift[0] = (this.drift[0] + velocity[0] * dt) % size;
    this.drift[1] = (this.drift[1] + velocity[2] * dt) % size;
    this.velocity = velocity;
  }

  /** 빗줄기 색 (화면 출력값 sRGB): 하늘색(배경)과 흰색을 `brighten` 몫으로 섞는다 */
  static color(background: Vec3): Vec3 {
    const k = RAIN.brighten;
    return [background[0] + (1 - background[0]) * k, background[1] + (1 - background[1]) * k, background[2] + (1 - background[2]) * k];
  }
}

/** 사각형 하나의 여섯 모서리 (폭 방향, 시작→끝) */
export const QUAD: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [1, 1],
  [-1, 0],
  [1, 1],
  [-1, 1],
];

/** 구름 속 번쩍임 사각형 (-1~1) */
export const CLOUD_CORNERS = new Float32Array(QUAD.flatMap(([x, y]) => [x, y * 2 - 1]));

/**
 * 번개 하나의 줄기·곁가지 마디를 심과 번짐 두 벌의 사각형으로: 마디 시작·끝, 모서리 (폭 방향, 시작→끝), 줄기 무게 (줄기 1, 곁가지 0), 번짐 (0 심, 1 번짐)
 */
export function boltArrays(strike: LightningStrike): { start: Float32Array; end: Float32Array; corner: Float32Array; weight: Float32Array; glow: Float32Array } {
  const lines = [{ points: strike.bolt, weight: 1 }, ...strike.branches.map((points) => ({ points, weight: 0 }))];
  const start: number[] = [];
  const end: number[] = [];
  const corner: number[] = [];
  const weight: number[] = [];
  const glow: number[] = [];
  for (const g of [1, 0]) {
    for (const line of lines) {
      for (let i = 0; i + 1 < line.points.length; i++) {
        for (const [x, y] of QUAD) {
          start.push(...line.points[i]);
          end.push(...line.points[i + 1]);
          corner.push(x, y);
          weight.push(line.weight);
          glow.push(g);
        }
      }
    }
  }
  return { start: new Float32Array(start), end: new Float32Array(end), corner: new Float32Array(corner), weight: new Float32Array(weight), glow: new Float32Array(glow) };
}

/** 선형 RGB를 화면 출력값(sRGB)으로 */
const srgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const toSrgb = ([r, g, b]: Vec3): Vec3 => [srgb(r), srgb(g), srgb(b)];

/** 몸통 가운데의 높이. 텔레비전 지오메트리를 이만큼 내려 몸통 가운데가 원점에 오게 한다. */
export const CABINET_CENTER_Y = (TV_CABINET_BOTTOM + 0.5) / 2;
/** 화면 유리 가운데(내린 뒤의 텔레비전 좌표)와 반 폭·반 높이 */
export const SCREEN_CENTER = (() => {
  const { x, y } = TV_SHAPE.screen;
  return [x, y - CABINET_CENTER_Y, tvScreenDepths().glass] as const;
})();
export const SCREEN_HALF = [TV_SHAPE.screen.width / 2, TV_SHAPE.screen.height / 2] as const;
/** 줄을 묶는 자리 (내린 뒤의 텔레비전 좌표): 몸통 윗면 가운데 */
export const STRING_ATTACH = [0, 0.5 - CABINET_CENTER_Y, 0] as const;

/** 텔레비전 줄을 나누는 마디 수 */
export const STRING_SEGMENTS = 24;

/** 줄 띠: x는 폭 방향 -1~1, y는 묶인 곳 0 ~ 하늘 끝 1. 가까운 아래쪽을 촘촘히 나눈다. */
export function stringCorners(): Float32Array {
  const corners: number[] = [];
  for (let i = 0; i < STRING_SEGMENTS; i++) {
    const y0 = (i / STRING_SEGMENTS) ** 2;
    const y1 = ((i + 1) / STRING_SEGMENTS) ** 2;
    corners.push(-1, y0, 1, y0, 1, y1, -1, y0, 1, y1, -1, y1);
  }
  return new Float32Array(corners);
}

/** 화면 앞 빛 번짐 사각형 (-1~1) */
export const GLOW_CORNERS = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);

/** 텔레비전 부품 번호(0 몸통, 1 테·손잡이, 2 조작판, 3 화면)마다의 색 (선형). 3(화면)은 공용 모양의 화면 색이다 */
export const skyTvPartColors = (): Vec3[] => [TUNED.skyTv.bodyColor as Vec3, TUNED.skyTv.trimColor as Vec3, TUNED.skyTv.darkColor as Vec3, TV_SHAPE.screenColor];
