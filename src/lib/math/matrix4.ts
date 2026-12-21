import type { Mat4, Quat, Vec3 } from './math';
import type { Euler } from './euler';

/**
 * 투영이 쓰는 깊이 범위. `webgpu`는 클립 z가 0~w(WebGPU), `webgl`은 -w~w(WebGL·three 기본)다.
 * gpu 길은 `webgpu`, 공존 기간의 three 길 계산(`lib/culling` 등)은 `webgl`을 쓴다.
 */
export type DepthRange = 'webgpu' | 'webgl';

/**
 * 고쳐 쓰는 4×4 행렬, 열 우선 (docs/plans/webgpuPort.md 단계 2). 원소는 `Float64Array` 16개라 여러 번 곱해도 정밀도를 잃지 않고,
 * GPU에 올릴 때 `toArray`로 `Float32Array`에 옮긴다. 함수형 도우미(`math.ts`의 `mat4*`, `Mat4` = `Float32Array`)와 같은 열 순서다.
 * 식은 three.js `Matrix4`와 같다 (MIT, 결정 N5). GPU와 DOM에 의존하지 않는다.
 */
export class Matrix4 {
  readonly elements = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  /** 열 우선 배열(`Mat4` 등)에서 */
  static from(array: ArrayLike<number>, offset = 0): Matrix4 {
    return new Matrix4().fromArray(array, offset);
  }

  /**
   * 이동·회전·크기 행렬을 `out[offset…]`에 바로 쓴다 (인스턴스 버퍼처럼 행렬을 많이 쓰는 곳에서 객체를 만들지 않으려고).
   * `scale`이 수 하나면 고른 크기다.
   */
  static writeComposed(out: { [i: number]: number }, offset: number, t: Vec3, q: Quat, scale: Vec3 | number): void {
    const [x, y, z, w] = q;
    const sx = typeof scale === 'number' ? scale : scale[0];
    const sy = typeof scale === 'number' ? scale : scale[1];
    const sz = typeof scale === 'number' ? scale : scale[2];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    out[offset] = (1 - (yy + zz)) * sx;
    out[offset + 1] = (xy + wz) * sx;
    out[offset + 2] = (xz - wy) * sx;
    out[offset + 3] = 0;
    out[offset + 4] = (xy - wz) * sy;
    out[offset + 5] = (1 - (xx + zz)) * sy;
    out[offset + 6] = (yz + wx) * sy;
    out[offset + 7] = 0;
    out[offset + 8] = (xz + wy) * sz;
    out[offset + 9] = (yz - wx) * sz;
    out[offset + 10] = (1 - (xx + yy)) * sz;
    out[offset + 11] = 0;
    out[offset + 12] = t[0];
    out[offset + 13] = t[1];
    out[offset + 14] = t[2];
    out[offset + 15] = 1;
  }

