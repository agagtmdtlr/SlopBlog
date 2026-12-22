// 문서·콘텐츠 목록 병합 드라이버 (M29): 함수와, 실제 git 병합에서 드라이버가 도는지
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { formatContents, mergeContents } from './mergeContents.mjs';
import { additionsOnly, mergeDocs, mergeIndex } from './mergeDocs.mjs';
import { GIT_CONFIG } from './setup.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'mergedrivers-')));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const files = (name, [o, a, b]) => ['O', 'A', 'B'].map((side, i) => {
  const path = join(base, `${name}-${side}`);
  writeFileSync(path, [o, a, b][i]);
  return path;
});

describe('문서 병합 드라이버', () => {
  it('덧붙이기 판정', () => {
    expect(additionsOnly('<<<<<<< a\n- A\n||||||| b\n=======\n- B\n>>>>>>> c\n')).toBe(true);
    expect(additionsOnly('<<<<<<< a\n- A\n||||||| b\n- 처음\n=======\n- B\n>>>>>>> c\n')).toBe(false);
    expect(additionsOnly('그냥 글\n')).toBe(false);
  });

  it('같은 자리 덧붙이기는 이쪽 다음 저쪽으로 둘 다 살린다', () => {
    const [o, a, b] = files('append', ['# 색인\n\n| a |\n', '# 색인\n\n| a |\n| 이쪽 |\n', '# 색인\n\n| a |\n| 저쪽 |\n']);
    expect(mergeDocs(o, a, b)).toEqual({ text: '# 색인\n\n| a |\n| 이쪽 |\n| 저쪽 |\n', conflict: false, appended: true });
  });

  it('같은 줄을 서로 바꾸면 충돌 표시를 남긴다', () => {
    const [o, a, b] = files('edit', ['| a |\n', '| a 이쪽 |\n', '| a 저쪽 |\n']);
    const result = mergeDocs(o, a, b, { label: 'docs/x.md' });
    expect(result.conflict).toBe(true);
    expect(result.text).toContain('<<<<<<< docs/x.md (이쪽)');
  });
});

describe('문서 색인 병합', () => {
  const index = (rows, tail = '끝\n') => `# 문서 색인\n\n## 콘텐츠\n\n| 기능 | 키워드 | 문서 |\n|---|---|---|\n${rows.map(([id, text]) => `| ${id} | ${text} | [content/${id}.md](content/${id}.md) |\n`).join('')}\n${tail}`;

  it('한쪽이 행을 고치고 다른 쪽이 그 아래에 더해도 부딪히지 않는다', () => {
    const [o, a, b] = files('index', [index([['a', '1']]), index([['a', '2']]), index([['a', '1'], ['b', '1']])]);
    expect(mergeDocs(o, a, b).conflict).toBe(true);
    expect(mergeIndex(o, a, b)).toEqual({ text: index([['a', '2'], ['b', '1']]), conflict: false });
  });

  it('표 밖의 같은 줄을 서로 바꾸면 충돌로 남긴다', () => {
    const [o, a, b] = files('index-rest', [index([['a', '1']]), index([['a', '2']], '이쪽\n'), index([['a', '1']], '저쪽\n')]);
    const result = mergeIndex(o, a, b);
    expect(result.conflict).toBe(true);
    expect(result.text).toContain('| a | 2 |');
  });
});

