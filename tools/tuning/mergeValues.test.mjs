import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { formatValues, mergeValues } from './mergeValues.mjs';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mergevalues-')));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

describe('편집기 값 병합', () => {
  it('서로 다른 값은 둘 다 살리고 차례는 저쪽을 따른다', () => {
    const base = { light: { power: 1, size: 2 }, fog: { on: true } };
    const mine = { light: { size: 2, power: 5 }, fog: { on: true } };
    const theirs = { light: { power: 1, size: 2, dust: 0.3 }, fog: { on: false } };
    const result = mergeValues(base, mine, theirs);
    expect(result).toEqual({ merged: { light: { power: 5, size: 2, dust: 0.3 }, fog: { on: false } }, conflicts: [], dropped: [] });
    expect(Object.keys(result.merged.light)).toEqual(['power', 'size', 'dust']);
  });

  it('같은 값을 똑같이 고쳤으면 지나가고, 다르게 고쳤으면 충돌로 알리고 고른 쪽을 쓴다', () => {
    const base = { a: { x: 1, v: [0, 0] } };
    expect(mergeValues(base, { a: { x: 2, v: [0, 0] } }, { a: { x: 2, v: [0, 0] } }).conflicts).toEqual([]);
    const mine = { a: { x: 1, v: [1, 0] } };
    const theirs = { a: { x: 1, v: [0, 1] } };
    expect(mergeValues(base, mine, theirs)).toEqual({ merged: mine, conflicts: [{ path: 'a.v', base: [0, 0], mine: [1, 0], theirs: [0, 1] }], dropped: [] });
    expect(mergeValues(base, mine, theirs, { 'a.v': { take: 'theirs', theirs: [0, 1] } })).toMatchObject({ merged: theirs, conflicts: [] });
    expect(mergeValues(base, mine, theirs, { 'a.v': { take: 'mine', theirs: [0, 1] } })).toMatchObject({ merged: mine, conflicts: [] });
    // 고른 뒤 저쪽이 또 바뀌었으면 다시 묻는다
    expect(mergeValues(base, mine, { a: { x: 1, v: [9, 9] } }, { 'a.v': { take: 'mine', theirs: [0, 1] } }).conflicts).toHaveLength(1);
  });

  it('저쪽에서 없앤 값은 고쳤어도 빼고 알린다. 저장할 때(keepMissing)는 아직 안 적은 값으로 본다', () => {
    const base = { a: { x: 1, gone: 1 } };
    const mine = { a: { x: 1, gone: 2 } };
    const theirs = { a: { x: 1 } };
    expect(mergeValues(base, mine, theirs)).toEqual({ merged: theirs, conflicts: [], dropped: ['a.gone'] });
    expect(mergeValues(base, mine, theirs, {}, { keepMissing: true }).merged).toEqual(mine);
  });

  it('배치는 오브젝트 id마다 합친다. 한 오브젝트의 자리는 통째로 한 값이다', () => {
    const at = (id, x) => ({ id, kind: id, transform: [x, 0, 0, 1] });
    const layout = (fovY, ...objects) => ({ version: 1, camera: { fovY, target: [0, 0, 0] }, objects });
    const base = layout(39, at('mug', 1), at('lamp', 1));
    const { merged, conflicts } = mergeValues(base, layout(40, at('mug', 2), at('lamp', 1)), layout(39, at('lamp', 5), at('mug', 1), at('new', 3)));
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(layout(40, at('lamp', 5), at('mug', 2), at('new', 3)));
    expect(mergeValues(base, layout(39, at('mug', 2), at('lamp', 1)), layout(39, at('mug', 3), at('lamp', 1))).conflicts.map((c) => c.path)).toEqual(['objects.mug.transform']);
  });

  it('씬 파일의 재질도 재질 id마다 합친다', () => {
    const material = (id, roughness) => ({ id, label: id, color: [1, 1, 1], roughness, metalness: 0 });
    const scene = (...materials) => ({ version: 2, title: '정원', materials, objects: [] });
    const base = scene(material('default', 0.6));
    const { merged, conflicts } = mergeValues(base, scene(material('default', 0.3)), scene(material('default', 0.6), material('gold', 0.25)));
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(scene(material('default', 0.3), material('gold', 0.25)));
  });

  it('git 병합 드라이버: 합쳐지면 0, 같은 값이 갈리면 1과 충돌 표시', () => {
    const file = 'src/content/meadow/tuning.json';
    const run = (...values) => {
      const paths = values.map((value, i) => {
        const path = join(dir, 'OAB'[i]);
        writeFileSync(path, formatValues(file, value));
        return path;
      });
      const { status } = spawnSync(process.execPath, [join(repoRoot, 'tools/tuning/mergeValues.mjs'), ...paths, file]);
      return { status, text: readFileSync(paths[1], 'utf8') };
    };
    expect(run({ a: { x: 1, y: 1 } }, { a: { x: 2, y: 1 } }, { a: { x: 1, y: 2 } })).toEqual({ status: 0, text: formatValues(file, { a: { x: 2, y: 2 } }) });
    const clash = run({ a: { x: 1 } }, { a: { x: 2 } }, { a: { x: 3 } });
    expect(clash.status).toBe(1);
    expect(clash.text).toContain('<<<<<<< 이쪽');
  });

  it('저장소의 값 파일에 드라이버가 걸려 있다', () => {
    const out = execFileSync('git', ['check-attr', 'merge', '--', 'src/content/home/handheld/tuning.json', 'src/content/meadow/tuning.json', 'src/content/home/handheld/layout.json'], { cwd: repoRoot, encoding: 'utf8' });
    expect(out.trim().split('\n').every((line) => line.trim().endsWith('merge: editor-values'))).toBe(true);
  });
});
