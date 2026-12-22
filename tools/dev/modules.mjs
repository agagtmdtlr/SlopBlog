// 편집기를 열 때 의존성 맞추기 (docs/dev/environments.md "의존성 자동 설치", 2026-12-22 사용자 요청).
// `npm run edit`·`launch`(바로가기 `GameBlog 편집`·`GameBlog 지형 편집`)이 서버를 띄우기 직전에 부른다.
// package-lock.json과 실제로 깔린 것(npm이 적어 두는 node_modules/.package-lock.json)을 견줘 없거나 다를 때만 설치한다.
//   - `npm ci`가 아니라 `npm install --no-save`: 다른 것만 바꾸고, 실패하면 npm이 되돌려 쓰던 node_modules가 남는다 (package-lock.json은 그대로).
//   - node_modules가 원래 폴더로 이어진 연결이면 설치하지 않는다: 원래 폴더의 패키지가 바뀐다 (M14).
// 이 파일과 이것을 부르는 실행기는 node_modules 없이도 돌아야 하므로 패키지를 맨 위에서 import하지 않는다.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const INSTALL_COMMAND = 'npm install --no-save --no-audit --no-fund --include=dev';

const viteFile = (root) => join(root, 'node_modules', 'vite', 'bin', 'vite.js');

function readPackages(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).packages ?? null;
  } catch {
    return null;
  }
}

/** 깔린 것이 잠금과 다른 패키지 자리들. 다른 OS용처럼 안 깔려도 되는 것(`optional`)은 없어도 맞다고 본다 */
export function outdatedPackages(wanted, installed) {
  return Object.entries(wanted)
    .filter(([path, entry]) => {
      if (path === '') return false;
      const have = installed[path];
      return have ? have.version !== entry.version : !entry.optional;
    })
    .map(([path]) => path);
}

/** 의존성 상태: 'missing'(vite가 없어 서버를 못 띄움) | 'outdated' | 'current' */
export function modulesState(root) {
  if (!existsSync(viteFile(root))) return 'missing';
  const wanted = readPackages(join(root, 'package-lock.json'));
  if (!wanted) return 'current'; // 견줄 잠금 파일이 없다
  const installed = readPackages(join(root, 'node_modules', '.package-lock.json'));
  return installed && outdatedPackages(wanted, installed).length === 0 ? 'current' : 'outdated';
}

const isLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

const runInstall = (root) => spawnSync(INSTALL_COMMAND, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], shell: true }).status === 0;

/**
 * 의존성이 없거나 잠금과 다르면 설치한다. 서버를 띄울 수 있으면 true.
 * 설치가 안 돼도(인터넷 없음, 다른 서버가 파일을 쥠) 쓰던 vite가 있으면 알리고 그대로 연다.
 */
export function ensureModules(root, { log = console.log, install = runInstall } = {}) {
  const state = modulesState(root);
  if (state === 'current') return true;
  if (isLink(join(root, 'node_modules'))) {
    log('원래 폴더와 함께 쓰는 의존성이 package-lock.json과 다릅니다. 원래 폴더에서 편집기를 한 번 열면 맞춰집니다');
    return state !== 'missing';
  }
  log(state === 'missing' ? '의존성을 설치합니다 (처음에는 몇 분 걸릴 수 있음)' : '의존성이 바뀌어 새로 맞춥니다 (잠시 걸릴 수 있음)');
  if (install(root) && existsSync(viteFile(root))) {
    log('의존성을 설치했습니다');
    return true;
  }
  if (!existsSync(viteFile(root))) return false;
  log(`의존성을 맞추지 못해 있던 것으로 엽니다. 화면이 이상하면 다른 서버 창을 닫고 다시 열거나 ${root}에서 npm ci`);
  return true;
}
