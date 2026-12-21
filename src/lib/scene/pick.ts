import { intersectGeometry, type GeometryHit } from '../geometry/raycast';
import type { Ray } from '../math/ray';
import type { Mesh } from './mesh';

/** 광선이 닿은 메시와 그 자리 */
export interface MeshHit extends GeometryHit {
  readonly mesh: Mesh;
}

/**
 * 광선이 닿은 가장 가까운 메시 (장면 속 물건 누르기). 월드 행렬은 부르는 쪽이 `updateWorld`로 맞춰 둔다.
 * 보이는지(`visible`)는 보지 않는다: 그리지 않는 고르기 판도 누를 수 있게, 거를 것은 부르는 쪽이 고른다. GPU와 DOM에 의존하지 않는다.
 */
export function intersectMeshes(ray: Ray, meshes: Iterable<Mesh>, cullBack = false): MeshHit | null {
  let best: MeshHit | null = null;
  for (const mesh of meshes) {
    const hit = intersectGeometry(ray, mesh.geometry, mesh.worldMatrix, cullBack);
    if (hit && (!best || hit.distance < best.distance)) best = { ...hit, mesh };
  }
  return best;
}
