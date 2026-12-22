import { describe, expect, it } from 'vitest';
import { packTerrain } from '../../lib/heightField';
import { loadTerrain, savedTerrain } from './objects/terrain';
import { surfaceDirection } from '../../lib/editable';
import { passOrderProblem } from '../../lib/shading/post/passes/modules';
import { LAYOUT } from './placement';
import { propMatrix } from './graphics/gpu/planetGpuScene';
import { PLANET_TUNING, TUNED } from './tuning';

/** 소품 한 칸의 월드 크기 (`graphics/gpu/planetGpuScene.ts`의 `UNIT`) */
const UNIT = 0.012;

describe('작은 행성', () => {
  it('튜닝 파일에 문제가 없다', () => {
    expect(PLANET_TUNING.problems).toEqual([]);
  });

  it('저장된 지형을 읽고 같은 꼴로 다시 적는다', async () => {
    const { field, problem } = await loadTerrain();
    expect(problem).toBeNull();
    expect(field.resolution).toBe(128);
    expect(field.heights.some((h) => h !== 0)).toBe(true);
    const again = await loadTerrain(JSON.parse(JSON.stringify(await packTerrain(field))));
    expect(again.field.heights).toEqual(field.heights);
  });

  it('콘텐츠를 열 때마다 저장 지형의 새 사본을 준다', () => {
    const a = savedTerrain();
    const b = savedTerrain();
    a.heights[0] += 0.01;
    expect(b.heights[0]).not.toBe(a.heights[0]);
  });

  it('깨진 지형 파일이면 매끈한 구로 연다', async () => {
    const { field, problem } = await loadTerrain({ format: 9 });
    expect(problem).toBeTruthy();
    expect(field.heights.every((h) => h === 0)).toBe(true);
  });

  it('손으로 놓은 소품은 모두 바다 위 땅에 있다', () => {
    const field = savedTerrain();
    expect(LAYOUT.objects.length).toBeGreaterThan(0);
    for (const o of LAYOUT.objects) {
      const [latitude, longitude] = o.spot;
      expect(field.heightAt(surfaceDirection(latitude, longitude)), o.id).toBeGreaterThan(TUNED.sea.level + 0.002);
    }
  });

  it('소품 행렬은 모양의 위를 표면 바깥으로, 크기를 칸 단위로 놓는다', () => {
    const field = savedTerrain();
    // 열 우선 4 × 4: 열 1이 모양의 위(크기 곱한), 열 3이 자리
    const m = propMatrix(field, [20, 40, 0.5, 1, 0], 2);
    const up = surfaceDirection(20, 40);
    expect(Math.hypot(m[12], m[13], m[14])).toBeCloseTo(1 + field.heightAt(up) - 0.25 * UNIT * 2, 6);
    const y = [m[4], m[5], m[6]];
    const length = Math.hypot(y[0], y[1], y[2]);
    expect((y[0] * up[0] + y[1] * up[1] + y[2] * up[2]) / length).toBeCloseTo(1, 6);
    expect(length).toBeCloseTo(UNIT * 2, 8);
  });

  it('후처리 순서는 규칙에 맞는다', () => {
    expect(passOrderProblem(TUNED.post.chain)).toBeNull();
    expect(TUNED.post.chain).toContain('watercolor');
  });

  it('높이 띠는 아래부터 차례로 오른다', () => {
    const t = TUNED.terrain;
    expect(TUNED.sea.level + t.beach).toBeLessThan(t.forestLine);
    expect(t.forestLine).toBeLessThan(t.rockLine);
    expect(t.rockLine).toBeLessThan(t.snowLine);
  });
});
