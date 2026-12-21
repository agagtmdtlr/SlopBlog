import type { Matrix4 } from '../math/matrix4';
import { Ray } from '../math/ray';
import type { Vec3 } from '../math/math';
import type { AttributeName } from './attribute';
import type { Geometry } from './geometry';

/** 광선이 지오메트리에 닿은 곳 */
export interface GeometryHit {
  /** 광선 원점(세계)에서 닿은 곳까지 거리 */
  readonly distance: number;
  /** 닿은 곳 (세계 좌표) */
  readonly point: Vec3;
  /** 삼각형 번호 (색인 또는 꼭짓점 셋 단위) */
  readonly face: number;
  /** 그 삼각형 세 꼭짓점의 무게 (합 1). 꼭짓점 값(uv 등)을 닿은 곳에서 읽을 때 `attributeAt`이 쓴다 */
  readonly barycentric: Vec3;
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
  let best: { t: number; face: number; corners: [Vec3, Vec3, Vec3] } | null = null;
  const index = geometry.index;
  const triangles = Math.floor((index ? index.length : position.count) / 3);
  for (let f = 0; f < triangles; f++) {
    const a = index ? index[f * 3] : f * 3;
    const b = index ? index[f * 3 + 1] : f * 3 + 1;
    const c = index ? index[f * 3 + 2] : f * 3 + 2;
    const corners: [Vec3, Vec3, Vec3] = [read(a), read(b), read(c)];
    const t = local.intersectTriangle(corners[0], corners[1], corners[2], cullBack);
    if (t !== null && (!best || t < best.t)) best = { t, face: f, corners };
  }
  if (!best) return null;
  const at = local.at(best.t);
  const point = world ? world.transformPoint(at) : at;
  const distance = Math.hypot(point[0] - ray.origin.x, point[1] - ray.origin.y, point[2] - ray.origin.z);
  return { distance, point, face: best.face, barycentric: barycentric(at, ...best.corners) };
}

/** 닿은 곳의 꼭짓점 값 (`name` 속성을 그 삼각형 세 꼭짓점의 무게로 섞는다). 속성이 없으면 `null` */
export function attributeAt(geometry: Geometry, hit: GeometryHit, name: string): number[] | null {
  const attribute = geometry.getAttribute(name as AttributeName);
  if (!attribute) return null;
  const index = geometry.index;
  const corner = (k: number) => (index ? index[hit.face * 3 + k] : hit.face * 3 + k);
  const out: number[] = [];
  for (let c = 0; c < attribute.itemSize; c++) {
    let value = 0;
    for (let k = 0; k < 3; k++) value += attribute.get(corner(k), c) * hit.barycentric[k];
    out.push(value);
  }
  return out;
}

/** 삼각형 a b c 위의 점 p의 무게 (합 1) */
function barycentric(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const v0 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const v2 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const d00 = dot(v0, v0);
  const d01 = dot(v0, v1);
  const d11 = dot(v1, v1);
  const d20 = dot(v2, v0);
  const d21 = dot(v2, v1);
  const denom = d00 * d11 - d01 * d01 || 1;
  const v = (d11 * d20 - d01 * d21) / denom;
  const w = (d00 * d21 - d01 * d20) / denom;
  return [1 - v - w, v, w];
}
