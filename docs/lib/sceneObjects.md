# 오브젝트 배치 데이터 (lib/sceneObjects)

<!-- 색인: 오브젝트 배치 데이터 | `lib/sceneObjects/`, `layout.json`, 종류·놓이는 곳, `spawnLayout` -->

정적인 오브젝트의 배치를 콘텐츠마다 배치 파일(`layout.json`)로 두고, 그 파일을 읽어 오브젝트를 만들고 편집기에 올리는 공용 구조(`src/lib/sceneObjects/`)를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "구조"(가져오기 규칙)

결정 L1~L9와 단색으로 보며 배치하는 화면은 [abstractView.md](../tools/abstractView.md), 튜닝 페이지·저장 경로·오브젝트 모드는 [editor.md](../tools/editor.md)에 있다. 쓰는 곳은 메인 페이지 책상 소품([home.md](../content/home.md)), 우거진 섬, 작은 행성 표면 소품(구 표면, [objects.md](../content/planet/objects.md) "소품")이다.

## 한눈에

배치 파일을 `readLayout`이 검사해 읽고, `spawnLayout`이 종류의 `build`로 만든다. `layoutPage`가 튜닝 `objects` 페이지를 만들어 편집기가 자리를 바꾸면 `followTuning`이 `place`로 옮기고, 저장하면 `writeLayout`이 자리만 바꾼 파일을 저장 경로로 보낸다. `editableObjects`는 편집기에 올릴 고르기 목록이다.

`lib/sceneObjects`는 GPU·DOM·엔진을 가져오지 않는다 (`lib/editable`·`lib/tuning`의 타입만). 그리기 방식(scene 노드 따위)은 종류가 만든 것(`instance`)을 콘텐츠가 그린다 (L6).

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| 배치 파일 `src/content/(home/)<이름>/layout.json` | 콘텐츠의 정적인 오브젝트 (메인 페이지 `home/handheld/layout.json`, `overgrown/layout.json`, `planet/layout.json`) |
| 종류 명세 `KindSpec` | 이름·도움말·축·재질 슬롯·모양 값 검사. GPU 없이 돈다 (튜닝이 가져온다). 메인 페이지 `handheld/deskLayout.ts`의 `DESK_KIND_SPECS` |
| 종류 `KindDef` | 명세 + `build`·`place`·`bounds`. 메인 페이지 `handheld/look/deskNodes.ts`의 `kinds` |
| 놓이는 곳 `SpaceDef` | 파일의 자리 ↔ 기준 자리 값, 편집기 공간. `planeSpace`(판)·`sphereSpace`(구 표면, 작은 행성 `surface`). 메인 페이지 `deskSpace`(책상 판, `extent: 10`, `scale: [0.5, 2]`)와 `roomSpace`(방 바닥, `extent: 20`, 의자·선풍기), `wallSpace`(뒤 벽을 세운 판, `extent: 20`, 영화 포스터·벽걸이 에어컨), `windowWallSpace`(창 벽을 세운 판, `extent: 20`, 세계 지도 포스터) |
| `lib/sceneObjects/index.ts` | `readLayout`, `writeLayout`, `layoutPage`, `spawnLayout`, `placeSpawned`, `followTuning`, `editableObjects`, `planeSpace`, `sphereSpace`, `noParams`, `LAYOUT_APP_CONTENTS`·`placedInLayoutApp` |
| `tools/tuning/save.mjs` | 저장 경로가 `layout.json`을 받는다 (`LAYOUT_FILE`, `formatLayout`) |

테스트: `src/lib/sceneObjects/sceneObjects.test.ts`, `src/content/home/handheld/layoutFile.test.ts`, `tools/tuning/save.test.mjs`.

**테스트와 실제 자리:** 실제 `layout.json`은 파일 꼴, 빠진 소품, 놓이는 곳(책상·방·벽) 밖으로 나갔는지만 본다 (`layoutFile.test.ts`). 소품 모양과 서로 닿는지는 떠 둔 자리 `layoutSample.json`으로 본다(`vi.mock`): 사용자가 편집기로 소품을 옮겨 반영할 때마다 겹침 검사가 배포를 막았다 (2026-12-15). 새 소품을 더하면 두 파일에 모두 넣고, 떠 둔 자리는 실제 배치를 따라 고치지 않는다.

