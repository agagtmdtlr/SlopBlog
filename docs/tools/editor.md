# 편집기와 튜닝

<!-- 색인: 편집기와 튜닝 | `src/editor/`, `lib/tuning/`, `lib/editable/`, `tuning.json`, `&edit`, 오브젝트 모드, 지형 도구, 렌더 모드, main에 반영, 결정 C·D -->

개발 서버에서 콘텐츠의 보이는 값(셰이더 uniform과 그 값을 만드는 색·세기·크기)과 정적인 오브젝트의 자리·재질을 실시간으로 바꾸고 파일에 저장하는 편집기(`src/editor/`), 값을 모은 튜닝(`src/lib/tuning/`), 저장 경로(`tools/tuning/`)를 다룬다.

- **기준:** main `88aea2a` (2026-12-12, 픽셀 고르기)
- **규칙:** [rules.md](../rules.md)의 "구조"(가져오기 규칙), "공용 셰이더"(조절 값은 튜닝으로)

| 나눈 문서 | 담은 절 |
|---|---|
| 이 문서 | "실행하기", "편집기 쓰는 법", "씬 바꾸기", "소리", 구조·파일, 함정 |
| [editor/sceneList.md](editor/sceneList.md) | 시작 화면(씬 목록): 여는 길, 이어서 편집, 반영 대기 표시 |
| [editor/renderModes.md](editor/renderModes.md) | "렌더 모드"(실제·광원·와이어·노멀) |
| [editor/decisions.md](editor/decisions.md) | "결정" D1~D18·C1~C9 |
| [editor/panel.md](editor/panel.md) | "패널 배치"(위 한 줄, 바닥 한 줄, ⋯ 서랍, 패널 접기), "보기 막대", "편의 기능" |
| [editor/tuning.md](editor/tuning.md) | "튜닝"(값 종류, 페이지, 값 객체), 콘텐츠가 값을 읽는 방식, 콘텐츠별 페이지, 저장 경로, 옮기는 절차 |
| [editor/publish.md](editor/publish.md) | "반영", 최신 받기, 값 단위 병합, 같은 값 고르기 |
| [editor/objects.md](editor/objects.md) | 오브젝트 모드, "하이라키 창", "카메라 바꾸기", 기준 자리·재질 바꾸기, 편집 대상 등록부(`lib/editable`), 붙이는 절차, 나눈 화면 |
| [editor/sculpt.md](editor/sculpt.md) | 지형 도구: 붓으로 땅 높낮이 고치기, `EditSculpt` 창구, 지형 파일 저장 |

단색으로 보며 자리·구도를 고치는 모드는 [abstractView.md](abstractView.md), 배치 파일은 [sceneObjects.md](../lib/sceneObjects.md).

## 한눈에

- 콘텐츠 폴더의 `tuning.ts`(스키마)와 `tuning.json`(값, 커밋한다)을 `defineTuning`이 살아 있는 값 객체로 만든다. 콘텐츠는 그 값을 uniform·게터·`onChange`로 읽고, 편집기는 등록부에서 찾아 값을 쓰고 `POST /__tuning/save`로 파일에 저장한다.
- 편집기는 개발 서버에만 붙는다 (D2). `main.ts`의 `installEditor`가 `import.meta.env.DEV`일 때만 `import('./editor')`를 부르므로 배포 번들에 편집기 코드(입구·CSS·패널·lil-gui)가 들지 않고, 저장 경로도 `apply: 'serve'`다. 배포 사이트의 튜닝은 JSON 값 그대로다.
- 편집기는 콘텐츠를 모르고 등록부 둘만 본다: 튜닝(`findTuning`)과 편집 장면(`lib/editable`의 `findEditScene`). 콘텐츠 id는 주소의 `?content=`, 메인 페이지는 `home`이다.
- 튜닝하는 것은 보이는 모습을 정하는 값이다 (D1). 게임 규칙 수치와 시뮬레이션·규칙이 정하는 배치는 넣지 않고, 정적인 오브젝트의 기준 자리·회전·크기와 재질은 넣는다 (C2).

## 실행하기

값만 고칠 때는 원래 폴더(main) 서버(25173)에서 열어 저장하고 **main에 반영**한다 ([workflow.md](../dev/workflow.md) M22, 아래 "반영"). 코드도 같이 고칠 때만 작업 워크트리의 서버로 연다. 포트와 고르기 메뉴는 [environments.md](../dev/environments.md).

