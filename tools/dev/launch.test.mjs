import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_NAME } from './demo.mjs';
import { SCULPT_SHORTCUT_NAME, SHORTCUT_NAME, launchArgs, shortcutSpecs } from './launch.mjs';
import { VIEW_NAME } from './buildView.mjs';

describe('편집 환경 원클릭 실행기', () => {
  it('묻지 않고 메인 페이지를 연다. 이름을 주면 그 콘텐츠', () => {
    expect(launchArgs([])).toEqual(['home']);
    expect(launchArgs(['--no-open'])).toEqual(['home', '--no-open']);
    expect(launchArgs(['--topic', 'grass'])).toEqual(['home', '--topic', 'grass']);
    expect(launchArgs(['meadow'])).toEqual(['meadow']);
    expect(launchArgs(['--mode', 'sculpt'])).toEqual(['home', '--mode', 'sculpt']);
    expect(launchArgs(['planet', '--mode', 'sculpt'])).toEqual(['planet', '--mode', 'sculpt']);
  });

  it('바로가기는 원래 폴더에서 node로 편집기, PR 보기, 빌드 보기를 부른다', () => {
    const [edit, sculpt, demo, view] = shortcutSpecs('D:/Repo', 'C:/node/node.exe');
    expect(edit).toMatchObject({ name: SHORTCUT_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(edit.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'launch.mjs')}"`);
    // 지형 편집: 작은 행성의 지형 탭을 바로 연다
    expect(sculpt).toMatchObject({ name: SCULPT_SHORTCUT_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(sculpt.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'launch.mjs')}" planet --mode sculpt`);
    expect(demo).toMatchObject({ name: DEMO_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(demo.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'demo.mjs')}"`);
    expect(view).toMatchObject({ name: VIEW_NAME, target: 'C:/node/node.exe', cwd: 'D:/Repo' });
    expect(view.args).toBe(`"${join('D:/Repo', 'tools', 'dev', 'buildView.mjs')}"`);
  });
});
