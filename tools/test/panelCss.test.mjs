import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 디버그 패널의 이름과 값이 다시 잘리지 않게 스타일을 지킨다 (docs/lib/profiler/debugPanel.md "잘리지 않는 구조").
 * 브라우저가 없어 실제 폭은 재지 못한다. 대신 자르는 스타일이 들어오는 것과, 줄바꿈 규칙이 빠진 글 자리를 막는다.
 * Vitest가 CSS를 빈 글로 바꾸므로 파일로 읽는다.
 */
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** 가장 안쪽 규칙의 고르개와 선언 */
const rulesOf = (css) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    body,
  }));

const CUTTING = /text-overflow|line-clamp|white-space:\s*(nowrap|pre)\s*(;|$)|overflow(-x|-y)?:[^;]*(hidden|clip)|(^|[\s;])(max-)?height:/;
/** 글이 없는 예산 막대. 풍선은 패널 밖에 떠서 저절로 늘어난다 */
const NO_TEXT = ['.profile-budget'];

/** 묶음 안에서 글을 자를 수 있는 고르개 */
const cuttingSelectors = (css) =>
  rulesOf(css)
    .filter((rule) => CUTTING.test(rule.body))
    .flatMap((rule) => rule.selectors)
    .filter((s) => s.includes('.profile-') && !s.includes('.profile-tip') && !NO_TEXT.includes(s));

describe('디버그 패널 스타일', () => {
  const css = read('src/style.css');

  it('묶음 안 요소에 글을 자르는 스타일을 쓰지 않는다', () => {
    expect(cuttingSelectors(css)).toEqual([]);
  });

  it('검사가 헛돌지 않는다: 전에 지표를 자르던 규칙을 잡는다', () => {
    expect(cuttingSelectors('/* 값 */ .profile-value { overflow: hidden; text-overflow: ellipsis; }\n.profile-line { height: 24px; }\n.profile-budget { height: 3px; }')).toEqual(['.profile-value', '.profile-line']);
    expect(cuttingSelectors('.profile-row > .profile-name { white-space: nowrap }\n.profile-line { min-height: 24px; }')).toEqual(['.profile-row > .profile-name']);
  });

  it('글을 적는 자리는 모두 줄바꿈 공통 규칙에 든다', () => {
    const common = rulesOf(css).find((rule) => rule.selectors.includes('.profile-value') && rule.body.includes('overflow-wrap: anywhere'));
    expect(common?.body).toMatch(/min-width: 0;[\s\S]*white-space: pre-wrap;/);
    // 글을 적지 않고 다른 요소를 담기만 하는 것. 새 요소에 글을 적으면 여기가 아니라 공통 규칙에 더한다
    const boxes = ['profile-group', 'profile-group-head', 'profile-group-body', 'profile-budget', 'profile-cells', 'profile-cell', 'profile-rows', 'profile-row'];
    const made = new Set([...read('src/lib/profiler/panelView.ts').matchAll(/element\('\w+', '([\w-]+)'/g)].map((m) => m[1]));
    for (const box of boxes) expect(made, box).toContain(box);
    expect([...made].filter((name) => !boxes.includes(name) && !common.selectors.includes(`.${name}`))).toEqual([]);
  });
});
