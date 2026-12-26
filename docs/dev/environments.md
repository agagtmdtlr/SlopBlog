# 개발·편집·배포 환경

<!-- 색인: 개발·편집·배포 환경 | 포트 25173·25174·25180·4173, `npm run edit` 메뉴, PR 보기 `npm run demo`, 빌드 보기 `npm run view`, 원래 폴더와 워크트리, 배포 사이트 -->

화면을 띄우고, 값을 고쳐 저장하고, 사이트에 내보내는 환경마다 언제 쓰고 무슨 명령·주소·포트를 쓰는지 모은 안내.

- **기준:** main `7f2c110` (2026-12-12)
- **규칙:** [rules.md](../rules.md)의 "리소스", 작업 흐름은 [CLAUDE.md](../../CLAUDE.md) "작업 흐름"

반영 절차는 [workflow.md](workflow.md), 클라우드 세션은 [cloud.md](cloud.md). 환경을 바꾸면(포트, `npm run` 명령, `.claude/launch.json`, 저장 경로, 배포 워크플로) 같은 변경에서 이 문서의 표를 고친다.

## 한눈에

| 환경 | 언제 | 명령 | 주소 | 저장 |
|---|---|---|---|---|
| 배포 사이트 | 사람들이 보는 결과 | main에 push되면 저절로 | <https://agagtmdtlr.github.io/SlopBlog/> | 없음, 편집기 없음 |
| 원래 폴더 개발 서버 | main을 보기, 값 파일 고치기 | 앱: `preview_start {name: "gameblog"}` | `localhost:25173` | 값 파일만 → 편집기의 main에 반영 (M22) |
| 작업 워크트리 미리 보기 | 작업 브랜치 화면 | 워크트리에서 `npm run task:preview` 뒤 `preview_start {name: "preview"}` | `localhost:25180` | 그 워크트리 파일 |
| 편집기 | 셰이더·후처리·재질 값, 오브젝트 자리·메인 카메라 | 바로가기 `GameBlog 편집`(아래 "원클릭 실행"), `npm run edit`, 또는 주소에 `&edit`, `` ` `` 키 | 개발 서버 + `?content=<id>&edit` (메인 페이지 `?edit`, 단색 화면으로 `&view=abstract`) | 저장 단추(Ctrl+S) → `tuning.json`·`layout.json`·씬 파일·`terrain.json` (자동 저장 없음), 원래 폴더면 main에 반영 단추 |
| 빌드 미리 보기 | 배포본과 같은 빌드 | `npm run build` 뒤 앱: `preview_start {name: "gameblog-production"}` | `localhost:4173` | 없음 |
| 빌드 보기 | 원래 폴더(반영 전 편집기 값 포함)를 배포본과 같은 빌드로 | 바로가기 `GameBlog 빌드 보기`(아래 "빌드 보기"), `npm run view` | `localhost:4173` | 없음, 편집기 없음 |
| PR 보기 | 열린 PR을 병합 전에 보기 | 바로가기 `GameBlog PR 보기`(아래 "PR 보기"), `npm run demo -- [PR 번호]` | `localhost:4173` | 없음, 편집기 없음 |
| PR 편집기 보기 | 열린 PR을 편집기로 보기 | `npm run demo -- [PR 번호] --edit`, PR 보기 창에서 E | `localhost:25181` | 전용 폴더에만 (다음 PR을 열 때 덮인다), 반영 없음 |
| 리소스 시험 자리 | 그림·모델·영상을 고쳐 볼 때 | `npm run assets:status`, 확정 `assets:promote` | 개발 서버 `/__assets/…` | 로컬 → 확정하면 R2 + `assets/manifest.json` |

자세히: 편집기 [../tools/editor.md](../tools/editor.md), 추상화 보기 [../tools/abstractView.md](../tools/abstractView.md), 리소스 [../tools/assets.md](../tools/assets.md), R2 [../tools/r2.md](../tools/r2.md), 테스트 명령 [../overview.md](../overview.md).

## 포트

| 포트 | 쓰는 곳 | 정하는 곳 |
|---|---|---|
| 25173 | 원래 폴더 서버 `gameblog`, 원래 폴더의 `npm run edit` | `.claude/launch.json`, `edit.mjs`의 `MAIN_PORT` |
| 25174 | 원래 폴더 서버 하나 더 (`gameblog-dev-alt`) | `.claude/launch.json` |
| 25180 | 미리 보기 자리 하나 (`preview`, M8) | `state.mjs`의 `PREVIEW_PORT` |
| 4173 | 빌드 미리 보기 (`gameblog-production`), PR 보기, 빌드 보기 | `.claude/launch.json`, `demo.mjs`의 `DEMO_PORT` |
| 25181 | PR 편집기 보기 (개발 서버) | `demo.mjs`의 `DEMO_EDIT_PORT` |

- 25000번대는 Windows 동적 포트 범위 밖이라 예약되지 않는다 ([workflow/preview.md](workflow/preview.md) "포트 예약"). 4173은 R2 CORS 정책에 들어 있어 옮기지 않는다.
- `vite.config.ts`에는 포트가 없다. 인자 없이 `npm run dev`만 치면 vite 기본 5173으로 뜬다. 앱 실행 설정이나 `npm run edit`를 쓴다.

## 폴더 두 가지

- **원래 폴더** (`D:\AgentD\GameBlog`, `main`): 세션은 고치지 않는다(가드가 막는다). 작업 시작·상태와 서버를 쓴다. 사용자가 편집기로 값 파일만 저장하고 반영한다 (M22). 리소스 시험 자리(`.assets\local\`), R2 키 경로 파일(`r2-keys-path.local`), 작업 흐름 상태(`.git\gameblog\`)가 여기에만 있다.
- **작업 워크트리** (`D:\AgentD\GameBlog-wt\<주제>`): `npm run task:start -- <feature|fix|docs>/<주제>`가 만든다. 고치기·저장·커밋은 모두 여기서 한다. `node_modules`는 원래 폴더로 이어진 정션이다 (M14).

## 원클릭 실행 (바로가기 `GameBlog 편집`)

터미널 없이 아이콘 하나로 연다 (`tools/dev/launch.mjs`, 2026-12-11 사용자 요청).

- **만들기:** 원래 폴더에서 한 번 `npm run launch:shortcut`. 바탕화면과 시작 메뉴에 `GameBlog 편집`, `GameBlog 지형 편집`, `GameBlog PR 보기`, `GameBlog 빌드 보기`(아래) 바로가기가 생긴다. 바로가기가 새로 늘면 한 번 더 돌린다 (있던 것은 덮어 쓴다). 편집 바로가기는 원래 폴더에서 `node tools/dev/launch.mjs`를 부른다 (npm을 거치지 않는다). node 경로가 바뀌면 다시 만든다.
- **쓰기:** 더블클릭 → 편집기 시작 화면(씬 목록)이 열린다. 고칠 씬을 누르거나, 마지막에 고친 씬이면 Enter를 누른다 ([../tools/editor/sceneList.md](../tools/editor/sceneList.md), 2026-12-22 사용자 결정). 자리만 볼 때는 패널 맨 위에서 **추상화**로 바꾼다. 다른 콘텐츠는 패널 맨 위 **☰**(씬 목록)나 **씬** 메뉴에서 바꾼다 ([../tools/editor.md](../tools/editor.md) "씬 바꾸기"). `npm run launch -- meadow`처럼 이름을 주면 그 콘텐츠로 연다. 원래 폴더 서버로 열리니 저장한 뒤 편집기의 **main에 반영**을 누른다. 터미널에서는 `npm run launch`.
- **지형 편집:** `GameBlog 지형 편집`을 더블클릭하면 작은 행성(`planet`)의 편집기가 **지형** 도구로 바로 열린다 (`launch.mjs planet --mode sculpt`, 터미널에서는 `npm run sculpt`, 2026-12-21 사용자 요청 "원클릭으로 하나 만들어줘"). 붓 쓰는 법은 [../tools/editor/sculpt.md](../tools/editor/sculpt.md). `npm run edit`·`launch`는 메인 페이지 목록에 아직 없는 등록 콘텐츠도 id로 열고, `--mode objects|sculpt|play`로 처음 도구를 고른다.
- **전용 창:** 주소창·탭이 없는 창으로 뜬다 (아래 "전용 창"). 평소 브라우저로 열려면 `npm run launch -- --tab`.
- **끄기:** 서버가 도는 검은 창(터미널)을 닫으면 서버가 꺼지고 미리 보기 자리도 돌려준다 (`edit.mjs`·`slot.mjs`가 SIGHUP을 받아 정리). Ctrl+C도 같다. 편집기 전용 창만 닫으면 서버는 그대로 돈다.
- **의존성:** 없거나 바뀌었으면 저절로 설치한 뒤 연다 (아래 "의존성 자동 설치"). 새로 받은 폴더에서도 `npm ci`를 먼저 칠 필요가 없다.
- 멈출 일(자리 대기 등)이 생기면 까닭을 보인 채 Enter를 기다려 창이 바로 닫히지 않는다.

## 전용 창

편집기를 주소창·탭이 없는 창으로 연다 (`tools/dev/appWindow.mjs`, 2026-12-22 사용자 요청 "전용창으로 시작하자"). `npm run edit`·`launch`·`sculpt`, 편집 바로가기 둘, PR 편집기 보기가 모두 같다. 빌드 보기와 PR 빌드 보기는 평소 브라우저로 연다.

- Edge, 없으면 Chrome을 `--app=<주소>`로 띄운다. 둘 다 없거나 띄우지 못하면 알리고 기본 브라우저로 연다.
- 브라우저 프로필은 사용자 폴더의 `.gameblog/editor-window`에 따로 둔다. 평소 탭·확장과 섞이지 않고 창 크기를 기억한다.
- **함정:** 프로필이 달라 평소 브라우저에 담아 둔 편집기 프리셋과 패널 폭은 이 창에 없다. `--tab`을 붙이면 평소 브라우저로 열린다. 옛 프리셋은 거기서 불러와 저장하면 값 파일에 들어간다.
- 데스크톱 앱(Electron·Tauri)은 만들지 않는다: 콘텐츠를 돌리려면 개발 서버가 그대로 필요해 얻는 것이 적다.

## 의존성 자동 설치

`npm run edit`·`launch`·`sculpt`와 편집 바로가기 둘은 최신 main을 받은 뒤 서버를 띄우기 직전에 의존성을 맞춘다 (`tools/dev/modules.mjs`의 `ensureModules`, 2026-12-22 사용자 요청).

- `package-lock.json`과 깔린 것(`node_modules/.package-lock.json`)의 버전을 견줘, 없거나 다를 때만 `npm install --no-save`를 돌린다. 맞으면 바로 연다. `npm ci`와 달리 다른 것만 바꾸고, 실패하면 있던 것이 남는다.
- 설치하지 못하면(인터넷 없음, 다른 서버가 파일을 쥠) 있던 것으로 열고 알린다. 아예 없으면 까닭을 보이고 멈춘다.
- 서버가 이미 떠 있으면 설치하지 않고 그 화면을 연다. 창을 닫고 다시 열면 맞춘다.
- `node_modules`가 원래 폴더로 이어진 워크트리에서는 설치하지 않고 알린다 (M14). 원래 폴더에서 한 번 열면 맞는다.
- 실행기는 설치 전에 돌므로 `tools/dev/launch.mjs`가 거쳐 가는 파일은 패키지를 맨 위에서 import하지 않는다 (`modules.test.mjs`가 본다). PR 보기는 자기 폴더에 따로 설치한다 (아래).

## PR 보기 (바로가기 `GameBlog PR 보기`)

열린 PR을 배포본과 같은 빌드로 보거나, 아래 "편집기 보기"로 편집기를 열어 본다 (`tools/dev/demo.mjs`, 2026-12-16·2026-12-21 사용자 요청). 원래 폴더를 PR 브랜치로 바꾸지 않아도 된다.

- **쓰기:** 더블클릭 → 묻지 않고 가장 최근에 바뀐 열린 PR(초안 포함)을 받아 빌드하고 `localhost:4173`을 연다. PR이 콘텐츠 하나를 바꿨으면 그 콘텐츠를 바로 열고(메인 페이지 목록에 아직 없는 새 콘텐츠 포함), 없거나 여럿이면 메인 페이지를 연다. 주소는 모두 창에 적는다. 터미널에서는 `npm run demo -- 188`처럼 번호를 준다.
- **바꾸기:** 창에서 Enter는 같은 PR의 최신 커밋 다시 받기, PR 번호 + Enter는 그 PR로 바꾸기, E + Enter는 빌드 보기와 편집기 보기 바꾸기. 창을 닫으면 서버가 꺼진다.
- **편집기 보기:** `npm run demo -- 238 --edit`이나 창의 E. 빌드 대신 같은 전용 폴더에서 개발 서버(25181)를 띄워 편집기(`?edit`, PR이 바꾼 콘텐츠면 `?content=<id>&edit`)로 연다 (2026-12-21 사용자 요청). 원래 폴더를 PR 브랜치로 바꾸지 않고, main도 합치지 않는다. 그 폴더에서 저장한 값은 다음 PR을 열 때 덮이고 **main에 반영**은 나오지 않는다 (브랜치 없는 폴더). PR이 main과 부딪히면 창에 알리기만 한다: 푸는 것은 PR을 맡은 세션이다.
- **자리:** PR 커밋을 전용 폴더 `D:\AgentD\GameBlog-demo`(브랜치 없는 워크트리)에 꺼내 거기서 빌드한다. 원래 폴더·작업 워크트리·미리 보기 자리는 건드리지 않는다. 이 폴더는 도구 것이라 안에서 고친 것은 다음 실행 때 덮인다. 의존성이 main과 다른 PR이면 그 폴더에 `npm ci`를 한다.
- **보이는 것:** PR 브랜치의 최신 커밋 그대로다. main과 합친 꼴이 아니다. 리소스는 R2에서 받으므로 확정 안 한 시험 자리 파일은 나오지 않는다.
- 포트는 R2 CORS 때문에 4173만 쓴다. 이미 PR 보기 창이 있으면 그 화면을 열고, 다른 서버가 쓰면 알리고 멈춘다.
- 포크에서 온 PR은 열지 않는다 (빌드가 그 코드를 이 PC에서 돌린다). 목록은 `gh`로 읽으므로 로그인돼 있어야 한다.

## 빌드 보기 (바로가기 `GameBlog 빌드 보기`)

원래 폴더를 지금 모습 그대로 배포본과 같은 빌드로 본다 (`tools/dev/buildView.mjs`, 2026-12-18 사용자 요청). 개발 서버와 달리 압축·나눔 같은 빌드 결과가 배포본과 같다.

- **쓰기:** 더블클릭 → 묻지 않고 원래 폴더를 빌드해 `localhost:4173`(메인 페이지)을 연다. 편집기에서 저장만 하고 main에 반영하지 않은 값도 들어가며, 창에 그 파일들을 적는다. 터미널에서는 `npm run view` (워크트리에서 치면 그 워크트리를 빌드한다).
- **다시 빌드:** 창에서 Enter → 빌드한 뒤 브라우저를 새로 고친다. 창을 닫으면 서버가 꺼진다.
- **보이는 것:** 리소스는 R2에서 받으므로 확정 안 한 시험 자리 파일은 나오지 않는다. 편집기는 없다.
- 포트는 PR 보기와 같은 4173이다 (R2 CORS). 둘은 기록 파일(`demo.json`의 `kind`)로 서로를 알아봐서, 하나가 떠 있으면 다른 하나는 그 창을 닫으라고 알리고 멈춘다. 같은 빌드 보기 창이 이미 있으면 그 화면을 연다.

## 터미널에서 열기 (`npm run edit`)

콘텐츠 이름 없이 돌리면 씬 목록을 연다 ([../tools/editor/sceneList.md](../tools/editor/sceneList.md)). 작업 자리는 묻지 않는다: 원래 폴더에서 돌리면 원래 폴더 서버로 열어 저장·반영한다 (M22).

| 쓰는 법 | 하는 일 |
|---|---|
| `npm run edit -- meadow` | 그 콘텐츠의 편집기를 바로 연다 |
| `--topic <주제>` | 원래 폴더에서 `feature/<주제>` 워크트리를 만들거나 있는 것을 쓴다 (코드도 같이 고칠 때) |
| `--tab` | 전용 창 대신 평소 브라우저의 탭으로 연다 |
| `--no-open` | 창을 열지 않는다 |
| 워크트리 안에서 | 그 워크트리 서버로 (`--topic`은 받지 않음) |

- 작업 자리면 미리 보기 자리(25180)를 받아 그 워크트리 서버를 띄운다. 못 받으면 순번을 알리고 멈춘다.
- 포트에 서버가 이미 떠 있으면 그대로 쓴다. 이 명령이 띄운 서버는 Ctrl+C로 끄고, 그때 자리도 돌려준다.

## 이어서 열 때 최신 main 받기

`npm run edit`은 작업 워크트리 서버를 띄우기 전에 최신 main을 받는다 (`tools/dev/resume.mjs`의 `resumeSync`). 다른 세션·클라우드 PR이 바꾼 main 위에서 고치게 하려는 것이다. 미리 보기 자리를 먼저 받는다. 멈추지 않고, 못 받으면 까닭을 알리고 지금 상태로 연다.

| 상태 | 하는 일 |
|---|---|
| 병합·rebase 도중 | 받지 않는다. 마저 풀고 `task:sync` |
| 이 워크트리 서버가 떠 있음 | 받지 않는다. 열린 편집기가 옛 값을 다시 저장해 받은 값을 덮을 수 있다 → Ctrl+C 뒤 다시 |
| 원격을 못 받음 | 원래 폴더 main 기준으로 맞춘다 |
| 이미 최신 | 아무것도 안 한다 |
| 다른 파일도 바뀜 | 받지 않고 뒤처진 커밋 수와 파일을 알린다 → 커밋하거나 되돌린 뒤 `task:sync` |
| 저장 파일(`tuning.json`·`layout.json`)만 바뀜 | 그 경로만 `편집기 자동 저장`으로 커밋하고 병합한다 |
| 바뀐 것 없음 | 최신 main(뒤처졌으면 `origin/main`)을 병합한다 |
| main과 부딪힘 | `merge --abort`로 되돌린다. 저장 파일 커밋은 남는다 → 서버를 끄고 `task:sync` |

- 받은 main에서 `package-lock.json`이 달라져 정션이 떼어지면 그 워크트리에 따로 설치하고 연다 (위 "의존성 자동 설치").
- 원래 폴더에서 열 때는 `catchUpView`가 main을 `origin/main`으로 빨리 감고 반영 안 한 값은 값 단위로 합쳐 남긴다 ([../tools/editor/publish.md](../tools/editor/publish.md)). 잠금이 잡혀 있거나 같은 값이 갈렸으면 알리고 그대로 연다. 편집기의 **최신 받기**나 반영에서 다시 맞춘다.

## 원래 폴더가 main이 아닐 때

원래 폴더를 PR 브랜치로 바꾼 채 `npm run edit`(바로가기 `GameBlog 편집` 포함)을 치면, 그 브랜치에 열린 PR이 있을 때 저절로 PR 편집기 보기(`npm run demo -- <번호> --edit`, 위 "PR 보기")로 연다 (`edit.mjs`의 `prToDemo`, 2026-12-21 사용자 요청 "편집기 실행시 자동으로 구분해서 demo 실행"). 원래 폴더는 건드리지 않는다. 열린 PR이 없거나 `gh`로 읽지 못하면 원래 폴더 그대로 열되 main을 합치지 않는다 (`resume.mjs`의 `followBranch`). 그 브랜치는 클라우드 세션 등이 push하는 원격 브랜치라, 내 PC에 병합 커밋이 생기면 원격과 갈라진다. 원격 같은 이름 브랜치가 앞서 있고 바꾼 파일이 없을 때만 빨리 감아 받고, 갈라졌거나 바꾼 파일이 있으면 알리고 그대로 연다. 창에 PR은 `npm run demo -- <번호> --edit`로 보고, 다 보면 `git switch main`으로 돌아가라고 적는다. 여기서 저장한 값은 원래 폴더 파일에 남으니 main으로 돌아가기 전에 되돌린다.

## 저장과 배포에서 알 것

- 저장(`/__tuning/save`)은 개발 서버에만 붙는다 (`tools/tuning/save.mjs`). 원래 폴더 서버에서 저장한 값은 편집기의 **main에 반영**으로 넣는다 (M22, [../tools/editor/publish.md](../tools/editor/publish.md)). 작업 브랜치 서버의 리소스는 `.assets\local\@<브랜치>\`에 들어간다 (M12).
- 배포는 `.github/workflows/deploy.yml`: `npm ci` → `assets:check` → `npm test` → `build` → GitHub Pages. 실패하면 사이트가 바뀌지 않는다 (Linux 대소문자, R2에 없는 리소스, 남은 초안이 여기서 걸린다). 반영은 PR 병합에서 끝나므로 보이는 모습은 반영 전에 미리 보기로 보고, 배포된 사이트에서만 드러나는 문제(`/GameBlog/` 경로, 운영 R2 주소)는 사용자가 가끔 사이트를 열어 본다. 열린 사이트가 어느 배포인지는 `?profile`의 버전 줄이나 콘솔로 본다 ([lib/profiler/version.md](../lib/profiler/version.md) "버전").
