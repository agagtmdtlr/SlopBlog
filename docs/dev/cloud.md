# 클라우드 세션: PR로 반영하기

<!-- 색인: 클라우드 세션 | `CLAUDE_CODE_REMOTE`, `claude/` 브랜치, PR 검사·자동 병합(`pr.yml`), 스킬 `/pr` -->

Claude Code 클라우드 세션이 `task:*` 도구 대신 `claude/` 브랜치 PR로 main에 반영하는 절차와 워크플로 (M20).

- **기준:** main `c64a952` (2026-12-16)
- **규칙:** [CLAUDE.md](../../CLAUDE.md) "작업 흐름", [rules.md](../rules.md)의 "리소스"

클라우드 세션(웹, 환경 변수 `CLAUDE_CODE_REMOTE=true`)은 저장소를 받아 그 폴더 하나에서 혼자 일한다. 로컬 PC의 원래 폴더·`-wt` 워크트리·`.git/gameblog`(잠금, 대기열, 미리 보기 자리)·R2 키가 없으므로 `task:*` 도구를 쓰지 않는다. `npm run task:*`는 클라우드에서 바로 멈추고 이 절차를 알린다 (`tools/git/task.mjs`). 로컬 흐름은 [workflow.md](workflow.md).

## 쓰는 법

1. 지금 브랜치가 `main`이면 `git switch -c claude/<주제>`. 클라우드가 만들어 준 `claude/…` 브랜치면 그대로 쓴다.
2. 고치고, 보이는 모습이 바뀌었으면 사진 도구로 찍어 직접 본다 (아래 "화면 보기"). 이 작업에서 바꾼 파일만 경로로 골라 커밋한다 (`git add -A`·`.`는 가드가 막는다).
3. `git push -u origin <브랜치>` 뒤 main으로 PR을 연다 (`gh pr create`, 없으면 클라우드 화면의 PR 만들기를 사용자에게 부탁한다). 초안(draft)으로 열면 병합하지 않는다. 초안을 "검토 준비"로 바꾸면 그때 검사·병합이 돈다.
4. CI 결과를 사용자에게 알린다. 실패하면 고쳐 같은 브랜치에 다시 push한다 (CI가 다시 돈다). main과 부딪혀 병합이 안 되면 `git merge origin/main`으로 풀어 push한다.

이 마무리(검사, push, PR, 보고)는 스킬 [/pr](../../.claude/skills/pr/SKILL.md)이 묶는다. 초안이 아닌 PR은 통과하면 저절로 병합·배포되므로, 사용자가 먼저 보고 싶어 하거나 화면 확인이 필요한 작업은 초안으로 연다.

로컬 `task:check`가 해 주던 것이 클라우드에는 없다. 콘텐츠의 보이는 모습이나 놀이를 바꿨으면 `src/content/home/contents.json`의 `updated`를 세션이 직접 고친다 (CLAUDE.md "콘텐츠·리소스"). CI는 테스트 범위를 고르지 않고 `npm test` 전체를 돌린다.

## 화면 보기

브라우저가 없어도 `npm run shot`이 콘텐츠를 그림 파일로 찍는다 ([shot.md](shot.md)). 보이는 모습을 바꾼 작업은 PR을 열기 전에 찍어서 본다.

1. 세션에서 한 번 `npm run shot:setup` (처음 3~4분, `-- --quick`이면 1분 안쪽).
2. 고치기 전과 뒤를 같은 옵션으로 찍는다: `npm run shot -- <콘텐츠> --out .shots/after.png`. 바꾼 소품은 `--focus <오브젝트>`로 다가가 본다.
3. 그림을 열어 보고, 끝에 나온 콘솔 오류가 없는지 본다. 빠지거나 대신한 리소스가 바꾼 곳에 걸리면 그것도 적는다.
4. PR과 보고에 무엇을 찍어 보았는지와 "움직임·속도·실제 기기는 브라우저 확인 필요"를 적는다. 사용자에게 그림을 보여 줄 수 있으면 붙인다. 그림은 커밋하지 않는다.

## 워크플로

`.github/workflows/pr.yml`. main으로 가는 PR이 열리거나(`opened`), push되거나(`synchronize`), 다시 열리거나, 초안에서 풀릴 때(`ready_for_review`) 돈다. 같은 PR의 이전 실행은 취소한다.

