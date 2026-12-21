// 이어서 열 때 최신 main 받기를 임시 저장소(원래 폴더 + 맨 원격 + 다른 곳의 클론)에서 돌려 본다.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TaskError, context, startTask } from '../git/task.mjs';
import { SAVE_MESSAGE, catchUpView, followBranch, isSaveFile, resumeSync, splitDirty } from './resume.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'resume-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const elsewhere = join(base, 'elsewhere');
const quiet = () => {};
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const read = (root, file) => readFileSync(join(root, file), 'utf8');
const commit = (root, file, text) => {
  write(root, file, text);
  git(['add', '--', file], root);
  git(['commit', '-q', '-m', `change ${file}`], root);
};
/** 다른 곳(다른 세션·클라우드 PR)에서 main에 반영된 변경 */
const landElsewhere = (file, text) => {
  git(['pull', '-q', '--ff-only'], elsewhere);
  commit(elsewhere, file, text);
  git(['push', '-q', 'origin', 'main'], elsewhere);
};
const start = (topic) => startTask({ branch: `feature/${topic}`, cwd: mainRoot, log: quiet }).path;
const ctxOf = (path) => context(path);
const tuning = 'src/content/meadow/tuning.json';
const layout = 'src/content/meadow/layout.json';

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  git(['config', 'core.autocrlf', 'false']);
  for (const file of [tuning, layout, 'src/content/meadow/a.ts', 'src/lib/x.ts']) write(mainRoot, file, 'one\n');
  git(['add', '--', 'src']);
  git(['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '-q', '-m', 'init']);
  git(['config', 'user.name', 'test']);
  git(['config', 'user.email', 'test@example.invalid']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
  git(['clone', '-q', '-c', 'core.autocrlf=false', remote, elsewhere], base);
  git(['config', 'user.name', 'other'], elsewhere);
  git(['config', 'user.email', 'other@example.invalid'], elsewhere);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('편집기 저장 파일 가르기', () => {
  it('tuning.json·layout.json만 편집기 저장 파일이다', () => {
    expect(isSaveFile('src/content/meadow/tuning.json')).toBe(true);
    expect(isSaveFile('src/games/coloring/layout.json')).toBe(false); // 걷은 미니 게임 폴더
    expect(isSaveFile('src/content/home/handheld/tuning.json')).toBe(true);
    expect(isSaveFile('src/content/meadow/index.ts')).toBe(false);
    expect(isSaveFile('package.json')).toBe(false);
    expect(splitDirty([tuning, 'src/lib/x.ts'])).toEqual({ saves: [tuning], others: ['src/lib/x.ts'] });
  });
});

describe('이어서 열 때 최신 main 받기', { timeout: 60_000 }, () => {
  it('뒤처지지 않았으면 아무것도 하지 않는다', () => {
    const path = start('current');
    write(path, tuning, 'mine\n');
    expect(resumeSync(ctxOf(path), { log: quiet })).toMatchObject({ status: 'current' });
    expect(git(['status', '--porcelain'], path)).toContain('tuning.json');
  });

  it('깨끗하면 다른 곳에서 반영된 main을 받는다', () => {
    const path = start('clean');
    landElsewhere('src/lib/x.ts', 'from elsewhere\n');
    expect(resumeSync(ctxOf(path), { log: quiet })).toMatchObject({ status: 'merged', behind: 1, committed: [] });
    expect(read(path, 'src/lib/x.ts')).toBe('from elsewhere\n');
  });

  it('편집기 저장 파일만 바뀌었으면 그 경로만 커밋하고 받는다', () => {
    const path = start('saves');
    write(path, tuning, 'tuned\n');
    write(path, layout, 'placed\n');
    landElsewhere('src/content/meadow/a.ts', 'two\n');
    const result = resumeSync(ctxOf(path), { log: quiet });
    expect(result).toMatchObject({ status: 'merged' });
    expect(result.committed.sort()).toEqual([layout, tuning]);
    expect(git(['log', '--format=%s', '-1', 'HEAD^1'], path)).toBe(SAVE_MESSAGE);
    expect(read(path, tuning)).toBe('tuned\n');
    expect(read(path, 'src/content/meadow/a.ts')).toBe('two\n');
    expect(git(['status', '--porcelain'], path)).toBe('');
  });

  it('다른 파일이 섞여 바뀌었으면 받지도 커밋하지도 않는다', () => {
    const path = start('mixed');
    write(path, tuning, 'tuned\n');
    write(path, 'src/lib/x.ts', 'wip\n');
    const head = git(['rev-parse', 'HEAD'], path);
    landElsewhere('src/content/meadow/a.ts', 'three\n');
    expect(resumeSync(ctxOf(path), { log: quiet })).toMatchObject({ status: 'dirty', files: ['src/lib/x.ts'] });
    expect(git(['rev-parse', 'HEAD'], path)).toBe(head);
    expect(read(path, 'src/content/meadow/a.ts')).not.toBe('three\n');
  });

  it('부딪히면 병합을 되돌려 파일이 깨지지 않는다', () => {
    const path = start('conflict');
    write(path, tuning, 'mine\n');
    landElsewhere(tuning, 'theirs\n');
    const result = resumeSync(ctxOf(path), { log: quiet });
    expect(result).toMatchObject({ status: 'conflict', files: [tuning], committed: [tuning] });
    expect(read(path, tuning)).toBe('mine\n');
    expect(() => git(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], path)).toThrow();
    expect(git(['status', '--porcelain'], path)).toBe('');
  });

  it('원격을 못 받으면 원래 폴더 main 기준으로 계속한다', () => {
    const path = start('offline');
    landElsewhere('src/lib/x.ts', 'offline\n');
    const lines = [];
    const offline = () => {
      throw new TaskError('git fetch origin에 실패했습니다');
    };
    // 원격을 안 받았으니 origin/main은 이 브랜치를 만들 때 그대로라 받을 것이 없다
    expect(resumeSync(ctxOf(path), { log: (line) => lines.push(line), fetch: offline })).toMatchObject({ status: 'current' });
    expect(lines[0]).toMatch(/원격을 받지 못해/);
  });

  it('원래 폴더에서 열 때 main을 빨리 감는다', () => {
    landElsewhere('src/lib/x.ts', 'view\n');
    expect(catchUpView(ctxOf(mainRoot), { log: quiet })).toBe('moved');
    expect(read(mainRoot, 'src/lib/x.ts')).toBe('view\n');
    expect(catchUpView(ctxOf(mainRoot), { log: quiet })).toBe('current');
    expect(existsSync(join(mainRoot, '.git'))).toBe(true);
  });

  it('원래 폴더에 반영 안 한 값이 있어도 합쳐서 빨리 감고, 같은 값이 갈리면 그대로 연다', () => {
    const values = (a, b) => `${JSON.stringify({ page: { a, b } }, null, 2)}\n`;
    landElsewhere(tuning, values(1, 1));
    catchUpView(ctxOf(mainRoot), { log: quiet });
    write(mainRoot, tuning, values(2, 1));
    landElsewhere(tuning, values(1, 3));
    expect(catchUpView(ctxOf(mainRoot), { log: quiet })).toBe('moved');
    expect(read(mainRoot, tuning)).toBe(values(2, 3));
    landElsewhere(tuning, values(5, 3));
    const lines = [];
    expect(catchUpView(ctxOf(mainRoot), { log: (line) => lines.push(line) })).toBe('conflict');
    expect(lines.join()).toMatch(/page\.a/);
    expect(read(mainRoot, tuning)).toBe(values(2, 3));
  });
});

describe('원래 폴더가 PR 브랜치에 있을 때', { timeout: 60_000 }, () => {
  it('main은 합치지 않고, 원격 같은 브랜치의 최신만 빨리 감아 받는다', () => {
    const original = join(base, 'original-pr');
    git(['switch', '-q', '-c', 'claude/pr', 'origin/main'], elsewhere);
    commit(elsewhere, 'src/lib/pr.ts', 'pr one\n');
    git(['push', '-q', '-u', 'origin', 'claude/pr'], elsewhere);
    git(['clone', '-q', '-c', 'core.autocrlf=false', '-b', 'claude/pr', remote, original], base);
    const ctx = ctxOf(original);
    const lines = [];
    expect(followBranch(ctx, { log: (line) => lines.push(line) })).toBe('current');
    expect(lines.join()).toMatch(/main은 합치지 않고/);
    expect(lines.join()).not.toMatch(/task:sync/);

    // 세션이 PR 브랜치에 push하고, main도 다른 곳에서 움직였다
    commit(elsewhere, 'src/lib/pr.ts', 'pr two\n');
    git(['push', '-q', 'origin', 'claude/pr'], elsewhere);
    git(['switch', '-q', 'main'], elsewhere);
    landElsewhere('src/lib/main-only.ts', 'main\n');
    expect(followBranch(ctx, { log: quiet })).toBe('moved');
    expect(read(original, 'src/lib/pr.ts')).toBe('pr two\n');
    expect(existsSync(join(original, 'src/lib/main-only.ts'))).toBe(false);
    expect(git(['rev-parse', 'HEAD'], original)).toBe(git(['rev-parse', 'origin/claude/pr'], original));

    // 바꾼 파일이 있으면 받지 않는다
    git(['switch', '-q', 'claude/pr'], elsewhere);
    git(['pull', '-q', '--ff-only'], elsewhere);
    commit(elsewhere, 'src/lib/pr.ts', 'pr three\n');
    git(['push', '-q', 'origin', 'claude/pr'], elsewhere);
    git(['switch', '-q', 'main'], elsewhere);
    write(original, tuning, 'local\n');
    expect(followBranch(ctx, { log: quiet })).toBe('dirty');
    expect(read(original, 'src/lib/pr.ts')).toBe('pr two\n');
  });
});
