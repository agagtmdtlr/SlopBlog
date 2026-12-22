import { describe, expect, it } from 'vitest';
import { drawWearMap, WEAR_CHANNELS } from '.';

const SIZE = 128;

describe('해진 느낌 그림', () => {
  const bytes = drawWearMap(SIZE, 7);
  const channel = (c: number) => Array.from({ length: SIZE * SIZE }, (_, i) => bytes[i * 4 + c] / 255);

  it('같은 씨앗이면 같은 그림, 다른 씨앗이면 다른 그림이다', () => {
    expect(drawWearMap(SIZE, 7)).toEqual(bytes);
    expect(drawWearMap(SIZE, 8)).not.toEqual(bytes);
  });

  it('채널마다 바탕은 거의 깨끗하고 흔적만 올라온다', () => {
    WEAR_CHANNELS.forEach((name, c) => {
      const values = channel(c);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const max = Math.max(...values);
      // 무게를 줘도 평균 거칠기가 크게 옮겨 가지 않게 평균은 낮고, 흔적은 진하다
      expect(mean, name).toBeLessThan(0.35);
      expect(max, name).toBeGreaterThan(0.6);
    });
  });

  it('가장자리가 이어진다 (맞은편 줄끼리 이웃 줄만큼 비슷하다)', () => {
    WEAR_CHANNELS.forEach((name, c) => {
      const values = channel(c);
      const at = (x: number, y: number) => values[y * SIZE + x];
      let wrap = 0;
      let inside = 0;
      for (let y = 0; y < SIZE; y++) {
        wrap += Math.abs(at(SIZE - 1, y) - at(0, y)) + Math.abs(at(y, SIZE - 1) - at(y, 0));
        inside += Math.abs(at(SIZE / 2, y) - at(SIZE / 2 + 1, y)) + Math.abs(at(y, SIZE / 2) - at(y, SIZE / 2 + 1));
      }
      expect(wrap, name).toBeLessThan(inside * 2 + 1);
    });
  });
});
