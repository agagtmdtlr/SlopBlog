# 편집기 시작 화면 (씬 목록)

편집기를 이름 없이 열면 처음 나오는 씬 목록(`editor.html`)을 다룬다. [editor.md](../editor.md)의 나눈 문서다.

- **기준:** main `92bc3bb` (2026-12-22)
- **규칙:** [rules.md](../../rules.md)의 "구조"

2026-12-22 사용자 결정: 메인 페이지 편집기 대신 씬 목록에서 시작하고, 맨 앞에 이어서 편집을 둔다. 2026-12-12의 "질문 없이 바로"(메인 페이지로 바로 열기)를 바꾼다. 메인 페이지는 무거워 다른 씬을 고칠 때도 먼저 다 띄워야 했다.

## 여는 길

| 여는 방법 | 처음 화면 |
|---|---|
| 바로가기 `GameBlog 편집`, `npm run launch`, `npm run edit` | 씬 목록 |
| 이름을 줌 (`npm run edit -- meadow`), 바로가기 `GameBlog 지형 편집` | 그 씬의 편집기 |
| 이름 없이 `--mode objects` | 메인 페이지 편집기의 그 탭 |
| PR 편집기 보기 | 바뀐 콘텐츠가 하나면 그 씬, 아니면 씬 목록 |
| 편집기 패널 맨 위 **☰** | 씬 목록 (저장 안 한 값이 있으면 먼저 묻는다) |

`editor.html`이 없는 폴더(이 화면이 생기기 전에 갈라진 브랜치)는 메인 페이지 편집기로 연다 (`edit.mjs`의 `startPage`).

## 화면

- **이어서 편집:** 최근에 편집기를 연 씬 넷. 처음 포커스가 첫 칸에 있어 Enter 한 번으로 연다. 기록은 브라우저 저장소에 남아 전용 창과 평소 브라우저가 서로 다르다. 지워진 씬은 나오지 않는다.
- **칸:** 메인 페이지, 목록의 콘텐츠, 목록에 없는 콘텐츠 차례(씬 메뉴와 같은 `sceneChoices`). 그림은 `contents.json`의 미리 보기이고, 없거나 못 받으면 제목 첫 글자다. 날짜는 `updated`.
- **반영 대기:** 저장했지만 main에 반영하지 않은 값 파일이 있는 씬. `/__tuning/pending`의 파일 경로로 씬을 찾는다. 원래 폴더(main) 서버에서만 보인다.
- **키:** 화살표로 칸을 옮기고 Enter로 연다. `/`는 찾기 칸, 찾기 칸의 Enter는 첫 결과를 연다.
- **＋ 새 씬:** 패널과 같은 `NewSceneForm` ([content/scenes.md](../../content/scenes.md)).

## 구조

| 자리 | 하는 일 |
|---|---|
| `editor.html`, `src/editorMain.ts` | 개발 서버 전용 입구. 목록·제목·미리 보기를 모아 편집기에 넘긴다. 콘텐츠 코드와 그림 코드(gpu 층)는 받지 않는다 |
| `src/editor/sceneList.ts`, `sceneList.css` | 화면, 찾기, 화살표 키, 반영 대기 |
| `src/editor/recent.ts` | 최근 씬 기록. 편집기를 열 때(`index.ts`) 적는다 |
| `src/content/sceneTitles.ts` | 편집기에서 만든 씬의 제목 (`scene.json`의 `title`) |

- 빌드 입구는 `index.html` 하나라 이 화면은 배포되지 않는다 (D2). `vite.config.ts`의 빌드 입력에 `editor.html`을 더하지 않는다.
- 코드로 만든 콘텐츠 중 목록에 없는 것(`materials`)은 제목을 알 길이 없어 id로 보인다.

테스트: `src/editor/sceneList.test.ts`, `src/editor/state.test.ts`, `tools/dev/edit.test.mjs`.