| 일 | 하는 것 |
|---|---|
| check | origin/main에 PR 머리를 `--no-ff`로 합친 커밋으로 `npm ci` → `assets:check` → `npm test` → `npm run build`. 모든 PR |
| merge | PR이 이 저장소의 `claude/`(로컬 세션은 `feature|fix|docs/`) 브랜치에서 왔고 초안이 아닐 때만, 검사한 병합 커밋을 강제 아닌 push로 main에 올린다. main이 움직였으면 다시 합쳐 검사한다 (최대 3번). 검사한 뒤 PR에 push가 더 있으면 병합하지 않는다. 자세히 [workflow/pr.md](workflow/pr.md) "pr.yml" |
| 뒤처리 | 브랜치를 지우고 `gh workflow run deploy.yml --ref main`으로 배포를 부른다 |

- 다른 이름의 브랜치에서 온 PR(사람이 연 것 등)은 검사만 하고 병합하지 않는다.
- GitHub 자동 병합(auto-merge)·브랜치 보호는 쓰지 않는다. 워크플로 토큰으로 한 병합은 push 이벤트를 만들지 않아 배포 워크플로가 돌지 않는다. 그래서 병합 뒤 배포를 직접 부른다(`workflow_dispatch`는 워크플로 토큰으로도 돈다). 저장소 설정을 바꿀 필요도 없다.

## 로컬 세션과 함께

- 로컬 세션도 같은 `pr.yml`로 반영한다 (M28). 로컬 `task:start`가 `origin/main`을 받아 원래 폴더 main을 빨리 감으므로(`catchUpMain`) 클라우드 PR 병합으로 main이 움직여도 따로 맞출 것이 없다.
- 로컬 세션과 클라우드 브랜치가 부딪히면 각자 자기 길(`task:sync`, `git merge origin/main`)에서 푼다.

## 훅

- 가드(`tools/git/guardTool.mjs`)는 클라우드에서 원래 폴더 규칙(고치기·커밋 금지), `.claude/launch.json` 규칙, 미리 보기 자리 훅을 두지 않는다. 열쇠 변수(`GAMEBLOG_LAND`, `GAMEBLOG_PUSH_MAIN`), `git add -A`류, main을 향한 push는 그대로 막는다.
- git 훅(`.githooks`)은 `npm ci`·`npm install`의 `prepare`가 켠다. 켜져 있으면 로컬 main·원격 main을 바꾸는 것을 막아 같은 길로 이끈다.

## 함정·한계

- **리소스 확정 불가:** R2 키가 로컬에만 있다 ([../tools/assets.md](../tools/assets.md)). 그림·모델·영상이 드는 작업은 로컬 세션에서 한다.
- **브라우저 확인 불가:** 멈춘 그림은 사진 도구로 본다 (위 "화면 보기"). 움직임, 속도, 소리, 누르기, HTML로 덮는 화면, 실제 휴대폰은 볼 수 없으니 사용자에게 확인을 부탁한다.
- **미리 보기 그림 최신화 불가:** 메인 페이지 미리 보기 그림은 리소스라 확정할 수 없다. 보이는 모습이 바뀌었으면 PR에 "로컬에서 미리 보기 확인·그림 최신화 필요"라고 적고 사용자에게 알린다.
- **리소스 저장소가 막힐 수 있다:** 세션의 네트워크 설정이 R2 주소를 허용하지 않으면 모델·사진을 받지 못하고 `assets:check`도 `fetch failed`로 끝난다 (CI에서는 돈다). 사진 도구는 만들 수 있는 것을 다시 만들어 그린다 ([shot.md](shot.md) "리소스").
- 병합 뒤 배포가 실패해도 PR 쪽에는 드러나지 않는다. 로컬 `task:status`·`task:start`가 최근 배포 실패를 알린다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| M20 | 클라우드 세션(`CLAUDE_CODE_REMOTE=true`)은 `task:*`를 쓰지 않고 `claude/` 브랜치를 push해 PR을 연다. `pr.yml`이 검사하고, 통과하면 병합 커밋으로 병합한 뒤 배포를 부른다. GitHub 자동 병합·브랜치 보호는 쓰지 않는다 (2026-12-09) |
