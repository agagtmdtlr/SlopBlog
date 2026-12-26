// 작업 흐름 도구: npm run task:<명령> (docs/dev/workflow.md).
// 세션마다 브랜치·워크트리를 따로 쓰고 PR로 main에 반영한다 (병합은 CI pr.yml). 충돌은 그 브랜치 세션이 자기 워크트리에서 푼다.
//   start <feature|fix|docs/주제>  원래 폴더에서: 최신 main으로 워크트리·브랜치·node_modules 정션 만들기
//   sync                          워크트리에서: 최신 main을 브랜치로 병합, 의존성 비교, 겹칠 파일 미리 알림
//   check [--allow-local]         워크트리에서: sync → 바뀐 곳 테스트 → build → 리소스·기록 확인 → 통과 기록
//   pr [--draft] [--test] [--no-wait]  워크트리에서: 로컬 검사 → push → main으로 PR → CI가 병합하면 정리 (pr.mjs, M28)
//   preview [--release]           워크트리에서: 미리 보기 자리(하나, 포트 25180) 받기·기다리기·돌려주기
//   overlay [대상 --arg … --env K=V --clear | 대상 --promote '<JSON>' | promote]   세션별 로컬 기록
//   status                        작업·열린 PR·최근 배포·자리·남은 폴더
//   report                        sync 충돌 기록으로 자주 부딪힌 파일 순위 (hotspots.mjs)
//   drop [브랜치] [--force]         작업 버리기
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs';
import { connect } from 'node:net';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { branchAssetsPending, pruneBranchAssets } from '../assets/cli.mjs';
import { assetHome } from '../assets/paths.mjs';
import { contentFolders } from '../test/projects.mjs';
import { SCENE_FILE, isEditorValueFile } from '../tuning/save.mjs';
import { TARGETS, addPromote, effectiveRun, overlaySlugs, pendingPromotes, promoteOverlay, readOverlay, removeOverlay, setRun } from './overlay.mjs';
import { contentsToRefresh, testPlan } from './scope.mjs';
import { hotspotNotes, rankingLines } from './hotspots.mjs';
import {
  BRANCH_PATTERN, PREVIEW_IDLE_MS, PREVIEW_PORT, appendLog, branchOf, branchSlug, claimPreview, git, isAlive, mainRootOf, previewOf,
  readCheck, readLanded, readPreview, readPreviewQueue, readTasks, releasePreview, removeCheck, stateDir, topLevel,
  topicOf, tryGit, tryLock, updateLanded, updateTasks, worktreesHome, writeCheck,
} from './state.mjs';

/**
 * 도구가 main을 바꿀 때 붙이는 환경 변수 (원래 폴더 main 빨리 감기, 편집기의 main에 반영).
 * .githooks/reference-transaction은 GAMEBLOG_LAND 없이는 로컬 main을, .githooks/pre-push는 GAMEBLOG_PUSH_MAIN 없이는 원격 main을 못 바꾸게 한다
 */
export const LAND_ENV = { GAMEBLOG_LAND: '1', GAMEBLOG_PUSH_MAIN: '1' };
/** 아직 반영하지 않았을 때(차례를 기다림)의 종료 코드 */
export const EXIT_WAIT = 75;

export class TaskError extends Error {}
const fail = (message) => {
  throw new TaskError(message);
};

