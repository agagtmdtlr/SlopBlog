// 문서 한 절만 읽기 (docs/README.md의 "문서 관리"). 큰 문서를 통째로 읽지 않고 목차 → 필요한 절만 꺼낸다.
//   npm run doc -- <문서>            절 목차: 줄 번호, 제목, 크기
//   npm run doc -- <문서> "<절>"     그 절만 (제목부터 같은 높이 이하의 다음 제목 전까지)
//   npm run doc -- --find <말…>      문서 색인에서 그 말이 모두 든 행만 (색인을 통째로 읽지 않는다)
// <문서>는 저장소 기준(`docs/tools/editor.md`)이나 docs 기준(`tools/editor.md`) 경로. 나눈 문서(<기능>/<주제>.md)도 함께 찾는다.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entries, findEntries } from './index.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** 문서 경로를 저장소 기준 절대 경로로. 없으면 undefined */
export function resolveDoc(name, base = root) {
  const tries = [name, `${name}.md`, join('docs', name), join('docs', `${name}.md`)];
  return tries.map((path) => join(base, path)).find((path) => existsSync(path) && path.endsWith('.md'));
}

/** 나눈 문서까지: <기능>.md면 <기능>/*.md도 */
export function withSplits(file) {
  const folder = file.replace(/\.md$/, '');
  if (!existsSync(folder)) return [file];
  return [file, ...readdirSync(folder).filter((name) => name.endsWith('.md')).sort().map((name) => join(folder, name))];
}

/** 제목 목록: { line(1부터), level, title, bytes(절 전체) } */
export function headings(text) {
  const lines = text.split(/\r?\n/);
  const found = [];
  let fence = false;
  lines.forEach((line, index) => {
    if (line.startsWith('```')) fence = !fence;
    const match = !fence && /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) found.push({ line: index + 1, level: match[1].length, title: match[2].trim() });
  });
  return found.map((heading, index) => {
    const next = found.slice(index + 1).find((other) => other.level <= heading.level);
    const end = next ? next.line - 1 : lines.length;
    return { ...heading, bytes: Buffer.byteLength(lines.slice(heading.line - 1, end).join('\n')) };
  });
}

/** 절 하나의 글. 제목이 없으면 굵은 글씨로 시작하는 문단(`**이름**`, `- **이름:**`)을 찾는다. 못 찾으면 undefined */
export function section(text, name) {
  const lines = text.split(/\r?\n/);
  const all = headings(text);
  const heading = all.find((h) => h.title === name) ?? all.find((h) => h.title.includes(name));
  if (heading) {
    const next = all.find((other) => other.line > heading.line && other.level <= heading.level);
    return lines.slice(heading.line - 1, next ? next.line - 1 : lines.length).join('\n').trimEnd();
  }
  const start = lines.findIndex((line) => /^\s*(?:[-*]\s+|\d+\.\s+)?\*\*/.test(line) && line.includes(`**${name}`));
  if (start < 0) return undefined;
  const indent = /^\s*/.exec(lines[start])[0].length;
  const isItem = /^\s*(?:[-*]|\d+\.)\s/.test(lines[start]);
  let end = start + 1;
  while (end < lines.length && lines[end].trim() !== '') {
    const ownIndent = /^\s*/.exec(lines[end])[0].length;
    if (isItem && ownIndent <= indent && /^\s*(?:[-*]|\d+\.)\s/.test(lines[end])) break;
    if (/^#{1,6}\s/.test(lines[end])) break;
    end += 1;
  }
  return lines.slice(start, end).join('\n').trimEnd();
}

function main(args) {
  if (args[0] === '--find') {
    const words = args.slice(1).flatMap((arg) => arg.split(/\s+/)).filter(Boolean);
    const found = words.length > 0 ? findEntries(entries(), words) : [];
    for (const { path, section, name, text } of found) console.log(`docs/${path}  ${section === '전체' ? '' : `${name}: `}${text}`);
    if (found.length === 0) console.log(words.length > 0 ? `색인에 "${words.join(' ')}"이 든 문서가 없다. 다른 말로 찾거나 docs/README.md를 본다` : 'npm run doc -- --find <말…>');
    return found.length > 0 ? 0 : 1;
  }
  const [name, wanted] = args;
  if (!name) {
    console.log('npm run doc -- <문서> ["<절>"]   (예: npm run doc -- tools/editor.md "튜닝"), 문서 찾기: npm run doc -- --find <말…>');
    return 1;
  }
  const file = resolveDoc(name);
  if (!file) {
    console.error(`문서를 찾지 못했다: ${name}`);
    return 1;
  }
  const files = withSplits(file);
  if (!wanted) {
    for (const path of files) {
      const text = readFileSync(path, 'utf8');
      console.log(`${relative(root, path).replaceAll('\\', '/')} (${Buffer.byteLength(text)}B)`);
      for (const h of headings(text)) console.log(`${String(h.line).padStart(5)}  ${'  '.repeat(h.level - 1)}${h.title}  (${h.bytes}B)`);
    }
    return 0;
  }
  for (const path of files) {
    const found = section(readFileSync(path, 'utf8'), wanted);
    if (found !== undefined) {
      if (path !== file) console.log(`(${relative(root, path).replaceAll('\\', '/')})`);
      console.log(found);
      return 0;
    }
  }
  console.error(`"${wanted}" 절이 없다. 목차: npm run doc -- ${name}`);
  return 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
