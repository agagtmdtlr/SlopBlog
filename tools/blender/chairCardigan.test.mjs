// 의자에 걸친 가디건은 의자 치수에 맞춰 구운 모양이다: 의자 치수와 굽는 스크립트가 같은지 본다 (docs/content/home/chair.md "가디건")
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** `이름: { a: 1, b: 2 }`나 `이름 = {"a": 1}`의 숫자들 */
function numbers(text, start) {
  const body = new RegExp(`${start}\\s*\\{([^}]*)\\}`).exec(text);
  expect(body, start).not.toBeNull();
  return Object.fromEntries([...body[1].matchAll(/"?(\w+)"?:\s*(-?[\d.]+)/g)].map(([, key, value]) => [key, Number(value)]));
}

test('굽는 스크립트의 의자 치수가 look/chair.ts의 CHAIR와 같다', () => {
  const chair = read('src/content/home/handheld/look/chair.ts');
  const script = read('tools/blender/chairCardigan.py');
  expect(numbers(script, 'SEAT =')).toEqual(numbers(chair, 'seat:'));
  expect(numbers(script, 'BACK =')).toEqual(numbers(chair, 'back:'));
});

test('굽는 스크립트의 니트 그림 크기가 knitPaint.ts의 KNIT.tile과 같다', () => {
  const tile = (text, pattern) => pattern.exec(text)?.slice(1).map(Number);
  const baked = tile(read('tools/blender/chairCardigan.py'), /TILE = \(([\d.]+), ([\d.]+)\)/);
  expect(baked).toHaveLength(2);
  expect(tile(read('src/content/home/handheld/knitPaint.ts'), /tile: \[([\d.]+), ([\d.]+)\]/)).toEqual(baked);
});
