// 편집 환경 한 줄 실행기: npm run edit -- [콘텐츠] [--mode objects|sculpt] [--topic <주제>] [--tab] [--no-open]
// (docs/tools/editor.md "실행하기", docs/dev/environments.md)
// 콘텐츠를 주지 않고 터미널에서 돌리면 번호 메뉴(`menu.mjs`)로 콘텐츠를 고른다.
// 개발 서버를 띄우고(이미 떠 있으면 그대로 쓴다) 콘텐츠 편집기 주소(`?content=<id>&edit`)를 전용 창으로 연다 (`appWindow.mjs`, `--tab`이면 평소 브라우저의 탭으로).
// 셰이더·재질과 자리·카메라를 그 편집기 하나에서 고친다 (2026-12-15 배치 앱을 합침, docs/tools/abstractView.md).
//   - 원래 폴더에서(기본): 원래 폴더 서버(포트 25173). 값 파일을 저장하고 편집기의 "main에 반영"으로 바로 반영한다 (M22).
//   - 작업 워크트리에서: 미리 보기 자리(포트 25180)를 받아 그 워크트리의 서버를 띄운다. 저장은 그 워크트리 파일에, 반영은 커밋 뒤 task:pr.
//   - 원래 폴더에서 --topic <주제>: 코드도 같이 고칠 때. 워크트리 `feature/<주제>`를 만들거나(있으면 그대로) 그 워크트리에서 위와 같이.
// 서버를 띄우기 전에 최신 main을 받는다 (원래 폴더는 main 빨리 감기, 워크트리는 `resume.mjs`).
// 의존성이 없거나 package-lock.json과 다르면 서버를 띄우기 직전에 설치한다 (`modules.mjs`).
// 이 명령이 띄운 서버는 Ctrl+C로 끄고, 받은 미리 보기 자리도 그때 돌려준다.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findPr, runGh } from '../git/pr.mjs';
import { TaskError, context, mainServerPort, portInUse, startTask } from '../git/task.mjs';
import { BRANCH_PATTERN, PREVIEW_IDLE_MS, PREVIEW_PORT, claimPreview, releasePreview, touchPreview, worktreesHome } from '../git/state.mjs';
import { openAppWindow } from './appWindow.mjs';
import { askChoice, contentChoices } from './menu.mjs';
import { ensureModules } from './modules.mjs';
import { catchUpView, followBranch, resumeSync } from './resume.mjs';
import { SlotError, slotCommand } from './slot.mjs';

/** 원래 폴더 서버 포트 (.claude/launch.json `gameblog`) */
export const MAIN_PORT = 25173;
/** 메인 페이지(게임기 보기)를 고르는 이름 */
export const HOME_ID = 'home';

export class EditError extends Error {}
const fail = (message) => {
  throw new EditError(message);
};

/** 편집기를 열 때 고를 수 있는 탭 (`&mode=`, src/editor/state.ts) */
export const EDIT_MODES = ['objects', 'sculpt'];

/** 명령 인자: { id, topic, open, mode, tab }. 콘텐츠를 안 주면 id는 null (메뉴로 고르거나 메인 페이지). `mode`는 처음 열 편집기 탭, `tab`이면 전용 창 대신 평소 브라우저 */
export function parseArgs(argv) {
  const options = { id: null, topic: null, open: true, mode: null, tab: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') options.open = false;
    else if (arg === '--tab') options.tab = true;
    else if (arg === '--mode') {
      options.mode = argv[++i] ?? fail(`--mode 뒤에 탭을 씁니다 (${EDIT_MODES.join(', ')})`);
      if (!EDIT_MODES.includes(options.mode)) fail(`모르는 탭: ${options.mode}. 고를 수 있는 탭: ${EDIT_MODES.join(', ')}`);
    }
    else if (arg === '--topic') options.topic = argv[++i] ?? fail('--topic 뒤에 주제를 씁니다 (예: --topic meadow-grass)');
    else if (arg.startsWith('--')) fail(`모르는 옵션: ${arg}`);
    else options.id = arg;
  }
  return options;
}

