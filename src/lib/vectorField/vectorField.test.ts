import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math/math';
import { curlNoise, thomasAttractor, tornado, VectorField, vortexRing, type FieldFunction } from '.';

const box = (n: number) => new VectorField({ size: [n, n + 1, n + 2], min: [-2, -1, 0], max: [2, 3, 5] });

/** 가운데 차분으로 잰 발산 */
function divergence(f: FieldFunction, p: Vec3, h = 0.05): number {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const d: [number, number, number] = [0, 0, 0];
    d[k] = h;
    sum += (f([p[0] + d[0], p[1] + d[1], p[2] + d[2]])[k] - f([p[0] - d[0], p[1] - d[1], p[2] - d[2]])[k]) / (2 * h);
  }
  return sum;
}

describe('벡터 필드', () => {
  it('격자점의 자리와 값이 맞고, 점 위에서 읽으면 그 값이다', () => {
    const field = box(4);
    field.set(1, 2, 3, [1, 2, 3]);
    expect(field.get(1, 2, 3)).toEqual([1, 2, 3]);
    expect(field.position(0, 0, 0)).toEqual([-2, -1, 0]);
    expect(field.position(3, 4, 5)).toEqual([2, 3, 5]);
    field.sample(field.position(1, 2, 3)).forEach((v, k) => expect(v).toBeCloseTo(k + 1, 5));
  });

  it('일차식 필드는 보간해도 정확하고, 상자 밖은 가장자리 값이다', () => {
    const f: FieldFunction = ([x, y, z]) => [x + 2 * y, z - x, 3 * y + z];
    const field = box(5).fill(f);
    for (const p of [[0.3, 1.1, 2.7], [-1.9, 2.95, 4.99], [2, 3, 5]] as Vec3[]) field.sample(p).forEach((v, k) => expect(v).toBeCloseTo(f(p)[k], 4));
    field.sample([99, 1, 2]).forEach((v, k) => expect(v).toBeCloseTo(f([2, 1, 2])[k], 4));
  });

  it('고르면 길이의 제곱평균제곱근이 1이고, 한도보다 긴 벡터가 없다', () => {
    const rms = (f: VectorField) => Math.sqrt(f.data.reduce((s, v) => s + v * v, 0) / f.count);
    expect(rms(box(6).fill(([x, y, z]) => [x * 7, y, z]).normalize())).toBeCloseTo(1, 4);
    const spike = box(6);
    spike.set(2, 2, 2, [50, 0, 0]);
    expect(spike.normalize(2).get(2, 2, 2)[0]).toBeCloseTo(2, 5);
  });

  it('두 필드를 섞고 판을 올린다. 격자가 다르면 막는다', () => {
    const a = box(3).fill(() => [1, 0, 0]);
    const b = box(3).fill(() => [0, 1, 0]);
    const out = box(3);
    const before = out.version;
    expect(out.mix(a, b, 0.25).get(1, 1, 1)).toEqual([0.75, 0.25, 0]);
    expect(out.version).toBeGreaterThan(before);
    expect(() => out.mix(a, box(4), 0.5)).toThrow(/격자 크기/);
  });

  it('틀린 격자와 상자를 막는다', () => {
    expect(() => new VectorField({ size: [1, 4, 4], min: [0, 0, 0], max: [1, 1, 1] })).toThrow(/2개 이상/);
    expect(() => new VectorField({ size: [4, 4, 4], min: [0, 0, 0], max: [1, 0, 1] })).toThrow(/max/);
  });
});

describe('필드 모양', () => {
  const POINTS: Vec3[] = [[0.7, 1.3, -2.1], [3.2, -0.4, 1.9], [-4.4, 2.2, 0.3]];

  it('컬 노이즈는 발산이 거의 없고 씨앗이 같으면 같다', () => {
    const f = curlNoise(3, 4);
    for (const p of POINTS) {
      expect(Math.abs(divergence(f, p))).toBeLessThan(0.02);
      expect(curlNoise(3, 4)(p)).toEqual(f(p));
      expect(curlNoise(4, 4)(p)).not.toEqual(f(p));
    }
  });

  it('회오리는 축 둘레를 돌며 오르고, 어느 높이에서나 깔때기 벽으로 모인다', () => {
    const f = tornado({ bottomRadius: 1, topRadius: 6, pull: 0.4, lift: 1, bottom: -10, top: 10 });
    expect(f([3, 0, 0])[2]).toBeGreaterThan(0);
    expect(f([-3, 0, 0])[2]).toBeLessThan(0);
    expect(f([3, -9, 0])[0]).toBeLessThan(0);
    expect(f([3, 9, 0])[0]).toBeGreaterThan(0);
    expect(f([3, 0, 0])[1]).toBeGreaterThan(0);
  });

  it('고리는 가운데로 솟고 바깥으로 내려오며, 축에서도 이어진다', () => {
    const f = vortexRing(5, 1.5, 0.5);
    expect(f([0, 0, 0])[1]).toBeGreaterThan(0);
    expect(f([9, 0, 0])[1]).toBeLessThan(0);
    for (const p of POINTS) expect(Math.abs(divergence(f, p, 0.01))).toBeLessThan(1e-3);
    const [a, b] = [f([1e-4, 1, 0]), f([-1e-4, 1, 0])];
    a.forEach((v, k) => expect(v).toBeCloseTo(b[k], 3));
  });

  it('토머스 끌개는 세 축을 돌려도 같다', () => {
    const f = thomasAttractor(2.5);
    const [x, y, z] = f([1, 2, 3]);
    expect(f([2, 3, 1])).toEqual([y, z, x]);
  });
});