  /** 행 우선으로 적은 16개 (손으로 적을 때 읽기 쉽게, three `set`과 같다) */
  set(...rowMajor: number[]): this {
    const e = this.elements;
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) e[col * 4 + row] = rowMajor[row * 4 + col];
    return this;
  }

  identity(): this {
    this.elements.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    return this;
  }

  copy(m: Matrix4): this {
    this.elements.set(m.elements);
    return this;
  }

  clone(): Matrix4 {
    return new Matrix4().copy(this);
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    for (let i = 0; i < 16; i++) this.elements[i] = array[offset + i];
    return this;
  }

  /** `out[offset…]`에 열 우선으로 쓴다. 빠지면 새 `Float32Array` (= `Mat4`) */
  toArray(): Float32Array;
  toArray<T extends { [i: number]: number }>(out: T, offset?: number): T;
  toArray(out: { [i: number]: number } = new Float32Array(16), offset = 0): { [i: number]: number } {
    for (let i = 0; i < 16; i++) out[offset + i] = this.elements[i];
    return out;
  }

  toMat4(): Mat4 {
    return new Float32Array(this.elements);
  }

  equals(m: Matrix4): boolean {
    for (let i = 0; i < 16; i++) if (this.elements[i] !== m.elements[i]) return false;
    return true;
  }

  /** this = this × m (m을 먼저 적용) */
  multiply(m: Matrix4): this {
    return this.multiplyMatrices(this, m);
  }

  /** this = m × this */
  premultiply(m: Matrix4): this {
    return this.multiplyMatrices(m, this);
  }

  multiplyMatrices(a: Matrix4, b: Matrix4): this {
    const ae = a.elements, be = b.elements;
    const a11 = ae[0], a12 = ae[4], a13 = ae[8], a14 = ae[12];
    const a21 = ae[1], a22 = ae[5], a23 = ae[9], a24 = ae[13];
    const a31 = ae[2], a32 = ae[6], a33 = ae[10], a34 = ae[14];
    const a41 = ae[3], a42 = ae[7], a43 = ae[11], a44 = ae[15];
    const b11 = be[0], b12 = be[4], b13 = be[8], b14 = be[12];
    const b21 = be[1], b22 = be[5], b23 = be[9], b24 = be[13];
    const b31 = be[2], b32 = be[6], b33 = be[10], b34 = be[14];
    const b41 = be[3], b42 = be[7], b43 = be[11], b44 = be[15];
    const e = this.elements;
    e[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
    e[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
    e[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
    e[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
    e[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
    e[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
    e[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
    e[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
    e[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
    e[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
    e[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
    e[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
    e[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
    e[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
    e[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
    e[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
    return this;
  }

  multiplyScalar(s: number): this {
    for (let i = 0; i < 16; i++) this.elements[i] *= s;
    return this;
  }

  determinant(): number {
    const e = this.elements;
    const n11 = e[0], n12 = e[4], n13 = e[8], n14 = e[12];
    const n21 = e[1], n22 = e[5], n23 = e[9], n24 = e[13];
    const n31 = e[2], n32 = e[6], n33 = e[10], n34 = e[14];
    const n41 = e[3], n42 = e[7], n43 = e[11], n44 = e[15];
    const t11 = n23 * n34 - n24 * n33, t12 = n22 * n34 - n24 * n32, t13 = n22 * n33 - n23 * n32;
    const t21 = n21 * n34 - n24 * n31, t22 = n21 * n33 - n23 * n31, t23 = n21 * n32 - n22 * n31;
    return (
      n11 * (n42 * t11 - n43 * t12 + n44 * t13) -
      n12 * (n41 * t11 - n43 * t21 + n44 * t22) +
      n13 * (n41 * t12 - n42 * t21 + n44 * t23) -
      n14 * (n41 * t13 - n42 * t22 + n43 * t23)
    );
  }

  transpose(): this {
    const e = this.elements;
    let t: number;
    t = e[1]; e[1] = e[4]; e[4] = t;
    t = e[2]; e[2] = e[8]; e[8] = t;
    t = e[6]; e[6] = e[9]; e[9] = t;
    t = e[3]; e[3] = e[12]; e[12] = t;
    t = e[7]; e[7] = e[13]; e[13] = t;
    t = e[11]; e[11] = e[14]; e[14] = t;
    return this;
  }

  /** 역행렬. 거꾸로 할 수 없으면(행렬식 0) 모두 0 */
  invert(): this {
    const e = this.elements;
    const n11 = e[0], n21 = e[1], n31 = e[2], n41 = e[3];
    const n12 = e[4], n22 = e[5], n32 = e[6], n42 = e[7];
    const n13 = e[8], n23 = e[9], n33 = e[10], n43 = e[11];
    const n14 = e[12], n24 = e[13], n34 = e[14], n44 = e[15];
    const t1 = n11 * n22 - n21 * n12, t2 = n11 * n32 - n31 * n12, t3 = n11 * n42 - n41 * n12;
    const t4 = n21 * n32 - n31 * n22, t5 = n21 * n42 - n41 * n22, t6 = n31 * n42 - n41 * n32;
    const t7 = n13 * n24 - n23 * n14, t8 = n13 * n34 - n33 * n14, t9 = n13 * n44 - n43 * n14;
    const t10 = n23 * n34 - n33 * n24, t11 = n23 * n44 - n43 * n24, t12 = n33 * n44 - n43 * n34;
    const det = t1 * t12 - t2 * t11 + t3 * t10 + t4 * t9 - t5 * t8 + t6 * t7;
    if (det === 0) {
      e.fill(0);
      return this;
    }
    const inv = 1 / det;
    e[0] = (n22 * t12 - n32 * t11 + n42 * t10) * inv;
    e[1] = (n31 * t11 - n21 * t12 - n41 * t10) * inv;
    e[2] = (n24 * t6 - n34 * t5 + n44 * t4) * inv;
    e[3] = (n33 * t5 - n23 * t6 - n43 * t4) * inv;
    e[4] = (n32 * t9 - n12 * t12 - n42 * t8) * inv;
    e[5] = (n11 * t12 - n31 * t9 + n41 * t8) * inv;
    e[6] = (n34 * t3 - n14 * t6 - n44 * t2) * inv;
    e[7] = (n13 * t6 - n33 * t3 + n43 * t2) * inv;
    e[8] = (n12 * t11 - n22 * t9 + n42 * t7) * inv;
    e[9] = (n21 * t9 - n11 * t11 - n41 * t7) * inv;
    e[10] = (n14 * t5 - n24 * t3 + n44 * t1) * inv;
    e[11] = (n23 * t3 - n13 * t5 - n43 * t1) * inv;
    e[12] = (n22 * t8 - n12 * t10 - n32 * t7) * inv;
    e[13] = (n11 * t10 - n21 * t8 + n31 * t7) * inv;
    e[14] = (n24 * t2 - n14 * t4 - n34 * t1) * inv;
    e[15] = (n13 * t4 - n23 * t2 + n33 * t1) * inv;
    return this;
  }

  makeTranslation(x: number, y: number, z: number): this {
    return this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
  }

  makeScale(x: number, y: number, z: number): this {
    return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
  }

  makeRotationX(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
  }

  makeRotationY(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
  }

  makeRotationZ(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  /** 단위 축 둘레로 `angle` 라디안 */
  makeRotationAxis(axis: { readonly x: number; readonly y: number; readonly z: number }, angle: number): this {
    const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    const x = axis.x, y = axis.y, z = axis.z;
    const tx = t * x, ty = t * y;
    return this.set(
      tx * x + c, tx * y - s * z, tx * z + s * y, 0,
      tx * y + s * z, ty * y + c, ty * z - s * x, 0,
      tx * z - s * y, ty * z + s * x, t * z * z + c, 0,
      0, 0, 0, 1,
    );
  }

  makeRotationFromQuaternion(q: Quat): this {
    return this.compose([0, 0, 0], q, [1, 1, 1]);
  }

  makeRotationFromEuler(euler: Euler): this {
    const e = this.elements;
    const a = Math.cos(euler.x), b = Math.sin(euler.x);
    const c = Math.cos(euler.y), d = Math.sin(euler.y);
    const ce = Math.cos(euler.z), f = Math.sin(euler.z);
    switch (euler.order) {
      case 'XYZ': {
        const ae = a * ce, af = a * f, be = b * ce, bf = b * f;
        e[0] = c * ce; e[4] = -c * f; e[8] = d;
        e[1] = af + be * d; e[5] = ae - bf * d; e[9] = -b * c;
        e[2] = bf - ae * d; e[6] = be + af * d; e[10] = a * c;
        break;
      }
      case 'YXZ': {
        const cc = c * ce, cf = c * f, de = d * ce, df = d * f;
        e[0] = cc + df * b; e[4] = de * b - cf; e[8] = a * d;
        e[1] = a * f; e[5] = a * ce; e[9] = -b;
        e[2] = cf * b - de; e[6] = df + cc * b; e[10] = a * c;
        break;
      }
      case 'ZXY': {
        const cc = c * ce, cf = c * f, de = d * ce, df = d * f;
        e[0] = cc - df * b; e[4] = -a * f; e[8] = de + cf * b;
        e[1] = cf + de * b; e[5] = a * ce; e[9] = df - cc * b;
        e[2] = -a * d; e[6] = b; e[10] = a * c;
        break;
      }
      case 'ZYX': {
        const ae = a * ce, af = a * f, be = b * ce, bf = b * f;
        e[0] = c * ce; e[4] = be * d - af; e[8] = ae * d + bf;
        e[1] = c * f; e[5] = bf * d + ae; e[9] = af * d - be;
        e[2] = -d; e[6] = b * c; e[10] = a * c;
        break;
      }
      case 'YZX': {
        const ac = a * c, ad = a * d, bc = b * c, bd = b * d;
        e[0] = c * ce; e[4] = bd - ac * f; e[8] = bc * f + ad;
        e[1] = f; e[5] = a * ce; e[9] = -b * ce;
        e[2] = -d * ce; e[6] = ad * f + bc; e[10] = ac - bd * f;
        break;
      }
      case 'XZY': {
        const ac = a * c, ad = a * d, bc = b * c, bd = b * d;
        e[0] = c * ce; e[4] = -f; e[8] = d * ce;
        e[1] = ac * f + bd; e[5] = a * ce; e[9] = ad * f - bc;
        e[2] = bc * f - ad; e[6] = b * ce; e[10] = bd * f + ac;
        break;
      }
    }
    e[3] = 0; e[7] = 0; e[11] = 0;
    e[12] = 0; e[13] = 0; e[14] = 0; e[15] = 1;
    return this;
  }

  /** 이동 `t` · 회전 `q` · 크기 `s` (크기를 먼저, 이동을 나중에 적용) */
  compose(t: Vec3, q: Quat, s: Vec3): this {
    Matrix4.writeComposed(this.elements, 0, t, q, s);
    return this;
  }

  /** 이동·회전·크기로 나눈다. 비뚤어진(shear) 행렬은 회전이 어긋난다 */
  decompose(): { position: Vec3; quaternion: Quat; scale: Vec3 } {
    const e = this.elements;
    const position: Vec3 = [e[12], e[13], e[14]];
    let sx = Math.hypot(e[0], e[1], e[2]);
    const sy = Math.hypot(e[4], e[5], e[6]);
    const sz = Math.hypot(e[8], e[9], e[10]);
    if (this.determinant() < 0) sx = -sx;
    if (sx === 0 || sy === 0 || sz === 0) return { position, quaternion: [0, 0, 0, 1], scale: [sx, sy, sz] };
    const r = new Matrix4().copy(this);
    const re = r.elements;
    re[0] /= sx; re[1] /= sx; re[2] /= sx;
    re[4] /= sy; re[5] /= sy; re[6] /= sy;
    re[8] /= sz; re[9] /= sz; re[10] /= sz;
    return { position, quaternion: quatFromRotationMatrix(r), scale: [sx, sy, sz] };
  }

  setPosition(x: number, y: number, z: number): this {
    this.elements[12] = x;
    this.elements[13] = y;
    this.elements[14] = z;
    return this;
  }

  getPosition(): Vec3 {
    return [this.elements[12], this.elements[13], this.elements[14]];
  }

  /** 축 셋 중 가장 큰 크기 (경계 구 반지름에 곱한다) */
  getMaxScaleOnAxis(): number {
    const e = this.elements;
    const x = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    const y = e[4] * e[4] + e[5] * e[5] + e[6] * e[6];
    const z = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    return Math.sqrt(Math.max(x, y, z));
  }

  /**
   * 회전 부분만 `eye`에서 `target`을 보도록 바꾼다 (물체·카메라의 -Z가 target을 향한다, three `lookAt`).
   * 이동은 그대로 둔다. 뷰 행렬이 필요하면 `makeView`.
   */
  lookAt(eye: Vec3, target: Vec3, up: Vec3): this {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    if (zx * zx + zy * zy + zz * zz === 0) zz = 1;
    let len = Math.hypot(zx, zy, zz);
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    if (xx * xx + xy * xy + xz * xz === 0) {
      if (Math.abs(up[2]) === 1) zx += 0.0001;
      else zz += 0.0001;
      len = Math.hypot(zx, zy, zz);
      zx /= len; zy /= len; zz /= len;
      xx = up[1] * zz - up[2] * zy; xy = up[2] * zx - up[0] * zz; xz = up[0] * zy - up[1] * zx;
    }
    len = Math.hypot(xx, xy, xz);
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const e = this.elements;
    e[0] = xx; e[4] = yx; e[8] = zx;
    e[1] = xy; e[5] = yy; e[9] = zy;
    e[2] = xz; e[6] = yz; e[10] = zz;
    return this;
  }

  /** 카메라 뷰 행렬 (`math.ts`의 `mat4LookAt`과 같다) */
  makeView(eye: Vec3, target: Vec3, up: Vec3): this {
    this.identity().lookAt(eye, target, up).setPosition(eye[0], eye[1], eye[2]);
    return this.invert();
  }

  /** 대칭 원근 투영. `fovY`는 세로 시야(라디안) */
  makePerspective(fovY: number, aspect: number, near: number, far: number, depth: DepthRange = 'webgpu'): this {
    const f = 1 / Math.tan(fovY / 2);
    const c = depth === 'webgpu' ? -far / (far - near) : -(far + near) / (far - near);
    const d = depth === 'webgpu' ? (-far * near) / (far - near) : (-2 * far * near) / (far - near);
    return this.set(f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, c, d, 0, 0, -1, 0);
  }

  makeOrthographic(left: number, right: number, top: number, bottom: number, near: number, far: number, depth: DepthRange = 'webgpu'): this {
    const x = 2 / (right - left);
    const y = 2 / (top - bottom);
    const a = -(right + left) / (right - left);
    const b = -(top + bottom) / (top - bottom);
    const c = depth === 'webgpu' ? -1 / (far - near) : -2 / (far - near);
    const d = depth === 'webgpu' ? -near / (far - near) : -(far + near) / (far - near);
    return this.set(x, 0, 0, a, 0, y, 0, b, 0, 0, c, d, 0, 0, 0, 1);
  }

  /** 점을 옮긴다 (w로 나눈다) */
  transformPoint(p: Vec3): Vec3 {
    const e = this.elements;
    const w = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15];
    return [
      (e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]) / w,
      (e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]) / w,
      (e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]) / w,
    ];
  }

  /** 방향을 옮긴다 (이동은 빼고, 정규화하지 않는다) */
  transformDirection(v: Vec3): Vec3 {
    const e = this.elements;
    return [e[0] * v[0] + e[4] * v[1] + e[8] * v[2], e[1] * v[0] + e[5] * v[1] + e[9] * v[2], e[2] * v[0] + e[6] * v[1] + e[10] * v[2]];
  }
}

/** 회전 행렬(크기 없는 좌상단 3×3)에서 사원수 (three `Quaternion.setFromRotationMatrix`) */
export function quatFromRotationMatrix(m: Matrix4): Quat {
  const e = m.elements;
  const m11 = e[0], m12 = e[4], m13 = e[8];
  const m21 = e[1], m22 = e[5], m23 = e[9];
  const m31 = e[2], m32 = e[6], m33 = e[10];
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
  }
  if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
    return [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
  }
  if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
    return [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
  }
  const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
  return [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
}
