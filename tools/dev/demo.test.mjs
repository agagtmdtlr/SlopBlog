import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_EDIT_PORT, DEMO_PORT, DemoError, changedContents, demoChoices, demoRoot, firstQuery, isModeToggle, parseDemoArgs, pickPr, portOf, readCommand } from './demo.mjs';

const pr = (number, updatedAt, isCrossRepository = false) => ({ number, title: `PR ${number}`, updatedAt, isCrossRepository });

describe('PR 보기 원클릭 실행기', () => {
  it('번호가 없으면 가장 최근에 바뀐 PR, 있으면 그 PR을 고른다. 포크 PR은 뺀다', () => {
    const choices = demoChoices([pr(1, '2026-12-01T00:00:00Z'), pr(2, '2026-12-03T00:00:00Z'), pr(3, '2026-12-04T00:00:00Z', true)]);
    expect(choices.map((item) => item.number)).toEqual([2, 1]);
    expect(pickPr(choices).number).toBe(2);
    expect(pickPr(choices, 1).number).toBe(1);
    expect(() => pickPr(choices, 3)).toThrow(DemoError);
    expect(() => pickPr([])).toThrow('열린 PR이 없습니다');
  });

  it('인자는 PR 번호, --edit, --no-open만 받는다', () => {
    expect(parseDemoArgs([])).toEqual({ number: null, open: true, edit: false, tab: false });
    expect(parseDemoArgs(['#188', '--no-open'])).toEqual({ number: 188, open: false, edit: false, tab: false });
    expect(parseDemoArgs(['238', '--edit'])).toEqual({ number: 238, open: true, edit: true, tab: false });
    expect(() => parseDemoArgs(['meadow'])).toThrow(DemoError);
  });

  it('창의 빈 줄은 지금 PR 다시 받기, 숫자는 그 PR', () => {
    expect(readCommand('', 188)).toBe(188);
    expect(readCommand(' #12 ', 188)).toBe(12);
    expect(readCommand('abc', 188)).toBeNull();
  });

  it('창의 E는 빌드 보기와 편집기 보기를 바꾼다. 편집기 보기는 빌드 미리 보기와 다른 포트다', () => {
    expect(isModeToggle(' e ')).toBe(true);
    expect(isModeToggle('E')).toBe(true);
    expect(isModeToggle('edit')).toBe(false);
    expect(readCommand('e', 188)).toBeNull();
    expect(portOf(false)).toBe(DEMO_PORT);
    expect(portOf(true)).toBe(DEMO_EDIT_PORT);
    expect(DEMO_EDIT_PORT).not.toBe(25180);
  });

  it('PR이 바꾼 콘텐츠만 주소로 알린다 (메인 페이지와 등록부에 없는 것은 뺀다)', () => {
    const registry = "  home: () => import('./home').then((m) => m.a),\n  meadow: () => import('./meadow').then((m) => m.b),\n  'box-stack': () => import('./box-stack').then((m) => m.c),\n";
    const files = ['src/content/box-stack/index.ts', 'src/content/box-stack/a.ts', 'src/content/home/contents.json', 'src/content/secret/index.ts', 'docs/README.md'];
    expect(changedContents(files, registry)).toEqual(['box-stack']);
  });

  it('바꾼 콘텐츠가 하나면 그 콘텐츠를, 없거나 여럿이면 메인 페이지를 연다', () => {
    expect(firstQuery(['materials'])).toBe('?content=materials');
    expect(firstQuery([])).toBe('');
    expect(firstQuery(['meadow', 'spheres'])).toBe('');
    expect(firstQuery(['materials'], true)).toBe('?content=materials&edit');
    expect(firstQuery([], true)).toBe('?edit');
    expect(firstQuery(['meadow', 'spheres'], true, 'editor.html')).toBe('editor.html');
    expect(firstQuery([], false, 'editor.html')).toBe('');
  });

  it('전용 폴더는 원래 폴더 옆에 둔다', () => {
    expect(demoRoot(join('D:', 'Repo'))).toBe(join('D:', 'Repo-demo'));
  });
});
