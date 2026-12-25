---
name: new-content
description: 새 콘텐츠(씬·놀이)를 src/content/<id>/에 만들어 등록하고 튜닝·룩 목록·문서·메인 페이지 목록까지 붙인다. 새 씬이나 새 콘텐츠를 만들 때 쓴다. 편집기에서 코드 없이 만드는 씬은 content/scenes 문서를 따른다.
---

# new-content

새 콘텐츠를 만드는 길과 고칠 파일을 한곳에 모은다. 규칙 문장은 옮겨 적지 않고 절을 가리킨다. 절은 `npm run doc -- <문서> "<절>"`로 그 절만 읽는다 ([docs/dev/reading.md](../../../docs/dev/reading.md)).

## 먼저 읽을 절 (이것만)

- `docs/engine/architecture.md "새 콘텐츠 추가 절차"`: 등록 순서 8단계
- `docs/rules.md "구조"`: 가져오기 규칙 (`src/layers.test.ts`가 검사)
- `docs/tools/editor/tuning.md "새 값·새 콘텐츠를 튜닝으로 옮기는 절차"`: 튜닝 페이지
- `docs/tools/lookPanel.md "목록 쓰는 법"`: 룩 목록 `look`
- 메인 페이지에 놓을 때만 `docs/content/home.md "콘텐츠를 넣는 절차"`와 `docs/content/home.md "미리 보기 최신화"`

비슷한 콘텐츠 하나를 본보기로 고른다 (`npm run map -- src/content/<본보기>/index.ts`로 자리만 본다). 공용 모듈이 있으면 먼저 쓴다 (`docs/rules.md "공용 셰이더"`).

## 만들 파일

| 파일 | 내용 |
|---|---|
| `src/content/<id>/index.ts` | `ContentDefinition` (`id` = 주소 값 = 등록부 키) |
| `src/content/<id>/graphics/gpu/` | scene 데이터로 장면 짓기와 제 WGSL 재질 타입 (`docs/engine/rendering.md "새 재질 만들 때"`) |
| `src/content/<id>/world.ts`·`objects/` | 놀이 상태 (GPU·DOM 없이, 테스트 대상) |
| `src/content/<id>/tuning.ts`·`tuning.json` | 보이는 값 페이지와 `look` 목록. `tuning.json`은 `{}`로 시작 |
| `src/content/<id>/*.test.ts` | 상태 테스트와 `expect(TUNING.problems).toEqual([])` |
| `src/content/index.ts` | `CONTENT_LOADERS`에 한 줄 |
| `docs/content/<id>.md` | 제목 아래 색인 줄 `<!-- 색인: 이름 | 키워드 -->`, 그 아래 짧게: 놀이, 고칠 곳, 함정 (`docs/README.md "문서 관리"`). README 표는 고치지 않는다 |
| `docs/overview.md` | "폴더 지도"의 `src/content/` 칸과 "테스트" 표의 프로젝트 이름 |

메인 페이지에 놓을 때만 `src/content/home/contents.json`에 자기 항목을 더한다 (`added`·`updated`).

## 검사와 마무리

1. `npm run test:only <id>` → `npm run build`. 문서를 더했으니 `repo` 프로젝트(문서 색인·링크)도 함께 돈다.
2. 화면을 본다. 클라우드 세션은 사진 도구 `npm run shot -- <id>`로 찍어 보고 ([docs/dev/shot.md](../../../docs/dev/shot.md)), PR과 보고에 "움직임·속도는 브라우저 확인 필요", 메인 페이지에 놓았으면 "미리 보기 그림 최신화 필요"를 적는다.
3. 마무리는 [/pr](../pr/SKILL.md)(클라우드) 또는 [/land](../land/SKILL.md)(로컬).
