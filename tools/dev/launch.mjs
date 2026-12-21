// 편집 환경 원클릭 실행기: npm run launch (바탕화면·시작 메뉴 바로가기 `GameBlog 편집`이 이것을 부른다)
// (docs/dev/environments.md "원클릭 실행")
// 묻지 않고 메인 페이지의 편집기를 바로 연다 (2026-12-12 사용자 요청 "질문 없이 바로").
// 자리·카메라도 같은 편집기에서 고친다. 다른 콘텐츠는 패널 맨 위 씬 메뉴에서 바꾼다. `npm run launch -- meadow`처럼 이름을 주면 그 콘텐츠.
// 바로가기 창에서 돌기 때문에, 멈출 일이 생기면 까닭을 보인 채 Enter를 기다려 창이 바로 닫히지 않게 한다.
// `--shortcut`: 바탕화면과 시작 메뉴에 바로가기 넷(편집, 지형 편집, PR 보기 `demo.mjs`, 빌드 보기 `buildView.mjs`)을 만든다 (Windows만, 원래 폴더의 파일을 node로 부른다).
// 지형 편집 바로가기는 작은 행성의 지형 탭을 바로 연다 (2026-12-21 사용자 요청 "원클릭으로 하나 만들어줘").
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TaskError, context } from '../git/task.mjs';
import { VIEW_NAME } from './buildView.mjs';
import { DEMO_NAME } from './demo.mjs';
import { EditError, HOME_ID, editTask } from './edit.mjs';
import { waitEnter } from './menu.mjs';
import { SlotError } from './slot.mjs';

/** 바로가기 이름 (파일 이름은 `<이름>.lnk`) */
export const SHORTCUT_NAME = 'GameBlog 편집';
/** 작은 행성의 지형 탭을 바로 여는 바로가기 이름 */
export const SCULPT_SHORTCUT_NAME = 'GameBlog 지형 편집';
/** 지형 편집 바로가기가 넘기는 인자 (`npm run sculpt`도 같다) */
export const SCULPT_ARGS = ['planet', '--mode', 'sculpt'];

/** 값을 받는 옵션 (뒤의 인자는 콘텐츠 이름이 아니다) */
const VALUE_OPTIONS = ['--topic', '--mode'];

/** 편집기 인자: 콘텐츠 이름을 안 줬으면 메인 페이지를 넣어 메뉴를 묻지 않게 한다 */
export function launchArgs(argv) {
  const named = argv.some((arg, i) => !arg.startsWith('--') && !VALUE_OPTIONS.includes(argv[i - 1]));
  return named ? argv : [HOME_ID, ...argv];
}

/** 바로가기들이 부를 명령: 원래 폴더에서 `node tools/dev/<파일>`. PR 보기는 지구본, 빌드 보기는 모니터 그림으로 구별한다 */
export function shortcutSpecs(mainRoot, node = process.execPath) {
  const spec = (name, file, description, icon) => ({ name, target: node, args: `"${join(mainRoot, 'tools', 'dev', file)}"`, cwd: mainRoot, description, icon });
  return [
    spec(SHORTCUT_NAME, 'launch.mjs', 'GameBlog 편집기 열기', `${node},0`),
    { ...spec(SCULPT_SHORTCUT_NAME, 'launch.mjs', '작은 행성 지형 탭 바로 열기', '%SystemRoot%\\System32\\shell32.dll,43'), args: `"${join(mainRoot, 'tools', 'dev', 'launch.mjs')}" ${SCULPT_ARGS.join(' ')}` },
    spec(DEMO_NAME, 'demo.mjs', '열린 PR을 빌드해 보기 (편집기 없음)', '%SystemRoot%\\System32\\shell32.dll,13'),
    spec(VIEW_NAME, 'buildView.mjs', '원래 폴더를 지금 모습대로 빌드해 보기 (편집기 없음)', '%SystemRoot%\\System32\\shell32.dll,15'),
  ];
}

// 경로는 환경 변수로 넘겨 PowerShell 따옴표가 깨지지 않게 한다. 바탕화면은 OneDrive로 옮겨져 있을 수 있어 GetFolderPath로 찾는다.
const SHORTCUT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  $path = Join-Path $folder ($env:GB_NAME + '.lnk')
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $env:GB_TARGET
  $link.Arguments = $env:GB_ARGS
  $link.WorkingDirectory = $env:GB_CWD
  $link.Description = $env:GB_DESC
  $link.IconLocation = $env:GB_ICON
  $link.Save()
  Write-Output $path
}
`;

export function createShortcuts(spec, { log = console.log } = {}) {
  if (process.platform !== 'win32') throw new EditError('바로가기 만들기는 Windows에서만 됩니다. 터미널에서 npm run launch를 씁니다');
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SHORTCUT_SCRIPT], {
    encoding: 'utf8',
    env: { ...process.env, GB_NAME: spec.name, GB_TARGET: spec.target, GB_ARGS: spec.args, GB_CWD: spec.cwd, GB_DESC: spec.description, GB_ICON: spec.icon },
  });
  for (const path of out.split(/\r?\n/).filter(Boolean)) log(`바로가기를 만들었습니다: ${path}`);
}

export async function launch({ argv = [] } = {}) {
  // 바로가기가 어디서 부르든 원래 폴더(또는 이 파일이 든 워크트리)에서 돈다
  process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
  if (argv.includes('--shortcut')) {
    for (const spec of shortcutSpecs(context(process.cwd()).mainRoot)) createShortcuts(spec);
    return;
  }
  process.title = SHORTCUT_NAME;
  await editTask({ argv: launchArgs(argv) });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  launch({ argv: process.argv.slice(2) }).catch(async (error) => {
    const known = error instanceof EditError || error instanceof TaskError || error instanceof SlotError;
    console.error(known ? error.message : (error.stack ?? error));
    process.exitCode = 1;
    await waitEnter('\nEnter를 누르면 창을 닫습니다');
  });
}