```powershell
npm run edit                                 # 씬 목록에서 고른다. 원래 폴더면 원래 폴더 서버로
npm run edit -- meadow --topic meadow-grass  # 원래 폴더: feature/meadow-grass 워크트리를 만들거나 찾아 그 서버로 (코드도 고칠 때)
npm run edit -- meadow                       # 작업 워크트리 안: 미리 보기 자리(25180)를 받아 그 서버로
```

- `tools/dev/edit.mjs`. 콘텐츠 이름은 `contents.json`의 `open.content`, `home`, 목록에 아직 없는 등록 콘텐츠(`planet` 등). `--mode objects|sculpt|play`로 처음 도구를 고른다 (작은 행성 지형은 `npm run sculpt`). 이름을 안 주면 씬 목록이다 ([editor/sceneList.md](editor/sceneList.md)).
- 서버가 이미 떠 있으면 주소만 연다. 주소창 없는 전용 창으로 열고 `--tab`이면 평소 브라우저로 연다 ([environments.md](../dev/environments.md) "전용 창"). `--no-open`은 주소만 찍는다. 원래 폴더면 main을 origin/main으로 빨리 감고, 작업 워크트리면 최신 main을 받는다. 미리 보기 자리를 다른 브랜치가 쓰면 알리고 멈춘다. 이 명령이 띄운 서버는 Ctrl+C로 끄고 자리도 돌려준다.
- 손으로 열 때는 작업 워크트리에서 `npm run task:preview` 뒤 앱은 `preview_start {name: "preview"}`, 그 주소에 아래를 붙인다.

| 콘텐츠 | 주소 |
|---|---|
| 바람 부는 초원 / 구체 들판 / 홀로그램 들판 / Sponza | `/?content=meadow&edit`, `spheres`, `holo`, `sponza` |
| 메인 페이지 (게임기 보기) | `/?edit` |

