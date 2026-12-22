# 편집기에서 만드는 씬 (`content/scenes/`)

<!-- 색인: 편집기에서 만든 씬 | `content/scenes/`, `lib/sceneFile/`, `scene.json`, ＋ 새 씬, 오브젝트 추가·지우기, 3D 자세 `pose`, 속성·재질, 공용 소품, 모델 파일, 지금 시점을 카메라로 -->

편집기 씬 메뉴의 **＋ 새 씬**으로 만드는 씬이다. 씬 하나가 씬 파일 `src/content/scenes/<id>/scene.json` 하나이고, 코드 없이 씬 실행기가 그 파일을 읽어 그린다 (2026-12-21 사용자 결정: 씬은 데이터 파일 하나). 계획은 Claude Doc "편집기 새 씬·오브젝트 편집 계획서"에 있다.

- **기준:** main `ff94738` (2026-12-21, 1~4단계)
- **규칙:** [rules.md](../rules.md)의 "구조", "WebGPU", "공용 셰이더"
- **관련:** [tools/editor.md](../tools/editor.md) "씬 바꾸기", [editor/publish.md](../tools/editor/publish.md)(반영), [lib/sceneLights.md](../lib/sceneLights.md)

## 단계

| 단계 | 할 일 | 상태 |
|---|---|---|
| 1 | 씬 파일 꼴(`lib/sceneFile`), 씬 실행기, 편집기 **＋ 새 씬**, 저장·반영이 새 씬 파일을 받기 | 됨 |
| 2 | 오브젝트 추가·복제·삭제·되돌리기, 기본 도형 여섯(상자·구·원기둥·원뿔·판·도넛), 3축 돌리기·축마다 크기 | 됨 (아래 "오브젝트") |
| 3 | 속성 칸(이름·색·거칠기·금속성·모양 값), "지금 시점을 카메라로". 빛·배경은 1단계 "하늘과 빛" 페이지 그대로 | 됨 (아래 "속성", "카메라") |
| 4 | 행성 소품(집·나무·바위·등대)을 공용 소품으로 옮겨 추가 목록에 넣기 | 됨 (아래 "공용 소품") |
| 5 | 메쉬와 재질 나누기: 재질 목록, 메쉬를 더하면 기본 재질 (2026-12-21 사용자 요청으로 바꿈) | 됨 (아래 "재질") |
| 6 | 모델 파일: 리소스 목록에 이미 있는 모델을 더하기 (새로 올리는 것은 사용자에게 먼저 묻는다) | 됨 (아래 "모델 파일") |

2026-12-21 사용자 결정(추천대로): 씬은 데이터 파일 하나, 돌리기는 3축, 크기는 축마다, 재질 값은 씬 파일 안(결정 L4의 예외는 이 씬들에만), 처음 오브젝트는 기본 도형, 행성·메인 페이지에 추가·삭제를 여는 일은 나중.

## 새 씬 만들기

1. 편집기를 연다 ([tools/editor.md](../tools/editor.md) "실행하기"). 씬 목록이나 패널 씬 메뉴 옆의 **＋ 새 씬**을 누른다.
2. **이름**(주소에 쓰는 영문 id: 소문자로 시작하는 2~32자, 소문자·숫자·하이픈)과 **제목**(시작 화면과 메뉴, 40자 안)을 넣고 **만들기**.
3. 개발 서버가 `src/content/scenes/<id>/scene.json`을 만들고(`POST /__scene/create`, `tools/tuning/save.mjs`의 `createScene`) 편집기가 그 씬으로 옮긴다 (`?content=<id>&edit`). 저장 안 한 셰이더 값이 있으면 옮기기 전에 묻는다.
4. 셰이더 창의 **카메라**, **하늘과 빛**, **바닥** 페이지로 고친다. 고친 값은 패널의 **저장** 단추(Ctrl+S)를 누르면 씬 파일에 쓴다 (자동 저장 없음, [editor/decisions.md](../tools/editor/decisions.md) D16).
5. 원래 폴더(main) 서버면 **main에 반영**이 새 씬 파일도 올린다. 작업 워크트리면 커밋해 PR로 올린다.

