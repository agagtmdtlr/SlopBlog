// 값 파일 바로 반영을 임시 저장소(원래 폴더 + 맨 원격 + 다른 사람 클론)에서 돌려 본다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stateDir, tryLock } from '../git/state.mjs';
import { catchUpMain } from '../git/task.mjs';
import { formatValues } from './mergeValues.mjs';
import { CONTENTS_FILE, bumpUpdated, contentIdsOf, pendingValueFiles, publishMessage, publishValues, syncValues, updatedStamp, valueStatus } from './publish.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'publish-')));
const remote = join(base, 'remote.git');
const mainRoot = join(base, 'GameBlog');
const other = join(base, 'other');
const git = (args, cwd = mainRoot) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const read = (root, file) => readFileSync(join(root, file), 'utf8');
const pushFromOther = (file, text) => {
  git(['pull', '-q', '--ff-only'], other);
  write(other, file, text);
  git(['add', '--', file], other);
  git(['commit', '-q', '-m', `other ${file}`], other);
  git(['push', '-q', 'origin', 'main'], other);
};
const TUNING = 'src/content/meadow/tuning.json';
const LAYOUT = 'src/content/home/handheld/layout.json';
const values = (n) => `${JSON.stringify({ grass: { height: n } }, null, 2)}\n`;
const CONTENTS = `{
  "title": "Game Blog",
  "contents": [
    {
      "title": "초원",
      "added": "2026-11-25",
      "updated": "2026-12-02T19:15",
      "preview": { "image": "preview/meadow" },
      "open": { "content": "meadow" }
    },
    {
      "title": "구체",
      "added": "2026-12-04",
      "updated": "2026-12-05T09:45",
      "open": { "content": "spheres" }
    }
  ]
}
`;
const NOW = new Date(2026, 11, 12, 16, 5);
const layout = (x) => `${JSON.stringify({ version: 1, objects: [{ id: 'a', kind: 'k', space: 'desk', transform: [x, 0, 0, 1] }] }, null, 2)}\n`;

