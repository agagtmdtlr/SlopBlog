import { describe, expect, it } from 'vitest';
import { OTHER_SECTION, groupPages, sectionOf, sectionProblems } from './sections';
import { Tuning } from './tuning';

const sections = [
  { name: '빛', pages: ['sun', 'lamp'] },
  { name: '후처리', pages: ['post'] },
];

describe('페이지 묶음', () => {
  it('보일 페이지를 묶음 차례로 나누고, 묶음 밖은 맨 뒤 기타에 둔다', () => {
    expect(groupPages(['post', 'lamp', 'camera', 'sun'], sections)).toEqual([
      { name: '빛', ids: ['lamp', 'sun'] },
      { name: '후처리', ids: ['post'] },
      { name: OTHER_SECTION, ids: ['camera'] },
    ]);
    // 광원 보기처럼 일부만 보일 때 빈 묶음은 뺀다
    expect(groupPages(['sun'], sections)).toEqual([{ name: '빛', ids: ['sun'] }]);
  });

  it('묶음이 없으면 머리 없는 한 묶음이다', () => {
    expect(groupPages(['a', 'b'], [])).toEqual([{ name: '', ids: ['a', 'b'] }]);
    expect(groupPages([], [])).toEqual([]);
  });

  it('페이지가 든 묶음을 찾는다', () => {
    expect(sectionOf('lamp', sections)).toBe('빛');
    expect(sectionOf('camera', sections)).toBe(OTHER_SECTION);
  });

  it('모르는 페이지, 두 번 든 페이지, 겹친 이름을 잡는다', () => {
    expect(sectionProblems(['sun', 'lamp', 'post'], sections)).toEqual([]);
    expect(sectionProblems(['sun'], [{ name: '빛', pages: ['sun', 'moon'] }])).toEqual(['빛: 모르는 페이지 moon']);
    expect(sectionProblems(['sun'], [{ name: '빛', pages: ['sun'] }, { name: '해', pages: ['sun'] }])).toEqual(['sun: 빛과 해 두 묶음에 들었다']);
    expect(sectionProblems([], [{ name: '빛', pages: [] }, { name: '빛', pages: [] }])).toEqual(['묶음 이름이 겹친다: 빛']);
  });

  it('튜닝은 틀린 묶음 목록이면 만들 때 멈춘다', () => {
    const pages = { sun: { label: '해', params: { a: { type: 'number', default: 1, min: 0, max: 2 } } } } as const;
    expect(new Tuning('s-ok', 'x.json', pages, { sun: { a: 1 } }, [], [{ name: '빛', pages: ['sun'] }]).sections).toHaveLength(1);
    expect(() => new Tuning('s-bad', 'x.json', pages, { sun: { a: 1 } }, [], [{ name: '빛', pages: ['moon'] }])).toThrow('페이지 묶음');
  });
});
