// 편집기 값 파일(tuning.json·layout.json·terrain.json)을 값 단위로 3방향 병합한다 (docs/tools/editor/publish.md "main이 앞서 있을 때").
// 줄 병합은 옆 줄에 값 하나만 더해져도 부딪힌다. 여기서는 튜닝은 페이지.키, 배치는 카메라 칸·오브젝트 id.칸이 한 값이다 (벡터는 통째로).
//   - 서로 다른 값을 고쳤으면 둘 다 살린다. 같은 값을 똑같이 고쳤으면 그대로다.
//   - 같은 값을 다르게 고쳤으면 충돌(`conflicts`)로 알리고, 고른 쪽(`choices`)이 있으면 그것을 쓴다. 정하지 않은 값은 이쪽(mine)을 넣어 둔다.
//   - 저쪽에서 없앤 값은 이쪽이 고쳤어도 없앤다: 코드의 스키마에서 빠진 값이다 (`dropped`).
// git 병합 드라이버로도 쓴다 (.gitattributes `merge=editor-values`, tools/git/setup.mjs): node tools/tuning/mergeValues.mjs %O %A %B %P
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatValueFile } from './save.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isIdList = (v) => Array.isArray(v) && v.every((item) => isObject(item) && typeof item.id === 'string');
const byId = (list) => Object.fromEntries((list ?? []).map((item) => [item.id, item]));
/** id 목록인 맨 위 값 (배치·씬 파일의 오브젝트, 씬 파일의 재질): id마다 칸별로 합친다 */
const ID_LISTS = ['objects', 'materials'];
/** 이 깊이까지는 칸별로 나눠 본다. 그 아래는 통째로 한 값이다 */
const depthOf = (path) => (ID_LISTS.includes(path[0]) ? 3 : 2);

/**
 * 세 값 묶음을 병합한다: { merged, conflicts: [{ path, base, mine, theirs }], dropped: [path] }.
 * `keepMissing`은 저장할 때 쓴다: 저쪽(파일)에 없는 값은 없앤 것이 아니라 아직 적지 않은 것이다.
 * `choices`는 경로 → { take: 'mine' | 'theirs', theirs }. 고른 뒤 저쪽 값이 또 바뀌었으면 쓰지 않고 다시 충돌로 알린다.
 */
export function mergeValues(base, mine, theirs, choices = {}, { keepMissing = false } = {}) {
  const conflicts = [];
  const dropped = [];
  const merge = (b, m, t, path) => {
    if (keepMissing && t === undefined) return m;
    if (same(m, t) || same(m, b)) return t;
    if (same(t, b)) return m;
    if (t === undefined) {
      dropped.push(path.join('.'));
      return undefined;
    }
    if (m === undefined) return t;
    if (path.length < depthOf(path)) {
      if (path.length === 1 && ID_LISTS.includes(path[0]) && isIdList(m) && isIdList(t)) return Object.values(fields(isIdList(b) ? byId(b) : {}, byId(m), byId(t), path));
      if (isObject(m) && isObject(t)) return fields(isObject(b) ? b : {}, m, t, path);
    }
    const name = path.join('.');
    const choice = Object.hasOwn(choices, name) ? choices[name] : undefined;
    if (choice && same(choice.theirs, t)) return choice.take === 'theirs' ? t : m;
    conflicts.push({ path: name, base: b, mine: m, theirs: t });
    return m;
  };
  // 차례는 저쪽(main)을 따르고 이쪽에만 있는 것은 뒤에 둔다
  const fields = (b, m, t, path) => {
    const out = {};
    for (const key of new Set([...Object.keys(t), ...Object.keys(m)])) {
      const value = merge(b[key], m[key], t[key], [...path, key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  };
  return { merged: fields(base ?? {}, mine, theirs, []), conflicts, dropped };
}

/** 값 파일 이름에 맞는 글 */
export const formatValues = (file, values) => formatValueFile(file, values);

/** 드라이버: 부딪히지 않으면 병합한 값을, 부딪히면 줄 병합의 충돌 표시를 %A에 쓴다 (손으로 풀게) */
function main([basePath, minePath, theirsPath, file]) {
  try {
    const [base, mine, theirs] = [basePath, minePath, theirsPath].map((path) => JSON.parse(readFileSync(path, 'utf8')));
    const { merged, conflicts } = mergeValues(base, mine, theirs);
    if (conflicts.length === 0) {
      writeFileSync(minePath, formatValues(file, merged));
      return 0;
    }
    console.error(`${file}: 두 브랜치가 같은 값을 다르게 바꿨습니다: ${conflicts.map((c) => `${c.path} (이쪽 ${JSON.stringify(c.mine)}, 저쪽 ${JSON.stringify(c.theirs)})`).join(', ')}`);
  } catch (error) {
    console.error(`${file}: 값 단위로 병합하지 못해 줄로 병합합니다 (${error.message})`);
  }
  try {
    execFileSync('git', ['merge-file', '-L', '이쪽', '-L', '갈라진 때', '-L', '저쪽', minePath, basePath, theirsPath], { windowsHide: true, stdio: 'ignore' });
  } catch {
    return 1;
  }
  return 1; // 줄로는 합쳐졌어도 같은 값이 갈렸으니 사람이 본다
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
