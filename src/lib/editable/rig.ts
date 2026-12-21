/**
 * 카메라 개체 끌기 계산 (docs/tools/editor/objects.md "카메라 개체 바꾸기"). 추상화 보기 장면에 놓인 메인 카메라의 몸체·겨누는 곳을
 * 3D 개체처럼 축 화살표·돌리기 고리·시야각으로 바꾼다. 판 위 소품(`place.ts`)과 달리 값은 자리·겨누는 곳·세로 시야각이다.
 * three.js·DOM 없이 수만 다룬다.
 */
import { projectPoint, type Ray, type Vec3 } from './pick';
import type { PlaceTool } from './place';

/** 카메라 개체의 값: 자리, 겨누는 곳(월드), 세로 시야각(도) */
export interface RigPose {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fovY: number;
}

/** 끌 수 있는 손잡이: 옮기기 축 셋, 화면 평면으로 옮기기, 돌리기 고리 둘(좌우·숙이기), 몸체로 고개 돌리기, 시야각 */
export type RigHandle = 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz' | 'free' | 'yaw' | 'pitch' | 'look' | 'fov' | 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'sz';

/** 시야각 범위 (도). 튜닝 `camera.fovY`와 같다 */
export const RIG_FOV = { min: 10, max: 60 } as const;
/** Shift 맞춤: 옮기기 0.05, 돌리기 5°, 시야각 0.5° */
export const RIG_SNAP = { move: 0.05, turn: (5 * Math.PI) / 180, fov: 0.5 } as const;
/** 몸체를 E로 끌 때 화면 1px에 도는 각 (rad) */
export const LOOK_PER_PIXEL = (0.3 * Math.PI) / 180;
/** 보는 방향이 위쪽 기준에서 벗어나야 하는 최소 각 (바로 위·아래를 보면 오른쪽이 정해지지 않는다) */
const MIN_TILT = (1 * Math.PI) / 180;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 | null => {
  const l = length(a);
  return l > 1e-9 ? scale(a, 1 / l) : null;
};
const snapTo = (value: number, step: number) => Math.round(value / step) * step;

/** 단위 축 둘레로 벡터를 `angle`(rad, 오른손)만큼 돌린다 (로드리게스) */
export function rotateAround(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}

/** 카메라의 화면 오른쪽 (보는 방향 × 위쪽 기준). 정해지지 않으면 `null` */
export function rigRight(pose: RigPose, up: Vec3): Vec3 | null {
  const forward = unit(sub(pose.target, pose.position));
  return forward ? unit(cross(forward, up)) : null;
}

/** 광선 위에서 직선(`origin` + t·`axis`, 단위 축)에 가장 가까운 점의 t. 광선과 나란하면 `null` */
export function axisParam(ray: Ray, origin: Vec3, axis: Vec3): number | null {
  const w = sub(origin, ray.origin);
  const b = dot(axis, ray.direction);
  const denominator = 1 - b * b;
  if (denominator < 1e-6) return null;
  return (b * dot(w, ray.direction) - dot(w, axis)) / denominator;
}

/** 광선이 점 `origin`을 지나고 `normal`에 수직인 면에 닿는 점. 나란하거나 뒤쪽이면 `null` */
export function planePoint(ray: Ray, origin: Vec3, normal: Vec3): Vec3 | null {
  const d = dot(ray.direction, normal);
  if (Math.abs(d) < 1e-9) return null;
  const t = dot(sub(origin, ray.origin), normal) / d;
  return t < 0 ? null : add(ray.origin, scale(ray.direction, t));
}

/** 옮기기: 몸체(`eye`)는 자리와 겨누는 곳을 함께(보는 방향 그대로), 겨누는 곳(`target`)은 그것만 옮긴다 */
export function moveRig(start: RigPose, part: 'eye' | 'target', delta: Vec3): RigPose {
  if (part === 'target') {
    const target = add(start.target, delta);
    return length(sub(target, start.position)) < 1e-3 ? start : { ...start, target };
  }
  return { ...start, position: add(start.position, delta), target: add(start.target, delta) };
}

