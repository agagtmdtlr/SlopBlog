// 작업 흐름 도구가 모든 워크트리와 함께 보는 상태 (docs/dev/workflow.md).
// 상태는 <git 공용 폴더>/gameblog/에 있다. git이 보지 않고, 어느 워크트리에서 열어도 같은 곳이다.
//   lock                 main 잠금 (원래 폴더 main 맞추기, 편집기의 main에 반영)
//   tasks.json           진행 중인 작업        checks/      check 통과 기록
//   preview/owner.json   미리 보기 자리 주인    overlay/     세션별 로컬 기록
//   preview-queue.json   미리 보기 대기 번호표
//   conflicts.log        부딪힌 파일 기록       cleanup.log  뒷정리 기록
import { execFileSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** 작업 브랜치 이름 꼴 (CLAUDE.md "작업 흐름") */
export const BRANCH_PATTERN = /^(feature|fix|docs)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/**
 * 미리 보기 자리 (M8): 하나뿐이고 포트도 하나다. 쓰고 있으면 다음 브랜치는 번호표를 받고 기다린다.
 * 포트는 Windows 동적 포트 범위(이 PC 1025~15000, 기본 49152~65535) 밖에 둔다. 그 안이면 winnat(WSL·Docker)이 예약해 막을 수 있다.
 */
export const PREVIEW_PORT = 25180;
/** 주인의 서버가 꺼진 채 이만큼 지나면 기다리던 다음 브랜치가 넘겨받는다 */
export const PREVIEW_IDLE_MS = 10 * 60 * 1000;
/** 잠금이 이보다 오래 움직이지 않으면 주인이 죽은 것으로 본다. 주인 pid가 죽었으면 바로 치운다 */
export const LOCK_STALE_MS = 30 * 60 * 1000;
/** 다시 오지 않은 번호표를 지우는 시간 */
export const TICKET_EXPIRE_MS = 15 * 60 * 1000;

/** 명령을 돌려 표준 출력(끝 공백 제외)을 돌려준다. 실패하면 stderr를 담은 예외 */
export function run(command, args, cwd, { env, input } = {}) {
  try {
    return execFileSync(command, args, {
      cwd,
      windowsHide: true,
      encoding: 'utf8',
      input,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    }).trimEnd();
  } catch (error) {
    const detail = [error.stderr, error.stdout].map((text) => String(text ?? '').trim()).filter(Boolean).join('\n');
    const wrapped = new Error(`${command} ${args.join(' ')}: ${detail || error.message}`);
    wrapped.status = error.status;
    wrapped.stdout = String(error.stdout ?? '');
    throw wrapped;
  }
}

export const git = (args, cwd, options) => run('git', args, cwd, options);

/** 실패하면 null */
export function tryGit(args, cwd, options) {
  try {
    return git(args, cwd, options);
  } catch {
    return null;
  }
}

/** git 공용 폴더(원래 폴더의 .git) */
export const commonDir = (cwd) => git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
/** 원래 폴더 (main 체크아웃) */
export const mainRootOf = (cwd) => dirname(commonDir(cwd));
/** 이 작업 폴더의 맨 위 */
export const topLevel = (cwd) => resolve(git(['rev-parse', '--show-toplevel'], cwd));
/** 지금 브랜치. 브랜치가 아니면 null */
export const branchOf = (cwd) => tryGit(['symbolic-ref', '--short', '-q', 'HEAD'], cwd);
/** 워크트리를 두는 폴더: <원래 폴더>-wt (D:\AgentD\GameBlog → D:\AgentD\GameBlog-wt) */
export const worktreesHome = (mainRoot) => join(dirname(mainRoot), `${basename(mainRoot)}-wt`);
/** 브랜치 이름을 폴더·열쇠 이름으로: feature/desk-clock → feature--desk-clock */
export const branchSlug = (branch) => branch.replace(/\//g, '--');
/** 브랜치의 주제: feature/desk-clock → desk-clock */
export const topicOf = (branch) => branch.slice(branch.indexOf('/') + 1);

/** 상태 폴더 (<git 공용 폴더>/gameblog). 없으면 만든다 */
export function stateDir(cwd) {
  const dir = join(commonDir(cwd), 'gameblog');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/** 다 쓴 뒤 이름을 바꿔, 읽는 쪽이 반쯤 쓴 파일을 보지 않게 한다 */
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temp, path);
}

export function appendLog(path, line) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${new Date().toISOString()} ${line}\n`);
}

/** 프로세스가 살아 있는지 */
export function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/**
 * 있으면 실패하는 파일 만들기(`wx`)로 잠근다. 운영체제가 둘 중 하나만 성공하게 한다.
 * 잡으면 { release }, 남이 쥐고 있으면 { holder }. 주인이 죽었거나 staleMs를 넘긴 잠금은 치우고 다시 잡는다.
 */
export function tryLock(path, info = {}, { staleMs = LOCK_STALE_MS, now = Date.now() } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(path, 'wx');
      writeSync(fd, JSON.stringify({ ...info, pid: process.pid, at: now }));
      closeSync(fd);
      return { release: () => rmSync(path, { force: true }) };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = readJson(path, null);
    if (holder === null) {
      // 막 만들어 아직 쓰는 중일 수 있다. 잠깐 지나도 비어 있으면 버려진 것이다.
      let age = 0;
      try {
        age = now - statSync(path).mtimeMs;
      } catch {
        continue; // 그 사이 풀렸다
      }
      if (age < 5000) return { holder: { busy: true } };
    } else if (isAlive(holder.pid) && now - holder.at <= staleMs) {
      return { holder };
    }
    // 오래된 잠금: 이름을 바꿔 치운다. 이름 바꾸기는 하나만 성공한다.
    try {
      renameSync(path, `${path}.stale.${process.pid}`);
      rmSync(`${path}.stale.${process.pid}`, { force: true });
    } catch {
      // 다른 쪽이 먼저 치웠다
    }
  }
  return { holder: readJson(path, { busy: true }) };
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** 짧은 잠금을 잡고 fn을 돌린다 (번호표·작업 목록 고치기). timeoutMs 안에 못 잡으면 예외 */
export function withLock(path, fn, { timeoutMs = 10_000 } = {}) {
  const started = Date.now();
  for (;;) {
    const lock = tryLock(path, { short: true }, { staleMs: 30_000 });
    if (lock.release) {
      try {
        return fn();
      } finally {
        lock.release();
      }
    }
    if (Date.now() - started > timeoutMs) throw new Error(`${path} 잠금을 잡지 못했습니다`);
    pause(50);
  }
}

// ---------- 번호표 (M5) ----------

/**
 * 번호표를 받거나(이미 있으면 갱신) 내 차례를 본다: { position, ahead } (position 0이 내 차례).
 * `queue`는 줄 이름이다: 미리 보기 자리는 'preview-queue'.
 */
export function takeTicket(dir, branch, { now = Date.now(), expireMs = TICKET_EXPIRE_MS, queue: name = 'queue', ...extra } = {}) {
  return withLock(join(dir, `${name}.lock`), () => {
    const path = join(dir, `${name}.json`);
    const queue = readJson(path, []).filter((ticket) => ticket.branch === branch || now - ticket.seen <= expireMs);
    let mine = queue.find((ticket) => ticket.branch === branch);
    if (mine) Object.assign(mine, extra, { seen: now });
    else queue.push((mine = { ...extra, branch, since: now, seen: now }));
    writeJson(path, queue);
    const position = queue.indexOf(mine);
    return { position, ahead: queue.slice(0, position).map((ticket) => ticket.branch) };
  });
}

export function leaveQueue(dir, branch, { queue: name = 'queue' } = {}) {
  withLock(join(dir, `${name}.lock`), () => {
    const path = join(dir, `${name}.json`);
    writeJson(path, readJson(path, []).filter((ticket) => ticket.branch !== branch));
  });
}

export const readQueue = (dir, { queue: name = 'queue' } = {}) => readJson(join(dir, `${name}.json`), []);

// ---------- 작업 목록 ----------

export const readTasks = (dir) => readJson(join(dir, 'tasks.json'), {});

export function updateTasks(dir, change) {
  return withLock(join(dir, 'tasks.lock'), () => {
    const path = join(dir, 'tasks.json');
    const tasks = readJson(path, {});
    change(tasks);
    writeJson(path, tasks);
    return tasks;
  });
}

// ---------- 반영됐지만 아직 못 지운 워크트리 ----------

/** { <브랜치>: { path, head } }. 정리(cleanupTask)가 적고, 지우면 뺀다. 치우기(sweepWorktrees)가 본다 */
export const readLanded = (dir) => readJson(join(dir, 'landed.json'), {});

export function updateLanded(dir, change) {
  return withLock(join(dir, 'landed.lock'), () => {
    const path = join(dir, 'landed.json');
    const landed = readJson(path, {});
    change(landed);
    writeJson(path, landed);
    return landed;
  });
}

// ---------- check 통과 기록 ----------

const checkPath = (dir, branch) => join(dir, 'checks', `${branchSlug(branch)}.json`);
export const readCheck = (dir, branch) => readJson(checkPath(dir, branch), null);
export const writeCheck = (dir, branch, record) => writeJson(checkPath(dir, branch), record);
export const removeCheck = (dir, branch) => rmSync(checkPath(dir, branch), { force: true });

// ---------- 미리 보기 자리 (M7, M8) ----------

const PREVIEW_QUEUE = { queue: 'preview-queue' };
const ownerPath = (dir) => join(dir, 'preview', 'owner.json');
const previewLock = (dir) => join(dir, 'preview.lock');

/** 자리 주인 { branch, worktree, at, seen }. 비었으면 null. `seen`은 주인이 받았거나 서버가 켜진 것을 마지막으로 본 때다 */
export const readPreview = (dir) => readJson(ownerPath(dir), null);
/** 이 브랜치가 자리 주인이면 그 기록, 아니면 null */
export const previewOf = (dir, branch) => {
  const owner = readPreview(dir);
  return owner?.branch === branch ? owner : null;
};
export const readPreviewQueue = (dir) => readQueue(dir, PREVIEW_QUEUE);

/**
 * 자리를 받는다. `running`은 자리 포트에 서버가 떠 있는지다.
 * - 이미 주인이면 그대로 (seen 갱신).
 * - 비었거나, 주인 워크트리가 없거나, 주인 서버가 꺼진 채 `idleMs`가 지났으면 번호표 맨 앞의 브랜치가 받는다.
 * - 아니면 번호표를 받고 기다린다.
 * 돌려주는 것: { owner, took } (took: 넘겨받은 앞 주인 브랜치나 null) | { waiting, ahead, owner }
 */
export function claimPreview(dir, branch, worktree, { running, now = Date.now(), idleMs = PREVIEW_IDLE_MS } = {}) {
  return withLock(previewLock(dir), () => {
    const owner = readPreview(dir);
    if (owner?.branch === branch) {
      const mine = { ...owner, worktree, seen: now };
      writeJson(ownerPath(dir), mine);
      leaveQueue(dir, branch, PREVIEW_QUEUE);
      return { owner: mine, took: null };
    }
    // 주인 서버가 켜진 것을 보면 적어 둔다: 꺼진 지 얼마나 됐는지를 기다리는 쪽이 이것으로 잰다.
    if (owner && running) {
      owner.seen = now;
      writeJson(ownerPath(dir), owner);
    }
    const free = !owner || !owner.worktree || !existsSync(owner.worktree) || (!running && now - (owner.seen ?? owner.at ?? 0) > idleMs);
    const ticket = takeTicket(dir, branch, { now, ...PREVIEW_QUEUE });
    if (!free || ticket.position > 0) return { waiting: ticket.position, ahead: ticket.ahead, owner };
    const mine = { branch, worktree, at: now, seen: now };
    writeJson(ownerPath(dir), mine);
    leaveQueue(dir, branch, PREVIEW_QUEUE);
    return { owner: mine, took: owner?.branch ?? null };
  });
}

/** 주인이면 seen을 지금으로 고친다 (실행기가 서버를 띄울 때) */
export function touchPreview(dir, branch, { now = Date.now() } = {}) {
  withLock(previewLock(dir), () => {
    const owner = readPreview(dir);
    if (owner?.branch === branch) writeJson(ownerPath(dir), { ...owner, seen: now });
  });
}

/** 자리를 돌려주고 번호표도 버린다. 주인이었으면 그 기록, 아니면 null */
export function releasePreview(dir, branch) {
  return withLock(previewLock(dir), () => {
    const owner = readPreview(dir);
    if (owner?.branch === branch) rmSync(ownerPath(dir), { force: true });
    leaveQueue(dir, branch, PREVIEW_QUEUE);
    return owner?.branch === branch ? owner : null;
  });
}