/**
 * 편집기 주소의 쿼리를 만든다. 이름은 contents.json의 `open.content`나, 아직 목록에 없는 등록 콘텐츠(`registered`, 작은 행성 같은 것)다.
 * `mode`를 주면 그 탭으로 연다 (`&mode=sculpt`는 지형 탭). id가 없으면 고를 수 있는 이름과 함께 멈춘다
 */
export function editQuery(contents, id, { registered = [], mode = null } = {}) {
  const tab = mode ? `&mode=${mode}` : '';
  if (id === HOME_ID) return `?edit${tab}`;
  const listed = contents.map((content) => content.open?.content).filter(Boolean);
  if (!listed.includes(id) && !registered.includes(id)) {
    const ids = [...new Set([HOME_ID, ...listed, ...registered.filter((name) => name !== HOME_ID)])];
    fail(`모르는 콘텐츠: ${id}. 고를 수 있는 이름: ${ids.join(', ')}`);
  }
  return `?content=${id}&edit${tab}`;
}

/** 등록부(`src/content/index.ts`의 `BUILT_IN_LOADERS`)의 콘텐츠 id. 메인 페이지 목록에 아직 없는 콘텐츠도 편집기로 연다 */
export function registeredContents(source) {
  const block = /(?:BUILT_IN_LOADERS|CONTENT_LOADERS)[^{]*\{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/^\s*'?([a-z0-9-]+)'?\s*:\s*\(\)\s*=>/gm)].map((match) => match[1]);
}

export const editUrl = (port, query) => `http://localhost:${port}/${query}`;

function readContents(root) {
  return JSON.parse(readFileSync(join(root, 'src/content/home/contents.json'), 'utf8')).contents;
}

function readRegistered(root) {
  const file = join(root, 'src/content/index.ts');
  return existsSync(file) ? [...registeredContents(readFileSync(file, 'utf8')), ...sceneContents(root)] : [];
}

/** 편집기에서 만든 씬 (`src/content/scenes/<id>/scene.json`, docs/content/scenes.md) */
export function sceneContents(root) {
  const folder = join(root, 'src/content/scenes');
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(folder, entry.name, 'scene.json')))
    .map((entry) => entry.name)
    .sort();
}

/** 브라우저로 주소 열기. 셸을 거치지 않아 주소의 &가 깨지지 않는다 */
export function openBrowser(url) {
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).unref();
}

/** 편집기 주소를 전용 창으로 연다. `tab`이면 평소 브라우저로 */
export const openEditor = (url, { tab = false, log } = {}) => (tab ? openBrowser(url) : openAppWindow(url, openBrowser, { log }));

export async function waitForPort(port, child, { timeoutMs = 60_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (child.exitCode !== null) fail(`개발 서버가 뜨지 못하고 끝났습니다 (종료 코드 ${child.exitCode})`);
    if (await portInUse(port)) return;
    await new Promise((done) => setTimeout(done, 300));
  }
  fail(`${timeoutMs / 1000}초 안에 포트 ${port}에 서버가 뜨지 않았습니다`);
}

