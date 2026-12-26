// PR 보기 원클릭 실행기: npm run demo -- [PR 번호] [--edit] [--tab] [--no-open] (바로가기 `GameBlog PR 보기`가 이것을 부른다)
// (docs/dev/environments.md "PR 보기")
// 묻지 않고 가장 최근에 바뀐 열린 PR을 배포본과 같은 빌드로 띄워 브라우저로 연다. 빌드라서 편집기가 없다.
// 원래 폴더도 작업 워크트리도 건드리지 않는다: PR 커밋을 전용 폴더(`<원래 폴더>-demo`, 브랜치 없는 워크트리)에 꺼내 거기서 빌드한다.
// 떠 있는 동안 창에서 번호로 다른 PR로 바꾸고, Enter로 최신 커밋을 다시 받는다. 창을 닫으면 서버가 꺼진다.
// 편집기 보기(`--edit`, 창에서 E): 빌드 대신 같은 폴더에서 개발 서버를 띄워 편집기를 전용 창으로 연다 (2026-12-21 사용자 요청. `--tab`이면 평소 브라우저로).
// 원래 폴더를 PR 브랜치로 바꾸지 않고 PR을 편집기로 본다. 그 폴더에서 저장한 값은 다음 PR을 열 때 덮이고, main에 반영도 없다.
// 포크에서 온 PR은 열지 않는다: 빌드가 그 PR의 코드를 이 PC에서 돌린다.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ghJson, runGh } from '../git/pr.mjs';
import { git, isAlive, readJson, tryGit, writeJson } from '../git/state.mjs';
import { TaskError, context, portInUse, syncModules } from '../git/task.mjs';
import { openBrowser, openEditor, startPage, waitForPort } from './edit.mjs';
import { waitEnter } from './menu.mjs';

/** 바로가기 이름 (파일 이름은 `<이름>.lnk`) */
export const DEMO_NAME = 'GameBlog PR 보기';
/** 빌드 미리 보기 포트. R2 CORS 정책에 든 포트라 다른 번호로는 그림·모델이 안 나온다 (docs/tools/r2.md) */
export const DEMO_PORT = 4173;
/** 편집기 보기 개발 서버 포트. 원래 폴더 서버(25173·25174)·미리 보기 자리(25180)와 겹치지 않게. 리소스는 `/__assets`로 받아 CORS와 상관없다 */
export const DEMO_EDIT_PORT = 25181;
const DEMO_REF = 'refs/gameblog/demo';

export class DemoError extends Error {}
const fail = (message) => {
  throw new DemoError(message);
};