beforeAll(() => {
  git(['init', '-q', '--bare', '-b', 'main', remote], base);
  git(['init', '-q', '-b', 'main', mainRoot], base);
  for (const root of [mainRoot]) {
    git(['config', 'user.name', 'test'], root);
    git(['config', 'user.email', 'test@example.invalid'], root);
    git(['config', 'core.autocrlf', 'false'], root);
  }
  write(mainRoot, TUNING, values(1));
  write(mainRoot, LAYOUT, layout(1));
  write(mainRoot, 'src/lib/x.ts', 'one\n');
  write(mainRoot, CONTENTS_FILE, CONTENTS);
  git(['add', '--', 'src']);
  git(['commit', '-q', '-m', 'init']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '-q', '-u', 'origin', 'main']);
  git(['clone', '-q', '-c', 'core.autocrlf=false', remote, other], base);
  git(['config', 'user.name', 'other'], other);
  git(['config', 'user.email', 'other@example.invalid'], other);
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('값 파일 바로 반영', { timeout: 60_000 }, () => {
  it('커밋 메시지에 콘텐츠 이름과 파일을 적는다', () => {
    expect(publishMessage([TUNING, LAYOUT])).toBe(`Update meadow, home/handheld values from the editor\n\n- ${TUNING}\n- ${LAYOUT}`);
  });

  it('콘텐츠 값이면 contents.json에서 그 항목의 updated만 고친다 (메인 페이지는 목록에 없다)', () => {
    expect(contentIdsOf([TUNING, LAYOUT, 'src/content/spheres/layout.json'])).toEqual(['meadow', 'spheres']);
    // 구체 들판 안의 홀로그램 들판은 콘텐츠 id가 holo다
    expect(contentIdsOf(['src/content/spheres/holo/tuning.json'])).toEqual(['holo']);
    expect(updatedStamp(NOW)).toBe('2026-12-12T16:05');
    const out = bumpUpdated(CONTENTS, ['spheres'], '2026-12-12T16:05');
    expect(out).toBe(CONTENTS.replace('2026-12-05T09:45', '2026-12-12T16:05'));
    expect(bumpUpdated(CONTENTS, ['nothing'], 'x')).toBe(CONTENTS);
  });

  it('값 파일만 골라 origin/main 위에 커밋하고 push한다. 다른 변경은 그대로 남는다', () => {
    pushFromOther('src/lib/y.ts', 'from other\n');
    write(mainRoot, TUNING, values(2));
    write(mainRoot, 'src/lib/x.ts', 'local work\n');
    expect(pendingValueFiles(mainRoot)).toEqual([TUNING]);

    const result = publishValues(mainRoot, { now: NOW });
    expect(result.files).toEqual([TUNING, CONTENTS_FILE]);
    expect(git(['rev-parse', 'main'])).toBe(result.commit);
    expect(git(['rev-parse', 'main'], remote)).toBe(result.commit);
    expect(git(['diff', '--name-only', `${result.commit}~1`, result.commit]).split('\n')).toEqual([CONTENTS_FILE, TUNING]);
    expect(read(mainRoot, CONTENTS_FILE)).toBe(CONTENTS.replace('2026-12-02T19:15', '2026-12-12T16:05'));
    expect(git(['show', `${result.commit}:${TUNING}`])).toBe(values(2).trim());
    // 다른 사람의 커밋 위에 있고, 원래 폴더에도 그 파일이 들어왔다
    expect(read(mainRoot, 'src/lib/y.ts')).toBe('from other\n');
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('M src/lib/x.ts');
    expect(pendingValueFiles(mainRoot)).toEqual([]);
    write(mainRoot, 'src/lib/x.ts', 'one\n');
  });

  it('편집기에서 새로 만든 씬 파일은 git이 모르는 파일이어도 반영한다 (다른 새 파일은 담지 않는다)', () => {
    const SCENE = 'src/content/scenes/tiny-garden/scene.json';
    const scene = `${JSON.stringify({ version: 1, title: '작은 정원', objects: [] }, null, 2)}\n`;
    write(mainRoot, SCENE, scene);
    write(mainRoot, 'src/content/scenes/tiny-garden/notes.json', '{}\n');
    write(mainRoot, 'src/lib/new.ts', 'new\n');
    expect(pendingValueFiles(mainRoot)).toEqual([SCENE]);
    expect(publishMessage([SCENE])).toMatch(/^Update tiny-garden values/);
    const result = publishValues(mainRoot, { now: NOW });
    expect(result.files).toEqual([SCENE]);
    expect(git(['show', `${result.commit}:${SCENE}`], remote)).toBe(scene.trim());
    expect(git(['ls-files', '--', SCENE])).toBe(SCENE);
    expect(pendingValueFiles(mainRoot)).toEqual([]);
    rmSync(join(mainRoot, 'src/content/scenes/tiny-garden/notes.json'));
    rmSync(join(mainRoot, 'src/lib/new.ts'));
  });

  it('반영할 것이 없으면 아무것도 하지 않는다', () => {
    const before = git(['rev-parse', 'main']);
    expect(publishValues(mainRoot)).toEqual({ commit: null, files: [] });
    expect(git(['rev-parse', 'main'])).toBe(before);
  });

  it('같은 값이 다른 곳에서도 다르게 바뀌었으면 덮지 않고 묻고, 고른 쪽으로 반영한다', () => {
    const tidy = (x) => formatValues(LAYOUT, JSON.parse(layout(x)));
    pushFromOther(LAYOUT, layout(5));
    write(mainRoot, LAYOUT, layout(3));
    const before = git(['rev-parse', 'origin/main'], other);
    const conflict = { file: LAYOUT, path: 'objects.a.transform', base: [1, 0, 0, 1], mine: [3, 0, 0, 1], theirs: [5, 0, 0, 1] };
    expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'conflict', conflicts: [conflict] }));
    expect(git(['rev-parse', 'main'], remote)).toBe(before);
    expect(read(mainRoot, LAYOUT)).toBe(layout(3));
    const choices = { [LAYOUT]: { [conflict.path]: { take: 'mine', theirs: conflict.theirs } } };
    const result = publishValues(mainRoot, { choices });
    expect(result).toMatchObject({ files: [LAYOUT], moved: true });
    expect(git(['show', `${result.commit}:${LAYOUT}`], remote)).toBe(tidy(3).trim());
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('');
  });

  it('같은 파일의 다른 값이 바뀌었으면 묻지 않고 합쳐 반영한다', () => {
    const two = (height, wind) => formatValues(TUNING, { grass: { height, wind } });
    pushFromOther(TUNING, two(2, 1));
    syncValues(mainRoot);
    write(mainRoot, TUNING, two(6, 1));
    pushFromOther(TUNING, two(2, 8));
    const result = publishValues(mainRoot, { now: NOW });
    expect(git(['show', `${result.commit}:${TUNING}`], remote)).toBe(two(6, 8).trim());
    expect(read(mainRoot, TUNING)).toBe(two(6, 8));
    expect(pendingValueFiles(mainRoot)).toEqual([]);
  });

  it('최신 받기는 반영 안 한 값을 합쳐 남기고 커밋하지 않는다', () => {
    const two = (height, wind) => formatValues(TUNING, { grass: { height, wind } });
    write(mainRoot, TUNING, two(7, 8));
    pushFromOther(TUNING, two(6, 9));
    git(['fetch', '-q', 'origin']);
    expect(valueStatus(mainRoot)).toEqual({ files: [TUNING], behind: 1 });
    const tip = git(['rev-parse', 'main'], remote);
    expect(syncValues(mainRoot)).toEqual({ moved: true, merged: [TUNING], dropped: [] });
    expect(read(mainRoot, TUNING)).toBe(two(7, 9));
    expect(valueStatus(mainRoot)).toEqual({ files: [TUNING], behind: 0 });
    expect(git(['rev-parse', 'main'], remote)).toBe(tip);
    // main에 똑같은 값이 들어왔으면 반영할 것이 남지 않는다
    pushFromOther(TUNING, two(7, 9));
    expect(syncValues(mainRoot)).toMatchObject({ moved: true });
    expect(valueStatus(mainRoot)).toEqual({ files: [], behind: 0 });
  });

  it('폴더를 맞추지 못하면 고친 값을 그대로 돌려놓는다', () => {
    const two = (height, wind) => formatValues(TUNING, { grass: { height, wind } });
    write(mainRoot, TUNING, two(8, 9));
    write(mainRoot, 'src/lib/x.ts', 'local work\n');
    pushFromOther(TUNING, two(7, 10));
    pushFromOther('src/lib/x.ts', 'from other\n');
    expect(() => syncValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'refused' }));
    expect(read(mainRoot, TUNING)).toBe(two(8, 9));
    expect(read(mainRoot, 'src/lib/x.ts')).toBe('local work\n');
    git(['checkout', '-q', '--', 'src/lib/x.ts', TUNING]);
    syncValues(mainRoot);
  });

  it('push가 밀리면 그사이 들어온 main과 다시 합쳐 올린다', () => {
    const two = (height, wind) => formatValues(TUNING, { grass: { height, wind } });
    write(mainRoot, TUNING, two(12, 10));
    let fetches = 0;
    const fetch = () => {
      git(['fetch', '-q', 'origin']);
      // 첫 번째로 받은 바로 뒤에 다른 곳이 먼저 push한다
      if (fetches++ === 0) pushFromOther(TUNING, two(7, 11));
    };
    const result = publishValues(mainRoot, { fetch, now: NOW });
    expect(fetches).toBe(2);
    expect(git(['show', `${result.commit}:${TUNING}`], remote)).toBe(two(12, 11).trim());
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('');
  });

  it('JSON이 깨졌으면 반영하지 않는다', () => {
    write(mainRoot, TUNING, '{ broken');
    expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'invalid' }));
    git(['checkout', '-q', '--', TUNING]);
  });

  it('main 잠금이 잡혀 있으면 기다리라고 한다', () => {
    write(mainRoot, TUNING, values(9));
    const lock = tryLock(join(stateDir(mainRoot), 'lock'), { branch: 'feature/x' });
    try {
      expect(() => publishValues(mainRoot)).toThrow(expect.objectContaining({ reason: 'busy' }));
    } finally {
      lock.release();
    }
    expect(publishValues(mainRoot).files).toEqual([TUNING, CONTENTS_FILE]);
    expect(git(['status', '--porcelain', '--untracked-files=no'])).toBe('');
  });

  it('main 빨리 감기는 반영 안 한 값 파일과 겹치면 덮지 않고 멈춘다', () => {
    pushFromOther(LAYOUT, layout(7));
    git(['fetch', '-q', 'origin']);
    write(mainRoot, LAYOUT, layout(8));
    expect(() => catchUpMain(mainRoot)).toThrow(/반영 안 한 변경.*layout\.json/);
    expect(read(mainRoot, LAYOUT)).toBe(layout(8));
    git(['checkout', '-q', '--', LAYOUT]);
    write(mainRoot, TUNING, values(11));
    expect(catchUpMain(mainRoot)).toBe(git(['rev-parse', 'origin/main']));
    expect(read(mainRoot, LAYOUT)).toBe(layout(7));
    expect(read(mainRoot, TUNING)).toBe(values(11));
    git(['checkout', '-q', '--', TUNING]);
  });
});
