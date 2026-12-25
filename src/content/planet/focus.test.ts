import { describe, expect, it } from 'vitest';
import { normalize, scale, type Vec3 } from '../../lib/math/math';
import { PlanetFocus, type FocusRules } from './focus';
import { savedTerrain } from './objects/terrain';
import { TUNED } from './tuning';

const FOV = (30 * Math.PI) / 180;
const SEA = TUNED.sea.level;
const RULES: FocusRules = { focusFront: 0.1, focusDepth: 0.2, focusKeep: 0.05, focusEase: 0.25 };
const field = savedTerrain();

/** 해수면 위로 높이 솟은 쪽과 바다 쪽 */
function directions(): { land: Vec3; sea: Vec3 } {
  let land: Vec3 = [0, 1, 0];
  let sea: Vec3 = [0, 1, 0];
  for (let i = 0; i < 2000; i++) {
    const y = 1 - (2 * (i + 0.5)) / 2000;
    const r = Math.sqrt(1 - y * y);
    const d: Vec3 = [Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r];
    if (field.heightAt(d) > field.heightAt(land)) land = d;
    if (field.heightAt(d) < field.heightAt(sea)) sea = d;
  }
  return { land, sea };
}
const { land, sea } = directions();
const eye = (d: Vec3, distance: number) => scale(normalize(d) as Vec3, distance) as Vec3;

describe('행성 초점', () => {
  it('처음에는 화면 가운데 땅·바다에 곧바로 맞춘다', () => {
    const onLand = new PlanetFocus(field, 1).update(0, eye(land, 5), FOV, SEA, RULES);
    const top = 5 - 1 - field.heightAt(land);
    expect(onLand.near).toBeLessThan(top);
    expect(onLand.far).toBeGreaterThan(top);
    // 바다는 바닥이 아니라 수면에 맞춘다
    const onSea = new PlanetFocus(field, 1).update(0, eye(sea, 5), FOV, SEA, RULES);
    const half = (5 - 1 - SEA) * Math.tan(FOV / 2);
    expect(onSea.near).toBeCloseTo(4 - SEA - half * RULES.focusFront, 6);
    expect(onSea.far).toBeCloseTo(4 - SEA + half * RULES.focusDepth, 6);
  });

  it('산에서 바다로 넘어가면 튀지 않고 따라간다', () => {
    const focus = new PlanetFocus(field, 1);
    let last = focus.update(0, eye(land, 5), FOV, SEA, RULES).far;
    const goal = new PlanetFocus(field, 1).update(0, eye(sea, 5), FOV, SEA, RULES).far;
    const gap = goal - last;
    expect(gap).toBeGreaterThan(0.05);
    for (let i = 0; i < 90; i++) {
      const { far } = focus.update(1 / 60, eye(sea, 5), FOV, SEA, RULES);
      expect(far).toBeGreaterThanOrEqual(last);
      expect(far - last).toBeLessThan(gap * 0.1);
      last = far;
    }
    expect(last).toBeCloseTo(goal, 2);
  });

  it('다가가면 선명한 두께가 얇아지되 집 한 채 두께는 남고, 조리개도 거리만큼 줄인다', () => {
    const at = (distance: number) => new PlanetFocus(field, 1).update(0, eye(sea, distance), FOV, SEA, RULES);
    const [close, start, far] = [at(1.8), at(5.2), at(10)];
    expect(close.far - close.near).toBeLessThan(start.far - start.near);
    expect(start.far - start.near).toBeLessThan(far.far - far.near);
    expect(close.far - close.near).toBeGreaterThanOrEqual(RULES.focusKeep * 2 - 1e-9);
    expect(close.near).toBeGreaterThan(0);
    expect(start.aperture).toBeCloseTo(1, 1);
    expect(close.aperture).toBeLessThan(0.25);
  });
});
