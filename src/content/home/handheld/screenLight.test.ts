import { describe, expect, it } from 'vitest';
import { averageLinearColor } from './look/screenColor';

/** RGBA 바이트 배열 (픽셀마다 같은 알파) */
const rgba = (...pixels: [number, number, number][]) => pixels.flatMap(([r, g, b]) => [r, g, b, 255]);

describe('모니터 화면 빛의 평균색', () => {
  it('검정과 흰색은 선형 0과 1이다', () => {
    expect(averageLinearColor(rgba([0, 0, 0]))).toEqual([0, 0, 0]);
    averageLinearColor(rgba([255, 255, 255])).forEach((c) => expect(c).toBeCloseTo(1, 6));
  });

  it('픽셀마다 선형으로 풀어 평균한다 (sRGB 바이트 평균을 푼 값보다 밝다)', () => {
    const [r] = averageLinearColor(rgba([0, 0, 0], [255, 0, 0]));
    expect(r).toBeCloseTo(0.5, 6);
    const [, g] = averageLinearColor(rgba([0, 128, 0]));
    expect(g).toBeCloseTo(0.2158, 3);
  });

  it('가운데만 어두운 그림도 전체 평균을 따른다', () => {
    // 가운데 한 픽셀은 거의 검고 둘레는 밝다: 가운데만 읽으면 빛이 꺼진다
    const pixels: [number, number, number][] = Array.from({ length: 9 }, (_, i) => (i === 4 ? [5, 5, 8] : [200, 200, 210]));
    const [r, g, b] = averageLinearColor(rgba(...pixels));
    expect(r).toBeGreaterThan(0.5);
    expect(g).toBeGreaterThan(0.5);
    expect(b).toBeGreaterThan(0.5);
  });

  it('픽셀이 없으면 검정이다', () => {
    expect(averageLinearColor([])).toEqual([0, 0, 0]);
  });
});

