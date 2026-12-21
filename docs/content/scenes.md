# 편집기에서 만드는 씬 (`content/scenes/`)

편집기 씬 메뉴의 **＋ 새 씬**으로 만드는 씬이다. 씬 하나가 씬 파일 `src/content/scenes/<id>/scene.json` 하나이고, 코드 없이 씬 실행기가 그 파일을 읽어 그린다 (2026-12-21 사용자 결정: 씬은 데이터 파일 하나). 계획은 Claude Doc "편집기 새 씬·오브젝트 편집 계획서"에 있다.

- **기준:** main `8aff136` (2026-12-21, 1·2단계)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js", "공용 셰이더"
- **관련:** [tools/editor.md](../tools/editor.md) "씬 바꾸기", [editor/publish.md](../tools/editor/publish.md)(반영), [lib/sceneLights.md](../lib/sceneLights.md)

## 단계

| 단계 | 할 일 | 상태 |
|---|---|---|
| 1 | 씬 파일 꼴(`lib/sceneFile`), 씬 실행기, 편집기 **＋ 새 씬**, 저장·반영이 새 씬 파일을 받기 | 됨 |
| 2 | 오브젝트 추가·복제·삭제·되돌리기, 기본 도형 여섯(상자·구·원기둥·원뿔·판·도넛), 3축 돌리기·축마다 크기 | 됨 (아래 "오브젝트") |
| 3 | 속성 칸(이름·색·거칠기·금속성·모양 값), "지금 시점을 카메라로", 빛·배경 다듬기 | 남음 |
| 4 | 행성 소품(집·나무·바위·등대)을 공용 소품으로 옮겨 추가 목록에 넣기 | 남음 |
| 5 | 모델 파일 (R2, 올리기 전에 사용자에게 묻는다) | 남음 |

2026-12-21 사용자 결정(추천대로): 씬은 데이터 파일 하나, 돌리기는 3축, 크기는 축마다, 재질 값은 씬 파일 안(결정 L4의 예외는 이 씬들에만), 처음 오브젝트는 기본 도형, 행성·메인 페이지에 추가·삭제를 여는 일은 나중.

## 새 씬 만들기

1. 편집기를 연다 ([tools/editor.md](../tools/editor.md) "실행하기"). 씬 메뉴 옆 **＋ 새 씬**을 누른다.
2. **이름**(주소에 쓰는 영문 id: 소문자로 시작하는 2~32자, 소문자·숫자·하이픈)과 **제목**(시작 화면과 메뉴, 40자 안)을 넣고 **만들기**.
3. 개발 서버가 `src/content/scenes/<id>/scene.json`을 만들고(`POST /__scene/create`, `tools/tuning/save.mjs`의 `createScene`) 편집기가 그 씬으로 옮긴다 (`?content=<id>&edit`). 저장 안 한 셰이더 값이 있으면 옮기기 전에 묻는다.
4. 셰이더 탭의 **카메라**, **하늘과 빛**, **바닥** 페이지로 고친다. 고친 값은 0.5초 뒤 씬 파일에 저절로 저장된다 (배치 파일과 같은 자동 저장).
5. 원래 폴더(main) 서버면 **main에 반영**이 새 씬 파일도 올린다. 작업 워크트리면 커밋해 PR로 올린다.

- 이미 있는 콘텐츠 폴더(`src/content/<id>`), 씬 폴더, 등록된 콘텐츠 id(편집기가 넘긴다), `scenes`는 이름으로 받지 않는다.
- 메인 페이지 목록(`contents.json`)에는 넣지 않는다. 넣을 때는 사용자가 말할 때 [home.md](home.md)대로 넣는다. 그때까지 `?content=<id>`와 편집기 씬 메뉴("메인 페이지 목록에 없음")로 연다. `npm run edit -- <id>`도 연다.
- 씬 지우기·이름 바꾸기는 아직 없다. 폴더를 지우면 등록에서도 빠진다.

## 씬 파일

