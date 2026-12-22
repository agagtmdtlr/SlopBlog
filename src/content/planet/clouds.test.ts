import { describe, expect, it, vi } from 'vitest';
import { RenderContext } from '../../lib/render';
import { fakeGpu } from '../../lib/render/testing/fakeGpu';
import { Mesh } from '../../lib/scene';
import { CLOUD_LIMIT, cloudBand, type CloudRules } from './clouds';
import { PlanetGpuScene } from './graphics/gpu/planetGpuScene';
import { savedTerrain } from './objects/terrain';
import { TUNED } from './tuning';

const rules = (change: Partial<CloudRules> = {}): CloudRules => ({ ...TUNED.clouds, ...change });

/** 가짜 GPU 위의 행성 장면과 그 구름 메시들 (구름 띠는 `TUNED.clouds`로 짓는다) */
function planetClouds(): { scene: PlanetGpuScene; clouds: Mesh[] } {
  const render = new RenderContext(fakeGpu().gpu, { onError: (e) => { throw e; } });
  const scene = new PlanetGpuScene(render, savedTerrain());
  const clouds: Mesh[] = [];
  scene.scene.traverse((n) => (n instanceof Mesh && n.name === 'planet-cloud' ? clouds.push(n) : undefined));
  return { scene, clouds };
}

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
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    try {
      const { scene, clouds } = planetClouds();
      expect(clouds.length).toBe(TUNED.clouds.count);
      const at = (): [number, number, number] => {
        const m = clouds[0].localMatrix!;
        return [m[12], m[13], m[14]];
      };
      scene.sync([0, 1, 0]);
      const a = at();
      now.mockReturnValue(10_000);
      scene.sync([0, 1, 0]);
      const b = at();
      expect(Math.hypot(...b)).toBeCloseTo(Math.hypot(...a), 6);
      expect(b[1]).toBeCloseTo(a[1], 6);
      expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeGreaterThan(0.01);
    } finally {
      now.mockRestore();
    }
  });

  it('뭉게 도형은 납작하고 옆으로 길다', () => {
    const { clouds } = planetClouds();
    const position = clouds[0].geometry.attribute('position');
    expect(position.count).toBeGreaterThan(0);
    const min = [Infinity, Infinity];
    const max = [-Infinity, -Infinity];
    for (let i = 0; i < position.count; i++) {
      for (let c = 0; c < 2; c++) {
        min[c] = Math.min(min[c], position.get(i, c));
        max[c] = Math.max(max[c], position.get(i, c));
      }
    }
    expect(max[0] - min[0]).toBeGreaterThan(max[1] - min[1]);
  });
});