- 이미 있는 콘텐츠 폴더(`src/content/<id>`), 씬 폴더, 등록된 콘텐츠 id(편집기가 넘긴다), `scenes`는 이름으로 받지 않는다.
- 메인 페이지 목록(`contents.json`)에는 넣지 않는다. 넣을 때는 사용자가 말할 때 [home.md](home.md)대로 넣는다. 그때까지 `?content=<id>`와 편집기 씬 메뉴("메인 페이지 목록에 없음")로 연다. `npm run edit -- <id>`도 연다.
- 씬 지우기·이름 바꾸기는 아직 없다. 폴더를 지우면 등록에서도 빠진다.

## 씬 파일

```jsonc
{
  "version": 2,                 // SCENE_FILE_VERSION. 꼴을 바꾸면 올리고 읽을 때 옮긴다 (1판은 아래 "재질")
  "title": "작은 정원",
  "camera": { "fovY": 45, "position": [6, 4.5, 8], "target": [0, 0.5, 0] },
  "light": { "background": […], "sunDirection": […], "sunColor": […], "sunIntensity": 2.4, "sky": […], "ground": […], "ambient": 0.8 },
  "ground": { "visible": true, "size": 20, "color": […], "roughness": 0.9 },
  "materials": [
    { "id": "default", "label": "기본 재질", "color": [0.8, 0.8, 0.8], "roughness": 0.6, "metalness": 0 },
    { "id": "material-1", "label": "금", "color": […], "roughness": 0.25, "metalness": 1 }
  ],
  "objects": [
    { "id": "box-1", "label": "탁자", "kind": "box", "pose": [0, 0.5, 0, 0, 30, 0, 2, 1, 1], "material": "default" },
    { "id": "cylinder-1", "kind": "cylinder", "pose": […], "material": "material-1", "shape": { "sides": 6, "top": 1 } }
  ]
}
```

- 색은 sRGB 0~1이다. 실행기가 선형으로 바꿔 빛·재질에 넣는다 (배경만 sRGB 그대로).
- 묶음(`camera`·`light`·`ground`)마다 편집기 페이지가 하나다 (`scenePages`). 칸의 범위·기본값은 `lib/sceneFile`의 `SECTIONS` 한곳에 있고, 읽기 검사(`readSceneFile`)와 페이지가 함께 쓴다. 빠진 묶음·값은 기본값, 모르는 값·범위 밖은 어느 값인지 적어 멈춘다.
- 페이지 저장은 제 묶음만 바꾸고 다른 묶음, `objects`, 모르는 맨 위 값은 그대로 둔다.
- 파일 꼴은 배치 파일과 같다 (2칸 들여쓰기, 수 배열과 작은 객체는 한 줄, `formatScene` = `formatLayout`). 값 단위 병합(`.gitattributes`의 `editor-values`)도 같다.

## 오브젝트

오브젝트 창에서 기본 도형과 공용 소품을 더하고 옮기고 돌리고 크기를 바꾼다. 바꾼 것은 저장 단추로 씬 파일에 쓴다.

