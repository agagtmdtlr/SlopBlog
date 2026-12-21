// 이어서 열 때 최신 main 받기 (docs/dev/environments.md "이어서 열 때 최신 main 받기").
// `npm run edit`이 작업 워크트리의 서버를 띄우기 전에 부른다. 다른 곳에서 반영된 변경 위에서 고치게 하려는 것이다.
//   - 이 워크트리 서버가 이미 떠 있으면 받지 않는다: 열린 편집기가 옛 값을 다시 저장해 받은 값을 덮을 수 있다 (edit.mjs가 판단).
//   - 커밋 안 한 변경이 편집기 저장 파일(tuning.json·layout.json)뿐이면 그 경로만 커밋하고 받는다. 다른 파일이 섞였으면 받지 않고 알린다.
//   - 부딪히면 병합을 되돌려(파일이 충돌 표시로 깨지지 않게) 그대로 열고 task:sync로 풀라고 알린다.
//   - fetch가 안 되면(인터넷 없음) 원래 폴더의 main 기준으로 계속한다.
// 원래 폴더에서 열 때는 `catchUpView`가 main을 origin/main으로 빨리 감고, 반영 안 한 값은 값 단위로 합쳐 남긴다 (실패해도 알리고 연다).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { TaskError, dirtyFiles, fetchOrigin, isAncestor, revParse, syncModules } from '../git/task.mjs';
import { git, tryGit, tryLock } from '../git/state.mjs';
import { catchUpValues } from '../tuning/publish.mjs';
import { isEditorValueFile } from '../tuning/save.mjs';

/** 편집기가 저장하는 파일인가 (tools/tuning/save.mjs가 받는 경로) */
export const isSaveFile = isEditorValueFile;

/** 자동 저장 커밋 메시지 */
export const SAVE_MESSAGE = '편집기 자동 저장';

/** 커밋 안 한 변경을 편집기 저장 파일과 그 밖으로 나눈다 */
export function splitDirty(files) {
  return { saves: files.filter(isSaveFile), others: files.filter((file) => !isSaveFile(file)) };
}

/** 받을 main: 원래 폴더 main이 origin/main보다 뒤처졌으면 origin/main (task:sync와 같은 기준) */
function mainBase(mainRoot) {
  const main = revParse('main', mainRoot);
  const origin = revParse('origin/main', mainRoot);
  return origin && origin !== main && isAncestor(main, origin, mainRoot) ? origin : main;
}

const countBehind = (base, top) => Number(tryGit(['rev-list', '--count', `HEAD..${base}`], top) ?? 0);

/**
 * 작업 워크트리를 최신 main 위로 맞춘다. 멈추지 않고 결과만 돌려준다:
 * { status: 'busy' | 'dirty' | 'current' | 'merged' | 'conflict', behind, committed, files }
 */
export function resumeSync(ctx, { log = console.log, fetch = fetchOrigin } = {}) {
  if (tryGit(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], ctx.top) !== null || existsSync(tryGit(['rev-parse', '--path-format=absolute', '--git-path', 'rebase-merge'], ctx.top) ?? '')) {
    log('이 워크트리가 병합·rebase 도중이라 최신 main을 받지 않습니다. 마저 풀고(git add, git commit) npm run task:sync');
    return { status: 'busy' };
  }
  try {
    fetch(ctx.mainRoot);
  } catch (error) {
    if (!(error instanceof TaskError)) throw error;
    log(`원격을 받지 못해 원래 폴더의 main 기준으로 맞춥니다 (${error.message.split('\n')[0]})`);
  }
  const base = mainBase(ctx.mainRoot);
  const behind = countBehind(base, ctx.top);
  if (behind === 0 || isAncestor(base, 'HEAD', ctx.top)) {
    log(`최신 main(${base.slice(0, 7)}) 위에 있습니다`);
    return { status: 'current', behind: 0 };
  }

  const { saves, others } = splitDirty(dirtyFiles(ctx.top));
  if (others.length > 0) {
    log(`main보다 ${behind}커밋 뒤처졌지만, 편집기 저장 파일 밖의 커밋 안 한 변경이 있어 받지 않습니다: ${others.join(', ')}`);
    log('  커밋하거나 되돌린 뒤 이 워크트리에서 npm run task:sync');
    return { status: 'dirty', behind, files: others };
  }
  if (saves.length > 0) {
    git(['add', '--', ...saves], ctx.top);
    git(['commit', '--quiet', '-m', SAVE_MESSAGE, '--', ...saves], ctx.top);
    log(`편집기 저장 파일을 커밋했습니다: ${saves.join(', ')}`);
  }

  if (tryGit(['merge', '--no-edit', '--quiet', base], ctx.top) === null) {
    const files = (tryGit(['diff', '--name-only', '--diff-filter=U'], ctx.top) ?? '').split('\n').filter(Boolean);
    tryGit(['merge', '--abort'], ctx.top);
    log(`main과 부딪혀 받지 않고 되돌렸습니다: ${files.join(', ') || '(파일 모름)'}. 지금 상태로 엽니다`);
    log('  풀려면 서버를 끄고 이 워크트리에서 npm run task:sync');
    return { status: 'conflict', behind, committed: saves, files };
  }
  log(`main(${base.slice(0, 7)})의 ${behind}커밋을 받았습니다`);
  syncModules(ctx, log);
  return { status: 'merged', behind, committed: saves };
}

