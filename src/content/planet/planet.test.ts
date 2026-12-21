import { describe, expect, it } from 'vitest';
import { encodeTerrain } from '../../lib/heightField';
import { loadTerrain } from './objects/terrain';
import { PLANET_TUNING, TUNED } from './tuning';

describe('작은 행성', () => {
  it('튜닝 파일에 문제가 없다', () => {
    expect(PLANET_TUNING.problems).toEqual([]);
  });

  it('저장된 지형을 읽고 같은 꼴로 다시 적는다', () => {
    const { field, problem } = loadTerrain();
    expect(problem).toBeNull();
    expect(field.resolution).toBe(64);
    const again = loadTerrain(JSON.parse(JSON.stringify(encodeTerrain(field))));
    expect(again.field.heights).toEqual(field.heights);
  });

  it('깨진 지형 파일이면 매끈한 구로 연다', () => {
    const { field, problem } = loadTerrain({ format: 9 });
    expect(problem).toBeTruthy();
    expect(field.heights.every((h) => h === 0)).toBe(true);
  });

  it('높이 띠는 아래부터 차례로 오른다', () => {
    const t = TUNED.terrain;
    expect(TUNED.sea.level + t.beach).toBeLessThan(t.forestLine);
    expect(t.forestLine).toBeLessThan(t.rockLine);
    expect(t.rockLine).toBeLessThan(t.snowLine);
  });
});