- **더하기·복제·지우기:** 왼쪽 하이라키 창 위 줄의 종류 목록과 **＋ 추가**(화면 가운데가 보는 바닥 점에 한 칸 크기로), **복제**(Ctrl+D, 0.5씩 비켜 놓는다), **지우기**(Delete). 모두 실행 취소(Ctrl+Z)·다시 하기가 된다. 새 id는 종류와 번호(`box-3`)이고 바꾸지 않는다. 500개까지.
- **자세:** `pose` = `[x, y, z, rx, ry, rz, sx, sy, sz]`. 자리는 월드(y가 위, 도형 가운데), 돌린 각은 °(three.js `Euler` `XYZ` 차례), 크기는 축마다. 칸 아홉으로도 고친다.
- **옮기기 W:** 월드 축 기즈모(화살표 셋·면 셋), 몸을 끌면 바닥과 나란히. **돌리기 E:** 월드 x·y·z축 고리(빨강·초록·파랑), 몸을 좌우로 끌면 위축 둘레. **크기 R:** 제 축 손잡이 셋으로 그 축만, 몸을 위로 끌면 모든 축을 함께 (2026-12-21 계획서는 Shift로 모두 키운다고 했으나 Shift는 다른 도구처럼 맞춤(0.05, 15°, 0.05)이다).
- 이름·쓰는 재질·모양 값은 아래 "속성", 색·거칠기·금속성은 "재질"에서 고친다. 자유 카메라(오른쪽 버튼 끌기)로 둘러보며 고친다.
- id는 종류와 번호이고 종류 이름의 대문자는 하이픈이 된다 (`roundTree` → `round-tree-1`, id는 소문자만 받는다).

**구조:** 자세 값은 튜닝 `objects` 페이지(`kind: 'objects'`)의 오브젝트마다 칸 하나(값 종류 `pose`, `PoseParam`)이고, 속성은 `properties` 페이지(아래 "속성"), 종류만 `SceneObjectBook`이 든다 (칸이 없는 값). 더하기·빼기는 튜닝의 `addParam`·`removeParam`(칸이 바뀌면 `onParamsChanged`, 페이지가 바뀐 것으로 보여 다음 저장에 든다)과 그림을 함께 바꾸고, 편집 장면의 `objectList`가 되돌릴 수 있는 편집(`EditAction`)을 돌려주면 편집기가 실행 취소 기록(`UndoChange.edit`)에 넣는다. 뺀 오브젝트의 저장된 값은 다음 저장까지 남는다(저장 경로가 그 값과 견줘 지운 것을 안다). 손잡이 계산은 `lib/editable/pose.ts`, 편집기 쪽은 `objectsView.ts`의 3D 자세 갈래다.

## 공용 소품

**＋ 추가** 목록은 "기본 도형"과 "공용 소품" 두 무리다. 공용 소품은 작은 집·등대·뾰족한 나무·둥근 나무·바위이고 모양은 작은 행성과 같다 ([lib/props.md](../lib/props.md), 4단계).

- **크기·자리:** 한 칸이 0.5(`PROP_SCALE`)라 작은 집이 약 1.5, 등대 약 2.65 높이다. 자리(`pose`의 x·y·z)는 가운데가 아니라 **밑동**이고, 더하면 바닥(y = 0)에 바로 앉는다 (`lift` 0). 크기 R은 그 위에 곱한다.
- **재질:** 쓰는 재질은 바꿀 수 있는 한 부분(집 지붕, 등대 띠·지붕, 나무 잎, 바위 몸)에만 입힌다. 벽·문·줄기·등불은 정한 색이다. 종류를 처음 더할 때 그 종류의 제 색 재질(`prop-house` "작은 집 지붕" 등, `propMaterial`)을 한 번 만들고 같은 종류끼리 함께 쓴다 (2026-12-21 사용자 결정). 기본 재질이나 다른 재질로 바꿀 수 있다.
- **속성:** 이름·재질과, 바위는 모양 값 **모양 씨앗**(0~999, `shape.seed`).
- **그림:** 소품을 지은 무리이고, 재질이나 씨앗을 바꾸면 무리를 다시 짓는다.

## 모델 파일

**＋ 추가** 목록의 셋째 무리 "모델 파일"은 리소스 목록(`assets/manifest.json`)의 모델(`kind: model`, 배포에서는 초안 뺌)을 리소스 이름(`sausage/chair` 등)으로 보여 준다 (6단계). 새 모델을 R2에 올리는 일은 이 목록 밖이고 사용자에게 먼저 묻는다.