/** 명령 인자: { number, open, edit, tab }. 번호를 안 주면 null (가장 최근 PR). `edit`이면 빌드 대신 편집기로 연다 */
export function parseDemoArgs(argv) {
  const options = { number: null, open: true, edit: false, tab: false };
  for (const arg of argv) {
    if (arg === '--no-open') options.open = false;
    else if (arg === '--edit') options.edit = true;
    else if (arg === '--tab') options.tab = true;
    else if (/^#?\d+$/.test(arg)) options.number = Number(arg.replace('#', ''));
    else fail(`모르는 인자: ${arg}. 사용법: npm run demo -- [PR 번호] [--edit] [--tab] [--no-open]`);
  }
  return options;
}

/** 창에서 E: 빌드 보기와 편집기 보기를 바꾼다 */
export const isModeToggle = (line) => /^e$/i.test(line.trim());

/** 볼 수 있는 PR: 포크가 아닌 것, 최근에 바뀐 차례 */
export function demoChoices(prs) {
  return prs.filter((pr) => !pr.isCrossRepository).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** 번호를 줬으면 그 PR, 아니면 맨 앞(가장 최근). 없으면 까닭과 함께 멈춘다 */
export function pickPr(choices, number = null) {
  if (number !== null) return choices.find((pr) => pr.number === number) ?? fail(`#${number}은 볼 수 있는 열린 PR이 아닙니다 (닫혔거나 병합됐거나 포크에서 온 PR)`);
  return choices[0] ?? fail('열린 PR이 없습니다. 병합된 결과는 배포 사이트에서 봅니다: https://agagtmdtlr.github.io/SlopBlog/');
}

/** 창에 친 한 줄의 뜻: 빈 줄은 지금 PR 다시 받기, 숫자는 그 PR, 그 밖은 null */
export function readCommand(line, current) {
  const text = line.trim().replace(/^#/, '');
  if (text === '') return current;
  return /^\d+$/.test(text) ? Number(text) : null;
}

/**
 * PR이 바꾼 콘텐츠 id (메인 페이지는 뺀다). 등록부 `src/content/index.ts`에 있는 것만 본다:
 * 메인 페이지 목록(contents.json)에 아직 없는 새 콘텐츠도 주소로는 열린다.
 */
export function changedContents(files, registry) {
  const ids = new Set([...registry.matchAll(/^\s*'?([\w-]+)'?:\s*\(\)\s*=>\s*import\(/gm)].map((match) => match[1]));
  const folders = new Set(files.map((file) => /^src\/content\/([^/]+)\//.exec(file)?.[1]).filter(Boolean));
  return [...folders].filter((folder) => folder !== 'home' && ids.has(folder));
}

/** 전용 폴더: 원래 폴더 옆 `<이름>-demo` */
export const demoRoot = (mainRoot) => join(dirname(mainRoot), `${basename(mainRoot)}-demo`);

const prLine = (pr) => `#${pr.number} ${pr.title}${pr.isDraft ? ' (초안)' : ''}`;

function listPrs(mainRoot) {
  const fields = 'number,title,isDraft,isCrossRepository,updatedAt';
  return demoChoices(ghJson(runGh, ['pr', 'list', '--state', 'open', '--limit', '50', '--json', fields], mainRoot) ?? []);
}

/** PR의 최신 커밋을 전용 폴더에 꺼낸다. 그 폴더는 이 도구 것이라 남은 변경은 덮는다 */
export function checkoutPr(mainRoot, number) {
  const root = demoRoot(mainRoot);
  git(['fetch', '--quiet', 'origin', `+refs/pull/${number}/head:${DEMO_REF}`], mainRoot);
  if (existsSync(join(root, '.git'))) git(['checkout', '--quiet', '--force', '--detach', DEMO_REF], root);
  else {
    if (existsSync(root)) fail(`${root}가 이미 있는데 이 도구가 만든 폴더가 아닙니다. 옮기거나 이름을 바꾼 뒤 다시 엽니다`);
    git(['worktree', 'prune'], mainRoot);
    git(['worktree', 'add', '--quiet', '--detach', root, DEMO_REF], mainRoot);
  }
  return root;
}

/** 의존성: main과 같으면 원래 폴더 것을 잇고, 다르면 전용 폴더에 따로 깐다 (같은 잠금 파일로 깐 것이 있으면 그대로) */
function prepareModules(mainRoot, root, log) {
  syncModules({ top: root, mainRoot }, () => {});
  const modules = join(root, 'node_modules');
  if (existsSync(modules) && lstatSync(modules).isSymbolicLink()) return;
  const lock = git(['rev-parse', 'HEAD:package-lock.json'], root);
  const mark = join(modules, '.gameblog-lock');
  if (existsSync(mark) && readFileSync(mark, 'utf8') === lock) return;
  log('이 PR은 의존성이 main과 달라 따로 설치합니다 (몇 분 걸릴 수 있음)');
  const { status } = spawnSync('npm ci', { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], shell: true });
  if (status !== 0) fail('npm ci에 실패했습니다');
  writeFileSync(mark, lock);
}

export const viteBin = (root) => join(root, 'node_modules', 'vite', 'bin', 'vite.js');

export function build(root, log) {
  log('빌드하는 중… (10초쯤)');
  rmSync(join(root, 'dist'), { recursive: true, force: true });
  const result = spawnSync(process.execPath, [viteBin(root), 'build', '--logLevel', 'error'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  if (result.status !== 0) fail('이 PR은 빌드되지 않습니다. 위 오류를 봅니다');
}

/** 먼저 열 쿼리: PR이 바꾼 콘텐츠가 하나면 그 콘텐츠, 아니면 메인 페이지. 편집기 보기면 편집기를 연 채로, 아니면 `start`(씬 목록) */
export const firstQuery = (ids, edit = false, start = '?edit') => {
  if (ids.length === 1) return `?content=${ids[0]}${edit ? '&edit' : ''}`;
  return edit ? start : '';
};

/** 보기 방식에 따른 포트 */
export const portOf = (edit) => (edit ? DEMO_EDIT_PORT : DEMO_PORT);

/** PR 커밋이 origin/main과 부딪히는지. `git merge-tree --write-tree`는 부딪히면 1로 끝난다 (그 밖의 실패는 모른다고 보고 알리지 않는다) */
function conflictsWithMain(root) {
  return spawnSync('git', ['merge-tree', '--write-tree', '--no-messages', 'origin/main', 'HEAD'], { cwd: root, windowsHide: true, stdio: 'ignore' }).status === 1;
}

/** 볼 주소들을 적고 브라우저로 열 주소를 돌려준다 */
function announce(root, pr, edit, log) {
  const url = `http://localhost:${portOf(edit)}/`;
  const mode = edit ? '편집기 보기' : '빌드 보기';
  log(`\n${prLine(pr)}  [${git(['rev-parse', '--short', 'HEAD'], root)}] ${mode}\n${edit ? '편집기' : '메인 페이지'} → ${url}${firstQuery([], edit, startPage(root))}`);
  const base = tryGit(['merge-base', 'origin/main', 'HEAD'], root);
  const files = base ? git(['diff', '--name-only', base, 'HEAD'], root).split('\n') : [];
  const ids = changedContents(files, readFileSync(join(root, 'src/content/index.ts'), 'utf8'));
  for (const id of ids) log(`이 PR이 바꾼 콘텐츠 → ${url}${firstQuery([id], edit)}`);
  if (edit) log(`편집기에서 저장한 값은 ${root}에만 남고 다음 PR을 열 때 덮입니다. main에 반영은 원래 폴더 편집기에서 합니다`);
  // PR이 main과 부딪히면 알리기만 한다: 푸는 것은 PR을 맡은 쪽이다 (이 폴더는 PR 커밋 그대로)
  if (base && conflictsWithMain(root)) log('이 PR은 main과 부딪혀 지금은 병합되지 않습니다. PR을 맡은 세션이 풀면 Enter로 다시 받습니다');
  return url + firstQuery(ids, edit, startPage(root));
}

export async function demo({ argv = [], log = console.log } = {}) {
  const options = parseDemoArgs(argv);
  const { mainRoot, dir } = context(resolve(dirname(fileURLToPath(import.meta.url))));
  const recordPath = join(dir, 'demo.json');
  // 편집기 보기는 전용 창, 빌드 보기는 평소 브라우저
  const openPage = (url, editing) => (editing ? openEditor(url, { tab: options.tab, log }) : openBrowser(url));

  const open = readJson(recordPath, null);
  if (open?.kind === 'pr' && isAlive(open.pid)) {
    log(`이미 열린 PR 보기 창이 있어 그 화면을 엽니다: #${open.number}. 다른 PR·최신 커밋·편집기 보기(E)는 그 창에서 바꿉니다`);
    if (options.open) openPage(open.url, open.edit);
    return;
  }
  // 빌드 보기 창(kind 'local')은 4173만 쓴다. 편집기 보기는 다른 포트라 함께 떠도 되지만 기록 파일은 하나라 그 창을 먼저 닫게 한다
  if (open?.kind === 'local' && isAlive(open.pid)) fail(`빌드 보기 창이 떠 있습니다. 그 창을 닫고 다시 엽니다`);

  let server = null;
  const stopServer = async () => {
    const child = server;
    server = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const gone = new Promise((done) => child.once('exit', done));
    child.kill();
    await gone;
  };
  const quit = async () => {
    await stopServer();
    rmSync(recordPath, { force: true });
    process.exit(process.exitCode ?? 0);
  };
  // SIGHUP: Windows에서 창을 닫을 때
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, quit);

  let current = null;
  let edit = options.edit;
  const show = async (number) => {
    const choices = listPrs(mainRoot);
    const pr = pickPr(choices, number);
    log(`\n${prLine(pr)} 받는 중…`);
    await stopServer();
    current = pr.number;
    const root = checkoutPr(mainRoot, pr.number);
    prepareModules(mainRoot, root, log);
    const port = portOf(edit);
    if (await portInUse(port)) fail(`포트 ${port}를 다른 서버가 쓰고 있습니다. 그 서버를 끄고 다시 엽니다${edit ? '' : ' (gameblog-production 등)'}`);
    // 편집기 보기는 개발 서버(편집기·저장 경로가 붙는다), 빌드 보기는 배포본과 같은 빌드
    if (!edit) build(root, log);
    const args = edit ? [viteBin(root), '--port', String(port), '--strictPort'] : [viteBin(root), 'preview', '--port', String(port), '--strictPort', '--logLevel', 'error'];
    const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
    server = child;
    child.on('exit', () => {
      if (server === child) log('서버가 꺼졌습니다. Enter로 다시 띄웁니다');
    });
    await waitForPort(port, child);
    const url = announce(root, pr, edit, log);
    writeJson(recordPath, { kind: 'pr', pid: process.pid, number: pr.number, url, edit });
    const others = choices.filter((other) => other.number !== pr.number);
    if (others.length > 0) log(`\n다른 PR:\n${others.map((other) => `  ${prLine(other)}`).join('\n')}`);
    if (options.open) openPage(url, edit);
  };
  const help = () =>
    log(`\nEnter: 최신 커밋 다시 받기 · PR 번호 + Enter: 그 PR로 바꾸기 · E + Enter: ${edit ? '빌드 보기로' : '편집기 보기로'} · 창 닫기: 끝`);

  await show(options.number).catch(async (error) => {
    // 빌드가 안 되는 PR이어도 다른 PR로 바꿀 수 있게 창을 살려 둔다. 볼 PR을 못 골랐거나 터미널이 아니면 끝낸다
    await stopServer();
    if (current === null || !process.stdin.isTTY) throw error;
    console.error(error.message);
  });
  if (!process.stdin.isTTY) return; // 서버가 이 프로세스를 붙들고 있다
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', quit);
  help();
  for await (const line of rl) {
    if (isModeToggle(line)) {
      edit = !edit;
      await show(current).catch((error) => console.error(error.message));
      help();
      continue;
    }
    const number = readCommand(line, current);
    if (number === null) log('PR 번호를 숫자로 칩니다');
    else await show(number).catch((error) => console.error(error.message));
    help();
  }
  await quit();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.title = DEMO_NAME;
  demo({ argv: process.argv.slice(2) }).catch(async (error) => {
    console.error(error instanceof DemoError || error instanceof TaskError ? error.message : (error.stack ?? error));
    process.exitCode = 1;
    await waitEnter('\nEnter를 누르면 창을 닫습니다');
    process.exit();
  });
}
