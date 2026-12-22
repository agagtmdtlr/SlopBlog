// 편집기 전용 창 열기 (docs/dev/environments.md "전용 창", 2026-12-22 사용자 요청 "전용창으로 시작하자").
// 주소창·탭이 없는 앱 창(Edge, 없으면 Chrome의 --app)으로 연다. 둘 다 없으면 기본 브라우저로 연다.
// 저장소 밖 사용자 폴더의 따로 된 브라우저 프로필을 써서 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.
// 그래서 평소 브라우저에 있던 편집기 프리셋·패널 폭은 이 창에 없다. 그 브라우저로 열려면 `--tab`.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** 전용 창 프로필 폴더 (저장소 밖) */
export const appProfile = (home = homedir()) => join(home, '.gameblog', 'editor-window');

/** 전용 창을 열 수 있는 브라우저 (Edge → Chrome). 없으면 null */
export function appBrowser({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const windows = (path) => [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean).map((base) => join(base, path));
  const candidates =
    platform === 'win32'
      ? [...windows('Microsoft/Edge/Application/msedge.exe'), ...windows('Google/Chrome/Application/chrome.exe')]
      : platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome'];
  return candidates.find((path) => exists(path)) ?? null;
}

/** 전용 창 명령 인자 */
export const appArgs = (url, profile) => [`--app=${url}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check'];

/** 전용 창으로 연다. Edge·Chrome이 없거나 띄우지 못하면 `fallback(url)`(기본 브라우저) */
export function openAppWindow(url, fallback, { browser = appBrowser(), log = console.log } = {}) {
  const useFallback = () => {
    log('전용 창을 열 Edge·Chrome을 띄우지 못해 기본 브라우저로 엽니다');
    fallback(url);
  };
  if (!browser) return useFallback();
  const child = spawn(browser, appArgs(url, appProfile()), { stdio: 'ignore', detached: true });
  child.on('error', useFallback);
  child.unref();
}
