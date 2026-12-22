// 크기를 넘은 문서를 알린다: npm run doc:size (docs/README.md "문서 관리"). 알리기만 하고 언제나 0으로 끝난다.
// 크기를 테스트로 막으면 저마다 한도 안이던 PR 둘이 합쳐져 넘을 때 잘못 없는 PR이 멈춘다. 넘은 문서는 따로 나누는 PR을 만든다.
// 출력 (첫 줄은 늘 개수, 그 아래 큰 것부터 한 줄에 하나):
//   한도를 넘은 문서: 1개 (한도 24000바이트)
//   docs/lib/render.md 24310바이트 (+310)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allDocs } from './index.mjs';

const docsRoot = fileURLToPath(new URL('../../docs/', import.meta.url));

/** 문서 하나의 크기 한도 (바이트). 넘으면 `<영역>/<기능>/<주제>.md`로 나눈다 */
export const DOC_BYTES_LIMIT = 24_000;

/** 한도를 넘은 문서 [{ file, bytes }] (저장소 기준 경로, 큰 것부터) */
export function oversized(docs = docsRoot, limit = DOC_BYTES_LIMIT) {
  return allDocs(docs)
    .map((path) => ({ file: `docs/${path}`, bytes: Buffer.byteLength(readFileSync(join(docs, path), 'utf8').replaceAll('\r\n', '\n')) }))
    .filter(({ bytes }) => bytes > limit)
    .sort((a, b) => b.bytes - a.bytes);
}

export function report(big, { limit = DOC_BYTES_LIMIT, github = false } = {}) {
  const lines = [`한도를 넘은 문서: ${big.length}개 (한도 ${limit}바이트)`, ...big.map(({ file, bytes }) => `${file} ${bytes}바이트 (+${bytes - limit})`)];
  // GitHub Actions에서는 PR에 경고로도 보인다
  if (github) lines.push(...big.map(({ file, bytes }) => `::warning file=${file}::문서가 ${bytes}바이트로 한도 ${limit}을 넘었습니다. 병합은 막지 않습니다. 따로 PR로 나눕니다`));
  return lines;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(report(oversized(), { github: process.env.GITHUB_ACTIONS === 'true' }).join('\n'));
