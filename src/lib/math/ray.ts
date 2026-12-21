import type { Box3, Sphere } from './bounds';
import type { Vec3 } from './math';
import { Matrix4, type DepthRange } from './matrix4';
import { Vector3 } from './vector';

const EPSILON = 1e-12;

/**
 * 광선: 원점과 단위 방향 (docs/plans/webgpuPort.md 단계 2). 고르기(마우스로 물체 집기), 지형 붓, 시야 검사에 쓴다.
 * 교차는 광선을 따라 간 거리 `t`(>= 0)를 돌려주고, 만나지 않으면 `null`이다. GPU와 DOM에 의존하지 않는다.
 */
export class Ray {
  readonly origin = new Vector3();
  readonly direction = new Vector3(0, 0, -1);

  constructor(origin: Vec3 = [0, 0, 0], direction: Vec3 = [0, 0, -1]) {
    this.set(origin, direction);
  }

  /** 방향은 정규화해 둔다 */
  set(origin: Vec3, direction: Vec3): this {
    this.origin.set(origin[0], origin[1], origin[2]);
    this.direction.set(direction[0], direction[1], direction[2]).normalize();
    return this;
  }

  copy(ray: Ray): this {
    this.origin.copy(ray.origin);
    this.direction.copy(ray.direction);
    return this;
  }

  clone(): Ray {
    return new Ray().copy(this);
  }

  at(t: number): Vec3 {
    return [this.origin.x + this.direction.x * t, this.origin.y + this.direction.y * t, this.origin.z + this.direction.z * t];
  }

  /**
   * 화면 좌표(NDC, -1~1, 위가 +1)와 카메라의 (투영 × 뷰) 역행렬로 광선을 만든다.
   * 가까운 면·먼 면의 두 점을 잇는다. `depth`는 그 투영을 만든 깊이 범위다.
   */
  setFromCamera(ndcX: number, ndcY: number, inverseViewProjection: Matrix4, depth: DepthRange = 'webgpu'): this {
    const near = inverseViewProjection.transformPoint([ndcX, ndcY, depth === 'webgpu' ? 0 : -1]);
    const far = inverseViewProjection.transformPoint([ndcX, ndcY, 1]);
    return this.set(near, [far[0] - near[0], far[1] - near[1], far[2] - near[2]]);
  }

  /** 행렬로 옮긴다 (원점은 점, 방향은 방향으로) */
  applyMatrix4(m: Matrix4): this {
    const o = m.transformPoint(this.origin.toTuple());
    const d = m.transformDirection(this.direction.toTuple());
    return this.set(o, d);
  }

  /** 점까지 가장 가까운 거리의 제곱 */
  distanceSqToPoint(p: Vec3): number {
    const t = Math.max(0, (p[0] - this.origin.x) * this.direction.x + (p[1] - this.origin.y) * this.direction.y + (p[2] - this.origin.z) * this.direction.z);
    const q = this.at(t);
    return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
  }

  /** 평면 `n·p + constant = 0` */
  intersectPlane(normal: Vec3, constant: number): number | null {
    const denominator = normal[0] * this.direction.x + normal[1] * this.direction.y + normal[2] * this.direction.z;
    if (Math.abs(denominator) < EPSILON) {
      const onPlane = normal[0] * this.origin.x + normal[1] * this.origin.y + normal[2] * this.origin.z + constant;
      return Math.abs(onPlane) < EPSILON ? 0 : null;
    }
    const t = -(normal[0] * this.origin.x + normal[1] * this.origin.y + normal[2] * this.origin.z + constant) / denominator;
    return t >= 0 ? t : null;
  }

  intersectSphere(sphere: Sphere): number | null {
    const ox = sphere.center.x - this.origin.x, oy = sphere.center.y - this.origin.y, oz = sphere.center.z - this.origin.z;
    const tca = ox * this.direction.x + oy * this.direction.y + oz * this.direction.z;
    const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
    const r2 = sphere.radius * sphere.radius;
    if (d2 > r2) return null;
    const thc = Math.sqrt(r2 - d2);
    const t0 = tca - thc;
    const t1 = tca + thc;
    if (t1 < 0) return null;
    return t0 < 0 ? t1 : t0;
  }

  /** 상자 (슬랩 방법). 원점이 안에 있으면 0 */
  intersectBox(box: Box3): number | null {
    let tmin = -Infinity;
    let tmax = Infinity;
    const o = [this.origin.x, this.origin.y, this.origin.z];
    const d = [this.direction.x, this.direction.y, this.direction.z];
    const min = [box.min.x, box.min.y, box.min.z];
    const max = [box.max.x, box.max.y, box.max.z];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < EPSILON) {
        if (o[i] < min[i] || o[i] > max[i]) return null;
        continue;
      }
      const inv = 1 / d[i];
      let t1 = (min[i] - o[i]) * inv;
      let t2 = (max[i] - o[i]) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    if (tmax < 0) return null;
    return tmin >= 0 ? tmin : 0;
  }

  /**
   * 삼각형 a·b·c (Möller–Trumbore). `cullBack`이면 뒷면(반시계가 아닌 쪽에서 본 면)은 건너뛴다.
   * 앞면은 three와 같이 꼭짓점이 반시계로 보이는 쪽이다.
   */
  intersectTriangle(a: Vec3, b: Vec3, c: Vec3, cullBack = false): number | null {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const dx = this.direction.x, dy = this.direction.y, dz = this.direction.z;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (cullBack ? det < EPSILON : Math.abs(det) < EPSILON) return null;
    const inv = 1 / det;
    const tx = this.origin.x - a[0], ty = this.origin.y - a[1], tz = this.origin.z - a[2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) return null;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) return null;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t >= 0 ? t : null;
  }
}

/** 카메라 위치·방향과 투영으로 (투영 × 뷰)의 역행렬 (광선 만들기용) */
export function inverseViewProjection(projection: Matrix4, view: Matrix4): Matrix4 {
  return new Matrix4().multiplyMatrices(projection, view).invert();
}
