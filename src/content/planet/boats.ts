import type { SphereHeightField, Vec3 } from '../../lib/heightField';
import { createRandom } from '../../lib/math/random';

/**
 * 바다를 떠도는 배 (docs/content/planet/objects.md "배"). 배마다 앞쪽 물길을 살펴 트인 쪽으로 천천히 뱃머리를 돌린다.
 * 뭍과 얕은 물에는 들어가지 않는다. 같은 땅·규칙·씨앗에서 같은 간격으로 부르면 늘 같은 길을 간다. GPU와 DOM에 의존하지 않는다.
 */

/** 배 규칙 (튜닝 `boats` 페이지) */
export interface BoatRules {
  readonly enabled: boolean;
  readonly seed: number;
  readonly count: number;
  /** 크기 (1이 소품 한 칸 단위 그대로) */
  readonly size: number;
  /** 가장 빠른 빠르기 (라디안/초, 바탕 반지름 1에서 월드 단위와 같다) */
  readonly speed: number;
  /** 지나간 자리에 물결이 남는 시간 (초). 0이면 물결이 없다 */
  readonly wake: number;
}

/** 배가 지나간 자리에 남은 물결 한 줄 */
export interface Ripple {
  readonly direction: Vec3;
  /** 지나가던 쪽 */
  readonly front: Vec3;
  /** 무늬를 어긋나게 하는 난수 0~1 */
  readonly seed: number;
  /** 태어난 뒤 지난 초 */
  age: number;
}

/** 배 한 척 */
export interface Boat {
  /** 표면 방향 (단위 벡터) */
  direction: Vec3;
  /** 뱃머리 쪽 (접평면의 단위 벡터) */
  front: Vec3;
  /** 돛 색을 고르는 값 0~1 */
  readonly sail: number;
  /** 출렁임·떠돌기가 배마다 어긋나는 몫 (라디안) */
  readonly phase: number;
  /** 지금 빠르기의 몫 0~1 */
  pace: number;
  /** 돌아야 할 남은 각 (라디안, 왼쪽이 +) */
  turn: number;
  /** 다음에 물길을 살필 때까지 남은 초 */
  look: number;
  /** 남긴 물결, 오래된 것부터 */
  ripples: Ripple[];
}

/** 배가 뜨는 가장 얕은 물 (해수면에서 땅까지). 거품 띠 바깥이다 */
export const BOAT_DRAFT = 0.008;
/** 크기 1인 배가 둘레에 비워 두는 반지름 (선체 반 길이보다 조금 크다) */
const HULL_RADIUS = 0.024;
/** 앞을 내다보는 거리와 살피는 점 수, 살피는 간격 (초) */
const LOOK_AHEAD = 0.2;
const LOOK_STEPS = 5;
const LOOK_SECONDS = 0.25;
/** 살피는 방향 (뱃머리에서 라디안) */
const PROBES = [0, 0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.2, -2.2, Math.PI];
/** 뱃머리를 돌리는 가장 빠른 빠르기 (라디안/초) */
const TURN_RATE = 0.5;
/** 다른 배와 두는 거리 (선체 반지름의 배수) */
const BOAT_GAP = 3;
/** 크기 1인 배가 물결 한 줄을 남기는 간격 (월드 단위) */
const RIPPLE_GAP = 0.016;
/** 한 척의 자리를 찾아보는 횟수 */
const SPAWN_TRIES = 400;
/** 처음 자리는 이만큼 넓게 트인 물이어야 한다 (작은 못에 갇히지 않게) */
const SPAWN_ROOM = 0.09;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `a`에서 직각인 `b` 쪽으로 `angle`만큼 돈 단위 벡터 */
const swing = (a: Vec3, b: Vec3, angle: number): Vec3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return normalize([a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]);
};

/** 배 무리: 띄우고(`launch`) 움직인다(`step`) */
export class BoatFleet {
  readonly boats: Boat[] = [];
  private seconds = 0;
  private random = createRandom(1);

  constructor(private readonly field: SphereHeightField) {}

  /** 규칙대로 처음부터 다시 띄운다. 넓은 물이 모자라면 덜 띄운다 */
  launch(rules: BoatRules, seaLevel: number): void {
    this.boats.length = 0;
    this.seconds = 0;
    this.random = createRandom(Math.round(rules.seed) * 9173 + 29);
    if (!rules.enabled) return;
    for (let i = 0; i < Math.round(rules.count); i++) {
      const place = this.berth(rules, seaLevel);
      if (!place) break;
      this.boats.push({ ...place, sail: this.random(), phase: this.random() * Math.PI * 2, pace: 0, turn: 0, look: this.random() * LOOK_SECONDS, ripples: [] });
    }
  }

