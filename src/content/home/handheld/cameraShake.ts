/**
 * 메인 페이지 손에 든 카메라 (2026-12-06 사용자 요청): 사람이 손에 들고 찍는 듯한 은은한 흔들림과
 * 포인터 쪽으로 살짝 도는 고개를 계산한다 (버튼을 누를 때의 반동은 같은 날 사용자 요청으로 뺐다). three.js·DOM 없이 각(라디안)과 거리만 낸다. 카메라에 더하기는 `graphics/gpu/homeCamera.ts`.
 *
 * 흔들림은 주기가 서로 맞지 않는 매끄러운 값 노이즈 여러 겹이라 되풀이가 눈에 띄지 않는다.
 * - 숨: 5초 남짓 주기로 위아래가 오르내린다.
 * - 손떨림: 좌우·위아래로 도는 느린 떨림과 아주 작은 기울기.
 * - 흐름: 가끔 구도가 한쪽으로 흘렀다가 천천히 돌아온다 (느린 노이즈를 세제곱해 대부분은 0 가까이에 있다).
 */

/** 튜닝 값 (`tuning.ts`의 `handheldCamera` 페이지) */
export interface ShakeParams {
  /** 손떨림 세기 (1이면 좌우·위아래 약 0.25°) */
  readonly amount: number;
  /** 손떨림·흐름 빠르기 배수 */
  readonly speed: number;
  /** 기울기(롤) 세기 (1이면 약 0.15°) */
  readonly roll: number;
  /** 숨 세기 (1이면 위아래 약 0.12°) */
  readonly breath: number;
  /** 가끔 흘렀다 돌아오는 세기 (1이면 최대 약 0.3°) */
  readonly drift: number;
}

/** 카메라 기준 자리에 더할 회전(라디안)과 카메라 앞쪽으로 밀린 거리 */
export interface ShakePose {
  /** 좌우로 돌기 (+는 왼쪽을 봄, 카메라 y축) */
  yaw: number;
  /** 위아래로 돌기 (+는 위를 봄, 카메라 x축) */
  pitch: number;
  /** 기울기 (카메라 z축) */
  roll: number;
  /** 카메라가 보는 쪽으로 밀린 거리 (월드 단위, +는 앞으로) */
  push: number;
}

const DEG = Math.PI / 180;

/** 정수 자리의 의사 난수 (-1~1) */
function hash(i: number, seed: number): number {
  const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** 매끄러운 1차원 값 노이즈 (-1~1). 정수 자리 값을 부드럽게 잇는다 */
export function smoothNoise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return hash(i, seed) + (hash(i + 1, seed) - hash(i, seed)) * u;
}

/** 두 겹 노이즈 (느린 것 + 빠르고 약한 것) */
const layered = (t: number, seed: number) => smoothNoise(t, seed) * 0.75 + smoothNoise(t * 2.7 + 13.1, seed + 7) * 0.25;

/** 시각 `seconds`의 손떨림 자리 */
export function idleShake(seconds: number, params: ShakeParams): ShakePose {
  const t = seconds * params.speed;
  const breathPhase = (seconds / 5.2) * Math.PI * 2;
  const breath = Math.sin(breathPhase) + 0.25 * Math.sin(breathPhase * 2 + 0.7);
  const drift = (seed: number) => smoothNoise(t * 0.07, seed) ** 3;
  return {
    yaw: (params.amount * 0.25 * layered(t * 0.55, 1) + params.drift * 0.3 * drift(11)) * DEG,
    pitch: (params.amount * 0.2 * layered(t * 0.5, 2) + params.breath * 0.1 * breath + params.drift * 0.2 * drift(12)) * DEG,
    roll: params.roll * 0.15 * layered(t * 0.35, 3) * DEG,
    push: params.breath * 0.004 * Math.sin(breathPhase + 1.1),
  };
}

/** 감쇠 스프링 한 축 (자리 `x`, 빠르기 `v`) */
export interface Spring {
  x: number;
  v: number;
}

/**
 * 스프링을 `dt`초 움직인다: 고유 진동수 `frequency`(Hz), 감쇠비 `damping`(1이면 출렁임 없이 멈춤)으로 `target`을 따라간다.
 * 큰 `dt`에도 터지지 않게 작은 걸음으로 나눈다.
 */
export function stepSpring(spring: Spring, target: number, dt: number, frequency: number, damping: number): void {
  const omega = Math.PI * 2 * frequency;
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const accel = -omega * omega * (spring.x - target) - 2 * damping * omega * spring.v;
    spring.v += accel * h;
    spring.x += spring.v * h;
  }
}

/** 포인터 고개 스프링: 천천히 출렁임 없이 따라간다 */
export const FOLLOW_SPRING = { frequency: 0.45, damping: 1 } as const;

/** 포인터 자리(화면 -1~1, 위가 +)를 따라 돌 목표 각. `follow`는 튜닝 세기(1이면 가장자리에서 좌우 0.8°, 위아래 0.5°) */
export function followTarget(px: number, py: number, follow: number): { yaw: number; pitch: number } {
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { yaw: -clamp(px) * follow * 0.8 * DEG, pitch: clamp(py) * follow * 0.5 * DEG };
}
