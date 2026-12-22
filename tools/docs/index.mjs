// 문서 색인: docs/README.md의 표를 각 문서 머리의 `색인` 줄에서 만든다 (docs/README.md "문서 관리", docs/dev/reading.md "색인").
//   npm run doc:index              표를 다시 만들어 docs/README.md에 쓴다. PR을 병합할 때 CI(pr.yml)가 돌리므로 손으로 돌릴 일은 거의 없다
//   npm run doc -- --find <말>     문서들의 색인 줄에서 찾는다 (tools/docs/doc.mjs)
// 색인 줄은 제목 바로 아래 한 줄이다. 여러 PR이 README 한 파일을 함께 고치지 않게 줄을 그 문서에 둔다.
//   <!-- 색인: 기능 이름 | 키워드 -->     dev·engine·lib·tools·content
//   <!-- 색인: 내용 -->                  plans·overview·rules ("전체" 표)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const docsRoot = fileURLToPath(new URL('../../docs/', import.meta.url));

/** 키워드 칸 길이 한도 (글자 수). 색인 줄이 없는 문서의 자동 키워드도 이 길이로 자른다 */
export const KEYWORD_LIMIT = 120;

/** 색인 표의 머리 줄. README에서 이 머리로 시작하는 표만 자동으로 만든다 */
const TABLE_HEAD = /^\| (?:기능 \| 키워드 \| 문서|문서 \| 내용) \|$/;
const WHOLE = '전체';
/** 폴더 → 표가 있는 README 절 */
const SECTION_OF = { dev: '개발 흐름', engine: '엔진과 공용 모듈', lib: '엔진과 공용 모듈', tools: '개발 도구', content: '콘텐츠' };
export const sectionOf = (path) => SECTION_OF[path.split('/')[0]] ?? WHOLE;

const normalize = (text) => text.replaceAll('\r\n', '\n');

/** docs 아래 모든 .md (docs 기준 경로, 이름 차례) */
export function allDocs(docs = docsRoot, folder = '') {
  return readdirSync(join(docs, folder), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return allDocs(docs, path);
      return entry.name.endsWith('.md') ? [path] : [];
    });
}

/** 나눈 문서(`<영역>/<기능>/<주제>.md`)면 그 허브 문서 `<영역>/<기능>.md`의 docs 기준 경로, 아니면 undefined */
export function hubOf(file, docs = docsRoot) {
  const parent = dirname(file);
  return parent !== '.' && existsSync(join(docs, `${parent}.md`)) ? `${parent}.md` : undefined;
}

/** 문서의 색인 줄 { name?, text }. 없으면 undefined */
export function indexLine(doc) {
  const match = /^<!-- 색인: (.+?) -->$/m.exec(normalize(doc));
  if (!match) return undefined;
  const cells = match[1].split(' | ').map((cell) => cell.trim());
  return cells.length > 1 ? { name: cells[0], text: cells.slice(1).join(', ') } : { text: cells[0] };
}

/** 색인 줄이 없는 문서: 제목과 첫 문단으로 만든다 (줄을 잊어도 병합이 멈추지 않게) */
export function fallbackLine(doc) {
  const lines = normalize(doc).split('\n');
  const title = (lines.find((line) => line.startsWith('# ')) ?? '# 제목 없음').slice(2).trim();
  const paragraph = lines.find((line) => /^[^#\s<|>`-]/.test(line)) ?? '';
  const plain = paragraph.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replaceAll('|', '·');
  const chars = [...plain];
  return { name: title.replace(/\s*\([^)]*\)$/, '').replaceAll('|', '·'), text: chars.length > KEYWORD_LIMIT ? `${chars.slice(0, KEYWORD_LIMIT - 1).join('')}…` : plain };
}

/** 색인에 드는 문서 [{ path, section, name, text, written }]. 나눈 문서는 색인 줄이 있을 때만 든다 (없으면 허브가 가리킨다) */
export function entries(docs = docsRoot) {
  return allDocs(docs).flatMap((path) => {
    if (path === 'README.md') return [];
    const doc = readFileSync(join(docs, path), 'utf8');
    const line = indexLine(doc);
    if (!line && hubOf(path, docs)) return [];
    const { name, text } = { ...fallbackLine(doc), ...line };
    return [{ path, section: sectionOf(path), name, text, written: line !== undefined }];
  });
}

const rowOf = ({ path, section, name, text }) => (section === WHOLE ? `| [${path}](${path}) | ${text} |` : `| ${name} | ${text} | [${path}](${path}) |`);

/** 표의 행이 가리키는 문서 (마지막 링크). 행을 문서별로 맞추는 열쇠다 */
const rowKey = (row) => [...row.matchAll(/\]\(([^)]+)\)/g)].at(-1)?.[1] ?? row;

