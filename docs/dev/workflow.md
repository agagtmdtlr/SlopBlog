# 작업 흐름: 브랜치와 PR

<!-- 색인: 로컬 작업 흐름 | `task:*`, `task:pr`·`pr.yml`, 스킬 `/land`, 충돌 순위(`report`), 미리 보기 자리, 훅 -->

로컬 세션이 작업 브랜치·워크트리에서 일하고 PR로 main에 반영하는 도구(`npm run task:*`)와 그 결정 M.

- **기준:** main `c64a952` (2026-12-16)
- **규칙:** [CLAUDE.md](../../CLAUDE.md) "작업 흐름", [rules.md](../rules.md)의 "리소스"

여러 세션이 한 저장소에서 동시에 일한다. main에서 직접 작업하지 않고, 세션마다 브랜치·워크트리를 따로 쓴다. main 반영은 PR로 한다: `task:pr`이 브랜치를 push해 PR을 열고, CI(`pr.yml`)가 main과 합친 꼴로 검사해 하나씩 병합·배포한다 (M28, [workflow/pr.md](workflow/pr.md)). 로컬 랜딩 에이전트(예비 길)는 걷어 냈다 (M30). 상주 프로세스는 없다 (M1). 훅은 이 길 밖으로 나가는 것을 막는다. 클라우드 세션은 이 도구 대신 PR로 반영한다 ([cloud.md](cloud.md), M20).

## 나눈 문서

| 문서 | 담은 절 |
|---|---|
| 이 문서 | "쓰는 법", "명령", "check", "배포 알림", "정리", "결정" |
| [workflow/pr.md](workflow/pr.md) | "쓰는 법", "task:pr", "pr.yml" |
| [workflow/preview.md](workflow/preview.md) | "미리 보기 자리", "포트 예약" |
| [workflow/internals.md](workflow/internals.md) | "파일", "상태 폴더", "세션별 로컬 기록", "세션별 자료와 공용 자료", "훅", "켜기", "테스트" |

## 쓰는 법

```
npm run task:start -- feature/<주제>     원래 폴더에서. ../GameBlog-wt/<주제>에 워크트리·브랜치·node_modules 정션
npm run task:preview                     화면을 볼 때 자리 받기 → preview_start {name: "preview"}. 남이 쓰면 순번(종료 코드 75)
npm run task:preview -- --release       자리 돌려주기. preview_stop 하면 훅이 대신 한다
npm run task:overlay -- launch --arg …   이 세션의 미리 보기 실행 설정 (launch.json을 고치지 않는다)
… 워크트리에서 고치고, 바꾼 파일만 경로로 골라 커밋 …
npm run task:check                       (골라서) sync → 바뀐 곳 테스트 → build → 통과 기록
npm run task:pr                          백그라운드로. 로컬 검사 → push → PR → CI 병합 기다림 → 정리 (workflow/pr.md)
npm run task:status                      작업·열린 PR·최근 배포·자리·남은 폴더
npm run task:report                      sync 충돌 기록으로 자주 부딪힌 파일 순위
npm run task:drop -- [브랜치] [--force]  작업 버리기
```

- 브랜치 이름은 `feature|fix|docs/<소문자-숫자>`다. 명령은 워크트리 안에서 돌린다 (`start`·`status`·`drop`은 원래 폴더에서도 된다).
- 마무리(커밋 확인 → 시각 변경 확인 → `task:pr` → 보고)는 프로젝트 스킬 [`/land`](../../.claude/skills/land/SKILL.md)가 묶는다. 스킬은 이 도구만 부르고 `git merge`·`push`를 손으로 하지 않는다.
- `updated`·미리 보기 그림·리소스 확정 규칙은 CLAUDE.md "콘텐츠·리소스"다. 확정 안 한 리소스는 `check`가 막고, `updated`를 빠뜨린 콘텐츠는 알린다.

## 기본 워크트리

워크트리 만들기·지우기는 클로드 코드 기본 기능으로 옮기는 중이다 (1단계, 2026-12-22 사용자 요청). `task:check`·`task:pr`·`task:preview`·가드는 그대로 쓴다.

