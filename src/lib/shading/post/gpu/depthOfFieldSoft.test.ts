import { describe, expect, it } from 'vitest';
import { blurSize, edgeScale } from './depthOfFieldSoft';

describe('피사계 심도 부드러운 길', () => {
  it('흐림을 모으는 그림은 화면의 반이고, 큰 화면에서도 높이 540을 넘지 않는다', () => {
    expect(blurSize([1024, 768])).toEqual([512, 384]);
    expect(blurSize([780, 1688])).toEqual([250, 540]);
    expect(blurSize([3840, 2160])).toEqual([960, 540]);
    expect(blurSize([1, 1])).toEqual([1, 1]);
  });

  it('가장자리 자는 원을 원으로 재고, 세로로 긴 화면은 폭 쪽으로 좁힌다', () => {
    for (const aspect of [0.46, 1, 1.33, 2.3]) {
      const [x, y] = edgeScale(aspect);
      expect(x / y).toBeCloseTo(aspect, 6);
    }
    expect(edgeScale(2)[1]).toBe(1);
    // 휴대폰 세로: 좌우 끝은 1 안쪽, 위아래 끝은 1 바깥
    const [x, y] = edgeScale(0.46);
    expect(x).toBeLessThan(1);
    expect(y).toBeGreaterThan(1);
  });
});
