---
name: tuning-page
description: 콘텐츠의 보이는 값(색·세기·크기·셰이더 상수)을 튜닝 페이지로 밝혀 편집기에서 바꾸게 하고, 필요하면 배포 룩 목록에 올린다. 편집기에 값이나 셰이더 페이지를 더할 때 쓴다.
---

# tuning-page

보이는 값은 상수로 두지 않고 튜닝에 둔다 (`docs/rules.md "공용 셰이더"`, `docs/rules.md "구조"`). 절은 `npm run doc -- <문서> "<절>"`로 그 절만 읽는다 ([docs/dev/reading.md](../../../docs/dev/reading.md)).

## 먼저 읽을 절 (이것만)

- `docs/tools/editor/tuning.md "튜닝"`: 값 종류, 페이지, 값 객체 (필요한 값 종류만 찾아 읽는다)
- `docs/tools/editor/tuning.md "콘텐츠가 값을 읽는 방식"`: uniform·게터·`onChange`·`reload`
- `docs/tools/editor/tuning.md "새 값·새 콘텐츠를 튜닝으로 옮기는 절차"`
- 배포 룩 패널에도 올릴 때 `docs/tools/lookPanel.md "목록 쓰는 법"`

## 고칠 곳

| 파일 | 할 일 |
|---|---|
| `src/content/<id>/tuning.ts` | 페이지에 값 더하기 (`label`·`help`, 기본값은 옛 상수 그대로, 색은 `space`) |
| 값을 읽는 층·셰이더 | 상수 → `Tuning.uniform(페이지, 키)` 또는 게터. 구운 값은 `apply: 'reload'` |
| `src/content/<id>/tuning.json` | 사용자가 편집기로 고치는 값 파일이다. 새 칸을 더할 때만 고친다 (`docs/rules.md "병렬 작업"`) |
| 콘텐츠 테스트 | `expect(TUNING.problems).toEqual([])` |
| `docs/tools/editor/tuning.md` | "콘텐츠별 페이지" 표, 콘텐츠 문서의 수치는 "기본값, 튜닝 `<페이지>`" |

편집기 화면(`src/editor/panel.ts`, 89KB)은 보통 고치지 않는다. 고쳐야 하면 `npm run map -- src/editor/panel.ts`로 자리를 찾고 그 줄만 읽는다.

## 검사

`npm run test:only <id>` → `npm run build`. 기본값이 옛 상수와 같으면 화면이 그대로라 `updated`와 미리 보기를 고치지 않는다.