- 만들기: 앱 세션 또는 `claude -w <이름>`. 위치 `<원래 폴더>/.claude/worktrees/<이름>`(`.gitignore`), 기준은 `origin/main`(`worktree.baseRef`의 기본 "fresh"). 브랜치 이름은 아무거나 되고(`BRANCH_PATTERN`은 `task:start`만 본다), 앱은 설정 > Code의 "Branch prefix"를 붙인다. 다만 CI(`pr.yml`)가 병합하는 브랜치는 `feature/`·`fix/`·`docs/`·`claude/`와 기본 이름 `worktree-<이름>`뿐이고, 다른 이름은 검사만 하고 `task:pr`이 `blocked`로 멈춘다.
- `node_modules`: 기본 워크트리에는 링크를 걸지 않는다. 워크트리마다 그 안에서 `npm ci`를 한다. 예전에는 `worktree.symlinkDirectories`로 원래 폴더에 링크를 걸었는데, 클로드 코드가 끝난 워크트리를 스스로 지울 때 링크를 따라가 원래 폴더의 `node_modules`를 비웠다 (2026-12-26, 미리 보기 서버가 vite가 없어 바로 꺼짐). 이 정리는 `task:*`·가드를 거치지 않아 막을 수 없어 링크를 없앴다. `task:start`가 만드는 정션은 도구가 먼저 떼고 지운다. `task:preview`는 워크트리에 vite가 없으면 자리를 받기 전에 멈추고 알린다.
- 가드: `.claude/worktrees/` 아래는 원래 폴더가 아니라 작업 자리로 본다 (`guardTool.mjs`의 `inMain`). 그 밖 규칙(`git add -A`, main push, `launch.json`)은 같다.
- 정리: `task:pr`이 병합을 본 뒤 지운다. `claude -w`·`EnterWorktree` 워크트리는 클로드 코드가 git 잠금(`claude session <이름> (pid N)`)을 걸어 두어, 그 세션이 살아 있는 동안은 지우지 않고 알린다. 반영됐다고 `landed.json`에 적어 두었다가 세션이 끝난 뒤 도는 `task:status`·`task:start`가 워크트리와 브랜치를 치운다 (2026-12-22 시험에서 잠금 때문에 남은 것을 보고 고침). 그 밖에 남은 것은 앱의 보관 처리(30일)나 `task:drop`.
- 2단계 (2026-12-22): `status`·겹침 알림·핫스팟 알림은 작업 목록(`tasks.json`)과 git에 등록된 모든 브랜치 워크트리를 함께 본다 (`activeTasks`). 치우기는 `-wt` 아래와, 반영됐다고 `landed.json`에 적힌 워크트리만 본다 (새로 만든 빈 워크트리를 반영된 것으로 오해해 지우지 않으려고). 가드는 손으로 하는 `git worktree add/move/remove`를 계속 막고 안내만 고쳤다. `task:start`는 옛 길로 남기고 안내를 덧붙였다.
- 걷어 내지 않은 것: `task:start`·`task:drop`·치우기·`-wt` 정션. 기본 방식만 쓰는 게 굳으면 지운다 (사용자가 지우기를 요청하면).

## 명령

`check`는 아래 절, `pr`은 [workflow/pr.md](workflow/pr.md), `preview`는 [workflow/preview.md](workflow/preview.md), `overlay`는 [workflow/internals.md](workflow/internals.md) "세션별 로컬 기록".

| 명령 | 하는 일 |
|---|---|
| start | `git fetch origin` → 잠금을 잠깐 잡고 원래 폴더 main을 `origin/main`으로 빨리 감기(푸시 안 한 커밋이 있거나 갈라졌거나 원래 폴더 서버가 켜져 있으면 뒤처진 채 둔다, M31) → 남은 워크트리 치우기 → `git worktree add <-wt>/<주제> -b <브랜치> origin/main` (M23) → `node_modules` 정션 → 작업 목록 등록. 최근 배포가 실패면 알린다 |
| sync | 커밋 안 한 변경이 있으면 멈춤 → fetch → `origin/main`을 브랜치로 병합 (M23). 부딪히면 그대로 두고 파일을 알리며 `conflicts.log`에 적는다 → 정션 맞추기(M14) → 진행 중인 다른 브랜치와 `merge-tree`로 미리 합쳐 부딪힐 파일을 알린다(막지 않는다) |
| status | 남은 워크트리 치우기 → 작업마다 상태(`check 전`·`check 통과`·`check 뒤 커밋 있음`·`폴더 없음`), 열린 PR, 최근 배포, 편집기 반영 대기, 자리, 남은 폴더·워크트리와 까닭 |
| report | `conflicts.log`의 sync 충돌로 자주 부딪힌 파일 순위 ([internals.md](workflow/internals.md) "핫스팟과 병합 드라이버") |
| drop | 커밋 안 한 변경이 있으면 멈춤(`--force`면 버림) → "정리" |

