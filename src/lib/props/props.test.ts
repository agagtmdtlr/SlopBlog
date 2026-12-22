import { describe, expect, it } from 'vitest';
import { PROP_COLORS, PROP_INFO, PROP_KINDS, hexRgb, isPropKind, pickIndex, type PropKind } from '.';
import { PROP_LINEAR_COLORS, propParts } from './shapes';

/** 배열 지문: 길이, 합, 제곱합, 자리 무게 합 (차례가 바뀌어도 달라진다) */
function fingerprint(a: ArrayLike<number>): [number, number, number, number] {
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

/** 조각마다 [꼭짓점 자리 지문, 조각 자리, 바꿀 색인가] */
type RecordedPart = readonly [readonly number[], readonly number[], boolean];

// 기댓값은 WebGPU 포팅 단계 8c(docs/plans/webgpuPort/finishPort.md)에서 three 길(`graphics/propShapes.ts`의 `PropShapes.build(kind, accent, 3)`)을
// 지우기 전에 그 구현이 지은 조각을 적어 둔 것이다. 그때 두 길은 꼭짓점이 똑같았다.
const THREE_RECORDED: Record<PropKind, readonly RecordedPart[]> = {
  house: [
    [[108, 0, 104.040003, -43.600001], [0, 0.8, 0], false],
    [[108, 0, 121.259996, 17.041669], [0, 2.25, 0], true],
    [[108, 0, 8.0676, -5.9], [0.4, 0.4, -0.92], false],
    [[108, 0, 9.495, -6.9], [-0.7, 2.5, 0.3], false],
  ],
  lighthouse: [
    [[360, 0, 527.124998, -21.661178], [0, 2, 0], false],
    [[360, 0, 47.741224, -14.101991], [0, 1.3, 0], true],
    [[360, 0, 40.307225, -12.786021], [0, 2.7, 0], true],
    [[360, 0, 35.800001, -11.044209], [0, 4.3, 0], false],
    [[180, -14, 29.85, -93.339398], [0, 4.95, 0], true],
  ],
  pine: [
    [[216, 32.4, 31.034998, 188.356438], [0, 0, 0], false],
    [[378, 188.999999, 415.869997, 1128.065129], [0, 0, 0], true],
  ],
  roundTree: [
    [[216, 39.6, 46.260002, 230.227731], [0, 0, 0], false],
    [[360, 296.999999, 646.851999, 1778.07577], [0, 0, 0], true],
  ],
  rock: [[[324, 1.705468, 89.91839, -2.333518], [0, 0.35, 0], true]],
};

describe('공용 소품', () => {
  it('종류마다 이름·바꿀 색·높이가 있다', () => {
    for (const kind of PROP_KINDS) expect(PROP_INFO[kind].label.length).toBeGreaterThan(0);
    expect(isPropKind('house')).toBe(true);
    expect(isPropKind('box')).toBe(false);
    expect(hexRgb(0xff8000)).toEqual([1, 128 / 255, 0]);
    expect(pickIndex('house-1', PROP_COLORS.roofs.length)).toBe(pickIndex('house-1', PROP_COLORS.roofs.length));
  });

  it('지으면 밑동이 원점이고, 바꿀 색 조각이 있다. 바위는 씨앗마다 모양이 다르다', () => {
    for (const kind of PROP_KINDS) {
      const parts = propParts(kind);
      expect(parts.some((part) => part.material === 'accent'), kind).toBe(true);
      const lowest = Math.min(
        ...parts.map((part) => {
          const position = part.geometry.attribute('position');
          let min = Infinity;
          for (let i = 0; i < position.count; i++) min = Math.min(min, position.get(i, 1));
          return min + part.position[1];
        }),
      );
      expect(lowest, kind).toBeGreaterThan(-0.4);
      expect(lowest, kind).toBeLessThan(0.1);
    }
    const top = (seed: number) => propParts('rock', seed)[0].geometry.attribute('position').get(0, 1);
    expect(top(1)).not.toBe(top(2));
  });

  it('three 길이 지었던 것과 같은 조각·꼭짓점·자리·색을 짓는다 (three 길 기록값)', () => {
    for (const kind of PROP_KINDS) {
      const parts = propParts(kind, 3);
      const recorded = THREE_RECORDED[kind];
      expect(parts.length, kind).toBe(recorded.length);
      parts.forEach((part, i) => {
        const [print, position, accent] = recorded[i];
        const ours = fingerprint(part.geometry.attribute('position').array);
        expect(ours[0], `${kind} ${i} 길이`).toBe(print[0]);
        for (let k = 1; k < 4; k++) expect(ours[k], `${kind} ${i} ${k}`).toBeCloseTo(print[k], 5);
        expect(part.position).toEqual(position);
        expect(part.material === 'accent', `${kind} ${i}`).toBe(accent);
      });
    }
    // three 길 `PROP_LINEAR.wall`
    // 부동소수 끝자리는 실행 환경의 Math.pow에 따라 다를 수 있어 9자리까지 견준다
    [0.8962693533719567, 0.7912979403281553, 0.623960391667596].forEach((v, i) => expect(PROP_LINEAR_COLORS.wall[i]).toBeCloseTo(v, 9));
  });
});
