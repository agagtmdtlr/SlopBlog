import { describe, expect, it } from 'vitest';
import { lifecycleOf, paintLifecycle } from './lifecycleView';

const MIN = [-1, -1, -1];
const MAX = [1, 1, 1];

/** 칸 하나: 자리 xyz, 나이, 속도 xyz, 수명 */
const cell = (x: number, age: number, life: number) => [x, 0, 0, age, 0, 0, 0, life];

describe('파티클 생명주기 디버그 뷰', () => {
  const state = new Float32Array([...cell(0, 1, 10), ...cell(0, 9.5, 10), ...cell(5, 1, 10), ...cell(0, 0, 0)]);

  it('칸마다 상태를 가른다', () => {
    expect([0, 1, 2, 3].map((i) => lifecycleOf(state, i, MIN, MAX))).toEqual(['alive', 'dying', 'outside', 'unborn']);
  });

  it('상태별 색으로 칠하고 세어 준다', () => {
    const out = new Uint8ClampedArray(4 * 4);
    const counts = paintLifecycle(state, 4, MIN, MAX, out);
    expect(counts).toEqual({ alive: 1, dying: 1, outside: 1, unborn: 1 });
    expect(out[1]).toBeGreaterThan(out[0]); // 살아 있음은 초록
    expect(out[4]).toBe(255); // 곧 죽음은 노랑
    expect(out[8]).toBeGreaterThan(out[9]); // 비활성은 빨강
    expect(out[12]).toBeGreaterThan(out[13]);
  });
});
