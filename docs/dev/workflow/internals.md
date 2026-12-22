# 작업 흐름: 파일·상태·훅·테스트

작업 흐름 도구를 고칠 때 보는 파일, git 밖 상태 폴더, 세션별 로컬 기록, 세션별·공용 자료, 훅, 테스트.

- **기준:** main `c64a952` (2026-12-16)

[workflow.md](../workflow.md)의 한 부분이다. 결정 번호는 그 문서에 있다.

## 파일

`tools/git/`: `task.mjs`(명령, 정리·치우기, 최근 배포, 클라우드에서 멈추기), `pr.mjs`(`task:pr`, M28), `state.mjs`(경로·잠금·번호표·작업 목록·기록·자리), `scope.mjs`(테스트 범위, `updated` 알림), `overlay.mjs`(세션별 로컬 기록), `mergeLaunch.mjs`(`launch.json` 병합 드라이버, M10), `mergeDocs.mjs`·`mergeContents.mjs`(문서 덧붙이기·콘텐츠 목록 병합 드라이버, M29), `hotspots.mjs`(핫스팟 알림·충돌 순위, M29), `cleanup.mjs`(떨어진 정리), `guardTool.mjs`·`guardPreview.mjs`(가드), `setup.mjs`(git 설정). 그 밖: `.githooks/`, `.claude/settings.json`(가드 걸기), `.claude/launch.json`(고정 항목 `gameblog`·`gameblog-dev-alt`·`gameblog-production`·`preview`), `tools/dev/`(자리 실행기 `slot.mjs`, 이름 공간 `namespace.mjs`, 편집기 실행기들).

## 상태 폴더

상태는 git 밖, 모든 워크트리가 함께 보는 `<git 공용 폴더>/gameblog/`(원래 폴더의 `.git/gameblog/`)에 둔다. `<브랜치>`가 파일·폴더 이름일 때는 `/`를 `--`로 바꾼다 (`feature/desk-clock` → `feature--desk-clock`).

| 자리 | 담는 것 |
|---|---|
| `lock` | main 잠금 `{ pid, branch, at }`. `start`와 병합 뒤의 `pr`이 원래 폴더 main을 맞출 때와 편집기 반영(M22)이 잡는다. 죽은 pid나 30분 안 움직인 잠금은 치운다 |
| `tasks.json` | 진행 중인 작업 `{ <브랜치>: { path, startedAt } }` |
| `landed.json` | 반영됐지만 아직 못 지운 워크트리 `{ <브랜치>: { path, head } }`. 치우기가 지우면 뺀다 |
| `checks/<브랜치>.json` | check 통과 기록 `{ head, main, files, plan, at }` |
| `preview/owner.json`, `preview-queue.json` | 미리 보기 자리 주인 `{ branch, worktree, at, seen }`, 순번 (15분 안 본 것은 버림) |
| `overlay/<브랜치>/<대상>.json` | 세션별 로컬 기록 |
| `conflicts.log` | `sync`에서 부딪힌 파일 (M6) |
| `cleanup.log` | 떨어진 정리와 치우기의 결과 |

옛 도구가 남긴 `landing/`·`site.json`·`queue.json`과 걷어 낸 랜딩 에이전트(M30)의 `land-queue.json`·`results/`·`land.log`·`progress/`·`runs/`는 지금 코드가 쓰지 않아 지워도 된다.

## 핫스팟과 병합 드라이버

여러 세션이 함께 고쳐 자주 부딪히는 곳을 다루는 장치 (M29, 규칙은 [rules.md](../../rules.md) "병렬 작업").

