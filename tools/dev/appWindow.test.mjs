import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appArgs, appBrowser, appProfile, openAppWindow } from './appWindow.mjs';

describe('편집기 전용 창', () => {
  it('Edge를 먼저, 없으면 Chrome, 둘 다 없으면 null', () => {
    const env = { ProgramFiles: 'C:/PF', 'ProgramFiles(x86)': 'C:/PF86', LOCALAPPDATA: 'C:/L' };
    const edge = join('C:/PF', 'Microsoft/Edge/Application/msedge.exe');
    const chrome = join('C:/PF86', 'Google/Chrome/Application/chrome.exe');
    expect(appBrowser({ platform: 'win32', env, exists: (p) => p === edge || p === chrome })).toBe(edge);
    expect(appBrowser({ platform: 'win32', env, exists: (p) => p === chrome })).toBe(chrome);
    expect(appBrowser({ platform: 'win32', env, exists: () => false })).toBeNull();
  });

  it('주소를 통째로 넘기고 저장소 밖의 따로 된 프로필을 쓴다', () => {
    expect(appProfile('C:/Users/u')).toBe(join('C:/Users/u', '.gameblog', 'editor-window'));
    expect(appArgs('http://x/?content=planet&edit', 'P').slice(0, 2)).toEqual(['--app=http://x/?content=planet&edit', '--user-data-dir=P']);
  });

  it('브라우저가 없거나 띄우지 못하면 기본 브라우저로 연다', async () => {
    const opened = [];
    openAppWindow('http://a/', (url) => opened.push(url), { browser: null, log: () => {} });
    expect(opened).toEqual(['http://a/']);
    await new Promise((done) => openAppWindow('http://b/', (url) => done(opened.push(url)), { browser: join('없는', '브라우저'), log: () => {} }));
    expect(opened).toEqual(['http://a/', 'http://b/']);
  });
});