```jsonc
{
  "version": 1,                 // SCENE_FILE_VERSION. 꼴을 바꾸면 올리고 읽을 때 옮긴다
  "title": "작은 정원",
  "camera": { "fovY": 45, "position": [6, 4.5, 8], "target": [0, 0.5, 0] },
  "light": { "background": […], "sunDirection": […], "sunColor": […], "sunIntensity": 2.4, "sky": […], "ground": […], "ambient": 0.8 },
  "ground": { "visible": true, "size": 20, "color": […], "roughness": 0.9 },
  "objects": [
    { "id": "box-1", "label": "탁자", "kind": "box", "pose": [0, 0.5, 0, 0, 30, 0, 2, 1, 1], "color": [0.86, 0.62, 0.5], "roughness": 0.6, "metalness": 0 }
  ]
}
```

- 색은 sRGB 0~1이다. 실행기가 선형으로 바꿔 빛·재질에 넣는다 (배경만 sRGB 그대로).
- 묶음(`camera`·`light`·`ground`)마다 편집기 페이지가 하나다 (`scenePages`). 칸의 범위·기본값은 `lib/sceneFile`의 `SECTIONS` 한곳에 있고, 읽기 검사(`readSceneFile`)와 페이지가 함께 쓴다. 빠진 묶음·값은 기본값, 모르는 값·범위 밖은 어느 값인지 적어 멈춘다.
- 페이지 저장은 제 묶음만 바꾸고 다른 묶음, `objects`, 모르는 맨 위 값은 그대로 둔다.
- 파일 꼴은 배치 파일과 같다 (2칸 들여쓰기, 수 배열과 작은 객체는 한 줄, `formatScene` = `formatLayout`). 값 단위 병합(`.gitattributes`의 `editor-values`)도 같다.

## 오브젝트

오브젝트 탭에서 기본 도형을 더하고 옮기고 돌리고 크기를 바꾼다. 바꾼 것은 씬 파일에 저절로 저장된다.

- **더하기·복제·지우기:** 탭 위 줄의 종류 목록과 **＋ 추가**(화면 가운데가 보는 바닥 점에 한 칸 크기로), **복제**(Ctrl+D, 0.5씩 비켜 놓는다), **지우기**(Delete). 모두 실행 취소(Ctrl+Z)·다시 하기가 된다. 새 id는 종류와 번호(`box-3`)이고 바꾸지 않는다. 500개까지.
- **자세:** `pose` = `[x, y, z, rx, ry, rz, sx, sy, sz]`. 자리는 월드(y가 위, 도형 가운데), 돌린 각은 °(three.js `Euler` `XYZ` 차례), 크기는 축마다. 칸 아홉으로도 고친다.
- **옮기기 W:** 월드 축 기즈모(화살표 셋·면 셋), 몸을 끌면 바닥과 나란히. **돌리기 E:** 월드 x·y·z축 고리(빨강·초록·파랑), 몸을 좌우로 끌면 위축 둘레. **크기 R:** 제 축 손잡이 셋으로 그 축만, 몸을 위로 끌면 모든 축을 함께 (2026-12-21 계획서는 Shift로 모두 키운다고 했으나 Shift는 다른 도구처럼 맞춤(0.05, 15°, 0.05)이다).
- 색·거칠기·금속성은 씬 파일에 있고(종류의 기본값), 편집기 칸은 3단계에서 붙인다. 자유 카메라(오른쪽 버튼 끌기)로 둘러보며 고친다.