- **병합 드라이버** (`.gitattributes`, 설정은 `setup.mjs`가 넣는다): git 병합이라 로컬 `task:sync`와 CI(`pr.yml`)의 병합에서 같게 돈다.
  - `*.md merge=docs-append` (`mergeDocs.mjs`): `git merge-file --diff3`로 합쳐 충돌 덩이마다 공통 조상 쪽이 비었으면(`additionsOnly`, 덧붙이기끼리) `--union`으로 이쪽 다음 저쪽을 둘 다 살린다. 그 밖은 diff3 표시를 남기고 충돌. `docs/README.md`의 색인 표는 행을 문서별로 합쳐 충돌하지 않는다(`mergeIndex`, [reading.md](../reading.md) "색인").
  - `contents.json merge=home-contents` (`mergeContents.mjs`): 항목을 `open.content`(없으면 `title`)별·칸별로 3방향 병합. 같은 항목의 `updated`를 양쪽이 고쳤으면 늦은 시각. 다른 칸을 서로 다르게 바꿨을 때만 충돌(이쪽 값). 저장소의 꼴(항목마다 칸 한 줄, 칸 안 객체는 한 줄)로 다시 쓴다 (`formatContents`).
  - `tuning.json`·`layout.json` `merge=editor-values` (`tools/tuning/mergeValues.mjs`): 튜닝은 페이지·키별, 배치는 오브젝트 id·칸별로 3방향 병합. 같은 값을 서로 다르게 바꿨을 때만 충돌(줄 병합 표시).
- **핫스팟 알림** (`hotspots.mjs`의 `HOTSPOTS`, check가 부른다): 이 브랜치가 고친 핫스팟마다 쓰는 법, 덧붙이기만 해야 할 문서에서 지우거나 고친 줄(`diff --numstat base...HEAD`), 같은 핫스팟을 고치는 진행 중 브랜치(작업 목록의 브랜치를 `base...브랜치`로 본다)를 알린다. 막지 않는다.
- **충돌 순위** (`conflictRanking`): `conflicts.log`의 sync 충돌을 모아 `task:report`가 보여 준다. 핫스팟 목록을 고칠 때 이것을 본다.
- **가드** (`guardTool.mjs`): 로컬 세션의 `git worktree add`·`move`·`remove`, 워크트리 폴더나 `-wt` 폴더를 통째로 지우는 `rm -r`·`Remove-Item -Recurse`·`rmdir`(`cmd /c` 안도 본다), `gh pr merge`를 막는다. 안의 파일·폴더를 지우는 것(`rm -rf dist`)은 둔다.

## 세션별 로컬 기록

원래 폴더에서 읽히는 버전 파일(지금은 `.claude/launch.json`, 앱의 `preview_start`가 읽는다)은 세션이 직접 고치지 않는다 (M7). **git 밖 브랜치 자리에 기록 → 실행기가 겹쳐 쓰기 → 버전에 남길 것만 병합 전에 반영** (M11).

| 꼴 | 뜻 | 명령 | 병합 때 |
|---|---|---|---|
| `run` | 이 세션 실행에만 쓰는 인자·환경 변수 | `task:overlay -- launch --arg <값> --env <이름=값> [--clear]` (빈 값이면 그 이름을 뺀다) | 정리 때 버린다 |
| `promote` | 모두가 쓸 `launch.json` 항목 (`{ name, … }` 더하기·바꾸기, `{ name, remove: true }` 빼기) | `task:overlay -- launch --promote '<JSON>'` → `task:overlay -- promote`가 **워크트리의** 파일에 반영 → 경로 골라 커밋 | 남으면 `check` 실패 |

- `task:overlay`만 치면 기록을 보여 준다. 실행 때 값의 차례는 **명령 인자 > 환경 변수 > 브랜치 기록 > 버전 파일**. 포트는 고정이라 `--port`·`--strictPort`는 받지 않는다.
- 같은 꼴의 파일이 더 생기면 `overlay.mjs`의 `TARGETS`에 더하고, 그 파일을 읽는 실행기가 `effectiveRun`을 따르게 한다.
- 리소스 흐름과 같은 꼴이다: 시험 자리 ↔ 브랜치 기록, `assets:promote` ↔ `task:overlay -- promote`, 목록 병합 드라이버 ↔ `launch.json` 병합 드라이버.

## 세션별 자료와 공용 자료

