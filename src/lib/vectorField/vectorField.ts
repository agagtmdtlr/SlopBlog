import type { Vec3 } from '../math/math';

/** 자리 하나의 벡터를 내는 함수 (연속 필드). `VectorField.fill`이 격자에 굽는다 */
export type FieldFunction = (p: Vec3) => Vec3;

export interface VectorFieldDesc {
  /** 축마다 격자점 수 (2 이상). 점은 상자의 양 끝을 포함해 고르게 놓인다 */
  readonly size: readonly [number, number, number];
  /** 필드가 덮는 상자 (월드 좌표) */
  readonly min: Vec3;
  readonly max: Vec3;
}

/** 격자점 하나의 수 개수. GPU 저장 버퍼의 `array<vec4f>`와 같게 xyz 뒤에 한 칸을 비운다 */
export const FIELD_STRIDE = 4;

/**
 * 3D 벡터 필드 (docs/lib/vectorField.md): 상자 안 고른 격자점마다 벡터 하나를 담고, 사이는 여덟 점을 섞어(삼선형 보간) 읽는다.
 * 점의 차례는 x가 가장 빠르고 z가 가장 느리다 (`x + nx · (y + ny · z)`). `data`를 그대로 GPU 저장 버퍼에 올리며,
 * 셰이더 조각 `SAMPLE_FIELD_WGSL`이 `sample`과 같은 식으로 읽는다. 값을 고치면 `version`이 올라 GPU 쪽이 다시 올린다.
 * GPU와 DOM에 의존하지 않는다.
 */
export class VectorField {
  readonly size: readonly [number, number, number];
  readonly min: Vec3;
  readonly max: Vec3;
  readonly data: Float32Array<ArrayBuffer>;
  version = 0;

  constructor(desc: VectorFieldDesc) {
    for (let k = 0; k < 3; k++) {
      if (!Number.isInteger(desc.size[k]) || desc.size[k] < 2) throw new Error(`벡터 필드의 격자점은 축마다 2개 이상의 정수입니다: ${desc.size.join(' × ')}`);
      if (!(desc.max[k] > desc.min[k])) throw new Error('벡터 필드 상자의 max는 min보다 커야 합니다');
    }
    this.size = [...desc.size];
    this.min = [...desc.min];
    this.max = [...desc.max];
    this.data = new Float32Array(this.count * FIELD_STRIDE);
  }

  /** 격자점 수 */
  get count(): number {
    return this.size[0] * this.size[1] * this.size[2];
  }

  /** 격자점 (x, y, z)의 `data` 자리 */
  offset(x: number, y: number, z: number): number {
    return (x + this.size[0] * (y + this.size[1] * z)) * FIELD_STRIDE;
  }

  /** 격자점의 월드 좌표 */
  position(x: number, y: number, z: number): Vec3 {
    const at = (i: number, k: number) => this.min[k] + ((this.max[k] - this.min[k]) * i) / (this.size[k] - 1);
    return [at(x, 0), at(y, 1), at(z, 2)];
  }

  get(x: number, y: number, z: number): Vec3 {
    const o = this.offset(x, y, z);
    return [this.data[o], this.data[o + 1], this.data[o + 2]];
  }

  set(x: number, y: number, z: number, v: Vec3): void {
    this.data.set(v, this.offset(x, y, z));
    this.version++;
  }

  /** 모든 격자점을 함수 값으로 채운다 */
  fill(f: FieldFunction): this {
    const [nx, ny, nz] = this.size;
    for (let z = 0, o = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++, o += FIELD_STRIDE) this.data.set(f(this.position(x, y, z)), o);
    this.version++;
    return this;
  }

  /** `p`의 벡터 (삼선형 보간). 상자 밖은 가장 가까운 가장자리 값이다 */
  sample(p: Vec3): Vec3 {
    const cell = [0, 0, 0];
    const t = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const last = this.size[k] - 1;
      const g = Math.min(last, Math.max(0, ((p[k] - this.min[k]) / (this.max[k] - this.min[k])) * last));
      cell[k] = Math.min(last - 1, Math.floor(g));
      t[k] = g - cell[k];
    }
    const out: [number, number, number] = [0, 0, 0];
    for (let corner = 0; corner < 8; corner++) {
      const x = corner & 1;
      const y = (corner >> 1) & 1;
      const z = corner >> 2;
      const w = (x ? t[0] : 1 - t[0]) * (y ? t[1] : 1 - t[1]) * (z ? t[2] : 1 - t[2]);
      const o = this.offset(cell[0] + x, cell[1] + y, cell[2] + z);
      for (let k = 0; k < 3; k++) out[k] += this.data[o + k] * w;
    }
    return out;
  }

  /** 두 필드를 섞어 담는다 (`t` 0이면 a, 1이면 b). 격자 크기가 같아야 한다 */
  mix(a: VectorField, b: VectorField, t: number): this {
    if (a.data.length !== this.data.length || b.data.length !== this.data.length) throw new Error('격자 크기가 다른 벡터 필드는 섞을 수 없습니다');
    for (let i = 0; i < this.data.length; i++) this.data[i] = a.data[i] + (b.data[i] - a.data[i]) * t;
    this.version++;
    return this;
  }

  /**
   * 벡터 길이의 제곱평균제곱근이 1이 되게 고르고, `limit`보다 긴 것은 줄인다.
   * 모양이 다른 필드도 같은 빠르기 값으로 비슷하게 흐르게 한다. 모두 0이면 그대로 둔다
   */
  normalize(limit = Infinity): this {
    let sum = 0;
    for (let o = 0; o < this.data.length; o += FIELD_STRIDE) sum += this.data[o] ** 2 + this.data[o + 1] ** 2 + this.data[o + 2] ** 2;
    if (sum === 0) return this;
    const unit = 1 / Math.sqrt(sum / this.count);
    for (let o = 0; o < this.data.length; o += FIELD_STRIDE) {
      const length = Math.hypot(this.data[o], this.data[o + 1], this.data[o + 2]) * unit;
      const s = length > limit ? (unit * limit) / length : unit;
      for (let k = 0; k < 3; k++) this.data[o + k] *= s;
    }
    this.version++;
    return this;
  }
}

/**
 * `VectorField.sample`과 같은 식의 WGSL. 부르는 셰이더가 `fieldData`(`array<vec4f>` 저장 버퍼)를 선언하고
 * 상자와 격자점 수를 넘긴다.
 */
export const SAMPLE_FIELD_WGSL = /* wgsl */ `fn sampleField(p: vec3f, lo: vec3f, hi: vec3f, size: vec3f) -> vec3f {
  let last = size - 1.0;
  let g = clamp((p - lo) / (hi - lo) * last, vec3f(0.0), last);
  let cell = min(floor(g), last - 1.0);
  let t = g - cell;
  let c = vec3u(cell);
  let row = u32(size.x);
  let slice = row * u32(size.y);
  let o = c.x + row * c.y + slice * c.z;
  let near = mix(mix(fieldData[o].xyz, fieldData[o + 1u].xyz, t.x), mix(fieldData[o + row].xyz, fieldData[o + row + 1u].xyz, t.x), t.y);
  let q = o + slice;
  let away = mix(mix(fieldData[q].xyz, fieldData[q + 1u].xyz, t.x), mix(fieldData[q + row].xyz, fieldData[q + row + 1u].xyz, t.x), t.y);
  return mix(near, away, t.z);
}`;
