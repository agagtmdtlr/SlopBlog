// 값 파일 바로 반영 (docs/dev/workflow.md M22, docs/tools/editor/publish.md).
// 원래 폴더(main) 서버의 편집기가 저장한 값 파일(tuning.json·layout.json·terrain.json)만 골라 main에 커밋하고 push한다.
// 원래 폴더의 작업 파일은 건드리지 않는다: 임시 색인으로 origin/main 위에 그 파일만 갈아 끼운 커밋을 만들고,
// push한 뒤 원래 폴더 main을 그 커밋으로 옮기고 그 경로의 색인만 맞춘다. main 잠금 안에서 한다.
// origin/main이 앞서 있으면 먼저 원래 폴더를 맞춘다: 같은 값 파일이 양쪽에서 바뀌었어도 값 단위로 합친다 (`catchUpValues`, mergeValues.mjs).
// 값 파일만 바뀌므로 테스트·빌드 대신 JSON 꼴만 본다 (배포 워크플로가 전체 테스트를 돈다).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LAND_ENV, TaskError, catchUpMain, context, dirtyFiles, fetchOrigin, hasOrigin, newSceneFiles, refreshSameFiles, revParse } from '../git/task.mjs';
import { git, tryGit, tryLock } from '../git/state.mjs';
import { formatValues, mergeValues } from './mergeValues.mjs';
import { LAYOUT_FILE, SCENE_FILE, TERRAIN_FILE, formatLayout, formatScene, formatTerrain, formatTuning, isEditorValueFile } from './save.mjs';

/** 편집기가 저장하는 값 파일인가 */
export const isValueFile = isEditorValueFile;

export class PublishError extends Error {
  /** @param {string} message @param {'busy' | 'conflict' | 'invalid' | 'refused'} reason @param {object[]} [conflicts] 골라야 할 값 { file, path, mine, theirs } */
  constructor(message, reason, conflicts) {
    super(message);
    this.reason = reason;
    if (conflicts) this.conflicts = conflicts;
  }
}

/**
 * 원래 폴더에서 커밋 안 한 값 파일 (반영할 것). 줄 끝만 다른 것은 바뀐 것이 아니다.
 * 편집기에서 새로 만든 씬 파일(`SCENE_FILE`)은 아직 git이 모르는 파일이어도 담는다 (다른 새 파일은 담지 않는다).
 */
export function pendingValueFiles(root) {
  const files = [...dirtyFiles(root, { untracked: false }).filter(isValueFile), ...newSceneFiles(root)];
  const unchanged = refreshSameFiles(root, files);
  return files.filter((file) => !unchanged.includes(file));
}

