import { describe, expect, it } from 'vitest';
import { CATHODE_PIXEL, CATHODE_SHELL } from './shaders/constants';
import { cameraView, cellCenter, CUBE_SIZE, GRID_COLUMNS, GRID_SPACING, LABEL_LIFT, LABEL_SIZE, labelCenter, labelNumber, labelRowV, MATERIAL_STYLES } from './styles';

describe('재질 격자', () => {
  it('스타일 아홉 가지가 겹치지 않고 3 × 3이다', () => {
    expect(MATERIAL_STYLES).toHaveLength(9);
    expect(new Set(MATERIAL_STYLES.map((s) => s.id)).size).toBe(9);
    expect(GRID_COLUMNS).toBe(3);
  });

  it('칸은 가운데가 원점인 격자고, 앞 번호가 위·왼쪽이다', () => {
    expect(cellCenter(4)).toEqual([0, 0, 0]);
    const [x0, y0] = cellCenter(0);
    const [x8, y8] = cellCenter(8);
    expect(x0).toBeCloseTo(-x8);
    expect(y0).toBeCloseTo(-y8);
    expect(x0).toBeLessThan(0);
    expect(y0).toBeGreaterThan(0);
  });

  it('카메라는 어느 화면 비율에서도 격자 전체가 들어온다', () => {
    for (const aspect of [0.5, 1, 1.78]) {
      const view = cameraView(aspect);
      const dist = view.position[2];
      const halfH = Math.tan(view.fovY / 2) * dist;
      const halfW = halfH * aspect;
      const [x, y] = cellCenter(0);
      expect(halfW).toBeGreaterThan(Math.abs(x) + 1);
      expect(halfH).toBeGreaterThan(Math.abs(y) + 1);
    }
  });

  it('이름표는 몸과 둘레 빛 위, 윗칸 몸 아래에 있고 옆 칸 이름표와 닿지 않는다', () => {
    const shellTop = 1.22;
    expect(LABEL_LIFT - LABEL_SIZE.height / 2).toBeGreaterThan(shellTop);
    expect(LABEL_LIFT + LABEL_SIZE.height / 2).toBeLessThan(GRID_SPACING - 1);
    expect(LABEL_SIZE.width).toBeLessThan(GRID_SPACING);
    const [x, y, z] = labelCenter(4);
    expect([x, z]).toEqual([0, 0]);
    expect(y).toBeCloseTo(LABEL_LIFT);
  });

  it('이름표 그림의 줄은 겹치지 않고 그림 전체를 덮는다', () => {
    const rows = MATERIAL_STYLES.map((_, i) => labelRowV(i));
    expect(rows[0][1]).toBe(1);
    expect(rows[rows.length - 1][0]).toBeCloseTo(0);
    for (let i = 1; i < rows.length; i++) expect(rows[i][1]).toBeCloseTo(rows[i - 1][0]);
    expect(labelNumber(0)).toBe('01');
    expect(labelNumber(8)).toBe('09');
  });

  it('Cathode 겉면은 좁은 폰 화면에서도 화소 칸 반 대각선보다 넓게 몸 밖으로 나온다', () => {
    // 세로 폰(가로 320 CSS 픽셀): 몸 밖 여유가 칸 반 대각선보다 좁으면 윤곽 칸이 덜 찬다
    const width = 320;
    const view = cameraView(width / 700);
    const halfW = Math.tan(view.fovY / 2) * view.position[2] * (width / 700);
    const pxPerUnit = width / (2 * halfW);
    const margin = (CATHODE_SHELL - 1) * (CUBE_SIZE / 2) * pxPerUnit;
    expect(margin).toBeGreaterThan((CATHODE_PIXEL * Math.SQRT2) / 2);
  });
});