- 콘텐츠 위쪽 가운데의 설정 버튼(⚙), `&edit`, `` ` `` 키(숫자 1 왼쪽)로 열고 닫는다 (D3). 메인 페이지의 ⚙는 게임기 보기가 떠 있을 때만, 튜닝이 없는 콘텐츠에서는 숨는다. 편집 중에는 보기 막대 끝에 붙는다. ⚙는 그림만 있다 (글자를 줄이는 컨셉의 예외).
- 주소 상태 `&shader=<페이지 id>`, `&mode=sculpt`·`play`(씬 화면의 도구, 없으면 고르기), `&object=<id>`, `&view=abstract`는 저절로 붙어 다시 불러와도 그 자리로 열린다.
- 편집기 입구는 콘텐츠를 연 뒤, 패널(`panel.ts`와 lil-gui)은 처음 열 때 내려받는다.

## 편집기 쓰는 법

1. 가운데는 콘텐츠가 그대로 도는 씬 화면이고, 왼쪽 **하이라키**, 오른쪽 위 **오브젝트** 창([editor/objects.md](editor/objects.md)), 오른쪽 아래 **셰이더** 창이 늘 함께 보인다. 씬 화면 위쪽의 보기 막대에서 마우스가 할 일을 **고르기**·**지형**(땅이 있는 콘텐츠만, [editor/sculpt.md](editor/sculpt.md))·**조작**(콘텐츠를 직접 만진다)으로, 화면을 **그래픽스**(실제 화면)와 **추상화**(단색·외곽선, [abstractView.md](abstractView.md))로 바꾼다. 줄 배치·⋯ 서랍·패널 접기는 [editor/panel.md](editor/panel.md).
2. 셰이더 창: 묶음별 페이지 목록에서 고르거나 ◀ ▶(패널에 포커스가 있으면 `[` `]`, `PageUp`·`PageDown`)로 넘긴다. 검색 칸(`/`)과 ★ 룩 값만 보기로 값을 찾는다 ([editor/panel.md](editor/panel.md)). 쓰이지 않는 페이지는 `(꺼짐)`. 경계를 끌어 패널 폭을 바꾼다 (이 브라우저에 기억).
3. `live` 값은 끄는 동안, `rebuild`·`reload`는 손을 뗄 때 들어간다. 저장된 값과 다르면 `•`. 값마다 ↺(저장된 값)·⌂(기본값), ⋯ 서랍에 **되돌리기**(모든 페이지)·**기본값**(이 페이지).
4. **저장은 저장 단추(Ctrl+S)로만 한다** (D16). 셰이더·재질(`tuning.json`), 자리·카메라(`layout.json`·씬 파일), 지형(`terrain.json`)을 한 번에 쓴다. 단추는 저장 안 한 값이 있어야 켜지고 그 수를 보인다. 저장 안 한 값을 둔 채 씬을 바꾸면 묻고, 창을 닫으면 브라우저가 한 번 묻는다. **main에 반영**은 남은 값을 먼저 저장한다. 다시 불러오지 않는다 (편집기가 쓴 지 2초 안의 변경은 HMR을 건너뛴다). `reload` 값을 바꿨으면 **다시 불러오기**가 나온다. 저장 폴더는 ⋯ 서랍에 보인다.
5. 보이는 모습이 바뀌었으면 미리 보기를 다시 찍는다 ([home.md](../content/home.md) "미리 보기 최신화"). `contents.json`의 `updated`는 원래 폴더에서 반영하면 저절로 고쳐지고, 작업 워크트리에서는 커밋할 때 고친다 (D6).

## 씬 바꾸기

패널 맨 위 **씬** 메뉴에서 고르면 그 씬의 편집기가 바로 열린다 (2026-12-17 사용자 요청). 메인 페이지, 메인 페이지 목록의 콘텐츠(같은 제목), 아직 목록에 없는 등록 콘텐츠(`materials` 등, id로) 차례다 (`state.ts`의 `sceneChoices`). 편집기는 콘텐츠를 가져오지 않으므로 등록부(`CONTENT_IDS`)와 `contents.json`은 `main.ts`가 넘긴다. 새 콘텐츠는 등록하면 저절로 나온다.

- **☰:** 씬 목록으로 돌아간다 ([editor/sceneList.md](editor/sceneList.md)). 저장 안 한 값은 씬을 바꿀 때처럼 묻는다.
- **＋ 새 씬:** 씬 메뉴 옆 단추로 이름과 제목을 넣으면 빈 씬(씬 파일 하나)을 만들고 그 씬으로 옮긴다 ([content/scenes.md](../content/scenes.md)).
- 실행 틀은 한 페이지에 콘텐츠 하나라 페이지를 새로 연다 (`?content=<id>&edit`). 패널 폭과 그리는 방식은 이어지고, 실행 취소 기록은 비워진다. 메인 페이지가 띄운 틀 안이면 바깥 페이지를 옮긴다.
- 자리·카메라는 저장하고 간다. 저장 안 한 셰이더 값이 있으면 **저장하고 이동 | 버리고 이동 | 취소**를 묻는다. 반영 안 한 값 파일은 폴더에 남으므로 씬을 바꿀 때는 묻지 않는다.

## 소리

셰이더 창의 **소리** 탭은 콘텐츠의 소리 페이지(`kind: 'sound'`)를 넘긴다 (D12). 지금은 메인 페이지 아홉 장이고([sound.md](../content/home/sound.md)), 소리 페이지가 없는 콘텐츠에서는 탭이 꺼진다. 저장·되돌리기·A/B·프리셋·반영은 셰이더 값과 같다. 주소는 `&shader=<페이지>`이고 소리 페이지면 소리 탭으로 열린다.

- **듣기 줄:** 콘텐츠가 올린 미리 듣기(`lib/tuning/soundPreview.ts`의 `registerSoundPreviews`)가 단추로 보인다. 한 번 나는 소리(`play`)는 누를 때, 이어지는 소리(`hold`)는 켜 둔 동안 들리고 값을 끄는 대로 바뀐다. 페이지나 탭을 바꾸거나 편집기를 닫으면 꺼진다.
- **고칠 때 듣기:** 한 번 나는 소리는 값을 고치고 손을 멈추면(0.18초) 저절로 들려준다. 칸을 풀면 조용하다.

## 반영

원래 폴더(main) 서버에서 열면 바닥 줄에 **main에 반영**이 생긴다 (M22). **main에 반영**을 누르면 고친 값 파일만 main에 push한다. 다른 곳에서 바뀐 값은 값 단위로 저절로 합치고, 같은 값이 다르게 바뀌었을 때만 내 값과 main 값 중 고르게 한다 (D11). main이 앞서면 **최신 받기**가 보인다. 자세히는 [editor/publish.md](editor/publish.md).

## 편의 기능

원문 파일 열기, 함께 쓰는 값, 그리는 것 보기(◉), A/B 비교, 프리셋, 화면 찍기, 미리 보기 자리에, 룩 값 붙여넣기, 리소스는 [editor/panel.md](editor/panel.md) "편의 기능".

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/editor/index.ts` | 열고 닫기, ⚙, 패널 늦게 내려받기, 주소 상태, 폭, 입력 막기, 단축키, `setEditorOpen`. 그래픽스·추상화 전환(`applyView`)과 선택지 `abstract`(`AbstractScreen`) |
| `src/editor/panel.ts` | 패널(`EditorPanel`): 모드 탭, 머리줄, 값 칸(lil-gui, D4), 목록 값, 저장 줄, 편의 기능, 실행 취소, 저장 |
| `src/editor/objectsView.ts`, `freeCamera.ts` | 오브젝트 모드, 자유 카메라 조작 |
| `src/editor/hierarchyView.ts` | 하이라키 창 (`HierarchyView`): 무리별 오브젝트 목록, 더하기·복제·지우기 줄, 접기. 고른 것은 `ObjectsView`가 쥔다 |
| `src/editor/viewBar.ts` | 보기 막대 (`ViewBar`): 그래픽스·추상화 전환, 렌더 모드, 원점 그리드 단추 |
| `src/editor/sculptView.ts` | 지형 도구: 붓, 붓 원, 획 되돌리기, 지형 파일 저장 ([editor/sculpt.md](editor/sculpt.md)) |
| `src/editor/sceneList.ts`, `recent.ts` | 시작 화면(씬 목록), 최근 씬 기록 ([editor/sceneList.md](editor/sceneList.md)) |
| `src/editor/newScene.ts` | 씬 메뉴 아래 새 씬 줄 (`NewSceneForm`, [content/scenes.md](../content/scenes.md)) |
| `src/editor/undo.ts`, `state.ts`, `tools.ts` | 순수 도우미: 실행 취소 기록 / 주소 상태·넘기기·폭·색공간·목록 / 원문 경로·값 묶음·프리셋·찍기 자르기·이름 |
| `src/editor/editor.css` | 나눈 화면, 패널, 하이라키 창, 보기 막대, ⚙ |
| `src/lib/tuning/` | `schema.ts`(값 종류·검사), `tuning.ts`(`Tuning`), `index.ts`(`defineTuning`·등록부), `apply.ts`(`applyValues`), `look.ts`(룩 목록), `soundPreview.ts`(소리 미리 듣기 등록부) |
| `src/lib/editable/` | 편집 장면 등록부, 고르기·자리·카메라 계산, 렌더 모드(`RENDER_MODES`·`renderModePages`). `gpu/scenePicker.ts`는 콘텐츠가 쓰는 광선 고르기, `gpu/renderModes.ts`는 렌더 모드 그리기, `gpu/originGrid.ts`는 원점 그리드 (three 길 `graphics/`는 WebGPU 포팅 단계 8d에 지웠다) |
| `tools/tuning/save.mjs`, `vitePlugin.mjs` | 저장 경로와 검사 (`tuning.json`·`layout.json`·`terrain.json`·씬 파일 `scene.json`), 새 씬 만들기 `/__scene/create`, 개발 서버에 붙이기·HMR 건너뛰기 (`vite.config.ts`) |
| `tools/tuning/publish.mjs`, `mergeValues.mjs` | 반영·최신 받기, 값 단위 병합 |
| `tools/dev/edit.mjs` | `npm run edit` 실행기 |

