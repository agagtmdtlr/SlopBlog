import type { Quat } from './math';
import { Matrix4 } from './matrix4';

/** 회전을 적용하는 축 순서. `XYZ`면 X를 먼저… 가 아니라 행렬 곱 X·Y·Z 순서다 (three와 같다) */
export type EulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

const clamp1 = (x: number) => Math.min(1, Math.max(-1, x));

/**
 * 오일러 각 (라디안, 축 순서). 편집기·배치 파일처럼 사람이 적는 회전에 쓰고, 계산은 사원수(`Quat`)나 행렬로 한다.
 * 식은 three.js `Euler`와 같다 (MIT, 결정 N5). GPU와 DOM에 의존하지 않는다.
 */
export class Euler {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public order: EulerOrder = 'XYZ',
  ) {}

  set(x: number, y: number, z: number, order: EulerOrder = this.order): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.order = order;
    return this;
  }

  copy(e: Euler): this {
    return this.set(e.x, e.y, e.z, e.order);
  }

  clone(): Euler {
    return new Euler(this.x, this.y, this.z, this.order);
  }

  equals(e: Euler): boolean {
    return e.x === this.x && e.y === this.y && e.z === this.z && e.order === this.order;
  }

  /** 회전 행렬(크기 없는 좌상단 3×3)에서 */
  setFromRotationMatrix(m: Matrix4, order: EulerOrder = this.order): this {
    const e = m.elements;
    const m11 = e[0], m12 = e[4], m13 = e[8];
    const m21 = e[1], m22 = e[5], m23 = e[9];
    const m31 = e[2], m32 = e[6], m33 = e[10];
    const near1 = (v: number) => Math.abs(v) < 0.9999999;
    switch (order) {
      case 'XYZ':
        this.y = Math.asin(clamp1(m13));
        if (near1(m13)) {
          this.x = Math.atan2(-m23, m33);
          this.z = Math.atan2(-m12, m11);
        } else {
          this.x = Math.atan2(m32, m22);
          this.z = 0;
        }
        break;
      case 'YXZ':
        this.x = Math.asin(-clamp1(m23));
        if (near1(m23)) {
          this.y = Math.atan2(m13, m33);
          this.z = Math.atan2(m21, m22);
        } else {
          this.y = Math.atan2(-m31, m11);
          this.z = 0;
        }
        break;
      case 'ZXY':
        this.x = Math.asin(clamp1(m32));
        if (near1(m32)) {
          this.y = Math.atan2(-m31, m33);
          this.z = Math.atan2(-m12, m22);
        } else {
          this.y = 0;
          this.z = Math.atan2(m21, m11);
        }
        break;
      case 'ZYX':
        this.y = Math.asin(-clamp1(m31));
        if (near1(m31)) {
          this.x = Math.atan2(m32, m33);
          this.z = Math.atan2(m21, m11);
        } else {
          this.x = 0;
          this.z = Math.atan2(-m12, m22);
        }
        break;
      case 'YZX':
        this.z = Math.asin(clamp1(m21));
        if (near1(m21)) {
          this.x = Math.atan2(-m23, m22);
          this.y = Math.atan2(-m31, m11);
        } else {
          this.x = 0;
          this.y = Math.atan2(m13, m33);
        }
        break;
      case 'XZY':
        this.z = Math.asin(-clamp1(m12));
        if (near1(m12)) {
          this.x = Math.atan2(m32, m22);
          this.y = Math.atan2(m13, m11);
        } else {
          this.x = Math.atan2(-m23, m33);
          this.y = 0;
        }
        break;
    }
    this.order = order;
    return this;
  }

  setFromQuaternion(q: Quat, order: EulerOrder = this.order): this {
    return this.setFromRotationMatrix(new Matrix4().makeRotationFromQuaternion(q), order);
  }

  /** 같은 회전의 사원수 (three `Quaternion.setFromEuler`) */
  toQuaternion(): Quat {
    const c1 = Math.cos(this.x / 2), c2 = Math.cos(this.y / 2), c3 = Math.cos(this.z / 2);
    const s1 = Math.sin(this.x / 2), s2 = Math.sin(this.y / 2), s3 = Math.sin(this.z / 2);
    switch (this.order) {
      case 'XYZ':
        return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
      case 'YXZ':
        return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
      case 'ZXY':
        return [s1 * c2 * c3 - c1 * s2 * s3, c1 * s2 * c3 + s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
      case 'ZYX':
        return [s1 * c2 * c3 - c1 * s2 * s3, c1 * s2 * c3 + s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
      case 'YZX':
        return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 + s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
      case 'XZY':
        return [s1 * c2 * c3 - c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
    }
  }
}

/** 사원수 → 회전 행렬 → 오일러 각 (짧게 부를 때) */
export const eulerFromQuat = (q: Quat, order: EulerOrder = 'XYZ'): Euler => new Euler().setFromQuaternion(q, order);

