import { add, scale, type Vec3 } from '../../lib/math/math';

/**
 * 건반으로 날아가는 공 (docs/content/keyboard.md "공", 2026-12-23 사용자 요청). GPU·DOM·오디오에 의존하지 않는다.
 * 건반을 누르면 화면 옆 바깥에서 공 하나가 포물선으로 날아가 `FLIGHT_SECONDS` 뒤에 그 건반 윗면에 맞는다.
 * 맞는 순간을 `step`이 돌려주고(소리와 건반 눌림은 이때), 공은 튀어 오르며 작아져 사라진다.
 */

/** 누른 뒤 공이 건반에 닿기까지 (초) */
export const FLIGHT_SECONDS = 0.5;
/** 중력 (아래로, 1/초²). 날아가는 길의 휨이다 */
export const GRAVITY = 30;
/** 맞은 뒤 튀어 오르며 사라지는 시간 (초) */
export const FADE_SECONDS = 0.7;
/** 튈 때 남는 세로 빠르기의 비율 */
const BOUNCE = 0.45;
/** 한꺼번에 날 수 있는 공 수. 넘치면 가장 오래된 공을 다시 쓴다 */
export const BALL_COUNT = 48;

export interface Ball {
  active: boolean;
  key: number;
  /** 날기 시작한 뒤 흐른 시간 (초) */
  age: number;
  from: Vec3;
  velocity: Vec3;
  /** 맞은 자리와 튄 뒤의 빠르기 (맞기 전에는 쓰지 않는다) */
  hitAt: Vec3;
  bounce: Vec3;
  /** 공 색 (sRGB) */
  color: readonly [number, number, number];
  /** 꺼내 쓴 차례 (가장 오래된 공 찾기) */
  serial: number;
}

/** `from`에서 던져 `seconds` 뒤 `to`에 닿는 처음 빠르기 (중력 `GRAVITY`) */
export function launchVelocity(from: Vec3, to: Vec3, seconds = FLIGHT_SECONDS): Vec3 {
  return [(to[0] - from[0]) / seconds, (to[1] - from[1]) / seconds + (GRAVITY * seconds) / 2, (to[2] - from[2]) / seconds];
}

/** 던진 지 `t`초 뒤의 자리 */
export function flightPosition(from: Vec3, velocity: Vec3, t: number): Vec3 {
  return add(add(from, scale(velocity, t)), [0, (-GRAVITY * t * t) / 2, 0]);
}

export class BallField {
  readonly balls: Ball[] = Array.from({ length: BALL_COUNT }, () => ({
    active: false, key: 0, age: 0, from: [0, 0, 0], velocity: [0, 0, 0], hitAt: [0, 0, 0], bounce: [0, 0, 0], color: [1, 1, 1], serial: 0,
  }));
  private serial = 0;

  /** `from`에서 공을 던져 `to`(건반 `key`의 윗면)에 맞힌다. 쓴 공의 번호를 돌려준다 */
  launch(key: number, from: Vec3, to: Vec3, color: readonly [number, number, number]): number {
    let at = this.balls.findIndex((b) => !b.active);
    if (at < 0) at = this.balls.reduce((oldest, b, i) => (b.serial < this.balls[oldest].serial ? i : oldest), 0);
    const ball = this.balls[at];
    ball.active = true;
    ball.key = key;
    ball.age = 0;
    ball.from = from;
    ball.velocity = launchVelocity(from, to);
    ball.hitAt = to;
    ball.color = color;
    ball.serial = ++this.serial;
    return at;
  }

  /** `dt`초 나아간다. 이번 걸음에 건반에 맞은 공의 건반 번호를 돌려준다 */
  step(dt: number): number[] {
    const hits: number[] = [];
    for (const ball of this.balls) {
      if (!ball.active) continue;
      const before = ball.age;
      ball.age += dt;
      if (before < FLIGHT_SECONDS && ball.age >= FLIGHT_SECONDS) {
        hits.push(ball.key);
        // 들어온 빠르기의 옆 성분은 줄이고, 세로는 뒤집어 튀긴다
        const v = ball.velocity;
        const vy = v[1] - GRAVITY * FLIGHT_SECONDS;
        ball.bounce = [v[0] * 0.35, -vy * BOUNCE, v[2] * 0.35 + 1.5];
      }
      if (ball.age >= FLIGHT_SECONDS + FADE_SECONDS) ball.active = false;
    }
    return hits;
  }

  /** 공의 지금 자리와 크기 배율 (1 = 처음 크기, 사라질 때 0으로) */
  pose(ball: Ball): { position: Vec3; size: number } {
    if (ball.age < FLIGHT_SECONDS) return { position: flightPosition(ball.from, ball.velocity, ball.age), size: 1 };
    const t = ball.age - FLIGHT_SECONDS;
    const fade = Math.max(0, 1 - t / FADE_SECONDS);
    return { position: flightPosition(ball.hitAt, ball.bounce, t), size: fade * (2 - fade) };
  }

  get activeCount(): number {
    return this.balls.filter((b) => b.active).length;
  }
}

/** 음높이마다 다른 공 색 (낮은 음은 붉게, 높은 음은 푸르게 무지개를 돈다). `amount`가 0이면 `base` */
export function ballColor(index: number, count: number, base: readonly number[], amount: number): [number, number, number] {
  const hue = (index / Math.max(1, count - 1)) * 0.8;
  const rainbow = hsl(hue, 0.75, 0.6);
  return [0, 1, 2].map((i) => base[i] + (rainbow[i] - base[i]) * amount) as [number, number, number];
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
