import { describe, expect, it } from 'vitest';
import { SphereHeightField, type Vec3 } from '../../lib/heightField';
import { BOAT_DRAFT, BoatFleet, type BoatRules } from './boats';
import { boatMatrix, boatShapes, rippleMatrix } from './graphics/gpu/boatSets';
import { savedTerrain } from './objects/terrain';
import { sunAround } from './sun';
import { TUNED } from './tuning';

const sea = TUNED.sea.level;
const rules = (change: Partial<BoatRules> = {}): BoatRules => ({ ...TUNED.boats, ...change });
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(a, b)));

describe('바다를 떠도는 배', () => {
  const field = savedTerrain();

  it('10분 동안 뭍에 오르지 않고, 배마다 갇히지 않고 돌아다닌다', () => {
    const fleet = new BoatFleet(field);
    fleet.launch(rules(), sea);
    expect(fleet.boats).toHaveLength(TUNED.boats.count);
    const start = fleet.boats.map((b) => b.direction);
    const farthest = start.map(() => 0);
    const traveled = start.map(() => 0);
    for (let i = 0; i < 6000; i++) {
      const before = fleet.boats.map((b) => b.direction);
      fleet.step(0.1, rules(), sea);
      fleet.boats.forEach((b, n) => {
        if (field.heightAt(b.direction) > sea - BOAT_DRAFT) throw new Error(`${n}번 배가 얕은 물에 들었다`);
        const moved = angle(before[n], b.direction);
        // 순간 이동하지 않는다
        if (moved > TUNED.boats.speed * 0.1 + 1e-5) throw new Error(`${n}번 배가 건너뛰었다`);
        traveled[n] += moved;
        farthest[n] = Math.max(farthest[n], angle(start[n], b.direction));
      });
    }
    for (const b of fleet.boats) {
      expect(dot(b.front, b.direction)).toBeCloseTo(0, 6);
      expect(Math.hypot(...b.front)).toBeCloseTo(1, 6);
    }
    expect(Math.min(...traveled)).toBeGreaterThan(TUNED.boats.speed * 600 * 0.3);
    expect(Math.min(...farthest)).toBeGreaterThan(0.15);
  });

  it('같은 씨앗이면 같은 길을 가고, 다른 씨앗이면 다른 자리에서 떠난다', () => {
    const run = (seed: number) => {
      const fleet = new BoatFleet(field);
      fleet.launch(rules({ seed }), sea);
      for (let i = 0; i < 50; i++) fleet.step(0.1, rules({ seed }), sea);
      return fleet.boats.map((b) => b.direction);
    };
    expect(run(1)).toEqual(run(1));
    expect(run(2)).not.toEqual(run(1));
  });

  it('바다가 없거나 끄면 뜨지 않고, 땅이 솟으면 물로 옮기거나 치운다', () => {
    const own = savedTerrain();
    const fleet = new BoatFleet(own);
    fleet.launch(rules({ enabled: false }), sea);
    expect(fleet.boats).toHaveLength(0);
    fleet.launch(rules(), sea);
    expect(fleet.boats.length).toBeGreaterThan(0);
    own.heights.fill(0.1);
    fleet.step(0.1, rules(), sea);
    expect(fleet.boats).toHaveLength(0);
    const dry = new BoatFleet(new SphereHeightField(16, 0.25));
    dry.launch(rules(), sea);
    expect(dry.boats).toHaveLength(0);
  });

  it('배는 뱃머리를 앞으로, 돛대를 바깥으로 두고 물 위에 뜬다', () => {
    const { hull } = boatShapes();
    const p = hull.attribute('position');
    let bow = 0;
    for (let i = 0; i < p.count; i++) if (p.get(i, 2) < p.get(bow, 2)) bow = i;
    expect(Math.abs(p.get(bow, 0))).toBeLessThan(0.1);
    const m = boatMatrix({ direction: [0, 1, 0], front: [1, 0, 0], sail: 0, phase: 0, pace: 1, turn: 0, look: 0, ripples: [] }, 0.98, 0.01, 0);
    expect(m[13]).toBeCloseTo(0.98, 8);
    expect(m[5]).toBeCloseTo(0.01, 8);
    expect(m[8]).toBeCloseTo(-0.01, 8);
    // 뒤집히지 않은 (오른손) 축이다
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    expect(det).toBeCloseTo(1e-6, 10);
  });

  it('지나간 자리에 물결이 남았다가 사라지고, 갈수록 퍼진다', () => {
    const fleet = new BoatFleet(field);
    fleet.launch(rules(), sea);
    for (let i = 0; i < 300; i++) fleet.step(0.1, rules(), sea);
    const ripples = fleet.boats.flatMap((b) => b.ripples);
    expect(ripples.length).toBeGreaterThan(fleet.boats.length);
    expect(Math.max(...ripples.map((r) => r.age))).toBeLessThan(TUNED.boats.wake);
    for (let i = 0; i < 5; i++) fleet.step(0.1, rules({ wake: 0 }), sea);
    expect(fleet.boats.every((b) => b.ripples.length === 0)).toBe(true);
    // 갈수록 옆으로 퍼진다
    const width = (t: number) => Math.hypot(...rippleMatrix({ direction: [0, 1, 0], front: [0, 0, -1], seed: 0, age: 0 }, t, 1, 0.01).slice(0, 3));
    expect(width(0.9)).toBeGreaterThan(width(0.1));
  });

  it('해는 높이를 지키며 행성 축 둘레를 돈다', () => {
    const sun = sunAround([0.6, 0, 0.8], Math.PI / 2);
    expect(sun[0]).toBeCloseTo(-0.8, 8);
    expect(sun[2]).toBeCloseTo(0.6, 8);
    expect(sunAround([0.6, 0, 0.8], 0)).toEqual([0.6, 0, 0.8]);
  });
});