/**
 * 원래 폴더가 main이 아닌 브랜치(PR 브랜치를 받아 둔 것 등)일 때 (docs/dev/environments.md "원래 폴더가 main이 아닐 때").
 * main은 합치지 않는다: 내 PC에 병합 커밋이 생기면 그 브랜치를 push하는 쪽(클라우드 세션 등)과 갈라진다.
 * 원격 같은 이름 브랜치가 앞서 있고 바꾼 파일이 없으면 빨리 감기만 한다.
 * 결과: 'offline' | 'no-remote' | 'current' | 'moved' | 'dirty' | 'diverged'
 */
export function followBranch(ctx, { log = console.log, fetch = fetchOrigin } = {}) {
  log(`원래 폴더가 main이 아닌 ${ctx.branch}에 있습니다. main은 합치지 않고 이 브랜치 그대로 엽니다`);
  log('  PR을 편집기로 볼 때는 원래 폴더를 main에 두고 npm run demo -- <PR 번호> --edit. 다 보면 git switch main');
  try {
    fetch(ctx.mainRoot);
  } catch (error) {
    if (!(error instanceof TaskError)) throw error;
    log('원격을 받지 못해 지금 상태로 엽니다');
    return 'offline';
  }
  const remote = revParse(`origin/${ctx.branch}`, ctx.top);
  if (!remote) return 'no-remote';
  if (isAncestor(remote, 'HEAD', ctx.top)) return 'current';
  if (!isAncestor('HEAD', remote, ctx.top)) {
    log(`이 폴더의 ${ctx.branch}가 원격과 갈라져 원격 최신을 받지 않습니다`);
    return 'diverged';
  }
  const dirty = dirtyFiles(ctx.top);
  if (dirty.length > 0) {
    log(`바꾼 파일이 있어 원격 최신을 받지 않습니다: ${dirty.join(', ')}`);
    return 'dirty';
  }
  const lock = tryGit(['rev-parse', 'HEAD:package-lock.json'], ctx.top);
  git(['merge', '--ff-only', '--quiet', remote], ctx.top);
  log(`원격 ${ctx.branch}의 최신 커밋(${remote.slice(0, 7)})을 받았습니다`);
  if (tryGit(['rev-parse', 'HEAD:package-lock.json'], ctx.top) !== lock) log('  의존성(package-lock.json)이 바뀌었습니다. 서버가 뜨지 않으면 npm ci');
  return 'moved';
}

/** 원래 폴더에서 열 때: main을 origin/main으로 빨리 감는다. 실패하거나 다른 명령이 잠금을 쥐었으면 알리고 지나간다 */
export function catchUpView(ctx, { log = console.log, fetch = fetchOrigin } = {}) {
  try {
    fetch(ctx.mainRoot);
  } catch (error) {
    if (!(error instanceof TaskError)) throw error;
    log('원격을 받지 못해 원래 폴더의 main 그대로 봅니다');
    return 'offline';
  }
  const lock = tryLock(join(ctx.dir, 'lock'), { branch: 'edit:view' });
  if (!lock.release) {
    log('다른 명령이 반영 중이라 원래 폴더 main을 빨리 감지 않고 봅니다');
    return 'locked';
  }
  try {
    const { moved, merged, dropped } = catchUpValues(ctx.mainRoot);
    if (moved) log(`원래 폴더 main을 ${revParse('main', ctx.mainRoot).slice(0, 7)}로 빨리 감았습니다`);
    if (merged.length > 0) log(`반영 안 한 값을 최신 main과 합쳤습니다: ${merged.join(', ')}`);
    if (dropped.length > 0) log(`main에서 없어져 뺀 값: ${dropped.map(({ path }) => path).join(', ')}`);
    return moved ? 'moved' : 'current';
  } catch (error) {
    // TaskError(푸시 안 한 커밋 등)와 git 실패(커밋 안 한 변경이 빨리 감기를 막음) 모두: 여는 것은 막지 않는다 (반영할 때 다시 맞춘다)
    if (error.reason === 'conflict') {
      log(`같은 값이 main에서도 다르게 바뀌어 지금 상태로 엽니다: ${error.conflicts.map(({ path }) => path).join(', ')}. 편집기의 "최신 받기"에서 쓸 값을 고릅니다`);
      return 'conflict';
    }
    log(`원래 폴더 main을 빨리 감지 못해 그대로 봅니다: ${error.message.split('\n')[0]}`);
    return 'stuck';
  } finally {
    lock.release();
  }
}
