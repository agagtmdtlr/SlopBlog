import { describe, expect, it } from 'vitest';
import { Material, Mesh, type Node } from '../scene';
import { createHandheldScene } from './model';
import REFERENCE from './handheld.reference.json';

/** 꼭짓점 배열 지문: 축마다 최소·최대·합, 자리마다 무게를 달리 준 합, 색인 해시 */
function fingerprint(positions: ArrayLike<number>, index: ArrayLike<number> | null) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const sum = [0, 0, 0];
  let weighted = 0;
  for (let i = 0; i < positions.length; i++) {
    const v = positions[i];
    const c = i % 3;
    min[c] = Math.min(min[c], v);
    max[c] = Math.max(max[c], v);
    sum[c] += v;
    weighted += v * ((i % 13) + 1) * (i % 2 ? 1 : -1);
  }
  let hash = 0x811c9dc5;
  if (index) for (let i = 0; i < index.length; i++) hash = Math.imul(hash ^ index[i], 0x01000193) >>> 0;
  const round = (v: number) => Number(v.toFixed(7)) + 0;
  return { count: positions.length, min: min.map(round), max: max.map(round), sum: sum.map(round), weighted: round(weighted), index: index ? `${index.length}:${hash.toString(16)}` : null };
}

describe('게임기 모델 (three 없는 판)', () => {
  it('three 길이 짓던 것과 같은 메시 차례·꼭짓점·월드 자리·재질 색을 짓는다 (three 길 지문은 handheld.reference.json)', () => {
    const ours = createHandheldScene(
      {
        plastic: (o) => new Material('pbr', { color: o.color }),
        picture: (which) => new Material('unlit', { which: which === 'lcd' ? 0 : 1 }),
      },
      { titleAspect: 4, depth: 12 },
    );
    const mine: Mesh[] = [];
    ours.root.updateWorld(true);
    ours.root.traverse((n: Node) => n instanceof Mesh && mine.push(n));
    const theirs = REFERENCE.meshes;
    expect(mine.length).toBe(theirs.length);
    mine.forEach((m, i) => {
      const label = `${i} ${m.name}`;
      const a = fingerprint(m.geometry.attribute('position').array, m.geometry.index);
      const b = theirs[i];
      expect(a.count, label).toBe(b.count);
      // 꼭짓점마다 1e-4 자리까지 같던 것 (three 길과 float32 끝자리 차이)
      for (let k = 0; k < 3; k++) {
        expect(a.min[k], `${label} min`).toBeCloseTo(b.min[k], 4);
        expect(a.max[k], `${label} max`).toBeCloseTo(b.max[k], 4);
        expect(Math.abs(a.sum[k] - b.sum[k]), `${label} sum`).toBeLessThan(5e-5 * (a.count / 3) + 1e-6);
      }
      expect(Math.abs(a.weighted - b.weighted), `${label} weighted`).toBeLessThan(5e-5 * 13 * a.count + 1e-6);
      expect(a.index, `${label} index`).toBe(b.index);
      for (let k = 0; k < 16; k++) expect(m.world[k], `${label} world ${k}`).toBeCloseTo(b.world[k], 6);
      expect(m.material.get('color') ?? -1, `${label} color`).toBe(b.color);
      expect(m.castShadow, `${label} shadow`).toBe(b.castShadow);
      expect(m.renderOrder).toBe(b.renderOrder);
    });
  });

  it('누른 버튼은 내려가고 십자 버튼은 기운다. 고른 메시로 버튼을 찾는다', () => {
    const ours = createHandheldScene({ plastic: () => new Material('pbr'), picture: () => new Material('unlit') }, { titleAspect: 4 });
    const [display] = ours.pickables;
    expect(ours.controlAt(display, [0, 0, 0])).toBe('screen');
    ours.hold('a', true);
    for (let i = 0; i < 30; i++) ours.update(1 / 60);
    expect(ours.update(1 / 60)).toBe(false);
    ours.hold('right', true);
    expect(ours.update(1 / 60)).toBe(true);
  });
});