## 배치 파일

```jsonc
{
  "version": 1,                         // LAYOUT_VERSION. 꼴을 바꾸면 올리고 읽을 때 옮긴다
  "camera": { … },                      // 맨 위 다른 값은 콘텐츠 몫, 쓰기가 그대로 둔다 (메인 페이지 카메라)
  "objects": [
    {
      "id": "magazine",                 // 콘텐츠 안에서 유일, 영문자로 시작. 튜닝·편집기 키라 바꾸지 않는다
      "label": "잡지",                   // (없어도 됨) 편집기 이름. 없으면 종류 이름. 같은 종류가 여럿일 때 가른다
      "kind": "magazine",               // 콘텐츠가 등록한 종류
      "space": "desk",                  // 콘텐츠가 등록한 놓이는 곳
      "transform": [-2.2, -1.6, 0.4, 1], // 꼴은 놓이는 곳이 정한다
      "params": { }                     // (없어도 됨) 꼴은 종류가 정한다
    }
  ]
}
```

- **판 (`planeSpace`):** `transform`은 기준 자리 값 그대로 `[x, y, 돌림 rad, 크기]`, 판에서 들어 올렸으면 다섯째에 높이를 더한 `[x, y, 돌림 rad, 크기, 높이]`. 읽을 때 넷이면 높이 0이고(`toSpot`), 쓸 때 높이 0은 적지 않아 파일 꼴이 그대로다. 기준 자리 값(`Spot`)은 늘 다섯 수다. `frame()`(판 좌표 → 월드), `extent`, `axes`, `scale`을 콘텐츠가 준다.
- **구 표면 (`sphereSpace`):** `transform`은 `{ latitude, longitude, heading? }`(도) 또는 `{ under: <기준>, heading? }`. 기준(`anchors`)은 콘텐츠가 이름 → 지금 위도·경도로 준다. 기준 아래였던 것은 옮기지 않으면 `under`로 남고, 옮기면 위도·경도로 적는다. 방향 0은 적지 않는다. 크기는 늘 1이다.
- 재질은 넣지 않는다. 셰이딩이라 튜닝의 따로 된 페이지(메인 페이지 `materials`)에 두고, 종류의 `materials`가 키를 가리킨다 (L4). 저장(`store`)이 페이지 단위라 자리 페이지와 섞지 않는다.
- 파일 꼴: 2칸 들여쓰기, 수 배열과 값 4개 이하의 작은 객체는 한 줄 (`formatLayout`). 손으로 고쳐도 같은 꼴로 둔다.
- 검사 메시지는 어느 오브젝트의 어느 값인지 적는다 (예: 0번째 오브젝트 `tv`의 모양 값이면 `objects[0]`, `(tv)`, `.params`를 이은 글).

## 데이터 흐름

1. 콘텐츠가 종류 명세와 놓이는 곳을 `{ kinds, spaces }`로 묶는다 (메인 페이지 `DESK_REGISTRY`). 이 파일은 튜닝을 가져오지 않는다 (튜닝이 이것을 가져온다). 그리기가 들면 보기 쪽이 `build`·`place`·`bounds`를 붙여 `KindDef`를 만든다.
2. `tuning.ts`: `layoutPage({ file, layout: readLayout(data, registry), ...registry, label, help? })`를 `objects` 페이지로 둔다. `kind: 'objects'`, `placement: true`, 저장된 값과 기본값(⌂)은 파일의 자리, 저장은 `store.write` → `writeLayout`.
3. 상태·보기 코드: `spawnLayout(layout, kinds, TUNING.values.objects)`로 만들고, `followTuning(TUNING, 'objects', spawned, kinds, moved)`로 값 바뀜에 `place`를 부른다. 함께 옮길 것은 `moved`에서 (메인 페이지: 잡지가 움직이면 디스크 무더기를 다시 쌓는다).
4. 편집 대상: `defineEditScene({ …, objects: () => editableObjects(spawned, { kinds, spaces, page: 'objects', group, materialsPage? }) })`. `bounds`가 없는 종류는 빠진다. 편집기용 `spaces`는 실제 판 행렬을 주는 것으로 따로 만든다 (메인 페이지 `look/deskEditing.ts`).
5. 편집기 저장: `writeLayout`이 자리(`transform`)만 바꾸고 다른 값과 키 차례는 그대로 둔 파일 전체를 만들어 다시 읽어 검사한다. 같은 파일의 `camera` 페이지와는 `base`로 이어 한 내용이 된다. 저장 경로가 `layout.json`에 쓴다.

