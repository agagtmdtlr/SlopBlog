import { describe, expect, it } from 'vitest';
import { headings, resolveDoc, section } from './doc.mjs';

const text = ['# 제목', '', '머리말', '', '## 하나', '', '- **굵은 이름:** 첫 줄', '  이어지는 줄', '- **다른 이름:** 둘째', '', '### 하나 안', '안쪽', '', '```', '## 코드 안 제목', '```', '', '## 둘', '끝'].join('\n');

describe('문서 절 읽기 (npm run doc)', () => {
  it('제목 목록은 줄 번호와 높이를 주고 코드 블록 안의 #은 세지 않는다', () => {
    expect(headings(text).map(({ line, level, title }) => [line, level, title])).toEqual([
      [1, 1, '제목'],
      [5, 2, '하나'],
      [11, 3, '하나 안'],
      [18, 2, '둘'],
    ]);
  });

  it('절은 같은 높이 이하의 다음 제목 전까지다', () => {
    const one = section(text, '하나');
    expect(one.startsWith('## 하나')).toBe(true);
    expect(one).toContain('### 하나 안');
    expect(one).not.toContain('## 둘');
    expect(section(text, '둘')).toBe('## 둘\n끝');
  });

  it('정확한 제목이 먼저, 없으면 이름이 든 제목', () => {
    expect(section(text, '하나 안')?.startsWith('### 하나 안\n안쪽')).toBe(true);
    expect(section(text, '안')?.startsWith('### 하나 안')).toBe(true);
    expect(section(text, '하나')?.startsWith('## 하나\n')).toBe(true);
  });

  it('제목이 없으면 굵은 글씨 문단을 그 항목만 꺼낸다', () => {
    expect(section(text, '굵은 이름')).toBe('- **굵은 이름:** 첫 줄\n  이어지는 줄');
    expect(section(text, '없는 절')).toBeUndefined();
  });

  it('줄 끝이 CRLF여도 (Windows에서 받은 문서) 같은 목차와 절을 준다', () => {
    const crlf = text.replaceAll('\n', '\r\n');
    expect(headings(crlf)).toEqual(headings(text));
    expect(section(crlf, '하나')).toBe(section(text, '하나'));
    expect(section(crlf, '굵은 이름')).toBe(section(text, '굵은 이름'));
  });

  it('docs 기준 경로와 저장소 기준 경로를 모두 받는다', () => {
    expect(resolveDoc('tools/editor.md')).toMatch(/docs[\\/]tools[\\/]editor\.md$/);
    expect(resolveDoc('docs/rules.md')).toMatch(/docs[\\/]rules\.md$/);
    expect(resolveDoc('rules')).toMatch(/docs[\\/]rules\.md$/);
    expect(resolveDoc('없는/문서.md')).toBeUndefined();
  });
});
