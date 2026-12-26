// 저장소·브랜치·리소스 폴더의 위치. cli.mjs, r2.mjs, vitePlugin.mjs가 함께 쓴다.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 저장소(작업 폴더) 루트 */
export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** 리소스 폴더를 바로 주는 환경 변수 (테스트용) */
export const ASSET_HOME_ENV = 'GAMEBLOG_ASSET_HOME';

/** git 명령을 돌려 출력(끝 공백 제외)을 돌려준다. 실패하면 예외 */
export function git(args, cwd = REPO_ROOT) {
  return execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 }).trimEnd();
}

/** git 작업 폴더(워크트리 포함)의 주 체크아웃 루트. git이 없으면 null */
export function mainCheckoutRoot(root = REPO_ROOT) {
  try {
    return dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir'], root));
  } catch {
    return null;
  }
}

/**
 * `HEAD` 파일을 바로 읽은 브랜치 이름 (git을 띄우지 않는다). 브랜치가 아니면 'HEAD'.
 * 폴더를 위로 올라가며 `.git`(폴더, 워크트리는 `gitdir:` 파일)을 찾는다. 찾지 못하거나 모르는 꼴이면 undefined
 */
export function headBranch(root = REPO_ROOT) {
  try {
    let dir = resolve(root);
    for (;;) {
      const dotGit = join(dir, '.git');
      if (existsSync(dotGit)) {
        let gitDir = dotGit;
        if (statSync(dotGit).isFile()) {
          const pointer = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, 'utf8'));
          if (!pointer) return undefined;
          gitDir = resolve(dir, pointer[1]);
        }
        const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
        const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
        if (ref) return ref[1];
        return /^[0-9a-f]{40,64}$/.test(head) ? 'HEAD' : undefined;
      }
      const parent = dirname(dir);
      if (parent === dir) return undefined;
      dir = parent;
    }
  } catch {
    return undefined;
  }
}

/**
 * 지금 브랜치 이름. 브랜치가 아니면 'HEAD', git이 없으면 null.
 * 개발 서버가 요청마다 부르므로 `HEAD` 파일을 먼저 읽는다 (git을 띄우면 Windows에서 0.1초 넘게 서버가 멈춘다, docs/tools/editor.md "함정·한계").
 */
export function currentBranch(root = REPO_ROOT) {
  const fast = headBranch(root);
  if (fast !== undefined) return fast;
  try {
    // 커밋이 아직 없는 브랜치도 이름이 나온다.
    return git(['symbolic-ref', '--short', '-q', 'HEAD'], root);
  } catch {
    try {
      git(['rev-parse', '--git-dir'], root);
      return 'HEAD';
    } catch {
      return null;
    }
  }
}

/** 작업 브랜치면 그 이름, main·브랜치 아님·git 없음이면 null */
export const workBranch = (branch) => (branch && branch !== 'main' && branch !== 'HEAD' ? branch : null);

/**
 * 이 명령·개발 서버가 쓰는 리소스 브랜치 자리의 브랜치 (docs/dev/workflow.md M12).
 * 미리 보기 자리 실행기가 넘기는 GAMEBLOG_BRANCH가 먼저, 없으면 이 체크아웃의 브랜치. main이면 null(공용 자리만)
 */
export function assetBranch({ env = process.env, root = REPO_ROOT } = {}) {
  return workBranch(env.GAMEBLOG_BRANCH || currentBranch(root));
}

/**
 * 리소스를 확정(올리고 목록 고치기)해도 되는 브랜치인지. `main`이나 브랜치가 아닌 곳에서는 거절한다.
 * 원래 폴더(`main`)의 목록이 커밋 안 된 채 바뀌면 다른 세션의 병합이 멈춘다 (docs/dev/workflow.md M12).
 */
export function assertWorkBranch(root = REPO_ROOT) {
  const branch = currentBranch(root);
  if (branch === 'main' || branch === 'HEAD') {
    throw new Error(`${branch === 'main' ? 'main' : '브랜치가 아닌 곳'}에서는 리소스 목록을 바꾸지 않습니다. 작업 브랜치 워크트리(git worktree add ../GameBlog-wt/<주제> -b <브랜치> main)에서 합니다.`);
  }
  return branch;
}

/**
 * 리소스 폴더 `.assets/`: R2에서 받은 캐시(`<해시>.<확장자>`), 로컬 시험 자리(`local/`), 꺼낸 원본(`sources/`).
 * 워크트리도 원래 저장소 폴더의 것 하나를 함께 쓴다 (E1). 워크트리를 지워도 고치던 파일이 남는다.
 * 워크트리에 정션·링크로 걸지 않는다 (`git worktree remove`가 링크를 따라가 지운다).
 */
export function assetHome({ env = process.env, root = REPO_ROOT } = {}) {
  if (env[ASSET_HOME_ENV]) return resolve(env[ASSET_HOME_ENV]);
  return join(mainCheckoutRoot(root) ?? root, '.assets');
}
