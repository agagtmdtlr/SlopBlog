import { describe, expect, it } from 'vitest';
import { debugLightColor } from './debugLight';

describe('광원 표시 색', () => {
  it('가장 큰 성분을 1로 맞춘다', () => {
    expect(debugLightColor([2, 1, 0.5])).toEqual([1, 0.5, 0.25]);
    expect(debugLightColor([0, 0, 0])).toEqual([0.3, 0.3, 0.3]);
  });
});