- **파일 꼴:** 오브젝트 `kind: "model"`, `asset`(리소스 이름, 모델에만 두고 꼭 있어야 한다), 모양 값 없음. id는 `model-<n>`, 이름 기본값은 리소스 이름.
- **크기·자리:** 불러온 모델을 가장 긴 변이 한 칸(1)이 되게 줄이고, 자리는 밑동 가운데라 더하면 바닥에 앉는다. 크기 R은 그 위에 곱한다.
- **재질:** 처음에는 **모델에 든 재질**(`material: "model"`, 그림·색·거칠기·금속성·노멀 그림을 공용 PBR로 옮긴 것)이다. 재질 칸에서 씬 재질 아무거나로 바꾸면 모든 메시에 그 재질 하나를 입히고, 다시 "모델에 든 재질"로 돌아올 수 있다. `model`은 재질 목록에 두지 않는 표시라 재질 id로 쓰지 않고, 기본 도형이 가리키면 기본 재질로 읽는다.
- **그림:** `SceneGpuScene`이 리소스마다 한 번 불러와(`findAssetUrl`, three 없는 glTF 읽기) 오브젝트마다 새 복제를 짓는다 (`buildGltfScene`). 도형 배열·옮긴 재질은 같은 모델끼리 함께 쓴다. 불러오는 동안은 빈 자리이고, 그사이 지우거나 바꾸면 늦게 온 것은 버린다. 못 불러오면 콘솔에 알리고 빈 채로 둔다. 재질만 바꿀 때는 다시 부르지 않는다.

## 속성

오브젝트를 고르면 자세 칸 아래 **속성**에 이름과 도형의 모양 값이, 그 아래 **재질**이 나온다 (3단계, 색·거칠기·금속성은 5단계에 재질로 옮겼다). 바꾸면 그림이 바로 따르고 저장 단추로 씬 파일에 쓰며 실행 취소가 된다. **⌂ 처음 속성**은 이 메쉬의 칸만 편집기를 연 때(또는 더한 때)의 값으로 돌린다 (함께 쓰는 재질 값은 그대로 둔다).

| 속성 | 칸 | 씬 파일 |
|---|---|---|
| 이름 | 글 40자 (Enter나 다른 칸을 누르면 들어간다). 비우면 종류 이름과 번호 | `label` (비면 뺀다) |
| 재질 | 재질 고르기 (아래 "재질") | `material` (재질 id) |
| 바위: 모양 씨앗 | 0~999 | `shape.seed` |
| 구: 둘레 면 수 | 4~64 (세로는 그 반) | `shape.detail` |
| 원기둥: 둘레 면 수, 위 굵기 | 3~64, 0~2 (아래 반지름에 대한 비, 0이면 원뿔, 굵은 쪽이 한 칸) | `shape.sides`·`shape.top` |
| 원뿔: 둘레 면 수 | 3~64 | `shape.sides` |
| 도넛: 굵기, 둘레 면 수 | 0.02~0.25 (바깥 지름은 1 그대로), 3~64 | `shape.thickness`·`shape.sides` |

- 상자·판은 모양 값이 없고 파일에 `shape`를 적지 않는다. 빠진 모양 값은 기본값, 그 도형에 없는 값·범위 밖·정수가 아닌 면 수는 어느 값인지 적어 멈춘다.
- 복제는 재질·모양 값을 잇고 이름은 새 번호로 둔다 (같은 이름이 둘이면 목록에서 헷갈린다).

