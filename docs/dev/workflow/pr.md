# 작업 흐름: PR로 반영

로컬 세션이 작업 브랜치를 PR로 main에 반영하는 명령 `task:pr`과, 로컬·클라우드 PR을 함께 검사·병합하는 워크플로 `pr.yml` (M28).

- **기준:** main `c64a952` (2026-12-16)

[workflow.md](../workflow.md)의 한 부분이다. 결정 번호는 그 문서에 있다. 클라우드 세션 쪽 절차는 [cloud.md](../cloud.md).

## 쓰는 법

```
npm run task:pr                  백그라운드로. 로컬 검사 → push → PR → CI 병합 기다림 → 정리
npm run task:pr -- --draft       초안 PR: CI가 검사만 하고 병합하지 않는다 (사용자가 "검토 준비"로 바꾸면 병합)
npm run task:pr -- --test        로컬에서도 바뀐 곳 테스트·빌드를 돌린다
npm run task:pr -- --no-wait     PR을 열고(또는 push하고) 바로 끝낸다
```

결과 `status`와 종료 코드: `landed`(병합됨, 0), `opened`(초안이거나 기다리지 않음, 0), `check-failed`·`blocked`·`closed`(1), `waiting`(45분 넘음, 75). 같은 브랜치에서 다시 치면 열린 PR에 push하고 다시 기다린다.

## task:pr

`prTask` (`tools/git/pr.mjs`). 원격 main을 바꾸지 않는다.

1. 커밋 안 한 변경이 있으면 멈춤 → fetch. 이미 main에 들었으면 정리만.
2. **로컬에서만 되는 검사:** `checkTask({ tests: false })`. sync(최신 origin/main 병합, 부딪히면 멈춤), 반영 안 한 세션별 기록(M11), 확정 안 한 리소스, `updated` 알림. 테스트·빌드는 CI가 돌리고 통과 기록은 남기지 않는다 (테스트를 건너뛴 기록이 `task:check`의 재사용에 쓰이지 않게). `--test`면 바뀐 곳 테스트·빌드도 돌린다.
3. `git push -u origin HEAD:refs/heads/<브랜치>` (강제 아님).
4. 그 브랜치의 열린 PR이 없으면 `gh pr create` (제목: 병합 아닌 첫 커밋 제목, 여럿이면 "… 외 N개". 본문: 커밋 목록).
5. 초안이면 끝. 아니면 15초마다 `gh pr view`: 병합됨 → fetch, 원래 폴더 main 맞추기(M31, 안 되면 알리고 넘어간다), 정리(`cleanupTask`, "정리"와 같다). 닫힘 → `closed`. pr.yml 작업(`land`)이 실패 → `check-failed`. 통과했는데 2분 안에 병합되지 않음 → `blocked`.

`task:status`는 main으로 가는 열린 PR을 브랜치·초안·CI 상태와 함께 보여 준다 (`openPrLines`).

## pr.yml

`.github/workflows/pr.yml`, 작업 하나(`land`). main으로 가는 PR이 열리거나 push되거나 다시 열리거나 초안에서 풀릴 때 돈다. 같은 PR의 이전 실행은 취소한다.

1. PR 머리를 받고 `npm ci` (prepare가 리소스 목록·`launch.json` 병합 드라이버와 훅을 건다).
2. 시도마다: `origin/main`을 받아 그 위에 PR 머리를 `--no-ff`로 합친다 (메시지 `Merge branch '<브랜치>'`, M2와 같은 꼴). 부딪히면 PR에 파일 목록을 댓글로 남기고 실패.
3. 합친 문서들의 색인 줄로 `docs/README.md` 표를 만들어(`npm run doc:index`) 바뀌었으면 그 병합 커밋에 담고, 24KB를 넘은 문서를 경고로 알린다(`npm run doc:size`, 막지 않는다).
4. 그 병합 커밋으로 `assets:check` → `npm test` → `npm run build`.
5. 병합할 PR(이 저장소의 `feature|fix|docs|claude/` 브랜치, 초안 아님)이면: PR 머리가 그대로인지 보고 `git push origin HEAD:refs/heads/main` (강제 아님). 그사이 다른 PR이 main을 움직였으면 push가 거절되어 2부터 다시 한다 (최대 3번). 그 밖의 PR은 검사만.
6. 병합했으면 원격 브랜치를 지우고 `gh workflow run deploy.yml --ref main`으로 배포를 부른다 (워크플로 토큰의 push는 push 이벤트를 만들지 않는다).

문서 덧붙이기·`contents.json` 충돌은 병합 드라이버가 풀고(M29), 그 밖의 충돌은 세션이 `task:sync`로 풀어 다시 친다. 검사한 병합 커밋을 그대로 main에 올리고 push가 main이 안 움직였을 때만 되므로, 따로 통과한 PR 둘이 함께 들어가 깨지는 일이 없다. GitHub 병합 대기열은 개인 계정 저장소에서 쓸 수 없어 이렇게 한다. push된 커밋이 PR 머리를 담고 있어 GitHub가 PR을 병합됨으로 닫는다.