/**
 * README를 색인 표의 행과 나머지로 가른다: { rest, tables }. tables는 절 이름 → 행 목록이고,
 * rest에는 행 자리마다 자리표 한 줄(`placeholder`)이 남는다.
 */
export function splitTables(readme) {
  const tables = new Map();
  const rest = [];
  let section = '';
  let rows = null;
  for (const line of normalize(readme).split('\n')) {
    if (rows && line.startsWith('| ')) {
      rows.push(line);
      continue;
    }
    rows = null;
    if (line.startsWith('## ')) section = line.slice(3).trim();
    if (/^\|(?:---\|)+$/.test(line) && TABLE_HEAD.test(rest.at(-1) ?? '')) {
      rows = [];
      tables.set(section, rows);
      rest.push(line, placeholder(section));
    } else rest.push(line);
  }
  return { rest: rest.join('\n'), tables };
}

const placeholder = (section) => `| (색인 표: ${section}) |`;

/** splitTables의 반대 */
export function joinTables(rest, tables) {
  let text = rest;
  for (const [section, rows] of tables) text = text.replace(`${placeholder(section)}\n`, () => rows.map((row) => `${row}\n`).join(''));
  return text;
}

/** README의 표를 문서들의 색인 줄로 다시 만든다. 있던 행은 자리를 지키고, 새 문서는 제 표 끝에 붙고, 지운 문서의 행은 빠진다 */
export function buildIndex(readme, list) {
  const { rest, tables } = splitTables(readme);
  for (const [section, rows] of tables) {
    const mine = new Map(list.filter((entry) => entry.section === section).map((entry) => [entry.path, rowOf(entry)]));
    const kept = [...new Set(rows.map(rowKey))].filter((key) => mine.has(key));
    const added = [...mine.keys()].filter((key) => !kept.includes(key));
    tables.set(section, [...kept, ...added].map((key) => mine.get(key)));
  }
  return joinTables(rest, tables);
}

/** 표 행의 3방향 병합 (문서별). 충돌하지 않는다: 양쪽이 고친 행은 이쪽을 쓰고, 바른 값은 병합 뒤 `doc:index`가 문서에서 만든다 */
export function mergeRows(base = [], ours = [], theirs = []) {
  const [o, a, b] = [base, ours, theirs].map((rows) => new Map(rows.map((row) => [rowKey(row), row])));
  const merged = [];
  for (const [key, row] of a) {
    if (row !== o.get(key)) merged.push(row);
    else if (b.has(key)) merged.push(b.get(key));
  }
  for (const [key, row] of b) if (!a.has(key) && !o.has(key)) merged.push(row);
  return merged;
}

/** 색인 줄에서 말을 모두 담은 문서 (이름·키워드·경로, 대소문자 가리지 않음) */
export function findEntries(list, words) {
  const wanted = words.map((word) => word.toLowerCase());
  return list.filter(({ path, name, text }) => {
    const hay = `${name} ${text} ${path}`.toLowerCase();
    return wanted.every((word) => hay.includes(word));
  });
}

function main() {
  const file = join(docsRoot, 'README.md');
  const raw = readFileSync(file, 'utf8');
  const list = entries();
  const next = buildIndex(raw, list);
  for (const { path, written } of list) if (!written) console.log(`${path}: 색인 줄이 없어 제목과 첫 문단으로 만들었다 (<!-- 색인: 이름 | 키워드 -->)`);
  if (next === normalize(raw)) console.log('색인이 그대로다');
  else {
    writeFileSync(file, raw.includes('\r\n') ? next.replaceAll('\n', '\r\n') : next);
    console.log('docs/README.md의 표를 다시 만들었다');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
