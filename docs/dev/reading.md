# 읽기 도구와 스킬

세션이 문서와 큰 코드를 필요한 만큼만 읽게 하는 명령(`doc`·`map`·`version:next`)과 프로젝트 스킬 목록.

- **기준:** main `a6d1c01` (2026-12-21)
- **규칙:** [CLAUDE.md](../../CLAUDE.md) "작업 전 문서 확인", [README.md](../README.md)의 "문서 관리"

## 왜

2026-12-21 지난 작업 5개를 잰 결과(사용자 요청: 새 작업 때 문서 읽기 토큰 줄이기). 세션은 아무것도 읽기 전에 이미 약 25만 토큰을 싣고 시작하고, 요청마다 그 맥락 전체를 다시 읽는다. 입력 중 시작 맥락 × 요청 수가 53~81%, 코드 읽기 4~7%, 문서 읽기 1~4%였다. 그래서 문서를 줄이는 것보다 **요청 수**(찾아 헤매기, 같은 파일 다시 자르기)를 줄이는 것이 크다. 가장 많이 읽힌 것은 `tools/editor.md`(작업 4개에서 13번)와 `src/editor/panel.ts`(89KB, 작업마다 7~14번 잘라 읽음)였다.

## 명령

```bash
npm run doc -- <문서>             # 절 목차: 줄 번호, 제목, 크기 (나눈 문서까지)
npm run doc -- <문서> "<절>"      # 그 절만. 제목이 없으면 굵은 글씨 문단(**이름**)을 찾는다
npm run map -- <파일…>            # 코드 지도: 최상위 선언과 클래스 메서드의 줄 번호 (.md면 목차)
npm run version:next              # 지금 병합하면 받을 배포 버전명 (먼저 git fetch origin main)
```

- `<문서>`는 저장소 기준(`docs/tools/editor.md`)이나 docs 기준(`tools/editor.md`) 경로다. 허브 문서에 나눈 문서(`<기능>/<주제>.md`)가 있으면 목차와 절 찾기가 함께 본다.
- 절 이름은 `문서.md "절 이름"` 참조와 같은 이름을 쓴다. 정확히 같은 제목을 먼저, 없으면 이름이 든 제목을 찾는다.
- 지도로 자리를 찾은 뒤 그 줄만 읽는다 (`sed -n 120,180p <파일>`). 파일: `tools/docs/doc.mjs`, `tools/docs/map.mjs`, `tools/version/next.mjs`.

## 스킬

`.claude/skills/<이름>/SKILL.md`. 설명 한두 줄만 늘 실리고 본문은 쓸 때만 읽힌다. 본문은 고칠 파일, 순서, 읽을 절만 적고 규칙 문장은 옮겨 적지 않는다 (규칙은 [rules.md](../rules.md)에만).

| 스킬 | 쓸 때 |
|---|---|
| [pr](../../.claude/skills/pr/SKILL.md) | 클라우드 세션 마무리: 검사, push, PR(버전명 포함), 보고 |
| [land](../../.claude/skills/land/SKILL.md) | 로컬 세션 마무리 (`task:pr`) |
| [new-content](../../.claude/skills/new-content/SKILL.md) | 새 콘텐츠·씬 만들기와 등록 |
| [perf](../../.claude/skills/perf/SKILL.md) | 성능 재기·병목 찾기·최적화 |
| [tuning-page](../../.claude/skills/tuning-page/SKILL.md) | 보이는 값을 튜닝 페이지·룩 목록에 올리기 |

## 검사

`tools/test/docsIndex.test.mjs`(테스트 프로젝트 `repo`)가 CLAUDE.md 크기(모든 요청에 실린다), 스킬 크기, 스킬이 이 문서에 걸렸는지, 스킬의 `문서.md "절"` 참조가 있는지 본다. 도구 테스트는 `tools/docs/*.test.mjs`.
