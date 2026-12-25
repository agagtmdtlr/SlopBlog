import { describe, expect, it } from 'vitest';
import { CrumpleCloth } from './objects/cloth';
import { Hand } from './objects/hand';
import { HOLO_TUNING } from './tuning';

const DT = 1 / 120;
/** 같은 값을 내는 난수 (테스트가 늘 같게 돈다) */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
/** 바닥에서 뚜렷이 솟은 점 수 */
const raised = (cloth: CrumpleCloth) => {
  let n = 0;
  for (let p = 1; p < cloth.pos.length; p += 3) if (cloth.pos[p] > cloth.thickness + 0.02) n++;
  return n;
};
/** (x, z) 둘레 `radius` 안에서 솟은 점 수 */
const raisedNear = (cloth: CrumpleCloth, x: number, z: number, radius: number) => {
  let n = 0;
  for (let p = 0; p < cloth.points; p++) {
    const a = p * 3;
    if (cloth.pos[a + 1] > cloth.thickness + 0.02 && Math.hypot(cloth.pos[a] - x, cloth.pos[a + 2] - z) < radius) n++;
  }
  return n;
};
const run = (cloth: CrumpleCloth, hand: Hand, seconds: number, press: Parameters<Hand['step']>[2] | ((t: number) => Parameters<Hand['step']>[2]), random = seeded()) => {
  const steps = Math.round(seconds / DT);
  for (let s = 0; s < steps; s++) hand.step(cloth, DT, typeof press === 'function' ? press(s * DT) : press, random);
};

describe('천', () => {
  it('내려놓으면 바닥 위에 놓이고 찢어지지 않는다', () => {
    const cloth = new CrumpleCloth();
    run(cloth, new Hand(), 1, null);
    for (let p = 1; p < cloth.pos.length; p += 3) expect(cloth.pos[p]).toBeGreaterThanOrEqual(cloth.thickness - 1e-6);
    expect(cloth.maxStretch()).toBeLessThan(1.1);
    expect(cloth.pos.every(Number.isFinite)).toBe(true);
  });

  it('끌며 구기면 주름이 솟고, 손을 떼도 구김이 남는다', () => {
    const cloth = new CrumpleCloth();
    const hand = new Hand();
    run(cloth, hand, 0.5, null);
    const before = raisedNear(cloth, 0, 0, 0.5);
    run(cloth, hand, 2, (t) => ({ mode: 'crumple', x: -0.3 + t * 0.3, z: 0 }));
    expect(cloth.highest()).toBeGreaterThan(0.08);
    run(cloth, hand, 2, null);
    expect(raisedNear(cloth, 0, 0, 0.5)).toBeGreaterThan(before + 10);
    expect(cloth.maxStretch()).toBeLessThan(1.1);
    expect(cloth.pos.every(Number.isFinite)).toBe(true);
  });

  it('모두 펴기는 구긴 천을 다시 평평하게 한다', () => {
    const cloth = new CrumpleCloth();
    const hand = new Hand();
    run(cloth, hand, 1.2, (t) => ({ mode: 'crumple', x: t * 0.2, z: 0.1 }));
    run(cloth, hand, 1, null);
    hand.flattenAll();
    run(cloth, hand, 3, null);
    expect(hand.flattening).toBe(false);
    expect(raised(cloth)).toBe(0);
  });

  it('펴기 붓은 붓이 지나간 자리만 편다', () => {
    const cloth = new CrumpleCloth();
    const hand = new Hand();
    run(cloth, hand, 1.5, { mode: 'crumple', x: 0, z: 0 });
    run(cloth, hand, 1.5, { mode: 'crumple', x: 1, z: 1 });
    run(cloth, hand, 1, null);
    const crumpled = raisedNear(cloth, 0, 0, 0.25);
    expect(crumpled).toBeGreaterThan(5);
    run(cloth, hand, 2, { mode: 'spread', x: 0, z: 0 });
    run(cloth, hand, 0.5, null);
    expect(raisedNear(cloth, 0, 0, 0.25)).toBeLessThan(crumpled / 4);
    expect(raisedNear(cloth, 1, 1, 0.4)).toBeGreaterThan(5);
    // 천을 6.5초 흉내 내 혼자서도 3초쯤, CI에서는 3~5초 걸린다. 기본 5초를 넘길 때가 있어 넉넉히 둔다 (2026-12-25).
  }, 20_000);

  it('광선이 천 위 가리킨 자리에 닿는다', () => {
    const cloth = new CrumpleCloth();
    run(cloth, new Hand(), 1, null);
    const hit = cloth.raycast([0.3, 2, 0.4], [0, -1, 0]);
    expect(hit).not.toBeNull();
    expect(hit!.point[0]).toBeCloseTo(0.3, 5);
    expect(hit!.point[1]).toBeCloseTo(cloth.thickness, 2);
    expect(cloth.raycast([0, 2, 0], [0, 1, 0])).toBeNull();
  });
});

describe('튜닝과 재질', () => {
  it('값 파일이 페이지와 맞는다', () => {
    expect(HOLO_TUNING.problems).toEqual([]);
  });

  it('천·바닥 재질 타입이 읽는 값이 튜닝에 있다', async () => {
    const { HOLO_TYPES } = await import('./graphics/gpu/holoTypes');
    expect(HOLO_TYPES.map((t) => t.name)).toEqual(['holo.cloth', 'holo.floor']);
    for (const type of HOLO_TYPES) {
      const names = type.params.map((p) => p.name);
      expect(new Set(names).size).toBe(names.length);
      for (const name of names) expect(type.shader).toContain(`material.${name}`);
    }
  });

  it('조립한 셰이더가 GPU 없는 WGSL 검사를 통과한다 (색·깊이 보기)', async () => {
    const { HOLO_TYPES } = await import('./graphics/gpu/holoTypes');
    const { assembleShader, MaterialRegistry, ShaderLibrary } = await import('../../lib/render');
    const { SHARED_CHUNKS } = await import('../../lib/shading/wgsl/install');
    const { lintWgsl } = await import('../../lib/render/testing/wgslLint');
    const library = new ShaderLibrary();
    for (const chunk of SHARED_CHUNKS) library.register(chunk, true);
    const registry = new MaterialRegistry();
    const stream = {
      stride: 32,
      attributes: [
        { semantic: 'position', format: 'float32x3', offset: 0 },
        { semantic: 'normal', format: 'float32x3', offset: 12 },
        { semantic: 'uv', format: 'float32x2', offset: 24 },
      ],
    } as const;
    for (const type of HOLO_TYPES) {
      const entry = registry.register(type);
      for (const flavor of ['color', 'depth'] as const) {
        const code = assembleShader({ entry, streams: [stream], defines: [], library, flavor });
        expect(lintWgsl(code), `${type.name} ${flavor}`).toEqual([]);
      }
    }
  });
});
