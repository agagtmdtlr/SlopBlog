// 침대 위 이불·담요·베개는 침대 치수에 맞춰 구운 모양이다: 침대 치수와 굽는 스크립트가 같은지 본다 (docs/content/home/bed.md "이불과 베개")
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('굽는 스크립트의 침대 치수가 look/bed.ts의 BED와 같다', () => {
  const bed = read('src/content/home/handheld/look/bed.ts');
  const script = read('tools/blender/bedBedding.py');
  const bedNumber = (key) => Number(new RegExp(`${key}: (-?[\\d.]+)`).exec(bed)?.[1]);
  const bedPair = (key) => new RegExp(`${key}: \\[(-?[\\d.]+), (-?[\\d.]+)\\]`).exec(bed)?.slice(1).map(Number);
  expect(Number(/BED_W, BED_L = ([\d.]+) \* U, ([\d.]+) \* U/.exec(script)?.[1])).toBe(bedNumber('width'));
  expect(Number(/BED_W, BED_L = ([\d.]+) \* U, ([\d.]+) \* U/.exec(script)?.[2])).toBe(bedNumber('length'));
  const [m0, m1] = /"z": \(([\d.]+) \* U, ([\d.]+) \* U\), "bevel"/.exec(script).slice(1).map(Number);
  expect([m0, m1]).toEqual(bedPair('mattress'));
  const [r0, r1] = /RAIL = \{"z": \(([\d.]+) \* U, ([\d.]+) \* U\)/.exec(script).slice(1).map(Number);
  expect([r0, r1]).toEqual(bedPair('rail'));
  expect(Number(/U = ([\d.]+)/.exec(script)?.[1])).toBe(0.09);
});

test('굽는 스크립트의 그림 길이가 beddingModel.ts와 같다 (이불 0.72m, 담요 0.45m)', () => {
  const model = read('src/content/home/handheld/look/beddingModel.ts');
  const script = read('tools/blender/bedBedding.py');
  expect(Number(/quiltTile: ([\d.]+)/.exec(model)?.[1])).toBe(Number(/tile=0\.72/.test(script) ? 0.72 : NaN));
  expect(Number(/plaidTile: ([\d.]+)/.exec(model)?.[1])).toBe(Number(/tile=0\.45/.test(script) ? 0.45 : NaN));
});