/** 반영 커밋 메시지: 바뀐 콘텐츠 이름을 적는다 */
export function publishMessage(files) {
  const names = [...new Set(files.filter(isValueFile).map((file) => file.replace(/^src\/content\//, '').replace(/^scenes\//, '').replace(/\/(tuning|layout|terrain|scene)\.json$/, '')))];
  return `Update ${names.join(', ')} values from the editor\n\n${files.map((file) => `- ${file}`).join('\n')}`;
}

/** 저장된 파일이 편집기가 쓰는 꼴인지 본다 (손으로 고쳐 깨졌으면 반영하지 않는다) */
export function validateValueFile(file, text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new PublishError(`${file}: JSON이 아닙니다 (${error.message})`, 'invalid');
  }
  try {
    if (LAYOUT_FILE.test(file)) {
      if (!Array.isArray(data?.objects)) throw new Error('objects 배열이 없다');
      formatLayout(data);
    } else if (TERRAIN_FILE.test(file)) formatTerrain(data);
    else if (SCENE_FILE.test(file)) formatScene(data);
    else formatTuning(data);
  } catch (error) {
    throw new PublishError(`${file}: ${error.message}`, 'invalid');
  }
}

/** 메인 페이지 콘텐츠 목록. 콘텐츠의 값을 반영하면 그 항목의 `updated`를 고친다 (CLAUDE.md "콘텐츠·리소스") */
export const CONTENTS_FILE = 'src/content/home/contents.json';

/**
 * 값 파일이 속한 콘텐츠 id. 한 단계 아래 폴더(`src/content/spheres/holo/`)는 그 폴더 이름이 콘텐츠 id다.
 * 메인 페이지 `src/content/home/…`은 목록에 없어 뺀다.
 */
export const contentIdsOf = (files) => [
  ...new Set(
    files
      .map((file) => /^src\/content\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?\/(tuning|layout|terrain|scene)\.json$/.exec(file))
      .filter((match) => match && match[1] !== 'home')
      .map((match) => match[2] ?? match[1]),
  ),
];

/** 작업한 때 (contents.json 꼴: 로컬 시각 `YYYY-MM-DDTHH:MM`) */
export function updatedStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** contents.json 글에서 `open.content`가 ids인 항목의 `updated`만 바꾼다 (나머지 글 모양은 그대로) */
export function bumpUpdated(text, ids, stamp) {
  const entries = JSON.parse(text).contents ?? [];
  const starts = [...text.matchAll(/"title"\s*:/g)].map((match) => match.index).slice(1); // 첫 "title"은 사이트 이름
  let out = text;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (!ids.includes(entries[i].open?.content) || starts[i] === undefined) continue;
    const from = starts[i];
    const to = starts[i + 1] ?? out.length;
    const part = out.slice(from, to).replace(/("updated"\s*:\s*)"[^"]*"/, `$1"${stamp}"`);
    out = out.slice(0, from) + part + out.slice(to);
  }
  return out;
}

const blobAt = (ref, file, cwd) => tryGit(['rev-parse', '-q', '--verify', `${ref}:${file}`], cwd);

const parseAt = (ref, file, cwd) => {
  const text = tryGit(['show', `${ref}:${file}`], cwd);
  return text === null ? null : JSON.parse(text);
};

/**
 * 반영 안 한 값 파일 중 origin/main에서도 바뀐 것을 값 단위로 합친 결과: { merges: [{ file, mine, text }], conflicts, dropped }.
 * `choices`는 파일 → 값 경로 → { take, theirs } (mergeValues.mjs).
 */
function mergeWithMain(root, choices = {}) {
  const base = revParse('main', root);
  const tip = revParse('origin/main', root) ?? base;
  const out = { merges: [], conflicts: [], dropped: [] };
  if (base === tip) return out;
  for (const file of pendingValueFiles(root)) {
    if (blobAt(base, file, root) === blobAt(tip, file, root)) continue;
    const mine = readFileSync(join(root, file), 'utf8');
    validateValueFile(file, mine);
    const theirs = parseAt(tip, file, root);
    if (theirs === null) throw new PublishError(`main에서 ${file}이 없어졌습니다. 값을 적어 두고 세션에 알립니다`, 'refused');
    const result = mergeValues(parseAt(base, file, root), JSON.parse(mine), theirs, choices[file]);
    out.merges.push({ file, mine, text: formatValues(file, result.merged) });
    out.conflicts.push(...result.conflicts.map((conflict) => ({ file, ...conflict })));
    out.dropped.push(...result.dropped.map((path) => ({ file, path })));
  }
  return out;
}

/**
 * 원래 폴더 main을 origin/main으로 맞춘다. 반영 안 한 값은 새 main의 값과 합쳐 작업 파일에 남는다 (커밋하지 않는다).
 * 같은 값이 다르게 바뀌었으면 아무것도 바꾸지 않고 'conflict' (`conflicts`에 골라야 할 값). main 잠금을 쥐고, origin을 받은 뒤 부른다.
 * 돌려주는 것: { moved: 폴더가 바뀌었는지, merged: 합친 파일, dropped: main에서 없어져 버린 값 }
 */
export function catchUpValues(root, { choices } = {}) {
  const before = revParse('main', root);
  const { merges, conflicts, dropped } = mergeWithMain(root, choices);
  if (conflicts.length > 0) {
    throw new PublishError(`같은 값이 main에서도 다르게 바뀌었습니다: ${conflicts.map((c) => c.path).join(', ')}. 어느 쪽을 쓸지 편집기에서 고릅니다`, 'conflict', conflicts);
  }
  const put = (file, text) => writeFileSync(join(root, file), text, 'utf8');
  if (merges.length > 0) {
    // 빨리 감기가 막히지 않게 잠깐 되돌린다. 도중에 끊겨도 값을 찾을 수 있게 사본을 남긴다
    const backup = join(context(root).dir, 'backup');
    mkdirSync(backup, { recursive: true });
    for (const { file, mine } of merges) writeFileSync(join(backup, file.replace(/\//g, '--')), mine, 'utf8');
    git(['checkout', '-q', 'HEAD', '--', ...merges.map((m) => m.file)], root, { env: LAND_ENV });
  }
  let after;
  try {
    after = catchUpMain(root);
  } catch (error) {
    for (const { file, mine } of merges) put(file, mine);
    throw new PublishError(`원래 폴더 main을 최신으로 맞추지 못했습니다: ${error.message.split('\n')[0]}`, 'refused');
  }
  for (const { file, text } of merges) put(file, text);
  refreshSameFiles(root, merges.map((m) => m.file));
  return { moved: after !== before, merged: merges.map((m) => m.file), dropped };
}

/** 원래 폴더(main)인지 보고 main 잠금 안에서 `run(ctx)`을 한다 */
function withMain(root, branch, run) {
  const ctx = context(root);
  if (ctx.branch !== 'main' || resolve(ctx.top).toLowerCase() !== resolve(ctx.mainRoot).toLowerCase()) {
    throw new PublishError('반영은 원래 폴더(main) 서버에서만 합니다. 작업 워크트리는 커밋 뒤 npm run task:pr', 'refused');
  }
  const lock = tryLock(join(ctx.dir, 'lock'), { branch });
  if (!lock.release) throw new PublishError('다른 도구가 main을 맞추는 중입니다. 조금 뒤 다시 누릅니다', 'busy');
  try {
    return run(ctx);
  } finally {
    lock.release();
  }
}

function receive(root, fetch) {
  try {
    fetch(root);
  } catch (error) {
    if (!(error instanceof TaskError)) throw error;
    throw new PublishError(`원격을 받지 못했습니다: ${error.message}`, 'refused');
  }
}

/** 편집기의 "최신 받기": 원래 폴더를 최신 main에 맞추고 반영 안 한 값은 합쳐 남긴다. 반영은 하지 않는다 */
export function syncValues(root, { choices, fetch = fetchOrigin } = {}) {
  return withMain(root, 'editor:sync', () => {
    receive(root, fetch);
    return catchUpValues(root, { choices });
  });
}

/** 편집기가 보일 상태 (받아 둔 origin/main 기준): { files: 반영할 값 파일, behind: main이 앞선 커밋 수 } */
export function valueStatus(root) {
  return { files: pendingValueFiles(root), behind: Number(tryGit(['rev-list', '--count', 'main..origin/main'], root) ?? 0) };
}

/** origin을 뒤에서 받는다 (개발 서버를 세우지 않게 비동기로). 못 받으면 받아 둔 것을 그대로 쓴다 */
export const fetchInBackground = (root) =>
  new Promise((done) => {
    execFile('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: root, windowsHide: true, timeout: 30_000 }, () => done());
  });

/** push가 밀렸을 때(그사이 main이 또 움직임) 다시 해 보는 횟수 */
const PUSH_TRIES = 3;

/**
 * 원래 폴더의 값 파일 변경을 main에 반영한다. 돌려주는 것: { commit, files, moved, dropped } (반영할 것이 없으면 commit은 null).
 * - 원래 폴더(main)에서만. 잠금이 잡혀 있으면(다른 도구가 main을 맞추는 중) 'busy'.
 * - origin/main이 앞서 있으면 먼저 맞추고(`catchUpValues`) 합친 값을 반영한다. 같은 값이 다르게 바뀌었으면 덮지 않고 'conflict'.
 * - 원래 폴더에 값 파일 밖의 커밋 안 한 변경이 있어도 그것은 담지 않는다.
 */
export function publishValues(root, { choices, log = () => {}, fetch = fetchOrigin, now = new Date() } = {}) {
  return withMain(root, 'editor:publish', () => {
    if (pendingValueFiles(root).length === 0) return { commit: null, files: [] };
    let moved = false;
    const dropped = [];
    for (let attempt = 1; ; attempt++) {
      receive(root, fetch);
      const caught = catchUpValues(root, { choices });
      moved ||= caught.moved;
      dropped.push(...caught.dropped);
      try {
        return { ...publishOnce(root, { log, now }), moved, dropped };
      } catch (error) {
        if (error.reason !== 'busy' || attempt === PUSH_TRIES) throw error;
      }
    }
  });
}

/** 최신으로 맞춘 원래 폴더의 값 파일을 커밋해 push한다 */
function publishOnce(root, { log, now }) {
  let files = pendingValueFiles(root);
  if (files.length === 0) return { commit: null, files };
  const tip = revParse('main', root);
  const texts = files.map((file) => [file, readFileSync(join(root, file), 'utf8')]);
  for (const [file, text] of texts) validateValueFile(file, text);
  // 콘텐츠 값이면 목록의 updated도 같은 커밋에 (원래 폴더의 contents.json을 누가 고치는 중이면 건드리지 않는다)
  const ids = contentIdsOf(files);
  const contentsPath = join(root, CONTENTS_FILE);
  let restore = () => {};
  if (ids.length > 0 && existsSync(contentsPath) && !dirtyFiles(root, { untracked: false }).includes(CONTENTS_FILE)) {
    const before = readFileSync(contentsPath, 'utf8');
    const after = bumpUpdated(before, ids, updatedStamp(now));
    if (after !== before) {
      writeFileSync(contentsPath, after, 'utf8');
      restore = () => writeFileSync(contentsPath, before, 'utf8');
      texts.push([CONTENTS_FILE, after]);
      files = [...files, CONTENTS_FILE];
    }
  }
  const index = join(tmpdir(), `gameblog-publish-${process.pid}-${Date.now()}.index`);
  try {
    return commitAndPush(root, { index, tip, texts, files, log });
  } catch (error) {
    restore();
    throw error;
  } finally {
    rmSync(index, { force: true });
  }
}

/** 임시 색인으로 tip 위에 texts만 갈아 끼운 커밋을 만들어 push하고, 원래 폴더 main과 그 경로의 색인을 맞춘다 */
function commitAndPush(root, { index, tip, texts, files, log }) {
  const env = { GIT_INDEX_FILE: index };
  git(['read-tree', tip], root, { env });
  for (const [file, text] of texts) {
    const blob = git(['hash-object', '-w', '--stdin', `--path=${file}`], root, { input: text });
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${file}`], root, { env });
  }
  const tree = git(['write-tree'], root, { env });
  if (tree === git(['rev-parse', `${tip}^{tree}`], root)) return { commit: null, files: [] };
  const commit = git(['commit-tree', tree, '-p', tip, '-F', '-'], root, { input: publishMessage(files) });
  if (hasOrigin(root)) {
    try {
      git(['push', '--quiet', 'origin', `${commit}:refs/heads/main`], root, { env: LAND_ENV });
    } catch (error) {
      throw new PublishError(`push가 거절되었습니다. 조금 뒤 다시 누릅니다: ${error.message.split('\n')[0]}`, 'busy');
    }
    tryGit(['update-ref', 'refs/remotes/origin/main', commit], root);
  }
  git(['update-ref', '-m', 'editor publish', 'refs/heads/main', commit, tip], root, { env: LAND_ENV });
  // 그 경로의 색인만 새 main에 맞춘다 (작업 파일은 이미 같은 내용이라 깨끗해진다. 그사이 또 저장했으면 남은 변경으로 보인다)
  git(['reset', '-q', 'HEAD', '--', ...files], root, { env: LAND_ENV });
  log(`반영: ${commit.slice(0, 7)} ${files.join(', ')}`);
  return { commit, files };
}