**구조:** 칸의 꼴은 `lib/sceneFile`의 `SCENE_SHAPES[kind].params`(모양 값)와 `propertyParams`(키 `<id>:<속성>`, `propertyKey`)가 정한다. 튜닝 `properties` 페이지(`kind: 'objects'`, 셰이더 창에 안 나온다)가 오브젝트 페이지 뒤에 씬 파일을 써서(같은 파일을 쓰는 페이지는 차례로 `write`를 잇는다) 놓인 오브젝트에 값을 얹는다(`withProperties`). 이름과 재질 id는 값 종류 `text`(`TextParam`, 글 한 줄)다. 편집 대상의 `properties`(`EditableProperty`: 페이지·키·이름)가 칸을 밝히면 편집기 `objectsView.ts`의 `propertyField`가 튜닝 칸의 꼴대로(글·색·수·정수·참거짓·고르기) 그린다. 콘텐츠는 값 바뀜을 받아 재질을 갈아 끼우거나 모양을 바꿔 낀다(`SceneGpuScene.setLook`, 같은 모양 값끼리는 모양 하나를 함께 쓰고 아무도 안 쓰면 버린다).

## 재질

메쉬(오브젝트)와 재질이 나뉜다 (5단계, 2026-12-21 사용자 요청: "메쉬와 메터리얼을 구분해서, 메쉬를 추가할때는 default 매터리얼"). 재질은 씬 파일 `materials`에 있고, 메쉬는 쓰는 재질 id(`material`)만 가진다. 여러 메쉬가 한 재질을 함께 쓴다.

- **기본 재질** `default`("기본 재질", 밝은 회색, 거칠기 0.6): 새 씬에 늘 있고 지우지 않는다. **＋ 추가**로 넣은 기본 도형이 쓴다. 공용 소품은 위 "공용 소품"의 제 색 재질을 쓴다. 복제는 원래 메쉬의 재질을 쓴다.
- **오브젝트 창:** 고른 메쉬의 **재질** 칸에 쓰는 재질 고르기(재질마다 쓰는 메쉬 수), **＋ 새 재질**(공용 재질 프리셋 종이·플라스틱·금속·나무·천·돌·도자기 흙에서, 또는 "지금 재질 본뜨기"로 만들어 이 메쉬에 입힌다), **안 쓰는 재질 지우기**(아무 메쉬도 쓰지 않는 재질, 기본 재질은 남긴다)가 있고, 그 아래 그 재질의 값 칸(재질 이름·색·거칠기·금속성)이다. 값을 바꾸면 그 재질을 쓰는 메쉬가 모두 바로 바뀐다. 모두 실행 취소가 되고(새 재질과 입히기는 한 번에), 저장 단추(Ctrl+S)로 씬 파일에 쓴다.
- **프리셋:** 시작 값(바탕색은 선형 → sRGB, 거칠기, 금속성)만 옮긴다. 프리셋의 표면 무늬(나무결·천 결 등)는 아직 넣지 않는다.
- **1판 파일:** 오브젝트마다 적힌 색·거칠기·금속성은 읽을 때 재질로 옮긴다 (`migrateV1`: 같은 값끼리 한 재질 `material-<n>`, 이름 "<오브젝트 이름> 재질"). 저장하면 2판이 된다.
- **읽기:** 빠진 `material`은 기본 재질, 목록에 없는 재질을 가리키면(손으로 고치거나 합치다 빠진 것) 기본 재질로 그린다. 기본 재질이 목록에 없으면 맨 앞에 넣는다. 200개까지.

**구조:** `lib/sceneFile/materials.ts`(`SceneMaterial`, `readSceneMaterials`, `materialParams`, `materialsPage`). 재질 값은 튜닝 `materials` 페이지(`kind: 'objects'`, 키 `<재질 id>:<값>`, `materialKey`)에 있고 오브젝트 페이지 앞에 씬 파일을 쓴다. 재질 만들기·지우기는 `addParam`·`removeParam`과 `EditAction`이다 (`SceneObjects.materials()`가 편집 장면의 `materials`, `EditMaterials`). 메쉬의 재질 고르기는 편집 대상의 `material`(값이 재질 id인 글 칸)이다. 그림은 씬 재질마다 공용 PBR 재질 하나를 쓰는 메쉬가 함께 쓴다 (`SceneGpuScene.setMaterial`·`removeMaterial`).

## 카메라

