// Claude Code PreToolUse 가드 (docs/dev/workflow.md "훅"). .claude/settings.json이 도구를 쓰기 전에 부른다.
// 입력(stdin): {tool_name, tool_input, cwd}. 막을 때는 이유를 stderr에 쓰고 2로 끝난다 (Claude가 이유를 읽는다).
// 막는 것:
// - `git add -A` / `--all` / `.` (다른 세션의 파일까지 담긴다)
// - 원래 폴더(main)에서 브랜치·작업 폴더를 바꾸는 git 명령 (checkout, switch, restore, merge, rebase, reset, commit, pull, push, stash, cherry-pick, revert)
// - GAMEBLOG_LAND=, GAMEBLOG_PUSH_MAIN= (도구·PR 워크플로만 쓰는 열쇠)
// - 어디서든 원격 main을 향한 git push (x:main, --all 등). 세션 환경에 GAMEBLOG_PUSH_MAIN=1이 있을 때만 둔다. 반영은 npm run task:pr
// - node_modules가 원래 폴더의 연결(junction)인 워크트리에서 npm install류 (원래 폴더의 패키지가 바뀐다)
// - node_modules가 연결인 워크트리의 git worktree remove (연결을 따라가 원래 폴더의 node_modules가 지워진다)
// - 원래 폴더 안 파일의 Edit·Write (`.assets/local/@<브랜치>/`는 제외)
// - 어느 워크트리에서든 `.claude/launch.json`의 Edit·Write (세션별 설정은 npm run task:overlay)
// - 미리 보기 자리: preview_start 앞 확인, preview_stop 뒤 돌려주기 (guardPreview.mjs, PostToolUse로도 부른다)
// 클라우드 세션(CLAUDE_CODE_REMOTE=true)은 받은 저장소 하나에서 혼자 일하고 PR로 반영한다 (docs/dev/cloud.md).
// 거기서는 원래 폴더·워크트리·미리 보기 자리 규칙을 두지 않고, 열쇠 변수·`git add -A`·main을 향한 push만 막는다.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAIN_GIT = new Set(['checkout', 'switch', 'restore', 'merge', 'rebase', 'reset', 'commit', 'pull', 'push', 'stash', 'cherry-pick', 'revert']);
const NPM_CHANGE = new Set(['install', 'i', 'add', 'ci', 'uninstall', 'remove', 'rm', 'un', 'update', 'up', 'upgrade']);
const START = '작업은 작업 브랜치 워크트리에서 합니다: npm run task:start <feature|fix|docs/주제> (docs/dev/workflow.md)';
const ENQUEUE = 'main 반영은 PR로 합니다: 작업 워크트리에서 npm run task:pr (docs/dev/workflow.md "PR로 반영")';
const WORKTREE = '워크트리는 손으로 git worktree를 쓰지 않습니다: 만들기는 클로드 코드 기본 방식(앱 세션, claude -w)이나 npm run task:start <feature|fix|docs/주제>, 버리기 npm run task:drop, 반영 뒤 정리는 반영 명령이 한다. 손으로 하면 node_modules 연결·작업 목록·리소스 자리가 어긋나고, 지울 때는 원래 폴더의 패키지가 지워질 수 있다 (docs/rules.md "병렬 작업")';
const MERGE_BY_TOOL = 'PR 병합은 CI(.github/workflows/pr.yml)가 최신 main과 합친 꼴로 검사한 뒤 하나씩 한다. 손으로 병합하지 않는다 (docs/rules.md "병렬 작업")';
/** 통째로 지우는 명령: rm -r, Remove-Item -Recurse, rmdir /s, rd /s */
const REMOVE_COMMANDS = new Set(['rm', 'remove-item', 'ri', 'del', 'erase', 'rmdir', 'rd']);
const CLOUD_PR = '클라우드 세션은 main에 push하지 않고 작업 브랜치를 push해 main으로 PR을 엽니다. CI가 통과하면 워크플로가 병합합니다 (docs/dev/cloud.md)';

/** 클라우드 세션(Claude Code on the web)인지 */
export const isCloud = (env = process.env) => env.CLAUDE_CODE_REMOTE === 'true';

/**
 * git push 낱말(하위 명령 뒤)이 원격 main을 바꾸는지. `--all`·`--mirror`, 대상이 main인 refspec(`main`, `x:main`, `+HEAD:refs/heads/main`, `:main`).
 * refspec 없는 `git push`는 지금 브랜치를 올리므로 원래 폴더(main)에서만 main이다 (그것은 원래 폴더 규칙이 막는다).
 */
export function pushTargetsMain(rest) {
  if (rest.some((word) => word === '--all' || word === '--mirror')) return true;
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i];
    if (word === '--repo' || word === '-o' || word === '--push-option' || word === '--receive-pack' || word === '--exec') i++;
    else if (!word.startsWith('-')) positional.push(word);
  }
  return positional.slice(1).some((spec) => {
    const target = spec.replace(/^\+/, '').split(':').pop();
    return target === 'main' || target === 'refs/heads/main';
  });
}

