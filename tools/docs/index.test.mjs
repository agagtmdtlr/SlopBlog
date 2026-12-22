// 문서 색인 만들기·찾기·합치기와 큰 문서 알림
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildIndex, entries, fallbackLine, findEntries, indexLine, joinTables, KEYWORD_LIMIT, mergeRows, splitTables } from './index.mjs';
import { oversized, report } from './size.mjs';

const docs = mkdtempSync(join(tmpdir(), 'docs-index-'));
afterAll(() => rmSync(docs, { recursive: true, force: true }));
const write = (path, text) => {
  mkdirSync(join(docs, path, '..'), { recursive: true });
  writeFileSync(join(docs, path), text);
};
write('README.md', '# 문서 색인\n');
write('rules.md', '# 규칙\n\n<!-- 색인: 지켜야 할 규칙 -->\n');
write('content/a.md', '# A 씬\n\n<!-- 색인: 가 | `content/a/`, 공 -->\n\n글\n');
write('content/b.md', '# B 씬 (`?content=b`)\r\n\r\n[물리](../lib/x.md)로 | 놀이\r\n');
write('lib/render.md', '# 렌더\n\n<!-- 색인: 렌더 | `lib/render/` -->\n');
write('lib/render/part.md', '# 부분\n\n허브가 가리킨다\n');
write('lib/render/post.md', '# 후처리\n\n<!-- 색인: 후처리 | `post/` -->\n');

const README = `# 문서 색인

## 전체

| 문서 | 내용 |
|---|---|
| [rules.md](rules.md) | 옛 말 |

## 엔진과 공용 모듈

| 기능 | 키워드 | 문서 |
|---|---|---|
| 후처리 | \`post/\` | [lib/render/post.md](lib/render/post.md) |
| 지움 | 없는 문서 | [lib/gone.md](lib/gone.md) |

## 콘텐츠

| 기능 | 키워드 | 문서 |
|---|---|---|

## 문서 관리

| 다른 표 | 그대로 |
|---|---|
| 손으로 | 쓴다 |
`;

describe('색인 줄', () => {
  it('이름과 키워드, 또는 내용만 읽는다', () => {
    expect(indexLine('# A\r\n\r\n<!-- 색인: 가 | 나, 다 -->\r\n')).toEqual({ name: '가', text: '나, 다' });
    expect(indexLine('# A\n\n<!-- 색인: 계획: 내용 -->\n')).toEqual({ text: '계획: 내용' });
    expect(indexLine('# A\n\n글\n')).toBeUndefined();
  });

  it('줄이 없으면 제목과 첫 문단으로 만들고 표를 깨지 않는다', () => {
    expect(fallbackLine('# B 씬 (`?content=b`)\n\n[물리](x.md)로 | 놀이\n')).toEqual({ name: 'B 씬', text: '물리로 · 놀이' });
    expect([...fallbackLine(`# B\n\n${'가'.repeat(300)}\n`).text]).toHaveLength(KEYWORD_LIMIT);
  });
});

describe('색인 만들기', () => {
  const built = buildIndex(README, entries(docs));

  it('있던 행은 자리를 지키고, 새 문서는 끝에 붙고, 지운 문서는 빠지고, 다른 표는 그대로다', () => {
    const { tables } = splitTables(built);
    expect(tables.get('전체')).toEqual(['| [rules.md](rules.md) | 지켜야 할 규칙 |']);
    expect(tables.get('엔진과 공용 모듈')).toEqual(['| 후처리 | `post/` | [lib/render/post.md](lib/render/post.md) |', '| 렌더 | `lib/render/` | [lib/render.md](lib/render.md) |']);
    expect(tables.get('콘텐츠')).toEqual(['| 가 | `content/a/`, 공 | [content/a.md](content/a.md) |', '| B 씬 | 물리로 · 놀이 | [content/b.md](content/b.md) |']);
    expect(built).toContain('| 손으로 | 쓴다 |');
  });

  it('다시 만들어도 같고, 가르고 이으면 그대로다', () => {
    expect(buildIndex(built, entries(docs))).toBe(built);
    const { rest, tables } = splitTables(README);
    expect(joinTables(rest, tables)).toBe(README);
  });

  it('말을 모두 담은 문서만 찾는다', () => {
    expect(findEntries(entries(docs), ['공']).map(({ path }) => path)).toEqual(['content/a.md']);
    expect(findEntries(entries(docs), ['LIB', 'post']).map(({ path }) => path)).toEqual(['lib/render/post.md']);
    expect(findEntries(entries(docs), ['없는말'])).toEqual([]);
  });
});

describe('표 행 병합', () => {
  const row = (id, text) => `| ${id} | ${text} | [${id}.md](${id}.md) |`;
  it('한쪽만 고친 행·더한 행·지운 행을 따르고 충돌하지 않는다', () => {
    const base = [row('a', 1), row('b', 1), row('c', 1)];
    const ours = [row('a', 2), row('b', 1), row('c', 1), row('d', 1)];
    const theirs = [row('a', 3), row('b', 2), row('e', 1)];
    expect(mergeRows(base, ours, theirs)).toEqual([row('a', 2), row('b', 2), row('d', 1), row('e', 1)]);
  });
});

describe('큰 문서 알림', () => {
  it('넘은 문서만 큰 것부터 정한 꼴로 알린다', () => {
    write('lib/big.md', 'x'.repeat(50));
    write('lib/bigger.md', 'x'.repeat(60));
    const big = oversized(docs, 45).filter(({ file }) => file.startsWith('docs/lib/big'));
    expect(report(big, { limit: 45 })).toEqual(['한도를 넘은 문서: 2개 (한도 45바이트)', 'docs/lib/bigger.md 60바이트 (+15)', 'docs/lib/big.md 50바이트 (+5)']);
    expect(report(big, { limit: 45, github: true })[3]).toMatch(/^::warning file=docs\/lib\/bigger\.md::/);
    expect(report([])).toEqual(['한도를 넘은 문서: 0개 (한도 24000바이트)']);
  });
});
