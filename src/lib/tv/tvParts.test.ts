import { describe, expect, it } from 'vitest';
import { createTvParts } from './tvParts';

/** 배열 지문: 길이, 합, 제곱합, 자리 무게 합 (차례가 바뀌어도 달라진다) */
function fingerprint(a: readonly number[]): [number, number, number, number] {
  let sum = 0;
  let squares = 0;
  let weighted = 0;
  for (let k = 0; k < a.length; k++) {
    sum += a[k];
    squares += a[k] * a[k];
    weighted += a[k] * ((k % 11) + 1);
  }
  return [a.length, sum, squares, weighted];
}

// 기댓값은 WebGPU 포팅 단계 8c(docs/plans/webgpuPort/finishPort.md)에서 three판(`tvGraphics.ts`)을 지우기 전에
// 그 구현이 지은 꼭짓점 자리·법선을 [길이, 합, 제곱합, 자리 무게 합]으로 적어 둔 것이다. 그때 두 판은 값이 똑같았다.
const THREE_RECORDED: Record<string, readonly [readonly number[], readonly number[]]> = {
  'true-wood': [[3384, -9.012005, 489.095982, -61.913265], [3384, -32.376609, 1128, -216.281501]],
  'true-trim': [[3744, 898.923857, 545.570492, 5389.626147], [3744, 0, 1247.999996, 16.265376]],
  'true-dark': [[216, 72.720001, 30.984445, 427.449006], [216, 0, 72, 1]],
  'true-screen': [[306, 51.955223, 39.79698, 315.908505], [306, 102, 102, 612]],
  'false-wood': [[1080, 275.147998, 158.265898, 1643.599989], [1080, 0, 360, 5]],
  'false-trim': [[3744, 898.923857, 545.570492, 5389.626147], [3744, 0, 1247.999996, 16.265376]],
  'false-dark': [[216, 72.720001, 30.984445, 427.449006], [216, 0, 72, 1]],
  'false-screen': [[306, 51.955223, 39.79698, 315.908505], [306, 102, 102, 612]],
};

describe('텔레비전 부품', () => {
  it('three판이 지었던 것과 같은 꼭짓점 자리·법선을 같은 차례로 짓는다 (three판 기록값)', () => {
    for (const legs of [true, false]) {
      const ours = createTvParts({ legs });
      for (const part of ['wood', 'trim', 'dark', 'screen'] as const) {
        (['position', 'normal'] as const).forEach((name, n) => {
          const a = ours[part].attribute(name);
          const values: number[] = [];
          for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) values.push(a.get(i, c));
          const print = fingerprint(values);
          const expected = THREE_RECORDED[`${legs}-${part}`][n];
          expect(print[0], `${legs} ${part} ${name} 길이`).toBe(expected[0]);
          for (let k = 1; k < 4; k++) expect(print[k], `${legs} ${part} ${name} ${k}`).toBeCloseTo(expected[k], 5);
        });
        expect(ours[part].index).toBeNull();
        expect(ours[part].hasAttribute('uv')).toBe(false);
      }
    }
  });
});