  /** `seconds`만큼 나아간다. 땅이 솟아 물이 없어진 배는 다른 물로 옮긴다 */
  step(seconds: number, rules: BoatRules, seaLevel: number): void {
    this.seconds += seconds;
    const radius = HULL_RADIUS * rules.size;
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const boat = this.boats[i];
      for (const ripple of boat.ripples) ripple.age += seconds;
      while (boat.ripples.length > 0 && boat.ripples[0].age >= rules.wake) boat.ripples.shift();
      if (!this.afloat(boat.direction, radius, seaLevel)) {
        const place = this.berth(rules, seaLevel);
        if (place) Object.assign(boat, place);
        else this.boats.splice(i, 1);
        continue;
      }
      boat.look -= seconds;
      if (boat.look <= 0) {
        boat.look += LOOK_SECONDS;
        const room = this.lookAround(boat, radius, seaLevel);
        boat.pace += (Math.max(0.2, room) - boat.pace) * 0.35;
      }
      const turned = Math.min(Math.abs(boat.turn), TURN_RATE * seconds) * Math.sign(boat.turn);
      boat.turn -= turned;
      boat.front = swing(boat.front, cross(boat.direction, boat.front), turned);
      const move = rules.speed * boat.pace * seconds;
      const next = swing(boat.direction, boat.front, move);
      // 앞이 막혔으면 제자리에서 마저 돈다
      if (!this.afloat(next, radius, seaLevel)) continue;
      const front = boat.front;
      const along = dot(front, next);
      boat.direction = next;
      boat.front = normalize([front[0] - next[0] * along, front[1] - next[1] * along, front[2] - next[2] * along]);
      const last = boat.ripples[boat.ripples.length - 1];
      if (rules.wake > 0 && (!last || dot(last.direction, next) < Math.cos(RIPPLE_GAP * rules.size))) boat.ripples.push({ direction: next, front: boat.front, seed: this.random(), age: 0 });
    }
  }

  /** 가장 트인 쪽을 골라 돌 각을 정하고, 뱃머리 앞이 트인 몫(0~1)을 준다 */
  private lookAround(boat: Boat, radius: number, seaLevel: number): number {
    const side = cross(boat.direction, boat.front);
    // 트인 물에서도 곧게만 가지 않게 천천히 좌우로 떠돈다
    const wander = Math.sin(this.seconds * 0.21 + boat.phase) * 0.5;
    let best = -Infinity;
    let ahead = 0;
    for (const angle of PROBES) {
      const room = this.roomToward(boat, swing(boat.front, side, angle), radius, seaLevel);
      if (angle === 0) ahead = room;
      const score = room - Math.abs(angle - wander) * 0.16;
      if (score <= best) continue;
      best = score;
      boat.turn = room === 1 && angle === 0 ? wander * 0.4 : angle;
    }
    return ahead;
  }

  /** 한 방향으로 내다본 거리 가운데 트인 몫 0~1 */
  private roomToward(boat: Boat, front: Vec3, radius: number, seaLevel: number): number {
    const near = Math.cos(radius * BOAT_GAP);
    for (let i = 1; i <= LOOK_STEPS; i++) {
      const at = swing(boat.direction, front, (LOOK_AHEAD * i) / LOOK_STEPS);
      const crowded = this.boats.some((other) => other !== boat && dot(other.direction, at) > near);
      if (crowded || !this.afloat(at, radius, seaLevel)) return (i - 1) / LOOK_STEPS;
    }
    return 1;
  }

  /** 이 자리와 둘레 `radius`가 모두 배가 뜰 만큼 깊은지 */
  private afloat(at: Vec3, radius: number, seaLevel: number): boolean {
    const floor = seaLevel - BOAT_DRAFT;
    if (this.field.heightAt(at) > floor) return false;
    const e1 = tangent(at);
    const e2 = cross(at, e1);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      if (this.field.heightAt(swing(at, swing(e1, e2, a), radius)) > floor) return false;
    }
    return true;
  }

  /** 넓게 트이고 다른 배와 먼 물 한 자리 */
  private berth(rules: BoatRules, seaLevel: number): { direction: Vec3; front: Vec3 } | null {
    const room = Math.max(SPAWN_ROOM, HULL_RADIUS * rules.size);
    for (let i = 0; i < SPAWN_TRIES; i++) {
      const y = this.random() * 2 - 1;
      const a = this.random() * Math.PI * 2;
      const heading = this.random() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      const direction: Vec3 = [Math.cos(a) * ring, y, Math.sin(a) * ring];
      if (this.boats.some((b) => dot(b.direction, direction) > Math.cos(room * 2))) continue;
      if (!this.afloat(direction, room, seaLevel) || !this.afloat(direction, room / 2, seaLevel)) continue;
      const e1 = tangent(direction);
      return { direction, front: swing(e1, cross(direction, e1), heading) };
    }
    return null;
  }
}

/** 방향에 직각인 아무 단위 벡터 */
function tangent(d: Vec3): Vec3 {
  return normalize(Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [0, -d[2], d[1]]);
}

function normalize([x, y, z]: Vec3): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
