import type { Vec3 } from './math';
import type { Matrix4 } from './matrix4';
import { Vector3 } from './vector';

/**
 * 축 정렬 경계 상자 (docs/plans/webgpuPort.md 단계 2). 비어 있으면 min > max다. 지오메트리 경계, 고르기, 컬링에 쓴다.
 * GPU와 DOM에 의존하지 않는다.
 */
export class Box3 {
  readonly min = new Vector3(Infinity, Infinity, Infinity);
  readonly max = new Vector3(-Infinity, -Infinity, -Infinity);

  static fromPoints(points: readonly Vec3[]): Box3 {
    const box = new Box3();
    for (const p of points) box.expandByPoint(p[0], p[1], p[2]);
    return box;
  }

  set(min: Vec3, max: Vec3): this {
    this.min.set(min[0], min[1], min[2]);
    this.max.set(max[0], max[1], max[2]);
    return this;
  }

  copy(box: Box3): this {
    this.min.copy(box.min);
    this.max.copy(box.max);
    return this;
  }

  clone(): Box3 {
    return new Box3().copy(this);
  }

  makeEmpty(): this {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    return this;
  }

  isEmpty(): boolean {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }

  expandByPoint(x: number, y: number, z: number): this {
    if (x < this.min.x) this.min.x = x;
    if (y < this.min.y) this.min.y = y;
    if (z < this.min.z) this.min.z = z;
    if (x > this.max.x) this.max.x = x;
    if (y > this.max.y) this.max.y = y;
    if (z > this.max.z) this.max.z = z;
    return this;
  }

  /** 수 배열의 점들로 (끼워 넣은 배열이면 `stride`·`offset`을 수 단위로) */
  setFromArray(array: ArrayLike<number>, stride = 3, offset = 0): this {
    this.makeEmpty();
    for (let i = offset; i + 2 < array.length; i += stride) this.expandByPoint(array[i], array[i + 1], array[i + 2]);
    return this;
  }

  union(box: Box3): this {
    this.expandByPoint(box.min.x, box.min.y, box.min.z);
    return this.expandByPoint(box.max.x, box.max.y, box.max.z);
  }

  getCenter(): Vec3 {
    return this.isEmpty() ? [0, 0, 0] : [(this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2];
  }

  getSize(): Vec3 {
    return this.isEmpty() ? [0, 0, 0] : [this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z];
  }

  containsPoint(p: Vec3): boolean {
    return p[0] >= this.min.x && p[0] <= this.max.x && p[1] >= this.min.y && p[1] <= this.max.y && p[2] >= this.min.z && p[2] <= this.max.z;
  }

  intersectsBox(box: Box3): boolean {
    return !(
      box.max.x < this.min.x || box.min.x > this.max.x ||
      box.max.y < this.min.y || box.min.y > this.max.y ||
      box.max.z < this.min.z || box.min.z > this.max.z
    );
  }

  /** 행렬로 옮긴 여덟 모서리를 다시 감싼다 */
  applyMatrix4(m: Matrix4): this {
    if (this.isEmpty()) return this;
    const { min, max } = this;
    const corners: Vec3[] = [];
    for (let i = 0; i < 8; i++) corners.push(m.transformPoint([i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z]));
    this.makeEmpty();
    for (const c of corners) this.expandByPoint(c[0], c[1], c[2]);
    return this;
  }
}

/** 경계 구 */
export class Sphere {
  readonly center = new Vector3();

  constructor(
    center: Vec3 = [0, 0, 0],
    public radius = -1,
  ) {
    this.center.set(center[0], center[1], center[2]);
  }

  isEmpty(): boolean {
    return this.radius < 0;
  }

  copy(s: Sphere): this {
    this.center.copy(s.center);
    this.radius = s.radius;
    return this;
  }

  clone(): Sphere {
    return new Sphere(this.center.toTuple(), this.radius);
  }

  /** 상자 가운데를 중심으로, 가장 먼 점까지 (three `computeBoundingSphere`와 같은 방법) */
  setFromArray(array: ArrayLike<number>, stride = 3, offset = 0, box = new Box3().setFromArray(array, stride, offset)): this {
    if (box.isEmpty()) {
      this.center.set(0, 0, 0);
      this.radius = -1;
      return this;
    }
    const [cx, cy, cz] = box.getCenter();
    this.center.set(cx, cy, cz);
    let maxSq = 0;
    for (let i = offset; i + 2 < array.length; i += stride) {
      const dx = array[i] - cx, dy = array[i + 1] - cy, dz = array[i + 2] - cz;
      maxSq = Math.max(maxSq, dx * dx + dy * dy + dz * dz);
    }
    this.radius = Math.sqrt(maxSq);
    return this;
  }

  containsPoint(p: Vec3): boolean {
    const dx = p[0] - this.center.x, dy = p[1] - this.center.y, dz = p[2] - this.center.z;
    return dx * dx + dy * dy + dz * dz <= this.radius * this.radius;
  }

  intersectsSphere(s: Sphere): boolean {
    const r = this.radius + s.radius;
    return this.center.distanceToSquared(s.center) <= r * r;
  }

  applyMatrix4(m: Matrix4): this {
    const [x, y, z] = m.transformPoint(this.center.toTuple());
    this.center.set(x, y, z);
    this.radius *= m.getMaxScaleOnAxis();
    return this;
  }
}