오브젝트 창 카메라 줄의 **지금 시점을 카메라로**가 지금 보는 자리(자유 카메라면 그 자리, 아니면 끌어 돌려 본 자리)를 씬의 시작 카메라(`camera.position`·`camera.target`)로 정한다. 겨누는 곳은 보는 방향이 바닥(y = 0)에 닿는 점(400 안)이고, 바닥을 보지 않으면 지금 도는 거리만큼 앞이다. 값은 ±200 안으로 맞추고 0.01로 반올림한다. 두 값을 한 번에 바꿔 실행 취소 한 번으로 돌아가고, 저장 단추로 씬 파일에 쓴다. 시야각은 그대로다 (셰이더 창 **카메라** 페이지).

**구조:** 편집 장면 카메라 창구의 `saveStart`(`EditCamera.saveStart`, 있을 때만 단추가 보인다)를 씬 실행기의 `saveStart`가 채운다.

## 그리기 길

순수 WebGPU 길(`SceneGpuScene`)로 그린다. 그림 코드는 `preload`로 받는다. WebGPU 포팅 단계 6([plans/webgpuPort.md](../plans/webgpuPort.md))에서 옮겼고, three 길은 단계 8b에서 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)).

- `SceneGpuScene`은 `SceneObjectView` 꼴이라 `SceneObjects`(튜닝 칸과 그림을 함께 더하고 빼는 일)가 오브젝트를 더하고 뺀다. 빛은 실행기가 낸 `sceneEnvironment(light)`(프레임 환경: 해·하늘·땅)를 그대로 받는다.
- 기본 도형은 `lib/geometry`, 공용 소품은 three 없는 `propParts`([../lib/props.md](../lib/props.md)), 모델 파일은 three 없는 glTF 읽기([../lib/gltf.md](../lib/gltf.md))로 짓는다. 모델 크기·자리는 메시 상자 꼭짓점 여덟을 월드로 옮겨 맞추고, 모델에 든 재질은 바탕·노멀 그림과 색·거칠기·금속성을 공용 PBR로 옮긴다.
- 바닥 값(튜닝)은 그리기 전 `sync()`가 쓴다.
- 편집기(고르기·자유 카메라·오브젝트 편집)를 연다 (포팅 단계 7). 고르기는 `SceneGpuScene.pick`(`ScenePicker`)이다.
- 확인: `npm run test:gpu`(`tools/gpu/content.gpucheck.ts`)의 `scenes`가 기본 도형 여섯·소품 셋·씬 재질 둘·모델 하나(소시지 의자, 그림 없이, `SAUSAGE_CHAIR`에 받아 둔 때만)를 놓은 시험 씬을 그려 three 길을 지우기 전에 잰 기준값(`tools/gpu/content.reference.json`)과 견준다. 옮길 때 결과는 [plans/webgpuPort/contentPort.md](../plans/webgpuPort/contentPort.md).

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/lib/sceneFile/materials.ts` | 씬 재질 꼴, 재질 칸·페이지 (아래 "재질") |
| `src/lib/sceneFile/index.ts` | 씬 파일 꼴: `readSceneFile`, `newSceneFile`, `scenePages`, `sceneFilePath`, `isSceneId`, 도형과 모양 값 `SCENE_SHAPES`, 속성 칸 `propertyParams`·`withProperties`, 룩 목록 `SCENE_LOOK`. three.js·DOM 없음 (편집기·실행기·테스트가 함께 쓴다) |
| `src/content/scenes/index.ts` | 씬 실행기 `sceneContent(id, data)`: 튜닝을 올리고(`tuning.json` 대신 씬 파일에 저장), 도는 카메라(`orbitOf`, 끌기·바퀴), 시작 화면 |
| `src/content/scenes/graphics/gpu/sceneGpuScene.ts` | 바닥·오브젝트(공용 PBR, 기본 도형은 모양을 함께 쓰고 공용 소품은 `propParts`로 짓는다, 씬 재질마다 재질 하나)를 scene 데이터로, 모델 파일 불러오기·크기 맞추기·복제와 모델에 든 재질 옮기기 (위 "모델 파일"), 광선 고르기 (위 "그리기 길") |
| `src/content/scenes/objects.ts` | `SceneObjects`: 튜닝 칸(자세·속성)과 그림을 함께 더하고 빼는 일, 속성 바뀜을 그림에, 편집 대상, `objectList` (GPU 없음) |
| `src/lib/editable/pose.ts` | 3D 자세 계산: 사원수·돌린 각, 행렬, 옮기기·돌리기·크기, 고리·손잡이 모양 |
| `src/content/index.ts` | `import.meta.glob('./scenes/*/scene.json')`로 씬 파일을 찾아 `SCENE_IDS`·`SCENE_LOADERS`. 코드 콘텐츠는 `BUILT_IN_LOADERS`(`BUILT_IN_IDS`), 둘을 합친 것이 `CONTENT_LOADERS`. 연 씬의 파일만 내려받는다 |
| `src/editor/newScene.ts` | 씬 메뉴 아래 새 씬 줄 (`NewSceneForm`, 이름 검사 `sceneIdProblem`) |
| `tools/tuning/save.mjs` | `SCENE_FILE`(저장은 이미 있는 파일만), `formatScene`, `createScene`과 `/__scene/create` |
| `tools/tuning/publish.mjs` | `pendingValueFiles`가 git이 모르는 새 씬 파일도 담는다 (`git ls-files --others`, 다른 새 파일은 담지 않는다) |
| `tools/dev/edit.mjs` | `sceneContents`: `npm run edit`의 콘텐츠 이름에 씬을 더한다 |

테스트: `src/lib/sceneFile/sceneFile.test.ts`, `src/lib/editable/pose.test.ts`, `src/lib/tuning/params.test.ts`, `src/content/scenes/scenes.test.ts`(테스트 프로젝트 `scenes`), `src/content/index.test.ts`(코드 콘텐츠와 id가 겹치지 않음), `src/editor/newScene.test.ts`, `tools/tuning/save.test.mjs`, `tools/tuning/publish.test.mjs`, `tools/dev/edit.test.mjs`.

## 함정·한계

- 씬 id는 코드 콘텐츠 id와 겹치면 안 된다. 합칠 때 씬이 이기므로 편집기와 서버가 만들 때 막고 테스트가 본다. 손으로 폴더를 만들 때도 지킨다.
- 그림자·후처리는 아직 없다 (빛은 해와 둘레 빛만). 모바일도 바닥 하나라 가볍다. 계획서의 "후처리는 처음엔 끄고 필요하면 켠다"는 아직 하지 않았다.
- 속성 칸의 ↺(저장된 값으로)는 따로 없다. 셰이더 창의 **되돌리기**나 실행 취소를 쓴다.
- 지운 오브젝트를 되살리면 목록 끝으로 간다 (파일의 차례도 끝).
- 모델 파일은 처음 쓸 때 내려받으니 큰 모델(Sponza 약 21MB)은 늦게 뜬다. 외부 저작물 모델(유선 이어폰 CC BY 등)을 배포하는 씬에 쓰면 출처 표시가 필요하다 (메인 페이지 Credits, [home.md](home.md)). 모델의 애니메이션은 틀지 않는다.
- 실행 취소 기록은 씬을 바꾸거나 다시 불러오면 비워진다. 씬 파일에는 이미 저장되어 있다.
- 편집기의 **되돌리기**(저장된 값으로)는 방금 더한 오브젝트를 그대로 둔다 (저장된 자세가 없다). 지운 것은 되살리지 않으니 실행 취소를 쓴다.
- 씬 파일을 손으로 고쳐 틀리면 그 씬을 열 때 어느 값인지 적힌 오류로 멈춘다. 다른 콘텐츠는 영향받지 않는다.
