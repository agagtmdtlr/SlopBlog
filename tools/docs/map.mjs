// 큰 코드 파일의 지도: 최상위 선언과 클래스 메서드의 줄 번호만 찍는다 (docs/README.md의 "문서 관리").
// 큰 파일을 여러 번 잘라 읽지 않고, 지도로 자리를 찾은 뒤 그 줄만 읽는다 (`sed -n 120,180p <파일>`).
//   npm run map -- <파일…>   .md는 절 목차를 찍는다 (npm run doc과 같음)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headings, resolveDoc } from './doc.mjs';

const TOP = /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum|const|let|var)\s+[\w$]+/;
const METHOD = /^ {2}(?:(?:public|private|protected|static|readonly|override|async|get|set)\s+)*#?[\w$]+\s*(?:<[^>]*>)?\s*\(/;
const NOT_METHOD = /^\s*(?:if|for|while|switch|return|catch|function|await|new|typeof|super|this)\b/;

/** 지도 줄: { line, text, method } */
export function mapLines(text) {
  const out = [];
  let inClass = false;
  text.split('\n').forEach((raw, index) => {
    if (TOP.test(raw)) {
      inClass = /\bclass\s/.test(raw) && !raw.trimEnd().endsWith('}');
      out.push({ line: index + 1, text: raw.trim(), method: false });
    } else if (/^\}/.test(raw)) {
      inClass = false;
    } else if (inClass && METHOD.test(raw) && !NOT_METHOD.test(raw)) {
      out.push({ line: index + 1, text: raw.trim(), method: true });
    }
  });
  return out;
}

const short = (text, limit = 110) => {
  const head = text.replace(/\s*\{\s*$/, '').replace(/\s*=>\s*\{?\s*$/, ' =>');
  return head.length > limit ? `${head.slice(0, limit - 1)}…` : head;
};

function main(files) {
  if (files.length === 0) {
    console.log('npm run map -- <파일…>   (예: npm run map -- src/editor/panel.ts)');
    return 1;
  }
  for (const file of files) {
    const doc = file.endsWith('.md') ? resolveDoc(file) : undefined;
    const text = readFileSync(doc ?? file, 'utf8');
    const lines = text.split('\n').length;
    console.log(`${file} (${lines}줄, ${Buffer.byteLength(text)}B)`);
    const entries = doc ? headings(text).map((h) => ({ line: h.line, text: `${'#'.repeat(h.level)} ${h.title}`, method: false })) : mapLines(text);
    for (const entry of entries) console.log(`${String(entry.line).padStart(6)}  ${entry.method ? '  ' : ''}${short(entry.text)}`);
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