describe('콘텐츠 목록 병합 드라이버', () => {
  const entry = (id, updated, extra = {}) => ({ title: id, added: '2026-12-01', updated, preview: { image: `preview/${id}` }, open: { content: id }, ...extra });
  const doc = (...contents) => ({ title: 'Game Blog', contents });

  it('저장소의 contents.json 꼴을 그대로 다시 쓴다', () => {
    const text = readFileSync(join(repoRoot, 'src/content/home/contents.json'), 'utf8').replace(/\r\n/g, '\n');
    expect(formatContents(JSON.parse(text))).toBe(text);
  });

  it('양쪽이 다른 항목을 고치고 새 항목을 더하면 다 살린다', () => {
    const o = doc(entry('a', '2026-12-01T10:00'), entry('b', '2026-12-01T10:00'));
    const { merged, conflicts } = mergeContents(o, doc(entry('a', '2026-12-02T10:00'), entry('b', '2026-12-01T10:00'), entry('c', '2026-12-02T11:00')), doc(entry('a', '2026-12-01T10:00'), entry('b', '2026-12-03T10:00'), entry('d', '2026-12-03T11:00')));
    expect(conflicts).toEqual([]);
    expect(merged.contents.map((item) => [item.open.content, item.updated])).toEqual([
      ['a', '2026-12-02T10:00'], ['b', '2026-12-03T10:00'], ['c', '2026-12-02T11:00'], ['d', '2026-12-03T11:00'],
    ]);
  });

  it('같은 항목의 updated는 늦은 시각, 다른 칸을 서로 다르게 바꾸면 충돌', () => {
    const o = doc(entry('a', '2026-12-01T10:00'));
    expect(mergeContents(o, doc(entry('a', '2026-12-03T10:00')), doc(entry('a', '2026-12-02T10:00')))).toEqual({ merged: doc(entry('a', '2026-12-03T10:00')), conflicts: [] });
    const clash = mergeContents(o, doc(entry('a', '2026-12-01T10:00', { title: '이쪽' })), doc(entry('a', '2026-12-01T10:00', { title: '저쪽' })));
    expect(clash.conflicts).toEqual(['contents.a.title']);
  });
});

describe('git 병합에서', { timeout: 60_000 }, () => {
  it('.gitattributes와 setup의 설정으로 두 드라이버가 돈다', () => {
    const repo = join(base, 'repo');
    const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'core.autocrlf', 'false');
    for (const [key, value] of Object.entries(GIT_CONFIG)) {
      // 드라이버는 이 저장소의 스크립트를 절대 경로로 부른다 (임시 저장소에는 tools/가 없다)
      git('config', key, value.replace(/tools\/git\//, `${repoRoot.replace(/\\/g, '/')}tools/git/`));
    }
    writeFileSync(join(repo, '.gitattributes'), '*.md merge=docs-append\ncontents.json merge=home-contents\n');
    const write = (file, text) => writeFileSync(join(repo, file), text);
    const contents = (a, b) => formatContents({ title: 'G', contents: [{ title: 'a', updated: a, open: { content: 'a' } }, { title: 'b', updated: b, open: { content: 'b' } }] });
    write('index.md', '# 색인\n\n- 처음\n');
    mkdirSync(join(repo, 'docs'));
    const readme = (...rows) => `## 콘텐츠\n\n| 기능 | 키워드 | 문서 |\n|---|---|---|\n${rows.map(([id, text]) => `| ${id} | ${text} | [${id}.md](${id}.md) |\n`).join('')}`;
    write('docs/README.md', readme(['a', '1']));
    write('contents.json', contents('1', '1'));
    git('add', '.gitattributes', 'index.md', 'contents.json', 'docs/README.md');
    git('commit', '-q', '-m', 'init');
    git('switch', '-q', '-c', 'feature/x');
    write('index.md', '# 색인\n\n- 처음\n- X가 더함\n');
    write('contents.json', contents('2', '1'));
    write('docs/README.md', readme(['a', '1'], ['x', '1']));
    git('commit', '-q', '-am', 'x');
    git('switch', '-q', 'main');
    write('index.md', '# 색인\n\n- 처음\n- main이 더함\n');
    write('contents.json', contents('1', '3'));
    write('docs/README.md', readme(['a', '2']));
    git('commit', '-q', '-am', 'main');
    git('merge', '-q', '--no-edit', 'feature/x');
    expect(readFileSync(join(repo, 'index.md'), 'utf8')).toBe('# 색인\n\n- 처음\n- main이 더함\n- X가 더함\n');
    expect(readFileSync(join(repo, 'contents.json'), 'utf8')).toBe(contents('2', '3'));
    expect(readFileSync(join(repo, 'docs/README.md'), 'utf8')).toBe(readme(['a', '2'], ['x', '1']));
  });
});
