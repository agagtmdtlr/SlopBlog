import { describe, expect, it } from 'vitest';
import { drawBrushStrokeMap, drawBrushStrokeValues } from './brushStrokeMap';

describe('붓결 그림', () => {
  const size = 128;
  const values = drawBrushStrokeValues(size, 7);

  it('씨앗이 같으면 같고, 값은 0~1이며 종이와 짙은 붓자국이 함께 있다', () => {
    expect(drawBrushStrokeValues(size, 7)).toEqual(values);
    expect(drawBrushStrokeValues(size, 8)).not.toEqual(values);
    let min = 1;
    let max = 0;
    for (const v of values) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.4);
  });

  it('가장자리가 이어진다 (끝 열과 첫 열의 차이가 이웃 열 차이와 비슷하다)', () => {
    const columnGap = (a: number, b: number) => {
      let sum = 0;
      for (let y = 0; y < size; y++) sum += Math.abs(values[y * size + a] - values[y * size + b]);
      return sum / size;
    };
    let inside = 0;
    for (let x = 0; x < size - 1; x++) inside += columnGap(x, x + 1);
    inside /= size - 1;
    expect(columnGap(size - 1, 0)).toBeLessThan(inside * 2.5);
  });

  it('R은 붓결 값, G·B는 두께 기울기(평균이 평평)이고 불투명하다', () => {
    const pixels = drawBrushStrokeMap(size, 7);
    expect(pixels.length).toBe(size * size * 4);
    let clipped = 0;
    for (const channel of [1, 2]) {
      let sum = 0;
      for (let k = 0; k < size * size; k++) {
        const slope = pixels[k * 4 + channel] - 128;
        sum += slope;
        if (Math.abs(slope) === 127) clipped++;
      }
      // 이어 붙는 그림이라 기울기를 다 더하면 0이다 (밉맵 끝에서 평평해진다)
      expect(Math.abs(sum / (size * size))).toBeLessThan(1);
    }
    expect(clipped / (size * size)).toBeLessThan(0.02);
    // 털이 가로로 흘러 세로 기울기가 가로 기울기보다 크다
    const energy = (channel: number) => {
      let sum = 0;
      for (let k = 0; k < size * size; k++) sum += Math.abs(pixels[k * 4 + channel] - 128);
      return sum;
    };
    expect(energy(2)).toBeGreaterThan(energy(1) * 1.3);
    expect(pixels[0]).toBe(Math.round(values[0] * 255));
    expect(pixels[3]).toBe(255);
  });
});
