import { rayHitSurface, surfaceNormal, type SphereHeightField, type Vec3 } from '../../lib/heightField';
import { createRandom } from '../../lib/math/random';

/**
 * 플레이 중 땅을 누르면 그 자리에 서는 집 (docs/content/planet/objects.md "누르면 서는 집", 2026-12-22 사용자 요청).
 * 바다·가파른 비탈·다른 소품과 겹치는 자리에는 서지 않는다. 집은 `records.ts`가 이 브라우저에 남긴다. GPU와 DOM에 의존하지 않는다.
 */

/** 누르면 서는 집의 규칙 (튜닝 `village` 페이지) */
export interface VillageRules {
  readonly enabled: boolean;
  /** 집이 서는 가장 낮은 높이 (해수면 위) */
  readonly shore: number;
  /** 집이 서는 가장 가파른 기울기 (법선과 위의 cos, 1이 평지) */
  readonly flatness: number;
  /** 집·소품 가운데 사이의 가장 짧은 거리 (구 반지름 1의 호 길이) */
  readonly spacing: number;
  readonly sizeMin: number;
  readonly sizeMax: number;
}

/** 누른 자리에 선 집 하나 */
export interface House {
  /** 표면 방향 (단위 벡터, 가운데가 원점) */
  readonly direction: Vec3;
  /** 문이 보는 쪽 (단위 접선) */
  readonly front: Vec3;
  /** 크기 (1이 손으로 놓는 집의 기본 크기) */
  readonly size: number;
  /** 지붕 색을 고르는 수 (0 이상 1 미만) */
  readonly roof: number;
}

/** 세울 수 있는 집의 가장 많은 수. 넘으면 더 서지 않는다 */
export const MAX_HOUSES = 500;

/** 이보다 평평하면 내리막이 뚜렷하지 않아 아무 쪽이나 본다 (접평면으로 눕힌 법선 길이) */
const LEVEL = 0.03;
/** 내리막에서 비트는 가장 큰 각 (라디안) */
const TWIST = 0.35;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = ([x, y, z]: Vec3): Vec3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/** 광선이 처음 닿는 땅의 방향. 바다가 먼저 닿거나 비껴가면 `null` */
export function landUnder(field: SphereHeightField, radius: number, seaLevel: number, origin: Vec3, direction: Vec3): Vec3 | null {
  const hit = rayHitSurface(field, [0, 0, 0], radius, origin, direction);
  if (!hit) return null;
  const d = unit(direction);
  const sea = radius + seaLevel;
  const b = dot(origin, d);
  const disc = b * b - (dot(origin, origin) - sea * sea);
  const toLand = dot([hit.point[0] - origin[0], hit.point[1] - origin[1], hit.point[2] - origin[2]], d);
  // 산 너머 땅이라도 앞의 바다에 가렸으면 바다를 누른 것이다
  if (disc > 0 && -b - Math.sqrt(disc) < toLand) return null;
  return unit(hit.direction);
}

/** `direction`에 집이 설 수 있는지: 바다 위이고, 너무 가파르지 않고, 다른 집·소품과 떨어져 있다. 저장한 집을 다시 세울 때도 본다 */
export function canStand(field: SphereHeightField, rules: VillageRules, seaLevel: number, direction: Vec3, occupied: readonly Vec3[], radius = 1): boolean {
  if (!rules.enabled || field.heightAt(direction) - seaLevel < rules.shore) return false;
  const near = Math.cos(rules.spacing);
  if (occupied.some((o) => dot(o, direction) > near)) return false;
  return dot(surfaceNormal(field, radius, direction), direction) >= rules.flatness;
}

/** `direction`에 집이 설 수 있으면 그 집, 아니면 `null`. `occupied`는 이미 있는 집·소품의 표면 방향, `seed`가 크기·지붕·비틀림을 정한다 */
export function houseAt(
  field: SphereHeightField,
  rules: VillageRules,
  seaLevel: number,
  direction: Vec3,
  occupied: readonly Vec3[],
  seed: number,
  radius = 1,
): House | null {
  if (!canStand(field, rules, seaLevel, direction, occupied, radius)) return null;
  const normal = surfaceNormal(field, radius, direction);
  const upright = dot(normal, direction);

  const random = createRandom(seed * 7919 + 211);
  const turn = random() * 2 - 1;
  // 문은 내리막을 본다 (오르막 쪽이면 문이 땅에 묻힌다). 평지면 아무 쪽이나
  const down: Vec3 = [normal[0] - direction[0] * upright, normal[1] - direction[1] * upright, normal[2] - direction[2] * upright];
  const level = Math.hypot(...down) < LEVEL;
  const base = level ? unit(cross(Math.abs(direction[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], direction)) : unit(down);
  const angle = turn * (level ? Math.PI : TWIST);
  const side = cross(direction, base);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const front = unit([base[0] * c + side[0] * s, base[1] * c + side[1] * s, base[2] * c + side[2] * s]);
  const size = rules.sizeMin + (rules.sizeMax - rules.sizeMin) * random();
  return { direction, front, size, roof: random() };
}

/** 세운 뒤 `t`(0~1)만큼 지났을 때의 크기 몫: 0에서 솟아 조금 넘쳤다가 1에 앉는다 */
export function popScale(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const back = 1.9;
  const u = t - 1;
  return 1 + (back + 1) * u * u * u + back * u * u;
}