| 자료 | 자리 | 나누는 법 |
|---|---|---|
| 코드·문서·`tuning.json`·`layout.json`·`contents.json`·`manifest.json`, `dist/` | 워크트리 | 브랜치 |
| 리소스 캐시 `.assets/<해시>`, `.assets/sources/`, 키 경로, git 설정 | 원래 폴더 하나 | 공용 (내용이 같으면 이름이 같다) |
| 리소스 시험 파일, 스크립트 리소스 중간 결과 (M12) | 원래 폴더 `.assets/local/@<브랜치>/`, `.assets/build/@<브랜치>/` | 브랜치 자리 ([../../tools/assets.md](../../tools/assets.md)) |
| 브라우저 저장소 (M13) | 출처(`localhost:<포트>`)마다 | 작업 브랜치 개발 서버에서만 열쇠에 브랜치 이름 공간 |
| `node_modules`, vite 캐시 (M14) | 원래 폴더 하나에 정션, 캐시는 각 뿌리 `.vite/` | 정션은 `package-lock.json`이 main과 같을 때만 |

**브라우저 저장소 이름 공간 (M13).** `tools/dev/namespace.mjs`가 개발 서버(테스트 아님)에서 `VITE_GAMEBLOG_NAMESPACE`를 브랜치 이름(`GAMEBLOG_BRANCH`, 없으면 서버 뿌리의 브랜치, main이면 빈 문자열)으로 정한다. `src/lib/storage/namespace.ts`가 `storageKey('gameblog.<열쇠>')` → `gameblog.@<브랜치>.<열쇠>`, `databaseName('gameblog')` → `gameblog@<브랜치>`로 바꾼다. 브라우저 저장소에 새 열쇠를 둘 때는 이 둘을 거친다. 배포본과 원래 폴더 서버는 열쇠가 그대로다.

**의존성 (M14).** `start`가 정션을 걸고, `sync`는 브랜치의 `package-lock.json`이 main과 달라지면 정션을 떼고 "이 워크트리에서 `npm ci`"를 알린다 (같아지면 다시 건다). 의존성을 더하려면 먼저 정션을 떼고(`cmd /c rmdir node_modules`) 설치한다.

## 훅

git 훅(`.githooks/`, sh, 줄 끝 LF)이 **실제로 강제하는 장치**다. main을 바꾸는 도구(`start`의 빨리 감기, 편집기 반영)는 두 변수를 함께 붙인다 (`LAND_ENV`). PR 워크플로(`pr.yml`)는 `GAMEBLOG_PUSH_MAIN=1`로 push한다. `core.hooksPath`가 상대 경로라 워크트리마다 자기 브랜치의 `.githooks/`를 쓴다.

| 훅 | 막는 것 |
|---|---|
| `reference-transaction` | `GAMEBLOG_LAND=1` 없이 `refs/heads/main`을 바꾸는 것 (커밋·병합·리셋·`branch -f`). fetch와 작업 브랜치, 받아 온 `origin/main`으로 빨리 감기(`git pull`, M23)는 둔다. git은 이 훅보다 먼저 작업 파일·색인을 바꾸므로, 막는 빨리 감기는 반쪽 상태를 남긴다 |
| `pre-push` | `GAMEBLOG_PUSH_MAIN=1` 없이 원격 `refs/heads/main`으로 가는 push (`x:main`, `--all`, 지우기). 로컬 main을 거치지 않는 `git push origin HEAD:main`을 여기서 막는다 |

**Claude Code 가드** (`guardTool.mjs`, 막을 때 종료 코드 2와 이유):

