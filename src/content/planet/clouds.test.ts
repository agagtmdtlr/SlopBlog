import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { CLOUD_LIMIT, cloudBand, type CloudRules } from './clouds';
import { cloudGeometry, PlanetClouds } from './graphics/clouds';
import { TUNED } from './tuning';
import type { SceneLights } from '../../lib/shading';

const rules = (change: Partial<CloudRules> = {}): CloudRules => ({ ...TUNED.clouds, ...change });

describe('구름 띠', () => {
  it('정한 수만큼, 위도 띠 안에, 그림자 상자 안 높이로 뜬다', () => {
    const r = rules();
    const clouds = cloudBand(r);
    expect(clouds.length).toBe(r.count);
    for (const c of clouds) {
      expect(Math.abs(c.latitude)).toBeLessThanOrEqual(r.band);
      expect(c.orbit).toBeGreaterThan(1.05);
      // 가장 바깥 뭉게까지 그림자 상자 안
      const reach = Math.max(...c.puffs.map((p) => Math.hypot(p.x, p.y + p.radius, p.z)));
      expect(c.orbit + reach * c.size).toBeLessThan(CLOUD_LIMIT + 0.05);
      expect(c.puffs.length).toBeGreaterThanOrEqual(3);
      expect(c.speed).toBeGreaterThan(0);
    }
  });

  it('같은 씨앗이면 같은 띠, 끄면 없다', () => {
    expect(cloudBand(rules())).toEqual(cloudBand(rules()));
    expect(cloudBand(rules({ seed: 7 }))).not.toEqual(cloudBand(rules()));
    expect(cloudBand(rules({ enabled: false }))).toEqual([]);
    expect(cloudBand(rules({ count: 0 }))).toEqual([]);
  });

  it('구름은 시각을 따라 행성 축 둘레를 돌고, 높이는 그대로다', () => {
    const lights: SceneLights = { sun: { direction: new Vector3(0, 1, 0), color: new Vector3(1, 1, 1) } };
    const view = new PlanetClouds(lights);
    view.rebuild(rules(), TUNED.clouds);
    expect(view.count).toBe(TUNED.clouds.count);
    const mesh = view.object.children[0];
    view.update(0);
    const a = new Vector3().setFromMatrixPosition(mesh.matrix);
    view.update(10);
    const b = new Vector3().setFromMatrixPosition(mesh.matrix);
    expect(b.length()).toBeCloseTo(a.length(), 6);
    expect(b.y).toBeCloseTo(a.y, 6);
    expect(b.distanceTo(a)).toBeGreaterThan(0.01);
    view.dispose();
    expect(view.count).toBe(0);
  });

  it('뭉게 도형은 납작하고 옆으로 길다', () => {
    const [cloud] = cloudBand(rules());
    const geometry = cloudGeometry(cloud);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new Vector3());
    expect(size.x).toBeGreaterThan(size.y);
    expect(new Box3().copy(geometry.boundingBox!).isEmpty()).toBe(false);
    geometry.dispose();
  });
});