## check

`checkTask` (`tools/git/task.mjs`), 범위는 `tools/git/scope.mjs`.

1. `sync`.
2. 바뀐 파일(`main..HEAD`)로 테스트 범위를 정한다. 다른 것이 없으면 실패.
3. 반영 안 한 `promote` 기록이 있으면 실패 (M11).
4. 이 브랜치 리소스 자리에 확정 안 한 파일이 있으면 실패. 사용자가 남기기로 하면 `--allow-local`.
5. 테스트 → `npm run build` (바뀐 파일이 모두 `.md`면 빌드를 건너뛴다).
6. 바뀐 콘텐츠 폴더인데 `src/content/home/contents.json`의 그 `updated`가 그대로면 알린다 (막지 않는다. 보이는 모습·놀이가 바뀌었는지는 세션이 판단. id는 폴더 `index.ts`의 `id`, 테스트 파일만 바뀐 폴더는 뺀다).
7. 통과 기록 `checks/<브랜치>.json` (`{ head, main, files, plan, at }`).

테스트는 바뀐 곳만 돌린다 (2026-11-28 사용자 결정). 게임·콘텐츠는 서로 독립이다. 손으로 돌릴 때도 같은 표를 따른다. `test:only`는 저장소 검사(`layers`, `repo`)를 늘 함께 돌린다.

| 바뀐 곳 | 테스트 |
|---|---|
| 콘텐츠 폴더 하나 (+`docs/`) | `test:only <이름>` |
| 함께 쓰는 코드, 폴더 밖 파일, `docs/`만 | `test:only shared` |
| `tools/git/` (+함께 쓰는 코드·`docs/`) | `test:only gitflow shared` |
| 여러 콘텐츠, `tools/git/`와 콘텐츠, 테스트 설정(`vite.config.ts`, `tools/test/`, `package(-lock).json`, `tsconfig*.json`) | `npm test` |

리소스 목록 `assets/manifest.json`은 범위를 넓히지 않는다 (자리 `assets`, M26). 리소스를 확정한 콘텐츠 브랜치는 그 콘텐츠만 돌리고, 목록만 바꿨으면 `shared`다. 목록을 읽는 검사는 `test:only`가 늘 함께 돌리는 `repo`(초안·공개 주소)와 홈의 미리 보기 이름 검사이고, 코드의 `assetUrl(이름)`은 목록에서 뽑은 타입이라 빌드의 `tsc`가 본다. 확정은 이름을 더하거나 파일만 바꾸고 지우지 않는다.

`gitflow`(`tools/git/**/*.test.mjs`)는 git을 많이 돌려 느려(수십 초~2분) `shared`에서 뺐다. `task:pr -- --test`는 이것을 돌릴 때만 `-- --no-file-parallelism`을 붙인다.

## 배포 알림

반영은 PR 병합에서 끝나고 배포 뒤 확인은 두지 않는다. `task:status`는 main의 가장 새 배포 결론을, `task:start`는 그것이 실패일 때 알린다 (`latestDeploy`, `gh run list`. `gh`가 없거나 원격이 GitHub이 아니면 건너뛴다).

## 정리

`task:pr`이 병합을 본 뒤와 `drop` 때 (`cleanupTask`). `task:pr`은 정리 전에 원래 폴더 main을 최신으로 맞춘다 (`refreshMainFolder`, M31).

1. 자기 미리 보기 자리의 포트가 열려 있으면 미룬다 ("`preview_stop` 뒤 같은 명령을 다시").
2. 자리 돌려주기 → 세션별 기록·통과 기록 지우기.
3. 리소스 브랜치 자리에서 병합된 파일 지우기 (받아 둔 origin/main의 목록과 견준다. 남은 것은 알림).
4. **정션을 먼저 뗀다** (원래 폴더 `node_modules`를 지킨다) → 작업 목록에서 빼기 → `git worktree remove`, `git branch -d` (`drop --force`는 `-D`).
5. Windows는 프로세스의 작업 폴더를 지우지 못한다. 명령이 그 워크트리 안에서 돌면 `cleanup.mjs`를 따로 띄워 명령이 끝난 뒤 지운다 (최대 60초, `cleanup.log`). 정리가 실패해도 반영은 되돌리지 않는다.

