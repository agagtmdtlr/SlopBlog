import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditError, editQuery, editUrl, isOriginalFolder, parseArgs, prToDemo, registeredContents, sceneContents, startPage } from './edit.mjs';

const contents = [
  { open: { content: 'meadow' } },
  { open: { url: 'https://example.com' } },
];

describe('편집기 한 줄 실행기', () => {
  it('원래 폴더가 열린 PR의 브랜치면 PR 편집기 보기로 넘기고, 그 밖에는 하던 대로 연다', () => {
    const root = join('D:', 'GameBlog');
    const original = { top: root, mainRoot: root, branch: 'claude/x' };
    const options = parseArgs([]);
    const find = (branch) => (branch === 'claude/x' ? { number: 238 } : null);
    expect(prToDemo(original, options, find)).toBe(238);
    expect(prToDemo({ ...original, branch: 'claude/no-pr' }, options, find)).toBeNull();
    expect(prToDemo({ ...original, branch: 'main' }, options, find)).toBeNull();
    expect(prToDemo({ ...original, top: join('D:', 'GameBlog-wt', 'x') }, options, find)).toBeNull();
    expect(prToDemo(original, parseArgs(['--topic', 'x']), find)).toBeNull();
    expect(prToDemo(original, options, () => {
      throw new Error('gh 로그인 없음');
    })).toBeNull();
  });

  it('원래 폴더와 작업 워크트리를 가른다 (PR 브랜치를 받아 둔 원래 폴더는 main을 합치지 않는다)', () => {
    expect(isOriginalFolder({ top: join('D:', 'GameBlog'), mainRoot: join('D:', 'GameBlog') })).toBe(true);
    expect(isOriginalFolder({ top: join('D:', 'GameBlog-wt', 'x'), mainRoot: join('D:', 'GameBlog') })).toBe(false);
  });

  it('인자를 읽는다: 콘텐츠 이름, --topic, --no-open', () => {
    expect(parseArgs([])).toEqual({ id: null, topic: null, open: true, mode: null, tab: false });
    expect(parseArgs(['meadow', '--topic', 'grass', '--no-open'])).toEqual({ id: 'meadow', topic: 'grass', open: false, mode: null, tab: false });
    expect(parseArgs(['planet', '--mode', 'sculpt'])).toMatchObject({ id: 'planet', mode: 'sculpt' });
    expect(() => parseArgs(['planet', '--mode', 'paint'])).toThrow('모르는 도구');
    expect(() => parseArgs(['--mode'])).toThrow(EditError);
    expect(() => parseArgs(['home', '--layout'])).toThrow('모르는 옵션');
    expect(() => parseArgs(['--view'])).toThrow('모르는 옵션');
    expect(() => parseArgs(['--topic'])).toThrow(EditError);
    expect(() => parseArgs(['--wat'])).toThrow(/모르는 옵션/);
  });

  it('contents.json의 open으로 씬·메인 편집기 주소를 만든다', () => {
    expect(editQuery(contents, 'home')).toBe('?edit');
    expect(editQuery(contents, 'meadow')).toBe('?content=meadow&edit');
    expect(editUrl(25180, '?content=meadow&edit')).toBe('http://localhost:25180/?content=meadow&edit');
  });

  it('이름이 없으면 씬 목록, 탭을 줬거나 씬 목록이 없는 폴더면 메인 페이지 편집기를 연다', () => {
    const root = mkdtempSync(join(tmpdir(), 'edit-start-'));
    try {
      expect(startPage(root)).toBe('?edit');
      writeFileSync(join(root, 'editor.html'), '');
      expect(editUrl(25173, startPage(root))).toBe('http://localhost:25173/editor.html');
      expect(startPage(root, 'objects')).toBe('?edit&mode=objects');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('모르는 이름이면 고를 수 있는 이름을 보여 주고 멈춘다', () => {
    expect(() => editQuery(contents, 'nope')).toThrow('고를 수 있는 이름: home, meadow');
    expect(() => editQuery(contents, 'nope', { registered: ['home', 'meadow', 'planet'] })).toThrow('고를 수 있는 이름: home, meadow, planet');
  });

  it('목록에 없는 등록 콘텐츠도 열고, 탭을 골라 연다', () => {
    expect(editQuery(contents, 'planet', { registered: ['planet'], mode: 'sculpt' })).toBe('?content=planet&edit&mode=sculpt');
    expect(editQuery(contents, 'home', { mode: 'objects' })).toBe('?edit&mode=objects');
  });

  it('등록부에서 콘텐츠 id를 읽는다 (작은 행성 포함)', () => {
    const ids = registeredContents(readFileSync(new URL('../../src/content/index.ts', import.meta.url), 'utf8'));
    expect(ids).toContain('planet');
    expect(ids).toContain('box-stack');
    expect(ids).toContain('home');
  });

  it('편집기에서 만든 씬도 연다 (씬 파일이 있는 폴더만)', () => {
    const root = mkdtempSync(join(tmpdir(), 'edit-scenes-'));
    try {
      expect(sceneContents(root)).toEqual([]);
      for (const id of ['tiny-garden', 'attic']) {
        mkdirSync(join(root, 'src/content/scenes', id), { recursive: true });
        writeFileSync(join(root, 'src/content/scenes', id, 'scene.json'), '{}');
      }
      mkdirSync(join(root, 'src/content/scenes/empty'), { recursive: true });
      expect(sceneContents(root)).toEqual(['attic', 'tiny-garden']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