**종류 (`KindSpec<P>` + `KindDef<P, I>`)**

| 항목 | 할 일 |
|---|---|
| `label`, `help` | 편집기 목록 이름(오브젝트 `label`이 없을 때, 둘 다 없으면 id), 자리 칸 도움말 |
| `axes` | 바꿀 수 있는 축 (없으면 놓이는 곳 값). 모양 값이 크기를 정하면 `scale`을 뺀다 |
| `materials` | 재질 슬롯 `{ key, label }` (키는 `materialsPage` 튜닝 페이지의 키) |
| `params(raw, where)` | 모양 값 검사. 없으면 `noParams` |
| `build({ id, params }, spot)` | 그릴 것을 만든다 |
| `place(instance, spot)` | 같은 객체를 고쳐 옮긴다 (충돌 목록 같은 곳이 쥐고 있어도 따라오게) |
| `bounds(instance)` | 편집기 표시 상자 (제 좌표 상자 + 월드 행렬). 없으면 편집 대상에서 빠진다. 화면 고르기는 상자가 아니라 광선으로 메시를 맞힌다 ([objects.md](../tools/editor/objects.md) "화면에서 고르기") |

## 새 콘텐츠를 붙이는 절차

1. 콘텐츠 폴더에 `layout.json`(`version: 1`, 지금 자리를 옮긴 `objects`)을 만든다. 저장 경로는 이미 있는 파일만 고쳐 쓴다.
2. 튜닝을 가져오지 않는 파일에 종류 명세와 `planeSpace`/`sphereSpace`를 이름 붙여 둔다.
3. `tuning.ts`의 `objects` 페이지를 `layoutPage(...)`로 둔다. 재질 값은 따로 튜닝 페이지에 둔다.
4. 보기·상태 코드에서 `spawnLayout`·`followTuning`·`editableObjects`를 쓴다 ([editor/objects.md](../tools/editor/objects.md) "오브젝트를 붙이는 절차").
5. 옮기기 전·뒤 화면이 같은지 보고, 편집기 `&edit`에서 옮기기 → 저장 → 다시 불러오기를 본다.
6. 그 콘텐츠 문서와 [editor/tuning.md](../tools/editor/tuning.md) "콘텐츠별 페이지"를 고친다. 추상화 보기에 올리려면 [abstractView.md](../tools/abstractView.md)의 절차를 잇는다.

## 함정·한계

- 정적인 오브젝트만 넣는다 (C2). NPC, 시뮬레이션이 정하는 자리, 게임 규칙 배치는 넣지 않는다.
- 엔진은 이 구조를 모른다. 엔진 씬이 쓰면 콘텐츠 쪽에서 스폰 결과를 그리기 목록에 넣는다 (L6).
- 튜닝은 배열 값을 제자리에서 고쳐 쓰므로, 끌기 시작 자리처럼 붙잡아 둘 값은 `readPlacement`(`lib/editable/place.ts`)로 복사한다. 복사하지 않으면 끄는 동안 시작 자리도 바뀌어 이동량이 쌓인다.
- 구 표면(`sphereSpace`)과 편집기의 구 표면 끌기는 작은 행성이 쓴다 (2026-12-21). 끄는 구는 매끈한 구라, 높낮이가 있는 땅은 콘텐츠가 `place`에서 그 자리 땅 높이에 앉힌다. 옛 쓰임(지운 콘텐츠)은 [removed.md](../content/removed.md).