/** 옮긴 양을 Shift 격자(0.05)에 맞춘다: 손잡이 자리가 격자 위에 오게 */
export function snapDelta(base: Vec3, delta: Vec3): Vec3 {
  return sub(add(base, delta).map((v) => snapTo(v, RIG_SNAP.move)) as unknown as Vec3, base);
}

/**
 * 제자리에서 고개 돌리기: 위쪽 기준 둘레로 `yaw`, 화면 오른쪽 둘레로 `pitch`(rad, 양수는 고개를 든다). 겨누는 곳까지 거리는 그대로이고,
 * 보는 방향이 위쪽 기준에 1° 안으로 붙으면 숙이기는 그만큼에서 멈춘다.
 */
export function lookRig(start: RigPose, up: Vec3, yaw: number, pitch: number): RigPose {
  const offset = sub(start.target, start.position);
  const distance = length(offset);
  const right = rigRight(start, up);
  if (!right || distance < 1e-9) return start;
  let forward = scale(offset, 1 / distance);
  // 숙이기: 위쪽 기준과 이루는 각을 [1°, 179°] 안에 둔다
  const tilt = Math.acos(Math.max(-1, Math.min(1, dot(forward, up))));
  const next = Math.max(MIN_TILT, Math.min(Math.PI - MIN_TILT, tilt - pitch));
  forward = rotateAround(forward, right, tilt - next);
  forward = rotateAround(forward, up, yaw);
  return { ...start, target: add(start.position, scale(forward, distance)) };
}

/** 시야각을 `ratio`로 나눈다 (1보다 크면 좁아져 크게 보인다). 범위 안에 두고, `snap`이면 0.5°에 맞춘다 */
export function fovRig(start: RigPose, ratio: number, snap = false): RigPose {
  if (!(ratio > 1e-6)) return start;
  let fovY = start.fovY / ratio;
  if (snap) fovY = snapTo(fovY, RIG_SNAP.fov);
  return { ...start, fovY: Math.max(RIG_FOV.min, Math.min(RIG_FOV.max, fovY)) };
}

/** 저장 파일이 길어지지 않게 줄인다 (자리 0.001, 시야각 0.1°) */
export function roundRig(pose: RigPose): RigPose {
  const r = (v: number) => Math.round(v * 1000) / 1000 || 0;
  return { position: pose.position.map(r) as unknown as Vec3, target: pose.target.map(r) as unknown as Vec3, fovY: Math.round(pose.fovY * 10) / 10 };
}

/** 화면에 그린 손잡이 하나 (겹 캔버스 픽셀) */
export interface RigHandleShape {
  readonly handle: RigHandle;
  /** 이어 그린 점 (닫힌 고리는 첫 점으로 돌아온다) */
  readonly points: readonly (readonly [number, number])[];
  readonly closed: boolean;
}

/**
 * 도구별 손잡이의 월드 모양: 옮기기는 `axes` 셋의 화살대(길이 `reach`), 돌리기는 위쪽 기준(`axes[2]`) 둘레 고리와 화면 오른쪽 둘레 고리.
 * 시야각은 손잡이 없이 몸체를 끈다. 돌리기는 몸체(`eye`)만 받는다.
 */
