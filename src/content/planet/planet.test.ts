import { describe, expect, it } from 'vitest';
import { packTerrain } from '../../lib/heightField';
import { loadTerrain, savedTerrain } from './objects/terrain';
import { passOrderProblem } from '../../lib/shading/post/passes/modules';
import { PLANET_TUNING, TUNED } from './tuning';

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
