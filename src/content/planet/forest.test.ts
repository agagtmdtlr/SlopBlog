import { describe, expect, it } from 'vitest';
import { surfaceDirection } from '../../lib/editable';
import { SphereHeightField, surfaceNormal } from '../../lib/heightField';
import { MAX_TREES, scatterForest, type ForestRules } from './forest';
import { savedTerrain } from './objects/terrain';
import { LAYOUT } from './placement';
import { TUNED } from './tuning';
import { PlanetForest } from './graphics/forest';
import { Matrix4, Vector3 } from 'three';
import type { SceneLights } from '../../lib/shading';

const rules = (change: Partial<ForestRules> = {}): ForestRules => ({ ...TUNED.forest, ...change });
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('저절로 자라는 숲', () => {
  const field = savedTerrain();
  const sea = TUNED.sea.level;

  it('저장 지형에 숲이 자라고, 나무는 모두 규칙의 높이·기울기 안에 선다', () => {
    const r = rules();
    const trees = scatterForest(field, r, sea);
    expect(trees.length).toBeGreaterThan(300);
    expect(trees.length).toBeLessThan(MAX_TREES);
    for (const tree of trees) {
      const above = field.heightAt(tree.direction) - sea;
      expect(above).toBeGreaterThanOrEqual(r.shore);
      expect(above).toBeLessThanOrEqual(r.treeLine);
      expect(dot(surfaceNormal(field, 1, tree.direction), tree.direction)).toBeGreaterThanOrEqual(r.flatness);
      expect(tree.size).toBeGreaterThan(0);
      expect(tree.size).toBeLessThanOrEqual(r.sizeMax);
    }
    // 두 종류가 다 자란다
    expect(new Set(trees.map((t) => t.kind))).toEqual(new Set(['pine', 'roundTree']));
  });

  it('같은 씨앗이면 같은 숲, 다른 씨앗이면 다른 숲이다', () => {
    const a = scatterForest(field, rules(), sea);
    const b = scatterForest(field, rules(), sea);
    expect(b).toEqual(a);
    const c = scatterForest(field, rules({ seed: 2 }), sea);
    expect(c.map((t) => t.direction)).not.toEqual(a.map((t) => t.direction));
  });

  it('바다뿐인 구에는 자라지 않고, 끄거나 빽빽함 0이면 비어 있다', () => {
    // 높이 0인 매끈한 구를 해수면 아래에 둔다
    expect(scatterForest(new SphereHeightField(16, 0.25), rules(), 0.05)).toEqual([]);
    expect(scatterForest(field, rules({ enabled: false }), sea)).toEqual([]);
    expect(scatterForest(field, rules({ density: 0 }), sea)).toEqual([]);
  });

  it('손으로 놓은 소품 둘레는 비운다', () => {
    const keepOut = LAYOUT.objects.map((o) => surfaceDirection(o.spot[0], o.spot[1]));
    const r = rules();
    const trees = scatterForest(field, r, sea, keepOut);
    for (const tree of trees) for (const k of keepOut) expect(dot(k, tree.direction)).toBeLessThanOrEqual(Math.cos(r.clear));
    expect(trees.length).toBeLessThan(scatterForest(field, r, sea).length);
  });

  it('높은 곳일수록 뾰족한 나무가 많다', () => {
    const trees = scatterForest(field, rules(), sea);
    const share = (low: boolean) => {
      const group = trees.filter((t) => field.heightAt(t.direction) - sea < TUNED.forest.pineLine === low);
      return group.filter((t) => t.kind === 'pine').length / Math.max(1, group.length);
    };
    expect(share(false)).toBeGreaterThan(share(true));
  });

  it('그리는 쪽은 종류마다 줄기·잎에 같은 자리를 놓고, 나무 수만큼만 그린다', () => {
    const lights: SceneLights = { sun: { direction: new Vector3(0, 1, 0), color: new Vector3(1, 1, 1) }, ambient: { sky: new Vector3(), ground: new Vector3(), up: new Vector3(0, 1, 0) } };
    const forest = new PlanetForest(field, lights);
    const trees = scatterForest(field, rules(), sea);
    forest.setTrees(trees, TUNED.forest);
    const meshes = forest.object.children as unknown as { count: number; name: string; getMatrixAt(i: number, m: Matrix4): void }[];
    expect(meshes.reduce((n, m) => n + m.count, 0)).toBe(trees.length * 2);
    const pineTrunk = meshes.find((m) => m.name === 'forest-pine-trunk')!;
    const pineCrown = meshes.find((m) => m.name === 'forest-pine-crown')!;
    const a = new Matrix4();
    const b = new Matrix4();
    pineTrunk.getMatrixAt(0, a);
    pineCrown.getMatrixAt(0, b);
    expect(a.elements).toEqual(b.elements);
    const first = trees.find((t) => t.kind === 'pine')!;
    const origin = new Vector3().setFromMatrixPosition(a);
    expect(origin.clone().normalize().dot(new Vector3(...first.direction))).toBeCloseTo(1, 6);
    forest.setTrees([], TUNED.forest);
    expect(meshes.every((m) => m.count === 0)).toBe(true);
    forest.dispose();
  });
});