테스트(`shared`): `src/lib/tuning/*.test.ts`, `src/lib/editable/*.test.ts`, `src/editor/*.test.ts`, `tools/tuning/save.test.mjs`, `tools/dev/edit.test.mjs`, 콘텐츠마다 `TUNING.problems`가 빈 배열, `src/layers.test.ts`(편집기는 `lib/`과 `lil-gui`만 가져오고, 편집기를 가져오는 곳은 `main.ts`와 `editorMain.ts`뿐).

## 함정·한계

| 증상 | 까닭과 할 일 |
|---|---|
| ⚙가 없고 `&edit`도 안 먹는다 | 배포 사이트나 `npm run preview`다. 개발 서버로 연다. `dist/`에 `te-launch`·`lil-gui`·`__tuning/save`가 없어야 맞다 |
| `` ` `` 키가 안 먹는다 | 글 입력칸에 포커스가 있다 |
| "페이지 없음" | 튜닝이 없는 콘텐츠이거나 주소 id가 틀렸다 |
| "같은 값이 main에서도 바뀌었습니다" | 다른 세션·PR이 같은 값을 다르게 바꿨다. 값마다 쓸 쪽을 고르고 계속한다 ([editor/publish.md](editor/publish.md) "main이 앞서 있을 때"). 내가 고친 값이 아니면 ⋯ 서랍의 저장 폴더를 본다 |
| 저장이 400 "받지 않는 경로" | 튜닝 파일이 콘텐츠 폴더나 그 한 단계 아래 폴더(`src/content/spheres/holo/` 같은 것)에 있지 않다. `defineTuning`의 경로와 파일 자리를 맞춘다 ([editor/tuning.md](editor/tuning.md) "저장 경로") |
| 값을 바꿔도 화면이 그대로다 | `reload` 값(초원 너울 세기)이면 저장 뒤 **다시 불러오기**. 아니면 그 셰이더가 지금 안 쓰인다 (`(꺼짐)`) |
| 값을 끌 때 화면이 손보다 늦게 따라온다 | 편집기는 입력 이벤트마다 `tuning.set`을 부르고 콘텐츠의 `onChange`가 그 자리에서 돈다. 셰이더 칸은 이벤트당 1ms 아래이고 셰이더를 다시 컴파일하지 않는다 (초원·메인 페이지, 2026-12-12). 늦으면 `onChange`나 `follow`의 무거운 계산을 의심하고, 콘솔에서 `findTuning(id).set(...)` 앞뒤로 `performance.now()`를 재거나 `?profile`로 프레임 시간을 본다. 무거운 일은 `rebuild`(손을 뗄 때)로 돌리거나 빠르게 고친다 ([abstractView.md](abstractView.md) "함정·한계"). 셰이더 창은 매 프레임 도는 일이 없고(바뀐 표시는 0.5초마다), 오브젝트 모드 그리기 고리는 프레임당 0.4ms 안팎이다. 후처리 순서를 바꾸면 체인 프로그램 하나를 다시 컴파일한다 (다음 프레임에 한 번 몇 ms) |
| 저장이나 저장 뒤 화면이 잠깐 멈춘다 | 저장 경로(`tools/tuning/save.mjs`)는 개발 서버 안에서 동기로 돈다. 브랜치는 반영 단추가 쓰는 `info`·`pending`·`publish`에서만 보고, `currentBranch`(`tools/assets/paths.mjs`)는 `HEAD` 파일을 바로 읽는다(`headBranch`). git을 띄우면 Windows에서 요청마다 0.1~0.2초 서버가 멈췄다 (저장 230ms → 8ms, 2026-12-12). 요청마다 git을 띄우는 경로를 더하지 않는다 |
| 셰이더 값을 바꿔도 안 보인다 | 추상화 모드다. **그래픽스**로 바꾼다 |
| 후처리·재질 색이 안 보이고 회색·선·무지개색이다 | 렌더 모드가 켜져 있다 (`&render=`). 씬 화면 위 보기 막대에서 **실제**를 고른다 |
| 패널이 좁은 띠뿐이다 | 접혀 있다. ⇤ 또는 `Shift+`` ` ``로 편다 |

- 편집기가 열린 동안 콘텐츠는 마우스를 숨기거나 잡지 않는다. 엔진 걷기·날기 조작(`runtime/controls/walkFlyControls.ts`)이 `onEditorOpenChanged`로 열면 포인터 잠금만 풀고, 열린 동안 잠그지 않으며(시점은 왼쪽 끌기), 닫을 때 플레이 중이면 다시 잠근다. 커서를 숨기는 새 콘텐츠도 `isEditorOpen`을 따른다.

## 남은 일

- 홀로그램 들판 테스트에 `HOLO_TUNING.problems` 검사가 없다.