**구조:** 자세 값은 튜닝 `objects` 페이지(`kind: 'objects'`)의 오브젝트마다 칸 하나(값 종류 `pose`, `PoseParam`)이고, 종류·이름·색은 `SceneObjectBook`이 들고 저장할 때 합친다. 더하기·빼기는 튜닝의 `addParam`·`removeParam`(칸이 바뀌면 `onParamsChanged`, 페이지가 바뀐 것으로 보여 저절로 저장)과 그림을 함께 바꾸고, 편집 장면의 `objectList`가 되돌릴 수 있는 편집(`EditAction`)을 돌려주면 편집기가 실행 취소 기록(`UndoChange.edit`)에 넣는다. 뺀 오브젝트의 저장된 값은 다음 저장까지 남는다(저장 경로가 그 값과 견줘 지운 것을 안다). 손잡이 계산은 `lib/editable/pose.ts`, 편집기 쪽은 `objectsView.ts`의 3D 자세 갈래다.

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/lib/sceneFile/index.ts` | 씬 파일 꼴: `readSceneFile`, `newSceneFile`, `scenePages`, `sceneFilePath`, `isSceneId`, 룩 목록 `SCENE_LOOK`. three.js·DOM 없음 (편집기·실행기·테스트가 함께 쓴다) |
| `src/content/scenes/index.ts` | 씬 실행기 `sceneContent(id, data)`: 튜닝을 올리고(`tuning.json` 대신 씬 파일에 저장), 도는 카메라(`orbitOf`, 끌기·바퀴), 시작 화면 |
| `src/content/scenes/graphics/sceneLayer.ts` | 바닥·오브젝트(공용 PBR, 도형마다 모양 하나·오브젝트마다 재질)와 빛 묶음(`SceneLights`: 해·둘레 빛), 광선 고르기 |
| `src/content/scenes/objects.ts` | `SceneObjects`: 튜닝 칸과 그림을 함께 더하고 빼는 일, 편집 대상, `objectList` (GPU 없음) |
| `src/lib/editable/pose.ts` | 3D 자세 계산: 사원수·돌린 각, 행렬, 옮기기·돌리기·크기, 고리·손잡이 모양 |
| `src/content/index.ts` | `import.meta.glob('./scenes/*/scene.json')`로 씬 파일을 찾아 `SCENE_IDS`·`SCENE_LOADERS`. 코드 콘텐츠는 `BUILT_IN_LOADERS`(`BUILT_IN_IDS`), 둘을 합친 것이 `CONTENT_LOADERS`. 연 씬의 파일만 내려받는다 |
| `src/editor/newScene.ts` | 씬 메뉴 아래 새 씬 줄 (`NewSceneForm`, 이름 검사 `sceneIdProblem`) |
| `tools/tuning/save.mjs` | `SCENE_FILE`(저장은 이미 있는 파일만), `formatScene`, `createScene`과 `/__scene/create` |
| `tools/tuning/publish.mjs` | `pendingValueFiles`가 git이 모르는 새 씬 파일도 담는다 (`git ls-files --others`, 다른 새 파일은 담지 않는다) |
| `tools/dev/edit.mjs` | `sceneContents`: `npm run edit`의 콘텐츠 이름에 씬을 더한다 |

테스트: `src/lib/sceneFile/sceneFile.test.ts`, `src/lib/editable/pose.test.ts`, `src/lib/tuning/params.test.ts`, `src/content/scenes/scenes.test.ts`(테스트 프로젝트 `scenes`), `src/content/index.test.ts`(코드 콘텐츠와 id가 겹치지 않음), `src/editor/newScene.test.ts`, `tools/tuning/save.test.mjs`, `tools/tuning/publish.test.mjs`, `tools/dev/edit.test.mjs`.

## 함정·한계

- 씬 id는 코드 콘텐츠 id와 겹치면 안 된다. 합칠 때 씬이 이기므로 편집기와 서버가 만들 때 막고 테스트가 본다. 손으로 폴더를 만들 때도 지킨다.
- 그림자·후처리는 아직 없다 (빛은 해와 둘레 빛만). 모바일도 바닥 하나라 가볍다.
- 지운 오브젝트를 되살리면 목록 끝으로 간다 (파일의 차례도 끝).
- 실행 취소 기록은 씬을 바꾸거나 다시 불러오면 비워진다. 씬 파일에는 이미 저장되어 있다.
- 편집기의 **되돌리기**(저장된 값으로)는 방금 더한 오브젝트를 그대로 둔다 (저장된 자세가 없다). 지운 것은 되살리지 않으니 실행 취소를 쓴다.
- 씬 파일을 손으로 고쳐 틀리면 그 씬을 열 때 어느 값인지 적힌 오류로 멈춘다. 다른 콘텐츠는 영향받지 않는다.
