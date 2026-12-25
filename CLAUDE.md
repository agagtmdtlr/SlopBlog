# GameBlog

WebGPU로 그래픽스 작업을 플레이하는 공간으로 보여 주는 개인 사이트다. 지도는 [docs/overview.md](docs/overview.md), 규칙은 [docs/rules.md](docs/rules.md)에 있다.

## 작업 전 문서 확인

`npm run doc -- --find <기능>`(또는 [docs/README.md](docs/README.md) 색인)으로 문서를 찾아 그 문서와 [docs/rules.md](docs/rules.md)의 해당 절만 읽는다. 맞는 스킬이 있으면 그 스킬이 읽을 절을 알려 준다. 색인에 없는 기능이면 코드를 분석해 docs/README.md "문서 관리"대로 문서로 남긴다. 코드와 문서가 다르면 코드가 기준이며, 같은 변경에서 문서를 고친다.

요청마다 맥락 전체를 다시 읽으니 읽는 양보다 요청 수를 줄인다 ([docs/dev/reading.md](docs/dev/reading.md)).

- 큰 문서는 목차(`npm run doc -- <문서>`) 뒤 절만(`npm run doc -- <문서> "<절>"`), 큰 코드는 지도(`npm run map -- <파일>`) 뒤 그 줄만 읽는다.
- 한 번 읽은 것은 다시 읽지 않고 필요한 사실을 메모해 둔다.
- 서로 기대지 않는 읽기·검색은 한 번에 묶어 부르고, 넓은 탐색은 하위 에이전트(Explore)에 맡긴다.

## 작업 흐름

세션이 어디서 도는지에 따라 길이 둘이다. 어느 쪽이든 세션은 main에 직접 push하지 않는다 (훅이 막는다).

**로컬 세션** (사용자 PC): 작업 도구(`npm run task:*`)로 워크트리에서 일하고 PR로 반영한다 ([docs/dev/workflow.md](docs/dev/workflow.md)).

1. 워크트리는 클로드 코드 기본(앱 세션, `claude -w`)으로 `.claude/worktrees/`에 만들고 거기서 일한다 ("기본 워크트리" 절). 옛 `npm run task:start -- <feature|fix|docs>/<주제>`도 된다.
2. 화면을 볼 때는 워크트리에서 `npm run task:preview` 뒤 `preview_start {name: "preview"}`. "N번째"로 끝나면 조금 뒤 다시. 끝나면 `preview_stop`.
3. 다 했으면 스킬 [`/land`](.claude/skills/land/SKILL.md)로 마무리한다 (`npm run task:pr`을 백그라운드로 돌린다: 로컬 검사 → push → PR → CI가 main과 합쳐 검사·병합 → 정리). `check-failed`면 워크트리에서 고쳐 다시 친다. `task:start`·`task:status`가 최근 배포 실패를 알리면 사용자에게 알린다.

사용자는 편집기(그래픽스·추상화)로 원래 폴더에서 값 파일(`tuning.json`·`layout.json`)을 저장하고 편집기의 "main에 반영"으로 바로 넣는다 (M22). 원래 폴더에 보이는 그 변경(`task:status`의 "편집기 반영 대기")은 사용자 것이니 건드리지 않는다.

**클라우드 세션** (`CLAUDE_CODE_REMOTE=true`): `task:*`는 멈춘다. `claude/` 브랜치에서 고치고 스킬 [`/pr`](.claude/skills/pr/SKILL.md)로 마무리한다 ([docs/dev/cloud.md](docs/dev/cloud.md)). 보이는 모습을 바꿨으면 PR 전에 `npm run shot`으로 찍어 본다. 초안이 아닌 PR은 CI(`pr.yml`)가 통과하면 저절로 병합·배포되므로, 사용자가 먼저 보고 싶어 하면 초안으로 연다.

두 길 모두:

- 커밋에는 이 작업에서 바꾼 파일만 경로로 고른다 (`git add -A`·`.`는 막힌다). 모르는 변경이 보이면 커밋하지 말고 사용자에게 알린다.
- 바꾼 곳의 테스트(`npm run test:only <이름>`, 여러 곳이면 `npm test`)와 `npm run build`를 통과시킨다.
- README에는 씬·콘텐츠 묘사를 넣지 않는다 ([docs/rules.md](docs/rules.md) "문서").
- 도구가 "사용자에게 알린다"며 멈추면 손대지 말고 사용자에게 알린다.
- 여러 세션이 함께 일할 때: 워크트리는 `task:*` 도구로만 만들고 지우고, 핫스팟(문서 색인·`contents.json`·handheld·값 파일)은 정한 쓰는 법을 따르고, 병합은 끝나는 대로 도구에 맡긴다 ([docs/rules.md](docs/rules.md) "병렬 작업").

## 콘텐츠·리소스

- 콘텐츠의 보이는 모습이나 놀이가 바뀌면 `src/content/home/contents.json`의 `updated`를 작업한 때로 고치고, 보이는 모습이 바뀌었으면 메인 페이지 미리 보기 그림도 다시 찍어 확정한다 ([docs/content/home.md](docs/content/home.md) "미리 보기 최신화"). 클라우드 세션은 이 그림을 확정할 수 없으니 PR과 보고에 "로컬에서 미리 보기 확인·그림 최신화 필요"라고 적는다.
- 리소스(그림·모델·영상)는 git에 넣지 않는다. 로컬 시험 자리에서 고치고 작업 브랜치에서 확정한다 ([docs/rules.md](docs/rules.md) "리소스"). 확정 안 한 파일이 남아 check가 멈추면 사용자에게 확정할지 묻는다. R2 키는 사용자 PC에만 있어 확정은 로컬 세션에서만 된다.
- 성능을 볼 때는 공용 프로파일러를 쓴다: 모든 화면에 기본으로 뜨는 디버그 패널에 CPU·GPU 시간과 메모리가 보이고(`?profile=0`이면 끔), 코드에서는 `latestProfile`로 읽는다 ([docs/lib/profiler.md](docs/lib/profiler.md)).