/** 원래 폴더(워크트리가 아닌 저장소 폴더)인가. main이 아닌 브랜치를 받아 둔 원래 폴더를 작업 워크트리와 가른다 */
export function isOriginalFolder(ctx) {
  const [a, b] = [resolve(ctx.top), resolve(ctx.mainRoot)];
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/**
 * 원래 폴더가 열린 PR의 브랜치에 있으면 그 PR 번호 (`npm run edit`이 PR 편집기 보기로 넘긴다, 2026-12-21 사용자 요청).
 * 작업 워크트리, main, `--topic`, PR이 없는 브랜치, PR을 못 읽으면(gh 로그인 없음 등) null: 그때는 하던 대로 연다
 */
export function prToDemo(ctx, options, find = (branch) => findPr(runGh, ctx.top, branch)) {
  if (options.topic || !ctx.branch || ctx.branch === 'main' || !isOriginalFolder(ctx)) return null;
  try {
    return find(ctx.branch)?.number ?? null;
  } catch {
    return null;
  }
}

/** 원래 폴더에서 --topic이면 워크트리를 만들거나 찾아 그 경로를 돌려준다 */
async function worktreeFor(ctx, topic, log) {
  const branch = `feature/${topic}`;
  if (!BRANCH_PATTERN.test(branch)) fail('주제는 소문자·숫자·-로 씁니다 (예: --topic meadow-grass)');
  const path = join(worktreesHome(ctx.mainRoot), topic);
  if (existsSync(path)) {
    log(`있는 워크트리를 씁니다: ${path}`);
    return path;
  }
  return startTask({ branch, cwd: ctx.mainRoot, mainServer: await mainServerPort(), log }).path;
}

/** 서버를 띄울 계획: { port, cwd, start(), stop() } */
async function plan(options, log) {
  let ctx = context(process.cwd());
  const inMain = ctx.branch === 'main' || !ctx.branch;
  if (inMain && options.topic) ctx = context(await worktreeFor(ctx, options.topic, log));
  else if (!inMain && options.topic) fail('--topic은 원래 폴더에서 씁니다. 워크트리에서는 빼고 돌립니다');

  if (ctx.branch === 'main' || !ctx.branch) {
    catchUpView(ctx, { log });
    log('원래 폴더(main) 서버 → 값을 저장하고, 다 고쳤으면 편집기의 "main에 반영"을 누릅니다');
    return {
      port: MAIN_PORT,
      root: ctx.top,
      spawnServer: () =>
        spawn(process.execPath, [join(ctx.top, 'node_modules/vite/bin/vite.js'), '--port', String(MAIN_PORT), '--strictPort'], { cwd: ctx.top, stdio: 'inherit' }),
      release: () => {},
    };
  }

  const running = await portInUse(PREVIEW_PORT);
  const result = claimPreview(ctx.dir, ctx.branch, ctx.top, { running });
  if (result.waiting !== undefined) {
    const who = result.owner ? `${result.owner.branch}가 쓰는 중 (${running ? '서버 켜짐' : `서버 꺼짐, ${PREVIEW_IDLE_MS / 60_000}분 지나면 넘겨받음`})` : '먼저 온 브랜치가 있음';
    fail(`미리 보기 자리를 받지 못했습니다: ${who}. 기다리는 ${result.waiting + 1}번째입니다. 조금 뒤 다시`);
  }
  if (result.took) log(`${result.took}의 자리를 넘겨받았습니다`);
  // 최신 main 받기 (resume.mjs). 이 워크트리 서버가 떠 있으면 열린 편집기가 옛 값을 다시 저장할 수 있어 받지 않는다.
  // 원래 폴더가 main이 아닌 브랜치면(PR 브랜치를 받아 둔 것) main을 합치지 않고 그 브랜치의 원격 최신만 받는다 (followBranch).
  const original = isOriginalFolder(ctx);
  if (running) log('이 워크트리 서버가 이미 떠 있어 최신 main을 받지 않습니다. 받으려면 그 서버를 Ctrl+C로 끄고 다시 엽니다');
  else if (original) followBranch(ctx, { log });
  else resumeSync(ctx, { log });
  if (original) log(`${ctx.branch} (${ctx.top}) → 저장은 원래 폴더 파일에. main으로 돌아가기 전에 되돌리거나 이 브랜치에 커밋합니다`);
  else log(`${ctx.branch} (${ctx.top}) → 저장은 이 워크트리의 tuning.json에`);
  return {
    port: PREVIEW_PORT,
    root: ctx.top,
    spawnServer: () => {
      const command = slotCommand({ dir: ctx.dir });
      touchPreview(ctx.dir, ctx.branch);
      return spawn(command.command, command.args, { cwd: command.cwd, env: command.env, stdio: 'inherit' });
    },
    release: () => releasePreview(ctx.dir, ctx.branch),
  };
}

/** 콘텐츠를 안 줬으면 번호 메뉴로 고른다. 터미널이 아니면 묻지 않고 메인 페이지 */
async function chooseMissing(options, interactive) {
  if (options.id !== null) return;
  if (!interactive) {
    options.id = HOME_ID;
    return;
  }
  const items = contentChoices(context(process.cwd()).top).map((item) => ({ ...item, label: `${item.label}  (${item.id})` }));
  const picked = await askChoice('무엇을 열까요?', items);
  options.id = picked.id;
}

/** 편집기를 연다 */
export async function editTask({ argv = [], log = console.log, interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY) } = {}) {
  const options = parseArgs(argv);
  // 원래 폴더가 PR 브랜치에 있으면 그 PR을 PR 보기 전용 폴더에서 편집기로 연다: main을 합치지 않고 원래 폴더도 건드리지 않는다
  const prNumber = prToDemo(context(process.cwd()), options);
  if (prNumber !== null) {
    log(`원래 폴더가 PR #${prNumber}의 브랜치에 있어 PR 편집기 보기로 엽니다 (npm run demo -- ${prNumber} --edit). 원래 폴더는 그대로 두니, 다 보면 git switch main`);
    const { demo } = await import('./demo.mjs');
    await demo({ argv: [String(prNumber), '--edit', ...(options.tab ? ['--tab'] : []), ...(options.open ? [] : ['--no-open'])], log });
    return;
  }
  await chooseMissing(options, interactive);
  const server = await plan(options, log);
  const url = editUrl(server.port, editQuery(readContents(server.root), options.id, { registered: readRegistered(server.root), mode: options.mode }));
  const open = () => {
    log(`편집기 → ${url}`);
    if (options.open) openEditor(url, { tab: options.tab, log });
  };

  if (await portInUse(server.port)) {
    log(`포트 ${server.port}에 서버가 이미 떠 있어 그대로 씁니다`);
    open();
    return;
  }

  // 서버가 떠 있지 않을 때만 설치한다 (떠 있으면 위에서 돌아갔다): Windows는 쓰는 중인 패키지 파일을 바꾸지 못한다
  if (!ensureModules(server.root, { log })) {
    server.release();
    fail(`의존성을 설치하지 못했습니다. 위 오류와 인터넷 연결을 보고 다시 열거나 ${server.root}에서 npm ci`);
  }

  const child = server.spawnServer();
  let stopping = false;
  let up = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
  };
  // SIGHUP: Windows에서 창(바로가기 `npm run launch` 창 포함)을 닫을 때. 받지 않으면 node가 바로 끝나 자리를 돌려주지 못한다.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, () => stop(signal === 'SIGINT' ? signal : 'SIGTERM'));
  child.on('exit', (code) => {
    // 서버가 뜨지 못했으면(포트를 남이 쥠 등) 자리는 그대로 둔다: 떠 있는 서버가 이 브랜치 것일 수 있다.
    if (up) server.release();
    log(up ? '개발 서버를 껐습니다' + (server.port === PREVIEW_PORT ? ', 미리 보기 자리를 돌려주었습니다' : '') : '개발 서버가 뜨지 못했습니다');
    process.exit(code ?? 0);
  });
  try {
    await waitForPort(server.port, child);
    up = true;
  } catch (error) {
    stop('SIGTERM');
    throw error;
  }
  open();
  log('끝내려면 Ctrl+C 또는 이 창을 닫습니다');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  editTask({ argv: process.argv.slice(2) }).catch((error) => {
    const known = error instanceof EditError || error instanceof TaskError || error instanceof SlotError;
    console.error(known ? error.message : (error.stack ?? error));
    process.exitCode = 1;
  });
}
