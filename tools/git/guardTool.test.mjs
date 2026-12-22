import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkTool, splitCommand, toPath } from './guardTool.mjs';

const mainRoot = resolve('/repo/GameBlog');
const wt = resolve('/repo/GameBlog-wt/topic');
const linked = new Set([join(wt, 'node_modules')]);
const options = { mainRoot, isJunction: (path) => linked.has(path), env: {} };
const bash = (command, cwd = mainRoot) => checkTool({ tool_name: 'Bash', tool_input: { command }, cwd }, options);
const edit = (file_path, cwd = mainRoot, tool_name = 'Edit') => checkTool({ tool_name, tool_input: { file_path }, cwd }, options);

describe('도구 가드', () => {
  it('명령 나누기', () => {
    expect(splitCommand(`cd "a b" && git commit -m 'x; y' | cat; ls\nnpm i`)).toEqual([['cd', 'a b'], ['git', 'commit', '-m', 'x; y'], ['cat'], ['ls'], ['npm', 'i']]);
    expect(toPath('x', mainRoot)).toBe(join(mainRoot, 'x'));
  });

  it.each([
    ['git add -A', mainRoot],
    ['git add .', wt],
    ['git -C ../GameBlog-wt/topic add --all', mainRoot],
    ['git commit -m x', mainRoot],
    ['git merge --no-ff feature/x', mainRoot],
    ['git status && git checkout -- .claude/launch.json', mainRoot],
    ['git -c core.x=1 pull', mainRoot],
    ['cd .. && cd GameBlog && git reset --hard', mainRoot],
    [`git -C ${mainRoot} push origin main`, wt],
    ['GAMEBLOG_LAND=1 git merge x', wt],
    ['$env:GAMEBLOG_LAND = "1"', wt],
    ['npm install', wt],
    ['npm i -D three', wt],
    [`git worktree remove ${wt}`, mainRoot],
    ['git worktree remove --force ../GameBlog-wt/other', mainRoot],
    ['git worktree add ../GameBlog-wt/x -b feature/x main', mainRoot],
    ['git worktree move ../GameBlog-wt/x ../GameBlog-wt/y', mainRoot],
    [`rm -rf ${wt}`, mainRoot],
    ['rm -rf ../GameBlog-wt', mainRoot],
    ['Remove-Item -Recurse -Force ..\\GameBlog-wt\\topic', mainRoot],
    ['cmd /c rmdir /s /q ..\\GameBlog-wt\\topic', mainRoot],
    ['rmdir ../GameBlog-wt/topic', mainRoot],
    ['gh pr merge 12 --merge', wt],
    ['git push origin HEAD:main', wt],
    ['git push origin feature/x:refs/heads/main', wt],
    ['git push --force origin +main', wt],
    ['git push origin :main', wt],
    ['git push --all origin', wt],
    ['GAMEBLOG_PUSH_MAIN=1 git push origin HEAD:main', wt],
    ['$env:GAMEBLOG_PUSH_MAIN = "1"', wt],
  ])('막는다: %s', (command, cwd) => {
    expect(bash(command, cwd)).toBeTypeOf('string');
  });

  it.each([
    ['git status', mainRoot],
    ['git log --oneline -5 && git diff', mainRoot],
    ['git worktree list', mainRoot],
    ['git worktree prune', mainRoot],
    ['rm -rf dist node_modules/.vite', wt],
    ['Remove-Item -Recurse -Force .vite', wt],
    ['rm ../GameBlog-wt/topic/a.txt', mainRoot],
    ['gh pr view 12', wt],
    ['git fetch origin', mainRoot],
    ['git stash list', mainRoot],
    ['git add src/a.ts docs/b.md', wt],
    ['git commit -m "git add -A 금지"', wt],
    [`cd ${wt} && git commit -m x`, mainRoot],
    [`git -C ${wt} merge main`, mainRoot],
    ['npm run task:pr', wt],
    ['npm install', mainRoot],
    ['npm test', wt],
    ['echo GAMEBLOG_PUSH_MAIN', mainRoot],
    ['git push -u origin feature/x', wt],
    ['git push origin feature/main-menu', wt],
    ['git push', wt],
  ])('둔다: %s', (command, cwd) => {
    expect(bash(command, cwd)).toBeNull();
  });

  it('main을 향한 push는 세션 환경에 GAMEBLOG_PUSH_MAIN=1이 있을 때만 둔다', () => {
    const push = { tool_name: 'Bash', tool_input: { command: 'git push origin HEAD:main' }, cwd: wt };
    expect(checkTool(push, options)).toMatch(/task:pr/);
    expect(checkTool(push, { ...options, env: { GAMEBLOG_PUSH_MAIN: '1' } })).toBeNull();
    expect(checkTool(push, { ...options, env: { GAMEBLOG_PUSH_MAIN: '0' } })).toMatch(/task:pr/);
  });

  it('원래 폴더 안 파일은 고치지 않는다 (리소스 브랜치 자리는 제외)', () => {
    expect(edit(join(mainRoot, 'src/main.ts'))).toMatch(/task:start/);
    expect(edit('docs/README.md', mainRoot, 'Write')).toMatch(/docs\/README.md/);
    expect(checkTool({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(mainRoot, 'a.ipynb') }, cwd: mainRoot }, options)).toBeTypeOf('string');
    expect(edit(join(mainRoot, '.assets/local/@feature--x/a.png'))).toBeNull();
    expect(edit(join(wt, 'src/main.ts'))).toBeNull();
    expect(edit(resolve('/elsewhere/notes.md'))).toBeNull();
    expect(checkTool({ tool_name: 'Read', tool_input: { file_path: join(mainRoot, 'a') }, cwd: mainRoot }, options)).toBeNull();
  });

  it('클로드 코드 기본 워크트리(.claude/worktrees)는 작업 자리다', () => {
    const own = join(mainRoot, '.claude/worktrees/bright-fox');
    expect(edit(join(own, 'src/main.ts'), own)).toBeNull();
    expect(bash('git commit -m x', own)).toBeNull();
    expect(bash('git add -A', own)).toMatch(/git add/);
    expect(edit(join(mainRoot, '.claude/settings.json'))).toMatch(/task:start/);
  });

  it('저장소 밖이면 막지 않는다', () => {
    expect(checkTool({ tool_name: 'Bash', tool_input: { command: 'git commit -m x' }, cwd: mainRoot }, { mainRoot: null })).toBeNull();
  });

  it('.claude/launch.json은 어느 워크트리에서도 손으로 고치지 않는다', () => {
    expect(edit(join(wt, '.claude/launch.json'), wt)).toMatch(/task:overlay/);
    expect(edit(join(wt, '.claude/settings.json'), wt)).toBeNull();
  });

  it('클라우드 세션은 받은 저장소에서 고치고 커밋하되, main에 push하지 않는다', () => {
    const cloud = { ...options, env: { CLAUDE_CODE_REMOTE: 'true' } };
    const run = (command) => checkTool({ tool_name: 'Bash', tool_input: { command }, cwd: mainRoot }, cloud);
    expect(checkTool({ tool_name: 'Edit', tool_input: { file_path: join(mainRoot, 'src/main.ts') }, cwd: mainRoot }, cloud)).toBeNull();
    expect(checkTool({ tool_name: 'Write', tool_input: { file_path: join(mainRoot, '.claude/launch.json') }, cwd: mainRoot }, cloud)).toBeNull();
    expect(run('git switch -c claude/topic && git commit -m x')).toBeNull();
    expect(run('git push -u origin claude/topic')).toBeNull();
    expect(run('git push origin HEAD:main')).toMatch(/PR/);
    expect(run('git add -A')).toBeTypeOf('string');
    expect(run('GAMEBLOG_PUSH_MAIN=1 git push origin HEAD:main')).toBeTypeOf('string');
  });
});