**치우기** (`sweepWorktrees`): 떨어진 `cleanup.mjs`는 세션의 백그라운드 명령과 함께 꺼지는 일이 많아, `start`·`status`가 돌 때마다 남은 워크트리를 치운다. 작업 목록·자리에 없고, 브랜치가 main에 들었고, 커밋 안 한 변경(추적 안 하는 파일 포함)이 없고, 명령이 그 안에서 돌지 않는 것만 지운다. `-wt` 밖(기본 워크트리)은 `landed.json`에 적혔고 그 뒤 브랜치가 안 움직인 것만 본다. git 잠금은 클로드 코드가 걸었고 그 pid가 죽었을 때만 푼다. 나머지는 두고 `status`가 알린다.

## 함정·한계

- 세션은 main에 push하지 않는다. 로컬·원격 main은 git 훅이 지킨다 ([workflow/internals.md](workflow/internals.md) "훅").
- `task:pr`은 백그라운드로 돌리고 다른 명령을 `&&`·`;`로 잇지 않는다.
- 옛 브랜치 워크트리에서는 그 브랜치의 옛 도구가 돈다. `task:sync`로 새 도구를 받은 뒤 쓴다.
- Windows에서 받은 문서는 줄 끝이 CRLF다(`core.autocrlf`). 문서를 읽는 도구는 `\r?\n`으로 나눈다 (`npm run doc`이 절을 하나도 못 찾던 원인, 2026-12-22).

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| M1 | 상주 데몬 없이 잠금을 쓰는 명령 도구다 |
| M2 | main 반영은 `--no-ff` 병합 커밋으로 남겨 `--first-parent` 기록을 지킨다 (지금은 `pr.yml`이 짓는다) |
| M3 | (M23으로 바뀜) 원래 폴더의 커밋 안 한 변경은 병합할 파일과 겹칠 때만 멈춘다 |
| M5 | 대기 순서는 번호표, 먼저 온 차례 |
| M6 | 자주 부딪히는 파일 대책은 `conflicts.log`를 모은 뒤 정한다 |
| M7 | 세션마다 바꾸는 설정은 git 밖 `overlay/<브랜치>/`에 적고 실행기가 겹쳐 쓴다. 버전에 남길 것만 `promote` |
| M8 | 미리 보기 자리는 하나, 포트 25180. 쓰고 있으면 순번을 받는다 (2026-12-04) |
| M9 | (M22로 바뀜) 원래 폴더 개발 서버의 튜닝 저장은 거절(409)하고 작업 워크트리 자리로 안내한다 |
| M10 | `.claude/launch.json`은 `name`별 3방향 병합 드라이버로 합친다 |
| M11 | `promote`는 `check` 전에 반영해 커밋한다. 남으면 `check` 실패. `run` 기록은 정리 때 버린다 |
| M12 | 리소스 시험 자리는 브랜치 자리 `.assets/local/@<브랜치>/`, 찾는 차례는 브랜치 → 공용 → 캐시 → R2 |
| M13 | 개발 서버에서만 브라우저 저장소 열쇠에 브랜치 이름 공간을 붙인다 |
| M14 | `package-lock.json`이 main과 같을 때만 `node_modules` 정션, 정션 위 설치는 가드가 막는다. vite 캐시는 워크트리마다(`.vite/`) |
| M15 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M16 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M17 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M19 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M21 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M22 | 값 파일(`tuning.json`·`layout.json`·`terrain.json`)만 고칠 때는 워크트리 없이 원래 폴더 서버에서 저장하고 편집기의 **main에 반영**으로 넣는다 (`tools/tuning/publish.mjs`). main 잠금 안에서 그 파일만 origin/main 위에 커밋해 push하고, 원래 폴더의 다른 작업 파일은 건드리지 않는다. 테스트·빌드 대신 JSON 꼴만 본다(배포 워크플로가 전체 테스트를 돈다). 콘텐츠 값이면 `contents.json`의 `updated`도 같은 커밋에 고친다. 다른 곳에서 바뀐 값은 값 단위로 합치고 같은 값이 갈렸을 때만 편집기에서 고른다 ([publish.md](../tools/editor/publish.md), 2026-12-17). 반영 안 한 값 파일이 들어올 main과 겹치면 `task:*`의 빨리 감기는 멈추고, 편집기를 열거나 반영할 때 합쳐진다. 테스트는 값 숫자를 박아 두지 않는다 (2026-12-12 사용자 요청: 값만 고치는데 워크트리가 쌓이고 테스트가 막았다) |
| M25 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M29 | 병렬 작업 장치: 워크트리 손작업과 손 병합을 가드가 막고, 문서(`.md`)는 덧붙이기끼리 둘 다 살리는 병합 드라이버, `contents.json`은 콘텐츠별 병합 드라이버로 합친다. check가 핫스팟 알림, `task:report`가 충돌 순위를 보인다 ([internals.md](workflow/internals.md) "핫스팟과 병합 드라이버". 2026-12-13 사용자 요청) |
| M24 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M23 | 작업의 기준은 origin/main이다 (`mainTip`). 원래 폴더 main은 `start`가 맞춰 보기만 하고 안 되면 뒤처진 채 둔다. 훅은 받아 온 origin/main으로 빨리 감기(`git pull`)를 누구에게나 둔다 (2026-12-12. 훅이 빨리 감기를 막으면 git이 작업 파일·색인을 이미 바꾼 뒤라 main만 옛 커밋에 남는 반쪽 상태가 생겼고, 원래 폴더의 사용자 변경이 다른 세션의 반영을 막았다) |
| M26 | 리소스 목록 `assets/manifest.json`은 자리 `assets`로 따로 보고 테스트 범위를 넓히지 않는다(`repo`·`tsc`가 본다) (2026-12-13. 리소스를 더한 홈 브랜치가 `npm test`로 check만 614초 걸렸다) |
| M28 | 로컬 세션도 PR로 반영한다. `task:pr`은 로컬에서만 되는 검사 뒤 push·PR을 열고 병합을 기다려 정리한다. `pr.yml`은 origin/main에 PR을 `--no-ff`로 합친 커밋을 검사해 강제 아닌 push로 올리고, main이 움직여 거절되면 다시 한다(최대 3번). 테스트는 CI의 `npm test` 전체. ([workflow/pr.md](workflow/pr.md). 2026-12-13 사용자 결정: 랜딩 기록에서 시간의 80%가 로컬 테스트(1~11분)였고 CI에서는 같은 테스트가 30초였다) |
| M27 | (M30으로 걷어 냄) 랜딩 에이전트의 결정 |
| M30 | 예비 길로 남긴 로컬 랜딩 에이전트(`task:enqueue`·`task:land`, 대기열, 랜딩 기록·진행, `task:watch`)를 코드·테스트·문서에서 걷어 낸다. `task:report`는 sync 충돌 순위만 남는다. 원격 main push 열쇠 변수는 `LANDING_AGENT`에서 `GAMEBLOG_PUSH_MAIN`으로 바꾼다. main 잠금은 `start`와 편집기 반영(M22)이 계속 쓴다 (2026-12-16 사용자 요청 "모두 걷어줘") |
| M31 | `task:pr`이 병합을 본 뒤 원래 폴더 main을 `origin/main`으로 빨리 감는다 (2026-12-17 사용자 요청: 작업 뒤 main 최신화를 자동으로). 원래 폴더 개발 서버(포트 25173·25174·5173)가 켜져 있으면 `pr`·`start` 모두 건너뛴다: 열린 편집기가 저장 안 한 값을 잃거나 옛 값을 다시 저장할 수 있다. 반영 안 한 변경과 겹치거나 잠금이 잡혀 있어도 까닭만 알리고 넘어가며 반영 결과는 그대로다. 받은 main에서 `package-lock.json`이 바뀌었으면 원래 폴더에서 `npm ci`를 하라고 알린다. 클라우드 세션이나 GitHub에서 병합된 것은 다음 `start`나 `npm run edit` 때 들어온다 |

M20(클라우드 세션 PR)은 [cloud.md](cloud.md)에 있다.

## 남은 일

- M6: `conflicts.log`가 모이면 자주 부딪히는 파일에 병합 드라이버를 둘지 정한다.

워크트리 시험
워크트리 시험 (2026-12-22)