export function rigHandleWorld(
  tool: PlaceTool,
  part: 'eye' | 'target',
  pose: RigPose,
  axes: readonly [Vec3, Vec3, Vec3],
  reach: number,
): { handle: RigHandle; points: Vec3[]; closed: boolean }[] {
  const center = part === 'eye' ? pose.position : pose.target;
  if (tool === 'move') {
    const out: { handle: RigHandle; points: Vec3[]; closed: boolean }[] = (['x', 'y', 'z'] as const).map((handle, i) => ({
      handle,
      points: [center, add(center, scale(axes[i], reach))],
      closed: false,
    }));
    // 축 둘의 면 (xy·xz·yz): 두 축 쪽으로 [0.25, 0.55]·reach인 네모
    for (const [handle, a, b] of [['xy', 0, 1], ['xz', 0, 2], ['yz', 1, 2]] as const) {
      const corner = (u: number, v: number) => add(center, add(scale(axes[a], u * reach), scale(axes[b], v * reach)));
      out.push({ handle, points: [corner(0.25, 0.25), corner(0.55, 0.25), corner(0.55, 0.55), corner(0.25, 0.55)], closed: true });
    }
    return out;
  }
  if (tool !== 'turn' || part !== 'eye') return [];
  const ring = (axis: Vec3, handle: RigHandle) => {
    // 축에 수직인 두 방향
    const helper: Vec3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const a = unit(cross(axis, helper))!;
    const b = cross(axis, a);
    const points = Array.from({ length: 48 }, (_, i) => {
      const t = (i / 48) * Math.PI * 2;
      return add(center, add(scale(a, Math.cos(t) * reach), scale(b, Math.sin(t) * reach)));
    });
    return { handle, points, closed: true };
  };
  const right = rigRight(pose, axes[2]);
  return right ? [ring(axes[2], 'yaw'), ring(right, 'pitch')] : [ring(axes[2], 'yaw')];
}

/** 월드 손잡이를 화면에 투영한다. 카메라 뒤로 넘어가는 점이 있는 손잡이는 뺀다 */
export function projectRigHandles(
  shapes: readonly { handle: RigHandle; points: readonly Vec3[]; closed: boolean }[],
  viewProjection: readonly number[],
  width: number,
  height: number,
): RigHandleShape[] {
  const out: RigHandleShape[] = [];
  for (const shape of shapes) {
    const points = shape.points.map((p) => projectPoint(viewProjection, p, width, height));
    if (points.every((p): p is [number, number] => p !== null)) out.push({ handle: shape.handle, points, closed: shape.closed });
  }
  return out;
}

/** 점에서 선분까지 거리 (px) */
function segmentDistance(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** 점이 다각형 안인가 (짝홀 규칙) */
function insidePolygon(p: readonly [number, number], points: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 화면 점에서 `slop`(px) 안에 있는 가장 가까운 손잡이. 없으면 `null` */
export function rigHandleAt(shapes: readonly RigHandleShape[], point: readonly [number, number], slop: number): RigHandle | null {
  let best: RigHandle | null = null;
  let bestDistance = slop;
  for (const shape of shapes) {
    const n = shape.points.length;
    // 면 손잡이(xy·xz·yz)는 네모 안을 눌러도 잡힌다
    if (shape.closed && shape.handle.length === 2 && insidePolygon(point, shape.points)) {
      bestDistance = 0;
      best = shape.handle;
      continue;
    }
    const segments = shape.closed ? n : n - 1;
    for (let i = 0; i < segments; i++) {
      const d = segmentDistance(point, shape.points[i], shape.points[(i + 1) % n]);
      if (d <= bestDistance) {
        bestDistance = d;
        best = shape.handle;
      }
    }
  }
  return best;
}

/**
 * 고리 끌기의 돈 각 (rad, 축 둘레 오른손). 화면에서 고리 가운데 둘레로 돈 각을 재고, 축이 보는 사람 쪽을 향하면
 * 화면의 시계 반대가 양수다 (`viewDirection`은 보는 사람에서 장면 쪽). 화면 y는 아래로 잰다.
 */
export function ringAngle(
  center: readonly [number, number],
  grab: readonly [number, number],
  point: readonly [number, number],
  axis: Vec3,
  viewDirection: Vec3,
): number {
  const from = Math.atan2(grab[1] - center[1], grab[0] - center[0]);
  const to = Math.atan2(point[1] - center[1], point[0] - center[0]);
  let angle = to - from;
  if (angle > Math.PI) angle -= 2 * Math.PI;
  if (angle < -Math.PI) angle += 2 * Math.PI;
  // y가 아래인 화면에서 atan2가 늘면 시계 방향이다
  return dot(axis, viewDirection) > 0 ? angle : -angle;
}
