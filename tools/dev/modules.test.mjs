import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ensureModules, modulesState, outdatedPackages } from './modules.mjs';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'modules-')));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const lockOf = (version) => JSON.stringify({ packages: { '': { name: 'x' }, 'node_modules/vite': { version } } });
/** node_modules를 vite `version`이 깔린 모습으로 만든다 */
const fill = (root, version) => {
  mkdirSync(join(root, 'node_modules/vite/bin'), { recursive: true });
  writeFileSync(join(root, 'node_modules/vite/bin/vite.js'), '');
  writeFileSync(join(root, 'node_modules/.package-lock.json'), lockOf(version));
};
const folder = (name, { wanted = '2.0.0', installed = null } = {}) => {
  const root = join(base, name);
  mkdirSync(root);
  writeFileSync(join(root, 'package-lock.json'), lockOf(wanted));
  if (installed) fill(root, installed);
  return root;
};
/** 설치 흉내: 부른 폴더를 적고, version을 주면 그 버전을 깐다 */
const installer = (version) => {
  const calls = [];
  const install = (root) => {
    calls.push(root);
    if (version) fill(root, version);
    return Boolean(version);
  };
  return { calls, install };
};
const log = () => {};

describe('편집기를 열 때 의존성 맞추기', () => {
  it('버전이 다르거나 빠진 것만 고른다. 안 깔려도 되는 것은 넘어간다', () => {
    const wanted = { '': {}, a: { version: '1' }, b: { version: '2' }, c: { version: '1' }, d: { version: '1', optional: true }, e: { version: '2', optional: true } };
    expect(outdatedPackages(wanted, { a: { version: '1' }, b: { version: '1' }, e: { version: '1' } })).toEqual(['b', 'c', 'e']);
  });

  it('맞으면 설치하지 않는다', () => {
    const root = folder('current', { installed: '2.0.0' });
    const { calls, install } = installer('2.0.0');
    expect(ensureModules(root, { log, install })).toBe(true);
    expect(calls).toEqual([]);
  });

  it('없거나 잠금과 다르면 설치한다', () => {
    for (const [name, installed] of [['missing', null], ['outdated', '1.0.0']]) {
      const root = folder(name, { installed });
      expect(modulesState(root)).toBe(name);
      const { calls, install } = installer('2.0.0');
      expect(ensureModules(root, { log, install })).toBe(true);
      expect(calls).toEqual([root]);
      expect(modulesState(root)).toBe('current');
    }
  });

  it('설치에 실패해도 있던 것이 있으면 열고, 없으면 못 연다', () => {
    const { install } = installer(null);
    expect(ensureModules(folder('fail-old', { installed: '1.0.0' }), { log, install })).toBe(true);
    expect(ensureModules(folder('fail-none'), { log, install })).toBe(false);
  });

  it('원래 폴더로 이어진 node_modules에는 설치하지 않는다 (M14)', () => {
    const main = folder('main', { wanted: '1.0.0', installed: '1.0.0' });
    const worktree = folder('worktree');
    symlinkSync(join(main, 'node_modules'), join(worktree, 'node_modules'), 'junction');
    const { calls, install } = installer('2.0.0');
    expect(ensureModules(worktree, { log, install })).toBe(true);
    expect(calls).toEqual([]);
  });

  it('원클릭 실행기들은 node_modules 없이도 읽힌다 (설치하기 전에 돈다)', () => {
    const root = join(base, 'bare');
    const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    cpSync(join(repo, 'tools'), join(root, 'tools'), { recursive: true });
    writeFileSync(join(root, 'package.json'), readFileSync(join(repo, 'package.json')));
    const url = pathToFileURL(join(root, 'tools/dev/launch.mjs')).href;
    expect(() => execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)})`], { cwd: root, stdio: 'pipe' })).not.toThrow();
  });
});
