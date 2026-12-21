import { describe, expect, it } from 'vitest';
import { Tuning, type ShaderPages } from '../tuning';
import { applyLookValues, changedLookValues, colorToHex, editorLookHref, formatLookCopy, hexToColor, lookValuesOf, parseLookCopy, parseStored, withoutLookValues } from './overrides';

const PAGES = {
  light: {
    label: '빛',
    params: {
      color: { type: 'color', default: [1, 0.5, 0.25], space: 'linear' },
      strength: { type: 'number', default: 1, min: 0, max: 4 },
      other: { type: 'number', default: 2, min: 0, max: 4 },
    },
  },
} as const satisfies ShaderPages;
const SAVED = { light: { color: [1, 0.5, 0.25], strength: 1, other: 2 } };
const make = () =>
  new Tuning('t', 'src/content/t/tuning.json', PAGES, SAVED, [
    { ref: 'light.color', group: '빛' },
    { ref: 'light.strength', group: '빛' },
  ]);

describe('배포 룩 패널 값', () => {
  it('기억한 값 중 룩 목록에 든 것만 넣고, 틀린 종류는 건너뛴다', () => {
    const tuning = make();
    const applied = applyLookValues(tuning, { 'light.strength': 3, 'light.other': 0, 'light.color': 'red' });
    expect(applied).toEqual(['light.strength']);
    expect(tuning.values.light.strength).toBe(3);
    expect(tuning.values.light.other).toBe(2);
    expect(changedLookValues(tuning)).toEqual({ 'light.strength': 3 });
  });

  it('깨진 기억은 빈 값이다', () => {
    expect(parseStored(null)).toEqual({});
    expect(parseStored('{oops')).toEqual({});
    expect(parseStored('[1]')).toEqual({});
    expect(parseStored('{"light.strength":2}')).toEqual({ 'light.strength': 2 });
  });

  it('복사한 글을 같은 씬에서 읽어 되넣는다', () => {
    const source = make();
    source.set('light', 'strength', 2.5);
    const text = formatLookCopy(source, '2026.12.21-9');
    const parsed = parseLookCopy(text, 't');
    expect(parsed).toEqual({ values: { 'light.color': [1, 0.5, 0.25], 'light.strength': 2.5 } });
    const target = make();
    if ('values' in parsed) applyLookValues(target, parsed.values);
    expect(target.values.light.strength).toBe(2.5);
  });

  it('다른 씬의 글이나 아무 글은 받지 않는다', () => {
    const text = formatLookCopy(make());
    expect(parseLookCopy(text, 'home')).toEqual({ problem: expect.stringMatching(/다른 씬/) });
    expect(parseLookCopy('hello', 't')).toEqual({ problem: expect.stringMatching(/JSON/) });
    expect(parseLookCopy('{"values":{}}', 't')).toEqual({ problem: expect.stringMatching(/복사한 글이 아니다/) });
  });

  it('색을 색 고르개 글로 오가며 색공간을 따른다', () => {
    expect(colorToHex([1, 0, 0], 'srgb')).toBe('#ff0000');
    expect(colorToHex([0.2159, 0.2159, 0.2159], 'linear')).toBe('#808080');
    const back = hexToColor('#808080', 'linear');
    expect(back[0]).toBeCloseTo(0.2159, 3);
    expect(hexToColor('#ff8000', 'srgb')).toEqual([1, 0.502, 0]);
  });

  it('편집기로 보내기 주소가 같은 씬의 편집기를 열고, 편집기는 값을 읽은 뒤 쿼리를 지운다', () => {
    const tuning = make();
    tuning.set('light', 'strength', 3.5);
    const href = editorLookHref(tuning, '2026.12.21-14');
    const url = new URL(href);
    expect(url.origin).toBe('http://localhost:25173');
    expect(url.searchParams.get('content')).toBe('t');
    expect(url.search).toMatch(/[?&]edit(&|$)/);
    const text = lookValuesOf(url.search);
    expect(text && parseLookCopy(text, 't')).toEqual({ values: { 'light.color': [1, 0.5, 0.25], 'light.strength': 3.5 } });
    expect(withoutLookValues(href)).toBe('http://localhost:25173/?content=t&edit');
  });

  it('메인 페이지는 content 쿼리 없이 연다', () => {
    const home = new Tuning('home', 'src/content/home/tuning.json', PAGES, SAVED, [{ ref: 'light.strength', group: '빛' }]);
    expect(withoutLookValues(editorLookHref(home))).toBe('http://localhost:25173/?edit');
  });
});
