---
name: land
description: 로컬 세션에서 작업 워크트리 브랜치를 PR(npm run task:pr)로 main에 반영하고 결과를 보고한다. 로컬 작업을 마치고 main에 넣을 때 쓴다. 클라우드 세션은 /pr을 쓴다.
---

# land

로컬 세션은 작업 브랜치를 push해 main으로 PR을 열고, CI(`.github/workflows/pr.yml`)가 main과 합친 꼴로 검사해 병합·배포한다 ([docs/dev/workflow.md](../../../docs/dev/workflow.md)의 "PR로 반영", M28). `git merge`·main으로의 `git push`를 손으로 하지 않는다 (훅이 막는다). 명령은 모두 작업 워크트리(기본은 `.claude/worktrees/<이름>`, 옛 `task:start`는 `../GameBlog-wt/<주제>`)에서 돌린다. 클라우드 세션(`CLAUDE_CODE_REMOTE=true`)이면 이 스킬 대신 [/pr](../pr/SKILL.md)을 쓴다.

1. **커밋 확인.** `git status`로 이 작업에서 바꾼 파일만 경로로 골라 커밋됐는지 본다. 모르는 변경이 보이면 커밋하지 말고 멈춰 사용자에게 알린다.
2. **시각 변경 확인.** 메인 페이지나 콘텐츠의 보이는 모습이 바뀌었으면, 이 세션에서 브라우저 미리 보기로 기본 시점을 PC 화면 크기(예: 1280 × 800)에서 확인했는지 본다. 사이트는 PC 전용이라 모바일 크기는 보지 않는다. 안 했으면 지금 한다 (`task:preview` → `preview_start {name: "preview"}` → 끝나면 `preview_stop`). 확인할 수 없으면 보고에 그렇다고 적는다. `src/content/home/contents.json`의 `updated`와 메인 페이지 미리 보기 그림 최신화도 CLAUDE.md "콘텐츠·리소스"대로 했는지 본다.
3. **PR.** `npm run task:pr`을 백그라운드로 돌리고 끝날 때까지 기다린다. 이 명령이 로컬에서만 되는 검사(sync로 최신 main 합치기, 세션별 기록, 확정 안 한 리소스, `updated` 알림) → 브랜치 push → PR 열기 → CI 결과·병합 기다리기 → 병합되면 원래 폴더 main 최신화와 워크트리 정리를 한다. 테스트·빌드는 CI가 `npm test` 전체로 돌린다 (로컬에서도 돌리려면 `-- --test`). 사용자가 병합 전에 보고 싶어 하면 `-- --draft`(초안: 검사만 하고 병합하지 않음). 다른 명령을 `&&`·`;`로 잇지 않는다.
   - `landed`(종료 코드 0): 4로 간다. 배포는 기다리지 않는다. 원래 폴더 main을 맞추지 못했다는 알림이나 `npm ci` 알림이 있으면 사용자에게 전한다 (대신 하지 않는다).
   - `opened`: 초안이다. PR 주소를 알리고, 사용자가 "검토 준비"로 바꾸면 병합된다고 적는다.
   - `check-failed`: `gh run view --log-failed`로 원인을 본다. main과 부딪혔으면 `npm run task:sync`로 두 쪽의 의도를 모두 살려 풀고, 그 밖이면 고쳐서 커밋한 뒤 다시 `npm run task:pr` (같은 PR에 push된다). 확정 안 한 리소스 때문이면 확정할지 사용자에게 묻는다.
   - `blocked`·`closed`: 손대지 말고 사용자에게 알린다. 미리 보기 서버 때문에 정리가 미뤄지면 `preview_stop` 뒤 다시 친다.
   - `waiting`(종료 코드 75): 다시 `npm run task:pr`로 기다린다.
4. **보고.** 사용자에게 다음을 적는다.
   - PR 주소와 반영한 main 커밋
   - 바꾼 파일 (요약)
   - CI 결과 (로컬에서 돌린 테스트가 있으면 그 범위)
   - 브라우저로 확인한 것 (화면 크기, 시점)
   - 확인하지 못한 것 (실제 GPU·포인터 잠금 등)