/** `/d/AgentD/x` → `D:/AgentD/x`, 따옴표 없는 경로를 cwd 기준으로 푼다 */
export function toPath(text, cwd) {
  let path = text.replace(/^~(?=$|[\\/])/, process.env.USERPROFILE ?? process.env.HOME ?? '~');
  const drive = /^\/([a-zA-Z])(\/|$)/.exec(path);
  if (drive && process.platform === 'win32') path = `${drive[1].toUpperCase()}:/${path.slice(3)}`;
  return isAbsolute(path) ? resolve(path) : resolve(cwd, path);
}

export const isInside = (root, path) => {
  const rel = relative(root, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** 셸 명령을 토막(구분자 && || ; | 줄바꿈)으로, 토막을 낱말로 나눈다. 따옴표는 벗긴다 */
export function splitCommand(command) {
  const segments = [];
  let words = [];
  let word = null;
  const push = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const end = () => {
    push();
    if (words.length > 0) segments.push(words);
    words = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === "'" || c === '"') {
      const close = command.indexOf(c, i + 1);
      const stop = close === -1 ? command.length : close;
      word = (word ?? '') + command.slice(i + 1, stop);
      i = stop;
    } else if (c === '\\' && i + 1 < command.length && /["'\s$`]/.test(command[i + 1])) {
      word = (word ?? '') + command[++i];
    } else if (c === '\n' || c === ';' || c === '|' || c === '&') {
      end();
      if ((c === '&' || c === '|') && command[i + 1] === c) i++;
    } else if (/\s/.test(c)) {
      push();
    } else {
      word = (word ?? '') + c;
    }
  }
  end();
  return segments;
}

/** git 낱말들에서 -C 경로와 하위 명령을 찾는다 */
function parseGit(words, cwd) {
  let dir = cwd;
  let i = 1;
  while (i < words.length && words[i].startsWith('-')) {
    const option = words[i];
    if (option === '-C') dir = toPath(words[(i += 1)] ?? '.', dir);
    else if (option === '-c' || option === '--git-dir' || option === '--work-tree' || option === '--namespace') i++;
    i++;
  }
  return { dir, sub: words[i], rest: words.slice(i + 1) };
}

/**
 * 도구 호출을 보고 막을 이유를 돌려준다. 괜찮으면 null.
 * `mainRoot`는 원래 폴더, `isJunction(path)`는 그 경로가 연결(junction·심볼릭 링크)인지.
 */
export function checkTool({ tool_name: tool, tool_input: input = {}, cwd = process.cwd() }, { mainRoot, isJunction = defaultIsJunction, env = process.env }) {
  const cloud = isCloud(env);
  // 클라우드에서는 받은 저장소가 곧 작업 자리다: 원래 폴더 규칙을 두지 않는다.
  // 클로드 코드 기본 워크트리(<원래 폴더>/.claude/worktrees/<이름>)는 원래 폴더 안에 있어도 작업 자리다.
  const inMain = (path) => !cloud && mainRoot && isInside(mainRoot, path) && !isInside(join(mainRoot, '.claude', 'worktrees'), path);
  if (cloud && tool !== 'Bash' && tool !== 'PowerShell') return null;
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit' || tool === 'MultiEdit') {
    const file = input.file_path ?? input.notebook_path;
    if (!file || !mainRoot) return null;
    const path = toPath(file, cwd);
    if (/[\\/]\.claude[\\/]launch\.json$/i.test(path)) {
      return `.claude/launch.json은 손으로 고치지 않습니다. 이 세션만의 실행 설정은 npm run task:overlay -- launch --arg <값> --env <이름=값>, 모두가 쓸 항목은 --promote '<JSON>' 뒤 task:overlay -- promote (docs/dev/workflow.md "세션별 로컬 기록")`;
    }
    if (!inMain(path)) return null;
    const rel = relative(mainRoot, path).split('\\').join('/');
    if (/^\.assets\/local\/@[^/]+\//.test(rel)) return null;
    return `원래 폴더(main)의 파일은 고치지 않습니다: ${rel}. ${START}`;
  }
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const command = String(input.command ?? '');
  if (/\bGAMEBLOG_LAND\s*=|\$env:GAMEBLOG_LAND\b/.test(command)) return `GAMEBLOG_LAND는 작업 흐름 도구만 씁니다. ${ENQUEUE}`;
  if (/\bGAMEBLOG_PUSH_MAIN\s*=|\$env:GAMEBLOG_PUSH_MAIN\b/.test(command)) return `GAMEBLOG_PUSH_MAIN은 PR 워크플로와 편집기 반영만 씁니다. ${ENQUEUE}`;
  let here = cwd;
  for (let words of splitCommand(command)) {
    while (words.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words = words.slice(1);
    // cmd /c <명령>은 안의 명령으로 본다
    while (words.length > 2 && /^cmd(\.exe)?$/i.test(words[0]) && /^\/[ck]$/i.test(words[1])) words = words.slice(2);
    const [head] = words;
    if (!head) continue;
    const name = head.replace(/\.(exe|cmd)$/i, '').toLowerCase();
    if (name === 'cd' || name === 'set-location' || name === 'pushd' || name === 'sl') {
      const target = words.slice(1).find((word) => !word.startsWith('-'));
      if (target) here = toPath(target, here);
      continue;
    }
    if (name === 'git') {
      const { dir, sub, rest } = parseGit(words, here);
      if (sub === 'add' && rest.some((word) => word === '-A' || word === '--all' || word === '.' || word === ':/' || word === '-u')) {
        return `git add ${rest.join(' ')}: 이 작업에서 바꾼 파일만 경로로 골라 담습니다 (다른 세션의 변경이 섞입니다)`;
      }
      if (sub && MAIN_GIT.has(sub) && inMain(dir) && !(sub === 'pull' && rest.length === 1 && rest[0] === '--ff-only') && !(sub === 'stash' && ['list', 'show'].includes(rest[0]))) {
        return `원래 폴더(main)에서 git ${sub}는 하지 않습니다 (다른 세션이 쓰는 폴더입니다). ${ENQUEUE}. ${START}`;
      }
      if (sub === 'push' && pushTargetsMain(rest) && env.GAMEBLOG_PUSH_MAIN !== '1') {
        return cloud ? `${CLOUD_PR} (git push ${rest.join(' ')})` : `기능 워크트리 세션은 main에 push하지 않습니다 (git push ${rest.join(' ')}). ${ENQUEUE}`;
      }
      if (sub === 'worktree' && ['add', 'move', 'remove'].includes(rest[0]) && !cloud) {
        const target = rest.slice(1).find((word) => !word.startsWith('-'));
        if (rest[0] === 'remove' && target && isJunction(join(toPath(target, dir), 'node_modules'))) {
          return `node_modules가 원래 폴더의 연결이라 git worktree remove가 원래 폴더의 패키지를 지웁니다. ${WORKTREE}`;
        }
        return `git worktree ${rest[0]}: ${WORKTREE}`;
      }
      continue;
    }
    if (name === 'gh' && words[1] === 'pr' && words[2] === 'merge') return `gh pr merge: ${MERGE_BY_TOOL}`;
    if (REMOVE_COMMANDS.has(name) && mainRoot && !cloud) {
      // 워크트리 폴더나 -wt 폴더를 통째로 지우는 것 (안의 파일·폴더를 지우는 것은 둔다)
      const home = `${resolve(mainRoot)}-wt`;
      const targets = words.slice(1).filter((word) => !/^(-|\/[a-z]$)/i.test(word));
      const recursive = words.some((word) => /^-[a-z]*r/i.test(word) || /^-recurse$/i.test(word) || /^\/s$/i.test(word)) || name === 'rmdir' || name === 'rd';
      const hit = targets.find((word) => {
        // Windows 꼴 경로(..\GameBlog-wt\x)도 어디서나 같게 본다 (Linux CI에서도 테스트가 돈다)
        const rel = relative(home, toPath(word.replace(/\\/g, '/'), here));
        return !rel.startsWith('..') && !isAbsolute(rel) && rel.split(/[\\/]/).filter(Boolean).length <= 1;
      });
      if (recursive && hit) return `${hit}를 통째로 지우지 않습니다. ${WORKTREE}`;
    }
    if (name === 'npm' || name === 'pnpm' || name === 'yarn') {
      const sub = words.slice(1).find((word) => !word.startsWith('-'));
      if (sub && NPM_CHANGE.has(sub) && !inMain(here) && isJunction(join(here, 'node_modules'))) {
        return `이 워크트리의 node_modules는 원래 폴더의 연결이라 npm ${sub}가 원래 폴더의 패키지를 바꿉니다. cmd /c rmdir node_modules로 연결을 끊고 다시 합니다 (docs/dev/workflow.md M14)`;
      }
    }
  }
  return null;
}

function defaultIsJunction(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** cwd의 원래 폴더. git 저장소가 아니면 null */
export function mainRootFor(cwd) {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return dirname(resolve(common));
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let payload;
  try {
    payload = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    process.exit(0); // 읽지 못하면 막지 않는다.
  }
  const cwd = payload.cwd || process.cwd();
  const mainRoot = mainRootFor(cwd) ?? (process.env.CLAUDE_PROJECT_DIR ? mainRootFor(process.env.CLAUDE_PROJECT_DIR) : null);
  if (/preview_(start|stop)$/.test(String(payload.tool_name ?? '')) && !isCloud()) {
    // guardPreview가 이 파일을 불러 쓰므로 최상위 await 없이 부른다 (순환 import가 멈추지 않게).
    import('./guardPreview.mjs')
      .then(({ handlePreviewHook }) => handlePreviewHook(payload, mainRoot))
      .catch(() => null)
      .then((result) => {
        if (result?.block) {
          process.stderr.write(`${result.block}\n`);
          process.exit(2);
        }
        if (result?.note) {
          const hookEventName = payload.hook_event_name ?? 'PostToolUse';
          process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: result.note } }));
        }
        process.exit(0);
      });
  } else {
    const reason = checkTool({ ...payload, cwd }, { mainRoot });
    if (reason) {
      process.stderr.write(`${reason}\n`);
      process.exit(2);
    }
  }
}
