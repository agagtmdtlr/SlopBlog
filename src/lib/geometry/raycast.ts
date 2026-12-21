import type { Matrix4 } from '../math/matrix4';
import { Ray } from '../math/ray';
import type { Vec3 } from '../math/math';
import type { Geometry } from './geometry';

/** 광선이 지오메트리에 닿은 곳 */
export interface GeometryHit {
  /** 광선 원점(세계)에서 닿은 곳까지 거리 */
  readonly distance: number;
  /** 닿은 곳 (세계 좌표) */
  readonly point: Vec3;
  /** 삼각형 번호 (색인 또는 꼭짓점 셋 단위) */
  readonly face: number;
}

/**
 * 광선과 지오메트리의 가장 가까운 닿음 (고르기, 편집기 집기). `world`는 그 지오메트리의 월드 행렬이다.
 * 경계 구·상자로 먼저 걸러 내고 삼각형을 하나씩 본다. 삼각형 목록이 아닌 지오메트리는 `null`. GPU와 DOM에 의존하지 않는다.
 */
export function intersectGeometry(ray: Ray, geometry: Geometry, world?: Matrix4, cullBack = false): GeometryHit | null {
  if (geometry.topology !== 'triangle-list') return null;
  const position = geometry.getAttribute('position');
  if (!position) return null;
  const sphere = geometry.boundingSphere.clone();
  if (world) sphere.applyMatrix4(world);
  if (ray.intersectSphere(sphere) === null) return null;
  // 지오메트리 공간으로 옮긴 광선 (거리는 세계에서 다시 잰다)
  const local = ray.clone();
  if (world) local.applyMatrix4(world.clone().invert());
  if (local.intersectBox(geometry.boundingBox) === null) return null;
  const read = (i: number): Vec3 => [position.get(i, 0), position.get(i, 1), position.get(i, 2)];
  let best: { t: number; face: number } | null = null;
  const index = geometry.index;
  const triangles = Math.floor((index ? index.length : position.count) / 3);
  for (let f = 0; f < triangles; f++) {
    const a = index ? index[f * 3] : f * 3;
    const b = index ? index[f * 3 + 1] : f * 3 + 1;
    const c = index ? index[f * 3 + 2] : f * 3 + 2;
    const t = local.intersectTriangle(read(a), read(b), read(c), cullBack);
    if (t !== null && (!best || t < best.t)) best = { t, face: f };
  }
  if (!best) return null;
  const point = world ? world.transformPoint(local.at(best.t)) : local.at(best.t);
  const distance = Math.hypot(point[0] - ray.origin.x, point[1] - ray.origin.y, point[2] - ray.origin.z);
  return { distance, point, face: best.face };
}
