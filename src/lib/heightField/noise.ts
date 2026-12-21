import { createRandom } from '../math/random';

/**
 * 씨앗으로 정하는 3D 그래디언트 노이즈 (docs/lib/heightField.md "무작위 지형"). 무작위 지형과 울퉁불퉁 붓이 쓴다.
 * 결과는 대략 -1~1이고, 같은 씨앗·자리면 늘 같다. GPU·DOM에 의존하지 않는다.
 */

/** 정육면체 모서리 쪽 그래디언트 열둘 */
const GRADIENTS = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
] as const;

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Noise3 = (x: number, y: number, z: number) => number;

/** 씨앗의 노이즈 함수 */
export function gradientNoise(seed: number): Noise3 {
  const random = createRandom(seed);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255];
  const corner = (ix: number, iy: number, iz: number, fx: number, fy: number, fz: number) => {
    const g = GRADIENTS[perm[(ix + perm[(iy + perm[iz & 255]) & 255]) & 255] % 12];
    return g[0] * fx + g[1] * fy + g[2] * fz;
  };
  return (x, y, z) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const u = fade(fx);
    const v = fade(fy);
    const w = fade(fz);
    const x00 = lerp(corner(ix, iy, iz, fx, fy, fz), corner(ix + 1, iy, iz, fx - 1, fy, fz), u);
    const x10 = lerp(corner(ix, iy + 1, iz, fx, fy - 1, fz), corner(ix + 1, iy + 1, iz, fx - 1, fy - 1, fz), u);
    const x01 = lerp(corner(ix, iy, iz + 1, fx, fy, fz - 1), corner(ix + 1, iy, iz + 1, fx - 1, fy, fz - 1), u);
    const x11 = lerp(corner(ix, iy + 1, iz + 1, fx, fy - 1, fz - 1), corner(ix + 1, iy + 1, iz + 1, fx - 1, fy - 1, fz - 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  };
}

/** 여러 겹 노이즈 (fbm): 겹마다 주파수 2배, 세기 `gain`배. 결과를 겹 세기 합으로 나눠 대략 -1~1 */
export function fbm(noise: Noise3, x: number, y: number, z: number, octaves: number, gain = 0.5): number {
  let sum = 0;
  let amplitude = 1;
  let total = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * f, y * f, z * f) * amplitude;
    total += amplitude;
    amplitude *= gain;
    f *= 2;
  }
  return sum / total;
}

/** 능선 노이즈: 0 근처를 뾰족한 등성이로 접는다 (0~1, 등성이가 1) */
export function ridged(noise: Noise3, x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let total = 0;
  let f = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise(x * f, y * f, z * f));
    n *= n * weight;
    weight = Math.min(1, Math.max(0, n * 2));
    sum += n * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    f *= 2;
  }
  return sum / total;
}