| 도구 | 막는 것 |
|---|---|
| Bash·PowerShell | `git add -A`·`--all`·`.`·`:/`·`-u` |
| Bash·PowerShell | 원래 폴더에서 `git checkout`·`switch`·`restore`·`merge`·`rebase`·`reset`·`commit`·`pull`·`push`·`stash`(`list`·`show`는 둠)·`cherry-pick`·`revert` |
| Bash·PowerShell | `GAMEBLOG_LAND=`, `$env:GAMEBLOG_LAND`, `GAMEBLOG_PUSH_MAIN=`, `$env:GAMEBLOG_PUSH_MAIN` |
| Bash·PowerShell | 어디서든 원격 main으로 가는 `git push` (`HEAD:main`, `x:refs/heads/main`, `+main`, `:main`, `--all`, `--mirror`). 세션 환경에 `GAMEBLOG_PUSH_MAIN=1`이 있을 때만 둔다 |
| Bash·PowerShell | 정션이 걸린 워크트리에서 `npm`·`pnpm`·`yarn`의 `install`·`i`·`add`·`ci`·`uninstall`·`remove`·`update` 등 |
| Bash·PowerShell | 정션이 걸린 워크트리의 `git worktree remove` (원래 폴더 `node_modules`가 지워진다. `task:drop`을 쓴다) |
| Edit·Write·MultiEdit·NotebookEdit | 원래 폴더 안의 파일 (`.assets/local/@<브랜치>/`만 예외) |
| Edit·Write·MultiEdit·NotebookEdit | 어느 워크트리에서든 `.claude/launch.json` (`task:overlay`를 쓴다) |
| `preview_start` (`name: "preview"`) | 이 세션이 받은 자리가 아닐 때 ([preview.md](preview.md)) |
| `preview_stop` 뒤 | 막지 않고, 이 세션이 받은 자리면 돌려준다 |

- 명령을 `&&`·`||`·`;`·`|`·줄바꿈으로 나누고 `cd`·`Set-Location`·`pushd`·`git -C`로 폴더를 따라가는 문자열 검사라 빠져나갈 수 있다. 실수를 일찍 알리는 장치이고 보장은 git 훅이 한다.
- 클라우드 세션에서는 원래 폴더·`launch.json`·미리 보기 자리 규칙을 두지 않는다 ([../cloud.md](../cloud.md)).
- 가드는 원래 폴더의 `tools/git/guardTool.mjs`를 부른다 (`$CLAUDE_PROJECT_DIR`). 가드 변경은 main에 반영된 뒤부터 걸린다.

## 켜기

- 원래 폴더에서 `node tools/git/setup.mjs`(또는 `npm install`·`npm ci`의 `prepare`)를 돌리면 병합 드라이버와 `core.hooksPath`가 들어간다. 설정은 `.git/config`라 워크트리도 함께 쓴다. 여러 번 돌려도 같다.
- `.gitattributes`가 `assets/manifest.json`·`.claude/launch.json`에 드라이버를 걸고, `.githooks/*`를 LF로 둔다 (CRLF면 sh가 읽지 못한다).
- 작업 목록(`tasks.json`)에 없는 워크트리도 `pr`·`drop`은 돈다 (`../GameBlog-wt/<주제>`로 찾는다).

## 테스트

`gitflow` 프로젝트(`tools/git/**/*.test.mjs`, 시간 한도 60초)가 모듈마다 있다. `task`·`pr`·`hooks`는 임시 저장소와 맨 원격으로 실제 git을 돌린다 (start, check, sync 충돌, 원래 폴더 main 맞추기, 자리, drop, 치우기, PR 열기·기다리기). `guardTool` 테스트는 막을 것·둘 것 사례 표와 클라우드 세션을 본다. `shared`에 드는 것: `tools/dev/*.test.mjs`, `src/lib/storage/namespace.test.ts`, `tools/tuning/save.test.mjs`·`publish.test.mjs`(값 파일 반영).

**걸리는 시간 (2026-12-12 잼):** git 프로세스 하나가 Windows에서 85~100ms이고 테스트 하나가 150~200개를 띄워, `task.test.mjs` 약 1분 40초다. 랜딩 에이전트를 걷어 낸 뒤(M30) gitflow 전체는 Linux에서 15초 안팎이다. 고치는 동안에는 바꾼 테스트만 `npx vitest run tools/git/<파일> -t "<이름 일부>"`(20~35초)로 돌리고, 전체는 커밋 전에 한 번, 2분을 넘을 수 있으니 백그라운드로 돌린다. 2026-12-12에 전체를 고칠 때마다 되풀이해 한 단계가 15분 걸렸다.
