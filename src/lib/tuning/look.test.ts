import { describe, expect, it } from 'vitest';
import { LOOK_MAX, lookByGroup, lookProblems, splitLookRef, Tuning, type LookEntry, type ShaderPages } from './index';

const PAGES = {
  light: {
    label: '빛',
    params: {
      color: { type: 'color', default: [1, 0.9, 0.8], space: 'linear' },
      strength: { type: 'number', default: 1, min: 0, max: 4 },
    },
  },
  post: {
    label: '후처리 순서',
    params: { chain: { type: 'list', default: [], options: ['a'] } },
  },
  props: {
    label: '배치',
    kind: 'objects',
    params: { mug: { type: 'transform', space: 'plane', default: [0, 0, 0, 1, 0], extent: 1 } },
  },
} as const satisfies ShaderPages;

const SAVED = { light: { color: [1, 0.9, 0.8], strength: 1 }, post: { chain: [] }, props: { mug: [0, 0, 0, 1, 0] } };

describe('핵심 룩 목록', () => {
  it('맞는 참조면 문제가 없고 튜닝이 들었는지 안다', () => {
    const look: LookEntry[] = [
      { ref: 'light.color', group: '빛' },
      { ref: 'light.strength', group: '빛', label: '해 세기' },
    ];
    expect(lookProblems(PAGES, look)).toEqual([]);
    const tuning = new Tuning('t', 'src/content/t/tuning.json', PAGES, SAVED, look);
    expect(tuning.isLook('light', 'strength')).toBe(true);
    expect(tuning.isLook('post', 'chain')).toBe(false);
  });

  it('없는 페이지·키, 두 번, 목록·오브젝트 값, 너무 많은 값을 잡는다', () => {
    const problems = lookProblems(PAGES, [
      { ref: 'nope.color', group: '빛' },
      { ref: 'light.nope', group: '빛' },
      { ref: 'light.color', group: '빛' },
      { ref: 'light.color', group: '색' },
      { ref: 'post.chain', group: '후처리' },
      { ref: 'props.mug', group: '빛' },
    ]);
    expect(problems.join('\n')).toMatch(/모르는 페이지 nope/);
    expect(problems.join('\n')).toMatch(/모르는 키 nope/);
    expect(problems.join('\n')).toMatch(/두 번/);
    expect(problems.join('\n')).toMatch(/list 값/);
    expect(problems.join('\n')).toMatch(/셰이더 페이지가 아니다/);
    const many = Array.from({ length: LOOK_MAX + 1 }, () => ({ ref: 'light.color', group: '빛' as const }));
    expect(lookProblems(PAGES, many)[0]).toMatch(/개까지/);
  });

  it('틀린 목록으로 튜닝을 만들면 멈춘다', () => {
    expect(() => new Tuning('t', 'src/content/t/tuning.json', PAGES, SAVED, [{ ref: 'light.nope', group: '빛' }])).toThrow(/룩 목록/);
  });

  it('무리 차례대로 나누고 빈 무리는 뺀다', () => {
    const groups = lookByGroup([
      { ref: 'light.strength', group: '후처리' },
      { ref: 'light.color', group: '빛' },
    ]);
    expect(groups.map(([group]) => group)).toEqual(['빛', '후처리']);
  });

  it('참조를 페이지와 키로 나눈다', () => {
    expect(splitLookRef('toneMapping.exposure')).toEqual(['toneMapping', 'exposure']);
  });
});
