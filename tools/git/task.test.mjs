// 작업 흐름 CLI를 임시 저장소(원래 폴더 + 맨 원격)에서 돌려 본다. 테스트·빌드는 가짜 실행기로 바꾼다.
// PR 열기·CI 기다리기는 pr.test.mjs가 본다.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addPromote } from './overlay.mjs';
import { readCheck, readLanded, readPreview, readPreviewQueue, readTasks, stateDir, updateTasks } from './state.mjs';
import { TaskError, activeTasks, checkTask, deployLine, dropTask, previewTask, startTask, sweepWorktrees, syncTask } from './task.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'task-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const folders = { contents: ['snake', 'meadow', 'garden', 'pond'] };
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const commit = (root, file, text) => {
  write(root, file, text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', `change ${file}`], root);
};
const runs = [];
const runner = (args, cwd) => (runs.push({ args, cwd }), 0);
const check = (cwd, extra = {}) => checkTask({ cwd, runner, folders, assetsPending: () => [], log: quiet, ...extra });
// 반영은 PR 워크플로(CI)가 한다. 여기서는 작업 브랜치를 원격 main에 빨리 감아 넣어 병합을 흉내 낸다.
const merge = (cwd) => {
  git(['push', '-q', 'origin', 'HEAD:main'], cwd);
  return git(['rev-parse', 'HEAD'], cwd);
};
const drop = (branch) => dropTask({ branch, cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
const start = (branch) => startTask({ branch, cwd: mainRoot, log: quiet }).path;

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  for (const file of ['src/content/snake/a.ts', 'src/content/meadow/a.ts', 'src/content/garden/a.ts', 'src/content/pond/a.ts', 'src/lib/x.ts', 'docs/a.md']) write(mainRoot, file, 'one\n');
  git(['add', '--', 'src', 'docs']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('최근 배포 알림', () => {
  it('성공·진행 중은 그냥 보이고, 실패는 알린다', () => {
    expect(deployLine(null)).toBe(null);
    expect(deployLine({ sha: 'abcdef123', status: 'completed', conclusion: 'success', url: 'u' })).toBe('최근 배포: abcdef1 success');
    expect(deployLine({ sha: 'abcdef123', status: 'in_progress', conclusion: '', url: 'u' })).toBe('최근 배포: abcdef1 진행 중 (u)');
    expect(deployLine({ sha: 'abcdef123', status: 'completed', conclusion: 'failure', url: 'u' })).toMatch(/^알림: 최근 배포가 failure/);
  });
});

describe('작업 흐름', { timeout: 60_000 }, () => {
  it('start는 원래 폴더 옆 -wt에 워크트리를 만들고 이름 꼴을 지킨다', () => {
    expect(() => startTask({ branch: 'feature/Bad', cwd: mainRoot, log: quiet })).toThrow(TaskError);
    const path = start('feature/start-only');
    expect(path).toBe(join(`${mainRoot}-wt`, 'start-only'));
    expect(git(['symbolic-ref', '--short', 'HEAD'], path)).toBe('feature/start-only');
    expect(readTasks(stateDir(mainRoot))['feature/start-only'].path).toBe(path);
    expect(() => start('feature/start-only')).toThrow(/이미 있습니다/);
  });

  it('클로드 코드 기본 워크트리도 진행 중인 작업으로 본다 (작업 목록 없이, 치우기는 건드리지 않는다)', () => {
    const path = join(mainRoot, '.claude', 'worktrees', 'bright-fox');
    git(['worktree', 'add', '--quiet', path, '-b', 'worktree-bright-fox', 'origin/main']);
    try {
      const tasks = activeTasks(mainRoot);
      expect(tasks['worktree-bright-fox'].path).toBe(path);
      expect(tasks.main).toBeUndefined();
      expect(readTasks(stateDir(mainRoot))['worktree-bright-fox']).toBeUndefined();
      expect(sweepWorktrees({ mainRoot, cwd: mainRoot, log: quiet }).removed).toEqual([]);
      expect(existsSync(path)).toBe(true);
    } finally {
      git(['worktree', 'remove', '--force', path]);
      git(['branch', '-D', 'worktree-bright-fox']);
    }
  });

  it('check는 바뀐 곳만 테스트하고 기록을 남긴다. 변경이 없으면 거절', () => {
    const path = join(`${mainRoot}-wt`, 'start-only');
    expect(() => check(path)).toThrow(/다른 변경이 없습니다/);
    commit(path, 'src/content/snake/a.ts', 'two\n');
    runs.length = 0;
    const record = check(path);
    expect(runs.map((item) => item.args)).toEqual([['run', 'test:only', 'snake'], ['run', 'build']]);
    expect(record).toMatchObject({ branch: 'feature/start-only', files: ['src/content/snake/a.ts'], plan: { kind: 'only', names: ['snake'] } });
    expect(readCheck(stateDir(mainRoot), 'feature/start-only').head).toBe(git(['rev-parse', 'HEAD'], path));
  });

  it('check는 실패한 테스트·반영 안 한 기록·확정 안 한 리소스에서 멈춘다', () => {
    const path = join(`${mainRoot}-wt`, 'start-only');
    expect(() => check(path, { runner: () => 1 })).toThrow(/테스트가 실패/);
    expect(() => check(path, { assetsPending: () => ['preview/snake'] })).toThrow(/assets:promote/);
    expect(check(path, { assetsPending: () => ['preview/snake'], allowLocal: true }).branch).toBe('feature/start-only');
    addPromote(stateDir(mainRoot), 'feature/start-only', 'launch', { name: 'x' });
    expect(() => check(path)).toThrow(/task:overlay/);
  });

  it('drop은 워크트리와 브랜치를 지운다', async () => {
    const path = start('feature/no-check');
    commit(path, 'src/content/pond/a.ts', 'two\n');
    await dropTask({ branch: 'feature/no-check', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
    expect(existsSync(path)).toBe(false);
    expect(git(['branch', '--list', 'feature/no-check'])).toBe('');
  });

  it('sync는 main과 부딪히는 파일을 알려 주고 멈춘다', async () => {
    const g = start('fix/clash-g');
    const h = start('fix/clash-h');
    commit(g, 'docs/a.md', 'g\n');
    commit(h, 'docs/a.md', 'h\n');
    expect(syncTask({ cwd: g, log: quiet }).overlaps).toEqual([{ branch: 'fix/clash-h', files: ['docs/a.md'] }]);
    merge(g);
    await drop('fix/clash-g');
    expect(() => syncTask({ cwd: h, log: quiet })).toThrow(/docs\/a\.md/);
    expect(readFileSync(join(stateDir(mainRoot), 'conflicts.log'), 'utf8')).toMatch(/fix\/clash-h sync docs\/a\.md/);
    git(['merge', '--abort'], h);
    await dropTask({ branch: 'fix/clash-h', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
  });

  it('원래 폴더의 커밋 안 한 변경은 반영을 막지 않는다: 겹치면 원래 폴더 main만 뒤처진 채 두고, 새 작업은 origin/main에서 시작한다 (M23)', async () => {
    const path = start('fix/dirty-main');
    commit(path, 'src/content/pond/a.ts', 'dirty-branch\n');
    write(mainRoot, 'src/content/pond/a.ts', 'someone else\n');
    const before = git(['rev-parse', 'main']);
    const first = merge(path);
    await drop('fix/dirty-main');
    const next = start('fix/dirty-main-2');
    expect(git(['rev-parse', 'HEAD'], next)).toBe(first);
    // 겹친 파일은 그대로, 원래 폴더 main은 뒤처진 채
    expect(readFileSync(join(mainRoot, 'src/content/pond/a.ts'), 'utf8')).toBe('someone else\n');
    expect(git(['rev-parse', 'main'])).toBe(before);
    git(['checkout', '--', 'src/content/pond/a.ts']);
    // 안 겹치면 원래 폴더 main도 따라온다
    commit(next, 'src/content/garden/a.ts', 'two\n');
    write(mainRoot, 'src/content/meadow/a.ts', 'someone else\n');
    const second = merge(next);
    await drop('fix/dirty-main-2');
    start('fix/dirty-main-3');
    expect(git(['rev-parse', 'main'])).toBe(second);
    expect(readFileSync(join(mainRoot, 'src/content/meadow/a.ts'), 'utf8')).toBe('someone else\n');
    expect(readFileSync(join(mainRoot, 'src/content/pond/a.ts'), 'utf8').trim()).toBe('dirty-branch');
    git(['checkout', '--', 'src/content/meadow/a.ts']);
    await drop('fix/dirty-main-3');
  });

  it('도구 밖에서 origin에 들어온 커밋은 원래 폴더의 main이 따라잡는다', async () => {
    const outside = join(base, 'outside');
    git(['clone', '-q', remote, outside], base);
    git(['config', 'user.name', 'test'], outside);
    git(['config', 'user.email', 'test@example.invalid'], outside);
    commit(outside, 'docs/outside.md', 'x\n');
    git(['push', '-q', 'origin', 'main'], outside);
    const path = start('docs/after-outside');
    expect(existsSync(join(path, 'docs/outside.md'))).toBe(true);
    expect(git(['rev-parse', 'main'])).toBe(git(['rev-parse', 'main'], outside));
  });

  it('미리 보기 자리는 하나: 쓰고 있으면 기다리고, 돌려주거나 drop하면 다음 브랜치가 받는다', async () => {
    const a = start('feature/look-a');
    const b = start('feature/look-b');
    const preview = (cwd, running, extra = {}) => previewTask({ cwd, checkPort: async () => running, log: quiet, ...extra });
    // vite가 없으면 자리를 받기 전에 멈춘다 (원래 폴더 node_modules가 비어 서버가 바로 꺼지던 일)
    await expect(preview(a, false)).rejects.toThrow(/vite가 없/);
    expect(readPreview(stateDir(mainRoot))).toBeNull();
    for (const path of [a, b]) {
      mkdirSync(join(path, 'node_modules', 'vite', 'bin'), { recursive: true });
      writeFileSync(join(path, 'node_modules', 'vite', 'bin', 'vite.js'), '');
    }
    const dir = stateDir(mainRoot);
    expect(await preview(a, false)).toMatchObject({ branch: 'feature/look-a', worktree: a });
    expect(await preview(b, true)).toMatchObject({ waiting: 0, owner: { branch: 'feature/look-a' } });
    expect(readPreviewQueue(dir).map((ticket) => ticket.branch)).toEqual(['feature/look-b']);
    await expect(preview(a, true, { release: true })).rejects.toThrow(/preview_stop/);
    // 서버가 켜져 있으면 drop도 정리를 미룬다
    expect(await dropTask({ branch: 'feature/look-a', cwd: mainRoot, force: true, checkPort: async () => true, cleanupMode: 'inline', log: quiet })).toBe(false);
    expect(await dropTask({ branch: 'feature/look-a', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet })).toBe(true);
    expect(readPreview(dir)).toBeNull();
    expect(await preview(b, false)).toMatchObject({ branch: 'feature/look-b' });
    expect(await preview(b, false, { release: true })).toMatchObject({ branch: 'feature/look-b' });
    expect(readPreview(dir)).toBeNull();
    await dropTask({ branch: 'feature/look-b', cwd: mainRoot, force: true, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
  });

  it('잠긴 기본 워크트리: 반영 뒤 세션이 살아 있으면 두고, 끝나면(pid 죽음) 치우기가 지운다', async () => {
    const add = (name) => {
      const path = join(mainRoot, '.claude', 'worktrees', name);
      git(['worktree', 'add', '--quiet', path, '-b', `worktree-${name}`, 'origin/main']);
      return path;
    };
    const lock = (path, pid) => git(['worktree', 'lock', '--reason', `claude session x (pid ${pid})`, path]);
    const finish = (path) => dropTask({ cwd: path, checkPort: async () => false, cleanupMode: 'inline', log: quiet });
    const sweep = () => sweepWorktrees({ mainRoot, cwd: mainRoot, log: quiet });
    const deadPid = spawnSync(process.execPath, ['-e', '']).pid;

    const path = add('locked-fox');
    commit(path, 'src/content/pond/a.ts', 'locked\n');
    merge(path);
    git(['fetch', '-q', 'origin']);
    lock(path, process.pid);
    expect(await finish(path)).toBe(false);
    expect(readLanded(stateDir(mainRoot))['worktree-locked-fox'].path).toBe(path);
    expect(sweep().kept.find((item) => item.path === path).reason).toMatch(/잠겨 있음: claude session/);
    expect(existsSync(path)).toBe(true);

    // 새로 만든 빈 워크트리는 main에 들었어도 반영됐다고 적힌 것이 없어 두고, 사람이 건 잠금은 풀지 않는다
    const fresh = add('fresh-fox');
    git(['worktree', 'unlock', path]);
    git(['worktree', 'lock', '--reason', 'keep', path]);
    expect(sweep().removed).toEqual([]);
    git(['worktree', 'unlock', path]);

    lock(path, deadPid);
    expect(sweep().removed).toEqual([path]);
    expect(existsSync(path)).toBe(false);
    expect(git(['branch', '--list', 'worktree-locked-fox'])).toBe('');
    expect(readLanded(stateDir(mainRoot))['worktree-locked-fox']).toBeUndefined();
    expect(existsSync(fresh)).toBe(true);

    // 반영 뒤 같은 워크트리에서 새 커밋을 하면 다시 진행 중인 작업이다
    lock(fresh, process.pid);
    await finish(fresh);
    git(['worktree', 'unlock', fresh]);
    commit(fresh, 'src/content/pond/a.ts', 'more\n');
    expect(sweep().removed).toEqual([]);
    git(['worktree', 'remove', '--force', fresh]);
    git(['branch', '-D', 'worktree-fresh-fox']);
  });

  it('작업 목록에서 빠졌는데 남은 워크트리: 반영된 깨끗한 것만 치우고, 나머지는 알린다', () => {
    const done = start('feature/sweep-done');
    const dirty = start('feature/sweep-dirty');
    const ahead = start('feature/sweep-ahead');
    const busy = start('feature/sweep-busy');
    write(dirty, 'notes.txt', 'draft\n');
    commit(ahead, 'src/lib/sweep.ts', 'x\n');
    const dir = stateDir(mainRoot);
    updateTasks(dir, (tasks) => {
      for (const branch of ['feature/sweep-done', 'feature/sweep-dirty', 'feature/sweep-ahead']) delete tasks[branch];
    });
    const result = sweepWorktrees({ mainRoot, cwd: mainRoot, log: quiet });
    expect(result.removed).toEqual([done]);
    expect(existsSync(done)).toBe(false);
    expect(git(['branch', '--list', 'feature/sweep-done'])).toBe('');
    expect(result.kept.map((item) => item.path).sort()).toEqual([ahead, dirty].sort());
    // 작업 목록에 있는 것(busy)과 이 프로세스가 그 안에서 도는 것은 건드리지 않는다
    expect(existsSync(busy)).toBe(true);
    expect(sweepWorktrees({ mainRoot, cwd: dirty, log: quiet }).kept.map((item) => item.path)).toEqual([ahead]);
  });
});
