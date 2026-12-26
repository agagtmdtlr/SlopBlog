// 문서(.md) 병합 드라이버 (docs/rules.md "병렬 작업", docs/dev/workflow.md M29).
// 문서 색인·기능 문서는 여러 세션이 같은 자리(표 끝, 절 끝)에 줄을 덧붙여 자주 부딪힌다. 충돌 덩이마다 공통 조상 쪽이 비었으면
// (양쪽이 줄을 덧붙이기만 함) 이쪽 다음 저쪽 차례로 둘 다 살린다. 같은 줄을 서로 바꿨으면 보통 충돌로 남긴다.
// 문서 색인(docs/README.md)의 표는 행을 문서별로 합쳐 부딪히지 않는다 (`mergeIndex`). 표의 바른 값은 병합 뒤 `npm run doc:index`가 만든다 (pr.yml).
// git 병합 드라이버라 로컬 task:sync와 CI(pr.yml)의 병합 모두에서 같게 돈다.
// 등록: .gitattributes의 `*.md merge=docs-append`와 tools/git/setup.mjs가 넣는 git 설정.
//   git이 부르는 꼴: node tools/git/mergeDocs.mjs %O %A %B %L %P   (%A에 결과를 쓴다. 충돌이면 1로 끝난다)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { joinTables, mergeRows, splitTables } from '../docs/index.mjs';

/**
 * diff3 꼴 병합 결과에서, 모든 충돌 덩이의 공통 조상(||||||| 아래) 쪽이 비었는지.
 * 비었으면 양쪽이 같은 자리에 줄을 덧붙이기만 한 것이라 둘 다 살리면 된다. 같은 줄을 서로 바꿨으면 false.
 */
export function additionsOnly(diff3) {
  let state = null;
  let hunks = 0;
  for (const line of diff3.split('\n')) {
    if (line.startsWith('<<<<<<<')) {
      state = 'ours';
      hunks++;
    } else if (state === 'ours' && line.startsWith('|||||||')) state = 'base';
    else if (state === 'ours' && line.startsWith('=======')) return false;
    else if (state === 'base' && line.startsWith('=======')) state = 'theirs';
    else if (state === 'theirs' && line.startsWith('>>>>>>>')) state = null;
    else if (state === 'base' && line.trim() !== '') return false;
  }
  return hunks > 0 && state === null;
}

/**
 * 세 파일을 병합한다: { text, conflict }. 덧붙이기끼리의 충돌은 이쪽 다음 저쪽으로 둘 다 살려 conflict: false.
 * 그 밖의 충돌은 diff3 꼴 표시를 담은 글과 conflict: true.
 */
export function mergeDocs(basePath, oursPath, theirsPath, { markerSize = 7, label = 'doc' } = {}) {
  const merge = (mode) =>
    spawnSync('git', ['merge-file', '-p', mode, `--marker-size=${markerSize}`, '-L', `${label} (이쪽)`, '-L', `${label} (공통 조상)`, '-L', `${label} (저쪽)`, oursPath, basePath, theirsPath], {
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  const diff3 = merge('--diff3');
  if (diff3.status === null || diff3.status < 0) throw new Error(diff3.stderr || 'git merge-file 실패');
  if (diff3.status === 0) return { text: diff3.stdout, conflict: false };
  if (additionsOnly(diff3.stdout)) {
    const union = merge('--union');
    if (union.status === 0) return { text: union.stdout, conflict: false, appended: true };
  }
  return { text: diff3.stdout, conflict: true };
}

/** 문서 색인을 병합한다: 표의 행은 문서별로(`mergeRows`, 충돌 없음), 표 밖의 글은 `mergeDocs`로. 돌려주는 꼴은 `mergeDocs`와 같다 */
export function mergeIndex(basePath, oursPath, theirsPath, options = {}) {
  const [base, ours, theirs] = [basePath, oursPath, theirsPath].map((path) => splitTables(readFileSync(path, 'utf8')));
  const folder = mkdtempSync(join(tmpdir(), 'merge-index-'));
  try {
    const paths = Object.entries({ base, ours, theirs }).map(([name, { rest }]) => {
      const path = join(folder, name);
      writeFileSync(path, rest);
      return path;
    });
    const result = mergeDocs(...paths, options);
    const sections = new Set([...ours.tables.keys(), ...theirs.tables.keys()]);
    const tables = new Map([...sections].map((name) => [name, mergeRows(base.tables.get(name), ours.tables.get(name), theirs.tables.get(name))]));
    return { ...result, text: joinTables(result.text, tables) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const INDEX_PATH = 'docs/README.md';

function main([basePath, oursPath, theirsPath, markerSize, path]) {
  let result;
  try {
    result = (path === INDEX_PATH ? mergeIndex : mergeDocs)(basePath, oursPath, theirsPath, { markerSize: Number(markerSize) || 7, label: path || 'doc' });
  } catch (error) {
    console.error(`문서 병합 드라이버: ${error.message}`);
    return 1;
  }
  writeFileSync(oursPath, result.text);
  if (result.appended) console.error(`${path}: 양쪽이 같은 자리에 덧붙인 줄을 둘 다 살렸습니다`);
  return result.conflict ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
