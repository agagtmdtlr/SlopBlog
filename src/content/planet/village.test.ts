import { describe, expect, it } from 'vitest';
import { SphereHeightField, surfaceNormal, type Vec3 } from '../../lib/heightField';
import { houseMatrix } from './graphics/gpu/planetGpuScene';
import { savedTerrain } from './objects/terrain';
import { TUNED } from './tuning';
import { createMemoryBackend, RecordBook } from '../../lib/save';
import { VILLAGE_SPEC, type VillageProgress } from './records';
import { canStand, houseAt, landUnder, popScale } from './village';

const RULES = TUNED.village;
const SEA = -0.02;
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flat = () => new SphereHeightField(16, 0.25);
const around = (angle: number): Vec3 => [Math.sin(angle), 0, Math.cos(angle)];

/** 구 위에 고르게 흩은 방향들 */
const directions = Array.from({ length: 4000 }, (_, i): Vec3 => {
  const y = 1 - (2 * (i + 0.5)) / 4000;
  const ring = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.399963) * ring, y, Math.sin(i * 2.399963) * ring];
});

describe('누르면 서는 집', () => {
  it('광선이 닿는 땅을 찾고, 비껴가거나 바다가 앞이면 없다', () => {
    const hit = landUnder(flat(), 1, SEA, [0, 0, 5], [0, 0, -1]);
    expect(dot(hit!, [0, 0, 1])).toBeCloseTo(1, 6);
    expect(landUnder(flat(), 1, SEA, [0, 3, 5], [0, 0, -1])).toBeNull();
    expect(landUnder(flat(), 1, 0.05, [0, 0, 5], [0, 0, -1])).toBeNull();
  });

  it('바다 밑과 다른 집·소품 가까이에는 서지 않는다', () => {
    const at = around(0);
    expect(houseAt(flat(), RULES, SEA, at, [], 1)).not.toBeNull();
    expect(houseAt(flat(), RULES, 0.05, at, [], 1)).toBeNull();
    expect(houseAt(flat(), RULES, SEA, at, [around(RULES.spacing * 0.9)], 1)).toBeNull();
    expect(houseAt(flat(), RULES, SEA, at, [around(RULES.spacing * 1.1)], 1)).not.toBeNull();
    expect(houseAt(flat(), { ...RULES, enabled: false }, SEA, at, [], 1)).toBeNull();
  });

  it('저장된 땅에서 선 집은 평평한 땅 위에 있고, 문은 오르막을 보지 않으며, 바닥이 뜨지 않는다', () => {
    const field = savedTerrain();
    const sea = TUNED.sea.level;
    let built = 0;
    let steep = 0;
    directions.forEach((d, i) => {
      const land = field.heightAt(d) - sea >= RULES.shore;
      const normal = surfaceNormal(field, 1, d);
      const house = houseAt(field, RULES, sea, d, [], i);
      if (land && dot(normal, d) < RULES.flatness) steep++;
      expect(house !== null).toBe(land && dot(normal, d) >= RULES.flatness);
      if (!house) return;
      built++;
      expect(dot(house.front, d)).toBeCloseTo(0, 6);
      if (dot(normal, d) < 0.99) expect(dot(house.front, normal)).toBeGreaterThan(0);
      // 바닥 네 귀 (칸 단위 반폭 1.2 × 0.9)는 그 자리 땅보다 위에 있지 않다
      const m = houseMatrix(field, house);
      for (const x of [-1.2, 1.2])
        for (const z of [-0.9, 0.9]) {
          const p: Vec3 = [m[0] * x + m[8] * z + m[12], m[1] * x + m[9] * z + m[13], m[2] * x + m[10] * z + m[14]];
          expect(Math.hypot(...p)).toBeLessThan(1 + field.heightAt(p) + 1e-4);
        }
    });
    expect(built).toBeGreaterThan(300);
    expect(steep).toBeGreaterThan(0);
  });

  it('같은 씨앗이면 같은 집이고, 씨앗마다 크기와 지붕이 다르다', () => {
    const make = (seed: number) => houseAt(flat(), RULES, SEA, around(0), [], seed)!;
    expect(make(3)).toEqual(make(3));
    expect(make(3).size).not.toBe(make(4).size);
    for (let i = 1; i < 50; i++) {
      expect(make(i).size).toBeGreaterThanOrEqual(RULES.sizeMin);
      expect(make(i).size).toBeLessThanOrEqual(RULES.sizeMax);
    }
  });

  it('0에서 솟아 조금 넘쳤다가 제 크기로 앉는다', () => {
    expect(popScale(-1)).toBe(0);
    expect(popScale(0)).toBeCloseTo(0, 6);
    expect(popScale(1)).toBe(1);
    expect(Math.max(...Array.from({ length: 100 }, (_, i) => popScale(i / 100)))).toBeGreaterThan(1.03);
  });
});

describe('지은 집 남기기', () => {
  const backend = createMemoryBackend();
  const book = () => new RecordBook<null, never, VillageProgress>(VILLAGE_SPEC, backend);

  it('남긴 집을 그대로 꺼내 같은 자리에 다시 세울 수 있고, 지우면 없다', async () => {
    const field = savedTerrain();
    const sea = TUNED.sea.level;
    const houses = directions.flatMap((d, i) => houseAt(field, RULES, sea, d, [], i) ?? []).slice(0, 50);
    await book().saveProgress({ houses });
    const saved = await book().progress();
    expect(saved?.houses).toEqual(houses);
    for (const house of saved!.houses) expect(canStand(field, RULES, sea, house.direction, [])).toBe(true);
    // 해수면이 올라 잠긴 자리에는 서지 않는다
    expect(canStand(field, RULES, 0.25, houses[0].direction, [])).toBe(false);
    await book().clearProgress();
    expect(await book().progress()).toBeUndefined();
  });

  it('깨진 집만 빼고 읽고, 모르는 꼴이면 없는 것으로 본다', async () => {
    const good = houseAt(flat(), RULES, SEA, around(0), [], 1)!;
    const bad = [null, { ...good, size: NaN }, { ...good, direction: [0, 0, 9] }, { ...good, roof: 1 }, { ...good, front: 'x' }];
    await backend.put('progress', 'planet', { version: 1, data: { houses: [...bad, good] } });
    expect((await book().progress())?.houses).toEqual([good]);
    await backend.put('progress', 'planet', { version: 1, data: 'x' });
    expect(await book().progress()).toBeUndefined();
  });
});
