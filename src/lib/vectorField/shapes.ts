import type { Vec3 } from '../math/math';
import { createRandom } from '../math/random';
import type { FieldFunction } from './vectorField';

/** 여러 필드를 무게를 주어 더한다 */
export const sumFields = (...parts: readonly (readonly [weight: number, field: FieldFunction])[]): FieldFunction => (p) => {
  const out: [number, number, number] = [0, 0, 0];
  for (const [weight, field] of parts) {
    const v = field(p);
    for (let k = 0; k < 3; k++) out[k] += v[k] * weight;
  }
  return out;
};

export interface TornadoShape {
  /** 깔때기 벽의 반지름: 바닥과 꼭대기 */
  readonly bottomRadius: number;
  readonly topRadius: number;
  /** 벽으로 모으는 세기, 위로 올리는 세기 (도는 세기 1에 대해) */
  readonly pull: number;
  readonly lift: number;
  /** 바닥과 꼭대기의 높이 */
  readonly bottom: number;
  readonly top: number;
}

/** 회오리: +Y 축 둘레를 돌며 오르는 깔때기. 어디에 있든 그 높이의 깔때기 벽으로 모여, 아래는 가늘고 위는 넓은 껍질을 이룬다 */
export const tornado = (shape: TornadoShape): FieldFunction => ([x, y, z]) => {
  const height = Math.min(1, Math.max(0, (y - shape.bottom) / (shape.top - shape.bottom)));
  const wall = shape.bottomRadius + (shape.topRadius - shape.bottomRadius) * height * height;
  const r = Math.hypot(x, z);
  // 벽에서 가장 빠르고 축에서는 0, 멀어지면 준다. 가는 아래쪽이 더 빠르다. 두 값은 r로 나눈 것이라 축에서도 이어진다
  const swirl = ((2 * wall) / (r * r + wall * wall)) * (1 + 1.4 * (1 - height) ** 2);
  const toWall = (shape.pull * Math.tanh(wall - r)) / Math.max(r, wall * 0.25);
  return [-z * swirl + x * toWall, shape.lift * Math.exp(-(((r - wall) / (wall + 1)) ** 2)), x * swirl + z * toWall];
};

/**
 * 도넛 고리: y = 0에 누운 반지름 `radius` 원을 심으로, 가운데로 솟아 바깥으로 돌아 내려온다. `twist`는 고리를 따라 흐르는 세기.
 * 흐름 함수 ψ(r, y)에서 `(-∂ψ/∂y, ∂ψ/∂r) / r`로 얻어 모이거나 흩어지는 곳이 없다 (가운데 축에 파티클이 뭉치지 않는다)
 */
export const vortexRing = (radius: number, core: number, twist = 0): FieldFunction => ([x, y, z]) => {
  const r = Math.hypot(x, z);
  const dr = r - radius;
  const fall = 1 / (dr * dr + y * y + core * core);
  // ψ = s(r) · G: G는 심에서 멀수록 주는 로그, s는 축에서 r²으로 0이 되는 무게. 아래 둘은 s/r²와 s′/r
  const soft = 1 / (r * r + (radius * radius) / 4);
  const g = 0.5 * Math.log(9 * radius * radius * fall);
  const outward = radius * soft * y * fall;
  const up = radius * soft * (0.5 * radius * radius * soft * g - r * dr * fall);
  const along = twist * core * soft * radius * fall;
  return [x * outward - z * along, up, z * outward + x * along];
};

/** 토머스 끌개: 자리의 사인 값으로 정하는 흐름. 파티클이 서로 얽힌 고리들로 모여든다. `scale`은 끌개 단위 하나의 월드 길이 */
export const thomasAttractor = (scale: number, damping = 0.19): FieldFunction => (p) => {
  const [x, y, z] = [p[0] / scale, p[1] / scale, p[2] / scale];
  return [Math.sin(y) - damping * x, Math.sin(z) - damping * y, Math.sin(x) - damping * z];
};

/**
 * 컬 노이즈: 부드러운 노이즈 셋을 벡터 퍼텐셜로 보고 그 회전(curl)을 낸다. 모이거나 흩어지는 곳이 없는(발산 0) 난류라
 * 파티클이 한곳에 뭉치지 않는다. `cell`은 소용돌이 하나의 크기쯤이다
 */
export function curlNoise(seed: number, cell: number): FieldFunction {
  const potentials = [0, 1, 2].map((k) => valueNoise(seed + k));
  const h = 0.02;
  const slope = (n: (x: number, y: number, z: number) => number, [x, y, z]: Vec3, axis: number): number => {
    const d = [0, 0, 0];
    d[axis] = h;
    return (n(x + d[0], y + d[1], z + d[2]) - n(x - d[0], y - d[1], z - d[2])) / (2 * h);
  };
  return (p) => {
    const q: Vec3 = [p[0] / cell, p[1] / cell, p[2] / cell];
    const [a, b, c] = potentials;
    return [slope(c, q, 1) - slope(b, q, 2), slope(a, q, 2) - slope(c, q, 0), slope(b, q, 0) - slope(a, q, 1)];
  };
}

/** 격자 난수를 5차 곡선으로 이은 노이즈 (-1~1, 칸 32개마다 되풀이) */
function valueNoise(seed: number): (x: number, y: number, z: number) => number {
  const N = 32;
  const random = createRandom(seed * 7919 + 1);
  const table = Float32Array.from({ length: N * N * N }, () => random() * 2 - 1);
  const wrap = (i: number) => i & (N - 1);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return (x, y, z) => {
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [tx, ty, tz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
    const at = (i: number, j: number, k: number) => table[wrap(ix + i) + N * (wrap(iy + j) + N * wrap(iz + k))];
    const layer = (k: number) => mix(mix(at(0, 0, k), at(1, 0, k), tx), mix(at(0, 1, k), at(1, 1, k), tx), ty);
    return mix(layer(0), layer(1), tz);
  };
}