const samePath = (a, b) => {
  const [x, y] = [resolve(a), resolve(b)];
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};
const isInside = (file, dir) => {
  const rel = relative(resolve(dir), resolve(file));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** 명령이 도는 자리: { top, mainRoot, dir, branch } */
export function context(cwd) {
  const top = topLevel(cwd);
  const mainRoot = mainRootOf(cwd);
  return { top, mainRoot, dir: stateDir(cwd), branch: branchOf(top) };
}

export function requireWorktree(ctx) {
  if (samePath(ctx.top, ctx.mainRoot) || !ctx.branch || ctx.branch === 'main') {
    fail('작업 브랜치 워크트리에서 돌립니다. 새 작업은 원래 폴더에서 npm run task:start -- feature/<주제>');
  }
}

/** origin이 있는 저장소 (한 프로세스 안에서 되묻지 않는다) */
const withOrigin = new Set();
export function hasOrigin(mainRoot) {
  const key = resolve(mainRoot).toLowerCase();
  if (withOrigin.has(key)) return true;
  const found = tryGit(['remote', 'get-url', 'origin'], mainRoot) !== null;
  if (found) withOrigin.add(key);
  return found;
}
export const revParse = (ref, cwd) => tryGit(['rev-parse', '--verify', '-q', `${ref}^{commit}`], cwd);
export const isAncestor = (a, b, cwd) => tryGit(['merge-base', '--is-ancestor', a, b], cwd) !== null;
export const changedFiles = (from, to, cwd) => {
  const out = git(['diff', '--name-only', from, to], cwd);
  return out === '' ? [] : out.split('\n');
};
export const dirtyFiles = (cwd, { untracked = true } = {}) => {
  const out = git(['status', '--porcelain', ...(untracked ? [] : ['--untracked-files=no'])], cwd);
  return out === '' ? [] : out.split('\n').map((line) => line.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
};

/** 편집기에서 새로 만들어 git이 아직 모르는 씬 파일 (docs/content/scenes.md). 다른 새 파일은 담지 않는다 */
export const newSceneFiles = (cwd) =>
  (tryGit(['ls-files', '--others', '--exclude-standard', '--', 'src/content/scenes'], cwd) ?? '').split('\n').filter((file) => SCENE_FILE.test(file));

/** origin을 받는다 */
export function fetchOrigin(mainRoot) {
  if (!hasOrigin(mainRoot)) return;
  try {
    git(['fetch', '--quiet', '--prune', 'origin'], mainRoot);
  } catch (error) {
    fail(`git fetch origin에 실패했습니다: ${error.message}`);
  }
}

/**
 * 내용은 HEAD와 같은데 바뀜으로 보이는 파일의 색인을 새로 읽는다.
 * autocrlf가 켜져 있으면 줄 끝만 달라도(크기가 달라) git이 바뀜으로 보아 빨리 감기를 막는다.
 */
export function refreshSameFiles(cwd, files) {
  const unchanged = files.filter((file) => tryGit(['hash-object', `--path=${file}`, '--', file], cwd) === tryGit(['rev-parse', '-q', '--verify', `HEAD:${file}`], cwd));
  if (unchanged.length > 0) tryGit(['update-index', '--', ...unchanged], cwd);
  return unchanged;
}

/** 원래 폴더의 main을 origin/main으로 빨리 감는다 (도구 밖에서 반영된 커밋). main에 푸시 안 한 커밋이 있으면 멈춘다 */
export function catchUpMain(mainRoot) {
  const main = revParse('main', mainRoot);
  const origin = revParse('origin/main', mainRoot);
  if (!origin || origin === main) return main;
  if (isAncestor(origin, main, mainRoot)) fail('원래 폴더의 main에 푸시 안 한 커밋이 있습니다. 사용자에게 알리고 멈춥니다 (git log origin/main..main)');
  if (!isAncestor(main, origin, mainRoot)) fail('원래 폴더의 main과 origin/main이 갈라졌습니다. 사용자에게 알리고 멈춥니다');
  if (branchOf(mainRoot) !== 'main') fail('원래 폴더가 main이 아닙니다. 사용자에게 알리고 멈춥니다');
  // 원래 폴더 편집기가 저장만 하고 반영하지 않은 값 파일(M22)이 들어올 커밋과 겹치면 빨리 감기가 그 값을 덮지 못한다
  const incoming = changedFiles(main, origin, mainRoot);
  let overlap = dirtyFiles(mainRoot, { untracked: false }).filter((file) => incoming.includes(file));
  const unchanged = refreshSameFiles(mainRoot, overlap);
  overlap = overlap.filter((file) => !unchanged.includes(file));
  if (overlap.length > 0) {
    fail(`원래 폴더에 반영 안 한 변경이 있고 들어올 main과 겹칩니다: ${overlap.join(', ')}. 값 파일이면 편집기를 다시 열거나 "main에 반영"을 누르면 값 단위로 합쳐집니다. 사용자에게 알리고 멈춥니다`);
  }
  git(['merge', '--ff-only', '--quiet', 'origin/main'], mainRoot, { env: LAND_ENV });
  return origin;
}

/**
 * 작업을 얹고 반영할 기준: 받아 둔 origin/main (원격이 없으면 로컬 main).
 * 원래 폴더의 작업 파일·main 참조는 기준이 아니다: 사용자의 편집기 저장이나 반쪽 상태가 작업을 막지 않게 한다 (M23).
 */
export function mainTip(mainRoot) {
  return revParse('origin/main', mainRoot) ?? revParse('main', mainRoot);
}

/** 원래 폴더 main을 origin/main으로 맞춰 본다. 안 되면(겹치는 커밋 안 한 변경 등) 까닭을 알리고 그대로 둔다. 맞췄으면 true */
export function syncMainFolder(mainRoot, log = console.log) {
  try {
    const before = revParse('main', mainRoot);
    const after = catchUpMain(mainRoot);
    if (before !== after && lockBlob(before, mainRoot) !== lockBlob(after, mainRoot)) {
      log('알림: 원래 폴더가 받은 main에서 package-lock.json이 바뀌었습니다. 원래 폴더의 node_modules는 그대로입니다. 사용자에게 원래 폴더에서 npm ci를 돌려 달라고 알립니다');
    }
    return true;
  } catch (error) {
    log(`알림: 원래 폴더 main은 뒤처진 채 둡니다 (반영에는 지장 없음): ${error.message.split('\n')[0]}`);
    return false;
  }
}

/** 원래 폴더 개발 서버가 쓰는 포트: npm run edit·launch.json의 gameblog, gameblog-dev-alt, 그냥 npm run dev */
export const MAIN_SERVER_PORTS = [25173, 25174, 5173];

/** 원래 폴더 개발 서버가 떠 있으면 그 포트, 아니면 null (포트만 보므로 다른 프로젝트 서버여도 떠 있는 것으로 본다) */
export async function mainServerPort(checkPort = portInUse) {
  for (const port of MAIN_SERVER_PORTS) if (await checkPort(port)) return port;
  return null;
}

/** 서버가 떠 있는 원래 폴더의 파일을 바꾸면 열린 편집기가 다시 불러와져 저장 안 한 값을 잃거나, 옛 값을 다시 저장해 받은 값을 덮는다 (M31) */
const serverNotice = (port) => `알림: 원래 폴더 main은 뒤처진 채 둡니다 (반영에는 지장 없음): 포트 ${port}에 개발 서버가 켜져 있습니다. 서버를 끈 뒤 원래 폴더에서 git pull --ff-only, 또는 다음 task:start가 맞춥니다`;

/**
 * 반영이 끝난 뒤 원래 폴더 main을 최신으로 맞춘다 (M31). fetch는 부르는 쪽이 한다. 안 되면 까닭만 알리고 넘어간다.
 * 돌려주는 것: 'current'(이미 최신) | 'moved' | 'server'(서버가 켜져 있음) | 'locked' | 'stuck'
 */
export async function refreshMainFolder(ctx, { checkPort = portInUse, log = console.log } = {}) {
  const before = revParse('main', ctx.mainRoot);
  if (mainTip(ctx.mainRoot) === before) return 'current';
  const port = await mainServerPort(checkPort);
  if (port !== null) {
    log(serverNotice(port));
    return 'server';
  }
  const lock = tryLock(join(ctx.dir, 'lock'), { branch: ctx.branch });
  if (!lock.release) {
    log('알림: 다른 명령이 원래 폴더 main을 쓰는 중이라 맞추지 않습니다. 다음 task:start가 맞춥니다');
    return 'locked';
  }
  try {
    if (!syncMainFolder(ctx.mainRoot, log)) return 'stuck';
    log(`원래 폴더 main을 ${revParse('main', ctx.mainRoot).slice(0, 7)}로 맞췄습니다`);
    return 'moved';
  } finally {
    lock.release();
  }
}


// ---------- node_modules 정션 (M14) ----------

function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** 링크만 지운다 (가리키는 폴더는 그대로) */
function removeLink(path) {
  if (!isLink(path)) return false;
  try {
    unlinkSync(path);
  } catch {
    rmdirSync(path);
  }
  return true;
}

function linkModules(mainRoot, worktree) {
  const target = join(mainRoot, 'node_modules');
  const link = join(worktree, 'node_modules');
  if (!existsSync(target) || existsSync(link)) return false;
  symlinkSync(target, link, 'junction');
  return true;
}

const lockBlob = (ref, cwd) => tryGit(['rev-parse', `${ref}:package-lock.json`], cwd);

/** 브랜치의 package-lock.json이 main과 다르면 정션을 떼고, 같아졌으면 다시 건다 */
export function syncModules(ctx, log) {
  const link = join(ctx.top, 'node_modules');
  const same = lockBlob('HEAD', ctx.top) === lockBlob('main', ctx.mainRoot);
  if (!same && isLink(link)) {
    removeLink(link);
    log('의존성(package-lock.json)이 main과 달라 공용 node_modules 정션을 뗐습니다. 다음: 이 워크트리에서 npm ci (2분을 넘길 수 있어 백그라운드로)');
    return 'own';
  }
  if (same && !existsSync(link) && linkModules(ctx.mainRoot, ctx.top)) log('node_modules 정션을 다시 걸었습니다.');
  return same ? 'shared' : 'own';
}

// ---------- start ----------

/** `mainServer`: 원래 폴더 개발 서버가 떠 있는 포트 (`mainServerPort`). 있으면 원래 폴더를 맞추지 않는다 (작업은 origin/main에서 시작한다) */
export function startTask({ branch, cwd = process.cwd(), mainServer = null, now = Date.now(), deploy = latestDeploy, log = console.log } = {}) {
  if (!branch || !BRANCH_PATTERN.test(branch)) fail('사용법: npm run task:start -- <feature|fix|docs>/<주제> (주제는 소문자·숫자·-)');
  const mainRoot = mainRootOf(cwd);
  const dir = stateDir(mainRoot);
  fetchOrigin(mainRoot);
  const lock = tryLock(join(dir, 'lock'), { branch: 'task:start' });
  try {
    if (mainServer !== null && revParse('main', mainRoot) !== mainTip(mainRoot)) log(serverNotice(mainServer));
    else if (lock.release) syncMainFolder(mainRoot, log);
  } finally {
    lock.release?.();
  }
  sweepWorktrees({ mainRoot, cwd, log });
  const path = join(worktreesHome(mainRoot), topicOf(branch));
  if (existsSync(path)) fail(`${path}가 이미 있습니다. npm run task:status로 남은 작업을 봅니다`);
  if (revParse(`refs/heads/${branch}`, mainRoot)) fail(`${branch} 브랜치가 이미 있습니다`);
  git(['worktree', 'add', '--quiet', path, '-b', branch, mainTip(mainRoot)], mainRoot);
  const linked = linkModules(mainRoot, path);
  updateTasks(dir, (tasks) => {
    tasks[branch] = { path, startedAt: now };
  });
  log(`${branch} → ${path}${linked ? ' (node_modules 정션)' : ''}`);
  const line = deployLine(deploy(mainRoot));
  if (line?.startsWith('알림:')) log(line);
  log('워크트리 경로에서 고치고 경로를 골라 커밋한 뒤 npm run task:pr (백그라운드로, 병합까지 기다린다)');
  log('참고: 새 작업의 워크트리는 클로드 코드 기본 방식(앱 세션, claude -w)을 권한다. task:start는 옛 길이다 (docs/dev/workflow.md "기본 워크트리")');
  return { path, branch };
}

// ---------- 최근 배포 ----------

/** 배포 워크플로 파일 (.github/workflows/) */
export const DEPLOY_WORKFLOW = 'deploy.yml';

/**
 * main의 가장 새 배포 워크플로: { sha, status, conclusion, url } | null (gh가 없거나 원격이 GitHub이 아니면).
 * 반영은 병합에서 끝나므로(task:pr은 배포를 기다리지 않는다) 배포 실패는 status·start가 이것으로 알린다.
 */
export function latestDeploy(mainRoot) {
  if (!/github\.com/.test(tryGit(['remote', 'get-url', 'origin'], mainRoot) ?? '')) return null;
  const list = spawnSync('gh', ['run', 'list', '--workflow', DEPLOY_WORKFLOW, '--branch', 'main', '-L', '1', '--json', 'headSha,status,conclusion,url'], {
    cwd: mainRoot,
    windowsHide: true,
    encoding: 'utf8',
  });
  if (list.error || list.status !== 0) return null;
  try {
    const run = JSON.parse(list.stdout || '[]')[0];
    return run ? { sha: run.headSha, status: run.status, conclusion: run.conclusion, url: run.url } : null;
  } catch {
    return null;
  }
}

/** 최근 배포 한 줄. 실패면 '알림:'으로 시작한다 */
export function deployLine(run) {
  if (!run) return null;
  const sha = run.sha?.slice(0, 7);
  if (run.status !== 'completed') return `최근 배포: ${sha} 진행 중 (${run.url})`;
  if (run.conclusion === 'success') return `최근 배포: ${sha} success`;
  return `알림: 최근 배포가 ${run.conclusion}입니다 (${sha}, ${run.url}). 사용자에게 알린다`;
}

// ---------- sync ----------

/** 다른 진행 중 브랜치와 미리 합쳐 보고 부딪힐 파일: [{ branch, files }] */
function overlaps(ctx) {
  const found = [];
  for (const other of Object.keys(activeTasks(ctx.mainRoot))) {
    if (other === ctx.branch || !revParse(`refs/heads/${other}`, ctx.top)) continue;
    try {
      git(['merge-tree', '--write-tree', '--name-only', '--no-messages', 'HEAD', other], ctx.top);
    } catch (error) {
      if (error.status !== 1) continue;
      const files = error.stdout.trim().split('\n').slice(1).filter(Boolean);
      if (files.length > 0) found.push({ branch: other, files });
    }
  }
  return found;
}

export function syncTask({ cwd = process.cwd(), log = console.log } = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const dirty = dirtyFiles(ctx.top);
  if (dirty.length > 0) fail(`커밋 안 한 변경이 있습니다: ${dirty.join(', ')}. 경로를 골라 커밋하거나 되돌린 뒤 다시 합니다`);
  fetchOrigin(ctx.mainRoot);
  // 기준은 origin/main이다 (원래 폴더 main이 뒤처졌거나 반쪽 상태여도 상관없다, M23)
  const base = mainTip(ctx.mainRoot);
  let merged = false;
  if (!isAncestor(base, 'HEAD', ctx.top)) {
    try {
      git(['merge', '--no-edit', '--quiet', base], ctx.top);
      merged = true;
    } catch {
      const conflicts = git(['diff', '--name-only', '--diff-filter=U'], ctx.top).split('\n').filter(Boolean);
      appendLog(join(ctx.dir, 'conflicts.log'), `${ctx.branch} sync ${conflicts.join(' ')}`);
      fail(`main과 부딪혔습니다: ${conflicts.join(', ')}. 이 워크트리에서 풀고(git add <경로>, git commit) 다시 npm run task:sync`);
    }
  }
  const modules = syncModules(ctx, log);
  const ahead = overlaps(ctx);
  for (const item of ahead) log(`미리 알림: ${item.branch}와 ${item.files.join(', ')}가 부딪힐 수 있습니다 (나중에 반영하는 쪽이 sync에서 풉니다)`);
  log(merged ? `main(${base.slice(0, 7)})을 병합했습니다` : `이미 최신 main(${base.slice(0, 7)}) 위에 있습니다`);
  return { base, merged, modules, overlaps: ahead };
}

// ---------- check ----------

function npmRunner(args, cwd) {
  return spawnSync('npm', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' }).status;
}

/** 콘텐츠 폴더의 id (HEAD의 index.ts에서 처음 나오는 `id: '…'`, 못 찾으면 폴더 이름). type은 'content' */
export function contentIdOf(type, folder, top) {
  const source = tryGit(['show', `HEAD:src/content/${folder}/index.ts`], top) ?? '';
  return /\bid:\s*['"]([^'"]+)['"]/.exec(source)?.[1] ?? folder;
}

/** check 알림용: main과 HEAD의 contents.json, 폴더의 게임·씬 id */
function contentsLists(base, top) {
  const read = (ref) => {
    try {
      return JSON.parse(tryGit(['show', `${ref}:src/content/home/contents.json`], top) ?? 'null');
    } catch {
      return null;
    }
  };
  return { before: read(base), after: read('HEAD'), idOf: (type, folder) => contentIdOf(type, folder, top) };
}

const refreshNote = (folder, id) =>
  `알림: ${folder}(${id})를 바꿨는데 src/content/home/contents.json의 updated가 그대로입니다. 보이는 모습이나 놀이가 바뀌었으면 updated를 지금 시각으로 고치고, 보이는 모습이 바뀌었으면 미리 보기 그림(preview/…)도 다시 찍어 확정합니다 (docs/content/home.md "미리 보기 최신화")`;

export function checkTask({
  cwd = process.cwd(),
  allowLocal = false,
  serial = false,
  reuse = false,
  runner = npmRunner,
  folders = contentFolders(),
  assetsPending = (root, branch) => branchAssetsPending({ root, branch }),
  now = Date.now(),
  tests = true,
  log = console.log,
} = {}) {
  const { base } = syncTask({ cwd, log });
  const ctx = context(cwd);
  const files = changedFiles(base, 'HEAD', ctx.top);
  const plan = testPlan(files, folders);
  if (plan.kind === 'none') fail('main과 다른 변경이 없습니다');
  const pending = pendingPromotes(ctx.dir, ctx.branch);
  if (pending.length > 0) {
    fail(`버전 파일에 반영하지 않은 세션별 기록이 있습니다: ${pending.map((item) => `${item.file} ${item.count}건`).join(', ')}. npm run task:overlay -- promote 뒤 그 파일을 커밋합니다`);
  }
  const local = assetsPending(ctx.top, ctx.branch);
  if (local.length > 0 && !allowLocal) {
    fail(`이 브랜치의 리소스 시험 자리에 확정 안 한 파일이 있습니다: ${local.join(', ')}. 사용자에게 확정할지 묻고, 확정(npm run assets:promote)하거나 사용자가 남기기로 하면 --allow-local`);
  }
  // 핫스팟 알림 (M29, 막지 않는다): 덧붙이기만 해야 할 문서를 고쳤는지, 같은 곳을 고치는 진행 중 작업이 있는지
  for (const note of hotspotNotesFor(ctx, base, files)) log(`알림: ${note}`);
  const head = revParse('HEAD', ctx.top);
  // tests: false면 테스트·빌드를 CI(pr.yml)에 맡기고 로컬에서만 되는 검사(위의 기록·리소스, 아래 updated 알림)만 한다 (task:pr, M28).
  // 테스트를 돌리지 않았으니 통과 기록은 남기지 않는다
  if (!tests) {
    log(`테스트·빌드: CI(pr.yml)가 main과 합친 꼴로 npm test 전체를 돌립니다 (로컬에서 돌리려면 --test). 범위: ${plan.kind === 'only' ? plan.names.join(', ') : plan.kind}`);
    for (const { folder, id } of contentsToRefresh(files, folders, contentsLists(base, ctx.top))) log(refreshNote(folder, id));
    return { branch: ctx.branch, head, main: base, files, plan, tested: false, at: now };
  }
  // reuse: 같은 HEAD·main으로 통과한 기록이 있으면 테스트·빌드를 다시 돌리지 않는다 (task:pr --test를 다시 칠 때)
  const earlier = reuse ? readCheck(ctx.dir, ctx.branch) : null;
  if (earlier && earlier.head === head && earlier.main === base) {
    log(`이미 통과한 check를 씁니다: ${head.slice(0, 7)} (main ${base.slice(0, 7)} 위)`);
    return { ...earlier, reused: true };
  }
  // serial: 테스트 파일을 하나씩 돌린다. task:pr --test가 쓴다 (git을 띄우는 gitflow 테스트가 병렬 부하에서 시간 초과되지 않게).
  // gitflow를 돌리지 않으면 병렬로 둔다.
  const slow = plan.kind === 'all' || plan.names.includes('gitflow');
  const testArgs = [...(plan.kind === 'all' ? ['test'] : ['run', 'test:only', ...plan.names]), ...(serial && slow ? ['--', '--no-file-parallelism'] : [])];
  log(`테스트: npm ${testArgs.join(' ')}`);
  const step = (args, message) => {
    if (runner(args, ctx.top) !== 0) fail(message);
  };
  step(testArgs, '테스트가 실패했습니다');
  // 문서(.md)만 바꿨으면 빌드에 들어가는 것이 없어 빌드를 건너뛴다
  if (files.every((file) => file.endsWith('.md'))) log('빌드: 문서만 바뀌어 건너뜁니다');
  else {
    log('빌드: npm run build');
    step(['run', 'build'], '빌드가 실패했습니다');
  }
  for (const { folder, id } of contentsToRefresh(files, folders, contentsLists(base, ctx.top))) {
    log(refreshNote(folder, id));
  }
  const record = { branch: ctx.branch, head, main: base, files, plan, at: now };
  writeCheck(ctx.dir, ctx.branch, record);
  log(`통과: ${record.head.slice(0, 7)} (main ${base.slice(0, 7)} 위)`);
  return record;
}

/** 이 브랜치의 핫스팟 알림 줄 (hotspots.mjs). 다른 진행 중 브랜치는 각자 main과 갈라진 뒤 바꾼 파일로 본다 */
function hotspotNotesFor(ctx, base, files) {
  const removedLines = (file) => {
    const stat = tryGit(['diff', '--numstat', `${base}...HEAD`, '--', file], ctx.top) ?? '';
    return Number(stat.split('\t')[1]) || 0;
  };
  const others = Object.keys(activeTasks(ctx.mainRoot))
    .filter((branch) => branch !== ctx.branch && revParse(`refs/heads/${branch}`, ctx.top))
    .map((branch) => ({ branch, files: (tryGit(['diff', '--name-only', `${base}...refs/heads/${branch}`], ctx.top) ?? '').split('\n').filter(Boolean) }));
  return hotspotNotes({ files, removedLines, others });
}

// ---------- 포트 ----------

/**
 * 포트에 서버가 떠 있는지. vite는 `localhost`를 ::1(IPv6)로만 열 수 있어 IPv4·IPv6 주소를 다 본다
 * (IPv4만 보면 켜진 서버를 꺼진 것으로 보고 미리 보기 자리를 넘겨준다)
 */
export async function portInUse(port, hosts = ['127.0.0.1', '::1']) {
  for (const host of [hosts].flat()) if (await portOpen(port, host)) return true;
  return false;
}

function portOpen(port, host) {
  return new Promise((done) => {
    const socket = connect({ port, host });
    const finish = (used) => {
      socket.destroy();
      done(used);
    };
    socket.setTimeout(400, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

// ---------- 정리 ----------

/**
 * 워크트리의 git 잠금: null(없음) | { reason, pid, stale }.
 * 클로드 코드는 `claude -w`·`EnterWorktree` 워크트리를 "claude session <이름> (pid N)"으로 잠근다. 그 pid가 죽었으면 stale이다.
 * 그 밖의 잠금(사람이 건 것)은 stale로 보지 않는다.
 */
export function worktreeLock(mainRoot, path) {
  const item = gitWorktrees(mainRoot).find((other) => samePath(other.path, path));
  if (!item || item.locked === null) return null;
  const pid = Number(/^claude \S+ .*\(pid (\d+)/.exec(item.locked)?.[1]) || null;
  return { reason: item.locked, pid, stale: pid !== null && !isAlive(pid) };
}

/** 워크트리와 브랜치를 지운다. 산 잠금은 풀지 않고 남긴다(reason에 까닭). 정션은 먼저 떼어 원래 폴더 node_modules를 지키고, 폴더가 쥐여 있으면 몇 번 다시 해 본다 */
export function removeWorktree(mainRoot, path, branch, { force = false, deleteBranch = 'merged', tries = 1, waitMs = 500 } = {}) {
  const lock = worktreeLock(mainRoot, path);
  if (lock && !lock.stale) return { removed: false, branchDeleted: false, reason: `잠겨 있음: ${lock.reason || '까닭 없음'}` };
  if (lock) tryGit(['worktree', 'unlock', path], mainRoot);
  removeLink(join(path, 'node_modules'));
  if (!existsSync(join(mainRoot, 'node_modules')) && existsSync(join(mainRoot, 'package.json'))) {
    // 정션이 아닌 것을 지웠을 리는 없지만, 원래 폴더 모듈이 없으면 알려 둔다.
    appendLog(join(stateDir(mainRoot), 'cleanup.log'), `경고: ${join(mainRoot, 'node_modules')}가 없습니다`);
  }
  let removed = !existsSync(path);
  for (let attempt = 0; !removed && attempt < tries; attempt++) {
    if (attempt > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
    if (tryGit(['worktree', 'remove', ...(force ? ['--force'] : []), path], mainRoot) !== null) removed = true;
    else if (existsSync(path) && readdirSync(path).length === 0) {
      try {
        rmdirSync(path);
        removed = true;
      } catch {
        // 아직 쥐여 있다
      }
    }
  }
  tryGit(['worktree', 'prune'], mainRoot);
  let branchDeleted = false;
  // 'merged': origin/main에 들었으면 지운다 (git branch -d는 원래 폴더 HEAD를 보므로, 원래 폴더 main이 뒤처져 있으면 지우지 못한다)
  const merged = deleteBranch === 'merged' && isAncestor(branch, mainTip(mainRoot), mainRoot);
  if (deleteBranch && removed && (deleteBranch === 'force' || merged)) branchDeleted = tryGit(['branch', '-D', branch], mainRoot) !== null;
  return { removed, branchDeleted };
}

const forgetLanded = (dir, branch) =>
  updateLanded(dir, (landed) => {
    delete landed[branch];
  });

export async function cleanupTask(ctx, { checkPort, mode, deleteBranch, force = false, log }) {
  if (previewOf(ctx.dir, ctx.branch) && (await checkPort(PREVIEW_PORT))) {
    log(`미리 보기 자리(포트 ${PREVIEW_PORT})의 서버가 아직 켜져 있어 정리를 미룹니다. preview_stop 한 뒤 같은 명령을 다시`);
    return false;
  }
  releasePreview(ctx.dir, ctx.branch);
  removeOverlay(ctx.dir, ctx.branch);
  removeCheck(ctx.dir, ctx.branch);
  // 워크트리가 이미 없어도 되게 원래 폴더 기준으로 본다 (main의 목록·리소스 자리는 원래 폴더에 있다).
  const left = pruneBranchAssets({ root: ctx.mainRoot, home: assetHome({ root: ctx.mainRoot }), branch: ctx.branch });
  if (left.length > 0) log(`리소스 브랜치 자리에 병합 안 된 파일이 남아 지우지 않았습니다: ${left.join(', ')}`);
  updateTasks(ctx.dir, (tasks) => {
    delete tasks[ctx.branch];
  });
  // 반영된 작업은 적어 둔다: 지금 못 지워도 (세션이 쓰는 중, 떨어진 정리가 꺼짐) 치우기가 나중에 지운다
  const head = revParse(`refs/heads/${ctx.branch}`, ctx.mainRoot);
  if (deleteBranch === 'merged' && head && isAncestor(head, mainTip(ctx.mainRoot), ctx.mainRoot)) {
    updateLanded(ctx.dir, (landed) => {
      landed[ctx.branch] = { path: ctx.top, head };
    });
  }
  const lock = worktreeLock(ctx.mainRoot, ctx.top);
  if (lock && !lock.stale) {
    log(`워크트리(${ctx.top})가 잠겨 있어 지금은 지우지 않습니다 (${lock.reason || '까닭 없음'}). 그 세션이 끝난 뒤 npm run task:status나 task:start가 워크트리와 브랜치를 지웁니다`);
    return false;
  }
  removeLink(join(ctx.top, 'node_modules'));
  const options = { force, deleteBranch };
  // 이 프로세스(와 npm)가 워크트리 안에서 돌면 Windows는 그 폴더를 지우지 못한다: 따로 떨어진 프로세스가 끝나기를 기다려 지운다.
  if (mode === 'detached' || (mode === 'auto' && isInside(process.cwd(), ctx.top))) {
    const script = fileURLToPath(new URL('./cleanup.mjs', import.meta.url));
    const child = spawn(process.execPath, [script, ctx.mainRoot, ctx.top, ctx.branch, JSON.stringify(options)], {
      cwd: ctx.mainRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    log(`워크트리(${ctx.top})와 브랜치는 이 명령이 끝난 뒤 지웁니다. 결과는 npm run task:status`);
    return true;
  }
  const result = removeWorktree(ctx.mainRoot, ctx.top, ctx.branch, { ...options, tries: 3 });
  if (result.removed) forgetLanded(ctx.dir, ctx.branch);
  log(result.removed ? `워크트리를 지웠습니다${result.branchDeleted ? ', 브랜치도 지웠습니다' : ''}` : `워크트리를 지우지 못했습니다: ${ctx.top}`);
  return result.removed;
}

// ---------- 남은 워크트리 치우기 ----------

/** git에 등록된 모든 워크트리 [{ path, branch, locked }] (branch는 떨어진 HEAD면 null, locked는 잠근 까닭이나 null) */
function gitWorktrees(mainRoot) {
  return git(['worktree', 'list', '--porcelain'], mainRoot)
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const path = /^worktree (.+)$/m.exec(block)?.[1];
      return { path: path && resolve(path), branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null, locked: /^locked ?(.*)$/m.exec(block)?.[1] ?? null };
    })
    .filter((item) => item.path);
}

/**
 * 진행 중인 작업 { <브랜치>: { path } }: 작업 목록(`task:start`)과, 클로드 코드 기본 워크트리(`.claude/worktrees`)를 포함해
 * git에 등록된 원래 폴더 밖 브랜치 워크트리 전부. 알림(겹침·핫스팟)과 status가 쓴다. 치우기가 보는 것은 sweepWorktrees.
 */
export function activeTasks(mainRoot) {
  const tasks = { ...readTasks(stateDir(mainRoot)) };
  for (const { path, branch } of gitWorktrees(mainRoot)) {
    if (!branch || branch === 'main' || samePath(path, mainRoot)) continue;
    tasks[branch] ??= { path };
  }
  return tasks;
}

/**
 * 반영이 끝났는데 남은 워크트리를 지운다. 반영 뒤 정리는 떨어진 프로세스(cleanup.mjs)가 하는데, 세션의 백그라운드 명령이 끝날 때
 * 함께 꺼져 거의 못 지웠다 (2026-12-09 확인: 72개). 그래서 원래 폴더에서 도는 start·status가 남은 것을 치운다.
 * 보는 것: -wt 아래 워크트리와, 어디에 있든 반영됐다고 적힌(landed.json) 워크트리 중 그 뒤 브랜치가 안 움직인 것.
 * 새로 만든 빈 기본 워크트리는 적힌 것이 없어 지우지 않는다. 세션이 살아 있는 잠금은 두고 알린다.
 * 지우는 것: 작업 목록에 없고, 브랜치가 main에 들었고, 커밋 안 한 변경(추적 안 하는 파일 포함)이 없고, 미리 보기 자리에 없고,
 * 이 프로세스가 그 안에서 돌지 않는 워크트리. 정션을 먼저 떼고 지운다 (removeWorktree). 지우지 못하면(다른 프로세스가 쥠) 다음에 다시.
 * 돌려주는 것: { removed: [경로], kept: [{ path, reason }] }
 */
export function sweepWorktrees({ mainRoot, cwd = process.cwd(), log = console.log } = {}) {
  const dir = stateDir(mainRoot);
  const tasks = readTasks(dir);
  const preview = readPreview(dir)?.branch;
  const landed = readLanded(dir);
  const isLanded = ({ path, branch }) =>
    Boolean(branch && landed[branch] && samePath(landed[branch].path, path) && landed[branch].head === revParse(`refs/heads/${branch}`, mainRoot));
  const home = worktreesHome(mainRoot);
  const removed = [];
  const kept = [];
  for (const { path, branch } of gitWorktrees(mainRoot).filter((item) => (isInside(item.path, home) && !samePath(item.path, home)) || isLanded(item))) {
    if (!branch || tasks[branch] || branch === preview) continue;
    if (isInside(cwd, path)) continue;
    if (existsSync(path)) {
      if (!isAncestor(branch, mainTip(mainRoot), mainRoot)) {
        kept.push({ path, reason: 'main에 안 든 커밋이 있음' });
        continue;
      }
      if (dirtyFiles(path).length > 0) {
        kept.push({ path, reason: '커밋 안 한 변경이 있음' });
        continue;
      }
    }
    removeOverlay(dir, branch);
    removeCheck(dir, branch);
    const result = removeWorktree(mainRoot, path, branch, { deleteBranch: 'merged' });
    if (result.removed) {
      removed.push(path);
      if (landed[branch]) forgetLanded(dir, branch);
    } else kept.push({ path, reason: result.reason ?? '지우지 못함 (다른 프로세스가 쥐고 있을 수 있음, 다음에 다시)' });
  }
  if (removed.length > 0) {
    log(`반영이 끝나 남아 있던 워크트리 ${removed.length}개를 지웠습니다`);
    appendLog(join(dir, 'cleanup.log'), `치우기: ${removed.length}개 지움`);
  }
  return { removed, kept };
}

// ---------- drop ----------

export async function dropTask({ branch, cwd = process.cwd(), force = false, checkPort = portInUse, cleanupMode = 'auto', log = console.log } = {}) {
  const here = context(cwd);
  const name = branch ?? here.branch;
  if (!name || name === 'main') fail('사용법: npm run task:drop -- [브랜치] [--force]');
  const task = readTasks(here.dir)[name];
  const top = task?.path ?? (here.branch === name ? here.top : join(worktreesHome(here.mainRoot), topicOf(name)));
  const ctx = { ...here, top, branch: name };
  if (existsSync(top) && !force) {
    const dirty = dirtyFiles(top);
    if (dirty.length > 0) fail(`커밋 안 한 변경이 있습니다: ${dirty.join(', ')}. 버리려면 --force`);
  }
  return cleanupTask(ctx, { checkPort, mode: cleanupMode, deleteBranch: force ? 'force' : 'merged', force, log });
}

// ---------- preview ----------

const minutesSince = (at, now) => Math.max(0, Math.round((now - at) / 60_000));

/**
 * 미리 보기 자리(하나)를 받거나 돌려준다. 다른 브랜치가 쓰고 있으면 번호표를 받고 { waiting }을 돌려준다 (조금 뒤 다시).
 * 확인이 끝나면 preview_stop 뒤 --release로 돌려준다. pr·drop의 정리도 돌려준다.
 */
export async function previewTask({ cwd = process.cwd(), release = false, checkPort = portInUse, now = Date.now(), log = console.log } = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const running = await checkPort(PREVIEW_PORT);
  if (release) {
    if (previewOf(ctx.dir, ctx.branch) && running) fail('미리 보기 서버가 켜져 있습니다. preview_stop 한 뒤 다시');
    const owner = releasePreview(ctx.dir, ctx.branch);
    log(owner ? '미리 보기 자리를 돌려주었습니다' : '가진 미리 보기 자리가 없습니다 (번호표가 있었으면 버렸습니다)');
    return owner;
  }
  if (!existsSync(join(ctx.top, 'node_modules', 'vite', 'bin', 'vite.js'))) fail(`${ctx.top}에 vite가 없어 미리 보기 서버를 못 띄웁니다. 이 워크트리에서 npm ci를 한 뒤 다시 (원래 폴더 node_modules가 비었으면 거기서도 npm ci)`);
  const result = claimPreview(ctx.dir, ctx.branch, ctx.top, { running, now });
  if (result.waiting !== undefined) {
    const { owner } = result;
    const using = !owner
      ? '자리는 비었지만 먼저 온 브랜치가 있고'
      : running
        ? `${owner.branch}가 쓰는 중이고 (서버 켜짐)`
        : `${owner.branch}가 쥐고 있고 (서버 꺼짐, ${minutesSince(owner.seen ?? owner.at, now)}분 전 마지막으로 봄, ${PREVIEW_IDLE_MS / 60_000}분 지나면 넘겨받음)`;
    const ahead = result.ahead.length > 0 ? `, 앞: ${result.ahead.join(', ')}` : '';
    log(`아직 미리 보기 자리를 받지 못했습니다: ${using} 기다리는 ${result.waiting + 1}번째입니다${ahead}. 조금 뒤 npm run task:preview를 다시`);
    return { waiting: result.waiting, owner };
  }
  if (result.took) log(`${result.took}의 자리를 넘겨받았습니다 (워크트리가 없거나 서버가 꺼진 지 ${PREVIEW_IDLE_MS / 60_000}분이 넘음)`);
  log(`미리 보기 자리 → http://localhost:${PREVIEW_PORT}/  (앱에서 preview_start {name: "preview"}). 확인이 끝나면 preview_stop 뒤 npm run task:preview -- --release`);
  const run = effectiveRun(ctx.dir, ctx.branch, 'launch');
  if (run.args.length > 0 || Object.keys(run.env).length > 0) log(`이 브랜치 기록: 인자 ${JSON.stringify(run.args)}, 환경 변수 ${JSON.stringify(run.env)}`);
  return result.owner;
}

// ---------- overlay ----------

export function overlayTask({ cwd = process.cwd(), argv = [], log = console.log } = {}) {
  const ctx = context(cwd);
  requireWorktree(ctx);
  const [first, ...rest] = argv;
  if (!first) {
    for (const name of Object.keys(TARGETS)) {
      const overlay = readOverlay(ctx.dir, ctx.branch, name);
      log(`${name} (${TARGETS[name].file}): run 인자 ${JSON.stringify(overlay.run.args)}, 환경 변수 ${JSON.stringify(overlay.run.env)}, promote ${overlay.promote.length}건`);
    }
    return null;
  }
  if (first === 'promote') {
    const changed = promoteOverlay(ctx.dir, ctx.branch, ctx.top);
    log(changed.length > 0 ? `반영했습니다: ${changed.join(', ')}. git add ${changed.join(' ')} 하고 커밋합니다` : '반영할 기록이 없습니다');
    return changed;
  }
  if (!TARGETS[first]) fail(`모르는 대상: ${first}. 사용법: npm run task:overlay -- [${Object.keys(TARGETS).join('|')} --arg <값> --env <이름=값> --clear | <대상> --promote '<JSON>' | promote]`);
  const args = [];
  const env = {};
  let clear = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === '--clear') clear = true;
    else if (flag === '--arg') args.push(rest[++i]);
    else if (flag === '--env') {
      const [key, ...value] = String(rest[++i]).split('=');
      env[key] = value.join('=');
    } else if (flag === '--promote') {
      let item;
      try {
        item = JSON.parse(rest[++i]);
      } catch (error) {
        fail(`--promote 뒤에는 JSON 항목을 줍니다: ${error.message}`);
      }
      addPromote(ctx.dir, ctx.branch, first, item);
      log(`${first}: 병합 전에 반영할 항목을 적었습니다 (${item.name}). npm run task:overlay -- promote 뒤 커밋합니다`);
    } else fail(`모르는 옵션: ${flag}`);
  }
  if (args.some((arg) => /^--(port|strictPort)\b/.test(arg))) fail(`포트는 미리 보기 자리 하나(${PREVIEW_PORT})로 고정이라 바꾸지 않습니다`);
  if (clear || args.length > 0 || Object.keys(env).length > 0) {
    const overlay = setRun(ctx.dir, ctx.branch, first, { args, env, clear });
    log(`${first} run: 인자 ${JSON.stringify(overlay.run.args)}, 환경 변수 ${JSON.stringify(overlay.run.env)}. 자기 미리 보기 서버만 다시 띄웁니다`);
  }
  return readOverlay(ctx.dir, ctx.branch, first);
}

// ---------- status ----------

export async function statusTask({ cwd = process.cwd(), checkPort = portInUse, deploy = latestDeploy, gh, log = console.log } = {}) {
  const mainRoot = mainRootOf(cwd);
  const dir = stateDir(mainRoot);
  const { kept } = sweepWorktrees({ mainRoot, cwd, log });
  const tasks = activeTasks(mainRoot);
  const landed = readLanded(dir);
  const registered = gitWorktrees(mainRoot).map((item) => item.path);
  log('진행 중인 작업:');
  if (Object.keys(tasks).length === 0) log('  없음');
  for (const [branch, task] of Object.entries(tasks)) {
    const check = readCheck(dir, branch);
    const head = revParse(`refs/heads/${branch}`, mainRoot);
    const state = !existsSync(task.path) ? '폴더 없음 (task:drop)' : head && landed[branch]?.head === head ? '반영됨 (세션이 끝나면 치운다)' : !check ? 'check 전' : check.head === head ? 'check 통과' : 'check 뒤 커밋 있음';
    log(`  ${branch}  ${task.path}  ${state}${previewOf(dir, branch) ? '  미리 보기 자리' : ''}`);
  }
  // PR로 반영하는 작업 (M28). pr.mjs가 이 파일을 불러 쓰므로 동적으로 부른다
  const { openPrLines, runGh } = await import('./pr.mjs');
  const prs = openPrLines(gh ?? runGh, mainRoot);
  if (prs.length > 0) log(`열린 PR:\n${prs.join('\n')}`);
  const line = deployLine(deploy(mainRoot));
  if (line) log(line);
  // 원래 폴더 편집기가 저장만 하고 아직 반영하지 않은 값 파일 (M22). 세션이 고친 것이 아니므로 건드리지 않는다
  const unpublished = [...dirtyFiles(mainRoot, { untracked: false }).filter(isEditorValueFile), ...newSceneFiles(mainRoot)];
  if (unpublished.length > 0) log(`편집기 반영 대기 (원래 폴더, 사용자가 편집기의 "main에 반영"으로 넣는다. 세션은 건드리지 않는다): ${unpublished.join(', ')}`);
  const owner = readPreview(dir);
  if (!owner) log(`미리 보기 자리 (${PREVIEW_PORT}): 비었음`);
  else {
    const now = Date.now();
    const running = await checkPort(PREVIEW_PORT);
    const state = !existsSync(owner.worktree)
      ? '주인 워크트리 없음 (다음 받기 때 넘겨준다)'
      : running
        ? '켜짐'
        : `꺼짐 (${minutesSince(owner.seen ?? owner.at, now)}분 전 마지막으로 봄)`;
    log(`미리 보기 자리 (${PREVIEW_PORT}): ${owner.branch}  ${new Date(owner.at).toLocaleTimeString()}부터  ${state}`);
  }
  const waiting = readPreviewQueue(dir);
  if (waiting.length > 0) log(`미리 보기 대기: ${waiting.map((ticket) => ticket.branch).join(' → ')}`);
  const home = worktreesHome(mainRoot);
  const leftovers = existsSync(home)
    ? readdirSync(home, { withFileTypes: true })
        .filter((item) => item.isDirectory())
        .map((item) => join(home, item.name))
        .filter((path) => !registered.some((known) => samePath(known, path)))
    : [];
  if (leftovers.length > 0) log(`git에 없는 남은 폴더 (비었는지 보고 사용자에게 알린다): ${leftovers.join(', ')}`);
  if (kept.length > 0) log(`작업 목록에 없는 워크트리 (사용자에게 알린다):\n${kept.map((item) => `  ${item.path}  ${item.reason}`).join('\n')}`);
  const knownSlugs = new Set(Object.keys(tasks).map(branchSlug));
  const strayOverlays = overlaySlugs(dir).filter((slug) => !knownSlugs.has(slug));
  if (strayOverlays.length > 0) log(`작업 없는 세션별 기록: ${strayOverlays.join(', ')}`);
  return { tasks, leftovers, kept };
}

/** npm run task:report: sync 충돌 기록(conflicts.log)으로 자주 부딪힌 파일 순위 (M29) */
export function reportTask({ cwd = process.cwd(), log = console.log } = {}) {
  const lines = rankingLines(stateDir(mainRootOf(cwd)));
  if (lines.length === 0) lines.push('sync 충돌 기록이 없습니다');
  log(lines.join('\n'));
  return lines;
}

// ---------- 명령 ----------

async function main(argv) {
  const [command, ...rest] = argv;
  // 클라우드 세션은 받은 저장소 하나뿐이라 워크트리·잠금·미리 보기 자리를 쓰지 않는다. 반영은 PR (docs/dev/cloud.md)
  if (process.env.CLAUDE_CODE_REMOTE === 'true') {
    fail('클라우드 세션에서는 task:* 명령을 쓰지 않습니다. 지금 브랜치(main이면 git switch -c claude/<주제>)에서 고치고 커밋한 뒤 브랜치를 push해 main으로 PR을 엽니다. CI가 통과하면 워크플로가 병합·배포합니다 (docs/dev/cloud.md)');
  }
  const flag = (name) => rest.includes(name);
  const positional = rest.filter((arg) => !arg.startsWith('--'));
  switch (command) {
    case 'start': return startTask({ branch: positional[0], mainServer: await mainServerPort() });
    case 'sync': return syncTask();
    case 'check': return checkTask({ allowLocal: flag('--allow-local') });
    case 'pr': {
      const { prTask } = await import('./pr.mjs');
      const result = await prTask({ draft: flag('--draft'), test: flag('--test'), wait: !flag('--no-wait') });
      console.log(`결과: ${result.status}${result.url ? ` ${result.url}` : ''}. ${result.message}`);
      if (result.status === 'waiting') process.exitCode = EXIT_WAIT;
      else if (!['landed', 'opened'].includes(result.status)) process.exitCode = 1;
      return result;
    }
    case 'preview': {
      const result = await previewTask({ release: flag('--release') });
      if (result?.waiting !== undefined) process.exitCode = EXIT_WAIT;
      return result;
    }
    case 'overlay': return overlayTask({ argv: rest });
    case 'status': return statusTask();
    case 'report': return reportTask();
    case 'drop': return dropTask({ branch: positional[0], force: flag('--force') });
    default:
      fail(`명령: start <feature|fix|docs/주제> | sync | check [--allow-local] | pr [--draft] [--test] [--no-wait] | preview [--release] | overlay … | status | report | drop [브랜치] [--force]`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof TaskError ? error.message : error.stack ?? error);
    process.exitCode = 1;
  });
}
