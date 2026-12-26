# 작은 행성 (`?content=planet`)

<!-- 색인: 작은 행성 | `content/planet/`, `?content=planet`, 구 행성 디오라마, 지형 도구 붓, 높이 띠 색, 바다, 배, 도는 해, 누르면 서는 집, 단계 계획 -->

손바닥만 한 구 행성 디오라마다. 끌어서 돌려 보고 바퀴로 다가가며, 땅을 누르면 그 자리에 집이 선다. 땅 높낮이는 편집기 지형 도구의 붓으로 고치고, 디테일은 단계를 나눠 더해 간다 (2026-12-21 사용자 요청: "천천히 디테일을 살려가자").

- **규칙:** [rules.md](../rules.md)의 "WebGPU", "공용 셰이더"
- **나눈 문서:** 소품·숲·누르면 서는 집·배는 [planet/objects.md](planet/objects.md)
- **관련:** [lib/heightField.md](../lib/heightField.md)(높이·붓·저장 파일), [tools/editor/sculpt.md](../tools/editor/sculpt.md)(지형 도구), [lib/sceneLights.md](../lib/sceneLights.md)
- 메인 페이지 목록(`contents.json`)에 있고, 미리 보기는 아직 코드로 그린 그림이다 (아래 "단계"). `?content=planet`과 편집기 씬 메뉴로도 연다. 지형을 고칠 때는 바로가기 `GameBlog 지형 편집`(또는 `npm run sculpt`)이 지형 도구를 바로 연다. 옛 `?scene=planet`(지운 행성 산책)도 이 씬을 연다.

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/planet/`) |
|---|---|
| 땅 높낮이 | `terrain.json` (편집기 **지형** 탭, 해상도 128, 높이 한계 ±0.25, 압축한 형식 2. 지금 땅은 씨앗 505, 바다 몫 0.4로 뽑은 무작위 지형) |
| 땅 색: 모래·풀·높은 풀·바위·눈, 높이 띠, 바위가 드러나는 기울기 | 튜닝 `terrain` ("땅 색"), 재질 `graphics/gpu/planetTypes.ts` (`planet.ground`) |
| 바다: 해수면, 깊은·얕은 물 색, 거품, 물결, 거칠기·불투명도 | 튜닝 `sea`, 재질 `graphics/gpu/planetTypes.ts` (`planet.sea`) |
| 배: 켜기, 씨앗, 수, 크기, 빠르기, 물결이 남는 시간 ([planet/objects.md](planet/objects.md) "배") | 튜닝 `boats`, 움직임 `boats.ts`, 모양·그리기 `graphics/gpu/boatSets.ts`, 물결 재질 `graphics/gpu/planetTypes.ts` (`planet.ripple`) |
| 도는 해: 빠르기 (아래 "도는 해") | 튜닝 `light.sunSpeed`, `sun.ts`, 각은 `index.ts`의 `sunAngle` |
| 붓 조각: 켜기, 세기, 조각 크기, 붓 길이, 경계 흐림, 가장자리 흔들림, 칸마다 색 차이(색조·밝기·채도), 붓결 세기·크기·비치는 종이 색, 붓결 노멀(털 결 도드라짐·붓칠마다 기울기) | 튜닝 `brush`, 재질 `graphics/gpu/planetTypes.ts` (아래 "붓 조각") |
| 산 그림자: 켜기, 가장자리 부드럽기, 치우침 | 튜닝 `shadow`, `graphics/gpu/planetGpuScene.ts` (공용 `ShadowFeature`) |
| 수채화 모습 (물감 뭉침·가장자리·종이 결·그림자 물들임·흔들림), 후처리 순서 | 튜닝 `watercolor`·`post` (공용 모듈 [lib/screenPass.md](../lib/screenPass.md) "모듈") |
| 해·둘레 빛·배경, 시야각, 가만히 두면 도는 빠르기 | 튜닝 `light`·`camera`, 카메라 시작 자리는 `index.ts` (아래 "디오라마 연출") |
| 누르면 서는 집: 켜기, 설 수 있는 높이·기울기·간격, 둘레 나무 비우기, 크기, 솟아오르는 시간 ([planet/objects.md](planet/objects.md) "누르면 서는 집") | 튜닝 `village`, 규칙 `village.ts`, 저장 `records.ts`, 지우기 단추 `clearButton.ts`, 누르기 `index.ts`의 `buildHouse`, 그리기 `graphics/gpu/planetGpuScene.ts` |
| 구름 띠: 켜기, 씨앗, 수, 크기·색, 높이, 위도 띠, 빠르기, 그림자 다시 그리기 | 튜닝 `clouds`, 규칙 `clouds.ts`, 그리기 `graphics/gpu/planetGpuScene.ts` (아래 "구름 띠") |
| 미니어처 흐림: 세기(조리개·가장 큰 흐림), 화면 가장자리 흐림, 선명한 깊이·두께, 초점 옮기는 시간 (아래 "디오라마 연출") | 튜닝 `depthOfField` (공용 피사계 심도 모듈의 부드러운 길), 초점은 `focus.ts` |
| 땅·바다 메시, 소품·숲·구름, 그림자 (scene 데이터) | `graphics/gpu/planetGpuScene.ts` (`PlanetGpuScene`, 아래 "그리기 길") |
| 지형 파일 읽기(모듈을 불러올 때 한 번 풀고 `savedTerrain()`이 사본을 준다), 바탕 반지름(`PLANET_RADIUS` = 1) | `objects/terrain.ts` |
| 손으로 놓는 소품: 집·등대·뾰족한 나무·둥근 나무·바위 ([planet/objects.md](planet/objects.md) "소품") | `layout.json`(편집기 오브젝트 모드), 종류 `placement.ts`, 모양 공용 소품 [lib/props.md](../lib/props.md), 행성 자리 `graphics/gpu/planetGpuScene.ts` (`propMatrix`) |
| 저절로 자라는 숲: 켜기, 씨앗, 후보 수, 빽빽함, 뭉침, 자라는 높이·기울기, 소품 둘레 빈터, 크기, 잎 색 ([planet/objects.md](planet/objects.md) "숲") | 튜닝 `forest`, 규칙 `forest.ts`, 그리기 `graphics/gpu/planetGpuScene.ts` |
| 편집 장면 (지형 붓·무작위 지형·렌더 모드·오브젝트 모드) | `index.ts`의 `editScene`·`gpuEditView` (무작위 지형은 튜닝의 해수면에 맞춘다) |

## 장면

- 모습은 코지한 수채화다 (2026-12-21 사용자 결정: "사실적인 표면보다 코지한 스타일(water color)"). 파스텔 땅 색, 종이색 밝은 배경, 보랏빛 그늘, 공용 수채화 후처리. `?post=off`면 후처리를 끈다. 편집기 렌더 모드가 실제가 아니면(광원·와이어·노멀) 후처리를 끈다.
- 행성 가운데가 원점이다. 땅은 바탕 반지름 1에서 높이 마당만큼 오르내린다. 바다는 반지름 1 + 해수면의 반투명 구다. 해수면 기본 -0.02.
- 바다는 땅 높이 그림(`HeightData`, [lib/heightField.md](../lib/heightField.md) "높이 그림")에서 바로 아래 땅까지 깊이를 읽어 얕은 곳은 청록, 깊은 곳은 파랑으로 칠하고, 물가에 거품 띠와 밀려오는 거품 줄을 그린다. 물결은 법선을 흔들지 않고 밝은 무늬만 흐른다. 칠하는 동안 높이 그림은 0.3초마다 다시 굽는다.
- 빛은 장면 광원 묶음(`SceneLights`) 하나다: 해, 반구 둘레 빛, 해 그림자. 둘레 빛의 위쪽은 해 쪽이라 낮 쪽은 하늘빛(보라·파랑이라 그늘이 물든다), 밤 쪽은 어두운 빛을 받는다.
- 해 그림자는 4096² 깊이 그림이고 해·구름·배가 움직이는 동안 초당 `clouds.shadowRate`번, 땅이 바뀌면 곧바로 다시 그린다 (공용 `ShadowFeature`, 행성 둘레 반지름 1.32·거리 4, `redraw: 'changed'`). 가장자리는 비교 표본 간격(`softness`)으로 번진다. 바다는 그림자를 받지만 드리우지 않는다.
- 땅 색은 공용 PBR `coat`가 월드 자리의 높이(띠 경계는 노이즈로 조금 흔든다)와 법선의 기울기로 정한다. 가파른 비탈은 바위, 눈은 평평한 곳에 먼저 앉는다.
- 카메라는 `OrbitCamera`로 위아래 ±83°까지 돈다. 후처리는 튜닝 `post.chain`(처음 미니어처 흐림 → 수채화, 필름 룩을 더할 수 있다).

## 붓 조각

땅과 바다를 붓으로 칠한 조각처럼 나눈다 (2026-12-21 사용자 요청: "보르노이 텍스처 노이즈로 페인팅 영역을 나누고 경계를 흐릿하게 처리해서, 붓질한 느낌이 나면 좋겠어", 화면이 아니라 땅에 붙이기로 고름).

- 표면 월드 자리를 3D 보로노이 칸(WGSL 조각 `voronoi`의 `voronoi3`, [lib/shading/wgsl.md](../lib/shading/wgsl.md), 둘레 27칸)으로 나누고, 칸마다 칸 점 방향의 땅 높이(높이 그림)로 정한 색 하나로 칠한다. 땅은 높이 띠 색, 바다는 깊이 색이다.
- 칸은 등고선(`위 × 법선`) 쪽으로 `stretch`배 길쭉해 붓이 산허리를 따라간다. 평지·바다에서는 동서로 눕는다. 자리를 노이즈로 흔들어 칸 가장자리가 구불구불하다.
- 경계는 첫째·둘째 점 거리 차이(`gap`)가 `soft`보다 작은 곳에서 둘째 칸 색과 반까지 섞는다. 칸 색과 픽셀 높이 색을 `strength`로 섞는다.
- 칸마다 난수 셋(칸 번호의 정수 해시 `pcg3d`)으로 색조(회색 축 둘레로 돌리기)·밝기·채도를 조금씩 흔든다. 같은 바다도 붓칠마다 푸른 기가 다르다 (2026-12-21 사용자 요청: "나눈 붓칠 영역에 색 디테일의 차이가 조금씩 나는거지").
- 칸마다 털 결 붓결 그림(`createBrushStrokeTexture`, 코드로 그린다, [lib/shading/modules.md](../lib/shading/modules.md) "붓결 그림")을 칸이 늘어난 방향에 가로를 맞춰 한 장씩, 칸마다 다른 곳을 씌운다. 짙은 곳은 색을 진하게, 옅은 곳은 종이 색이 비친다 (2026-12-21 사용자 요청: "붓칠한 느낌(선 느낌이 나는) 텍스처 마스크", 보내 준 그림 대신 코드로 그리기로 고름). 칸 경계에서 좌표가 끊겨도 밉맵 단계는 끊기지 않는 좌표의 미분으로 고른다.
- **붓결 노멀** (2026-12-22 사용자 요청: "붓칠한 텍스처 질감이 더 잘느껴지게, 붓결에 맞게 노멀맵"): 땅과 바다의 음영 법선을 붓결 그림의 G·B(물감 두께의 기울기)로 칸 방향에 맞춰 눕힌다 (`paintNormal`). `relief`는 털 다발의 도드라짐, `press`는 붓칠 하나가 통째로 기우는 정도(칸 난수)다. 색과 같은 읽기에서 나와 텍스처를 더 읽지 않는다. 기울기는 밉맵에서 평평해지고, 거품에는 넣지 않으며, 그림자는 면 법선 그대로 받는다. 해가 비스듬할수록 잘 보이고 정면이면 옅다. `relief`를 1.5 넘게 올리면 낮밤 경계에 점 잡티가 생긴다.
- 표면에 붙어 있어 행성을 돌려도 붓 자국이 땅과 함께 돈다. 그림자·거품·물결은 픽셀 그대로라 붓 조각이 없다.
- 땅·바다 재질이 픽셀마다 27칸을 보고 높이 그림과 붓결 그림을 두 번씩 더 읽는다 (PC 품질). 무거우면 `brush.enabled`를 끄고 견준다.

## 그리기 길

순수 WebGPU 길로 그린다 (그림 코드는 `preload`로 받는다). WebGPU 포팅 단계 6([plans/webgpuPort/contentPort.md](../plans/webgpuPort/contentPort.md) "planet")에서 옮겼고, three 길은 단계 8c에서 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)). WebGPU가 없는 브라우저는 안내만 본다.

- 그림: `graphics/gpu/planetGpuScene.ts`(`PlanetGpuScene`, scene 데이터). 재질: WGSL `graphics/gpu/planetTypes.ts`(`planet.ground`·`planet.sea`, 공용 PBR에 콘텐츠 막).
- 땅 메시·높이 그림은 [lib/heightField.md](../lib/heightField.md) "메시"·"높이 그림", 소품 모양은 [lib/props.md](../lib/props.md) "모양", 숲 뿌리기는 `forest.ts`, 구름 규칙은 `clouds.ts`, 소품 자리는 `spawnLayout`이다.
- 그림자: 공용 `ShadowFeature`를 행성 둘레(반지름 1.32, 거리 4)와 `redraw: 'changed'`로 쓴다. 숲·구름·지형이 바뀌면 다시 그린다.
- 편집기(지형 붓·무작위 지형·렌더 모드·오브젝트 모드, 포팅 단계 7, `PlanetEditView`): 고르기는 `ScenePicker`, 렌더 모드는 `GpuRenderModes`다 (아래 "편집기").
- 확인: `tools/gpu/content.gpucheck.ts`의 `planet`이 gpu 길을 그려 three 길을 지우기 전에 잰 기준값(`tools/gpu/content.reference.json`)과 견준다.

## 도는 해

해가 행성 축(+Y) 둘레를 `light.sunSpeed`(기본 0.04 라디안/초, 한 바퀴 약 2분 40초)로 돌아 밝은 곳이 옮겨 간다 (2026-12-22 사용자 요청). 가만히 둘 때 카메라가 도는 쪽과 반대로 돌아 낮밤이 바뀌는 것이 잘 보인다.

- 밝기는 매 프레임 따라가고, 그림자가 쓰는 해 방향(`SunShadow.direction`)은 그림자를 다시 그릴 때만 바꾼다. 매 프레임 바꾸면 4096² 깊이 그림을 매 프레임 그린다.
- 편집기가 열려 있으면 튜닝의 해 방향 그대로 멈춘다 (값을 맞추기 쉽게).

## 디오라마 연출

4단계 (2026-12-21). 받침대는 사용자 결정으로 뺐다 ("받침대는 계획에서 제거해줘"). 행성은 떠 있다.

- **구름 띠** (`clouds.ts`의 `cloudBand`, GPU·DOM 없음): 구름 `count`개를 경도로 고르게 나눠 흔들고, 위도는 적도에서 ±`band`도 안, 높이는 바탕 위 `height`(± `heightJitter`)다. 구름 하나는 옆으로 늘어선 뭉게 3~5개(가운데가 크고 높다)이고, 크기는 `size`의 0.7~1.3배다. 바깥 끝은 해 그림자 상자(반폭 1.32) 안에 들도록 `CLOUD_LIMIT` 1.3에서 멈춘다. 그리기(`PlanetGpuScene`)는 구름마다 한 번 나눈 정이십면체를 아래를 눌러 합친 도형 하나, 재질 하나다. 저마다 `speed`의 0.8~1.2배로 행성 축(+Y) 둘레를 돈다. 불투명이라 해 그림자에 들고, 도는 동안 그림자 깊이 그림을 초당 `shadowRate`번만 (해·배와 함께) 다시 그린다 (매 프레임 그리면 땅 전체를 4096²에 다시 그려야 한다). 값을 바꾸면 새로 짓는다 (빠르기·그림자 횟수는 매 프레임 읽는다).
- **미니어처 흐림** (2026-12-25 사용자 요청: "카메라 가운데 영역은 선명하게 보여서 피규어 느낌이 나게"): 공용 피사계 심도 모듈(`depthOfField`)의 부드러운 길([lib/screenPass.md](../lib/screenPass.md) "피사계 심도의 부드러운 길")을 수채화 앞에 둔다 (수채화가 화면을 휘므로 깊이 모듈이 앞이다).
  - **초점** (`focus.ts`의 `PlanetFocus`): 화면 가운데에 놓인 땅이나 수면에 맞춘다. 카메라가 늘 행성 가운데를 보므로 높이 마당에서 바로 구하고, 앞을 지나는 구름에는 맞추지 않아 구름이 흐리게 지나간다. 산에서 바다로 넘어가면 초점 높이가 `focusEase`초에 걸쳐 따라간다.
  - **선명한 두께:** 초점에서 카메라 쪽 `focusFront`, 안쪽 `focusDepth`이고, 그 자리에서 화면에 보이는 높이의 반이 1이다. 다가갈수록 얇아지되 `focusKeep`(바탕 반지름 몫) 아래로는 얇아지지 않아 집과 나무가 함께 또렷하다. 조리개도 초점 거리를 따라 바꿔(처음 구도가 1배) 멀리서도 가까이서도 화면에서 흐려지는 모습이 비슷하다.
  - **화면 가장자리:** `edgeStart` 밖은 거리와 상관없이 `edgeWidth`에 걸쳐 `edgeBlur`만큼 더 흐리다 (틸트 시프트 렌즈). 가까이 다가가 땅이 평평해 보여도 가운데만 또렷하다.
  - **세기 바꾸기:** 전체는 `aperture`, 가장 흐린 곳은 `maxRadius`, 선명한 곳의 넓이는 `focusDepth`와 `edgeStart`다.
  - 옛 값은 행성 앞면에서 반지름의 0.45배 안쪽까지 모두 선명해 보이는 땅이 거의 다 들었고, 흐림도 화면 높이의 1.2%까지라 티가 나지 않았다.
- **저절로 돌기:** 끌거나 바퀴를 굴리지 않고 `idleDelay`초가 지나면 2초에 걸쳐 빨라져 `spin` 라디안/초로 돈다 (`OrbitCamera.turn`). 편집기가 열려 있으면 돌지 않는다. 시작 구도는 마을 쪽(좌우 0.5, 위아래 0.45 라디안)이다.
- **종이 결은 배경에만** (사용자 결정 "종이 질감은 배경에만 적용해줘"): 수채화의 종이 결·물감 가라앉음을 깊이가 지운 값 그대로인 배경에만 입힌다 (`grainBackgroundOnly`, 깊이를 가운데와 둘레 넷에서 읽어 테두리를 부드럽게 한다). 종이 비침(`wash`)과 붓 조각의 붓결은 행성 위에 그대로다.
## 편집기

- 개발 서버에서 편집 장면을 올린다: 손으로 놓은 소품(오브젝트 모드, [planet/objects.md](planet/objects.md) "소품"), 지형 붓(`sculpt`), 렌더 모드(실제·광원·와이어·노멀)를 밝힌다. 광원 보기는 공용 PBR 회색 흙이고, 와이어·노멀은 소품·숲·구름까지 장면 전체를 바꿔 그린다 (`GpuRenderModes`, [tools/editor/renderModes.md](../tools/editor/renderModes.md)).
- 붓 원과 닿는 점은 높이 마당에서 바로 구한다 (`rayHitSurface`). 칠하면 땅 메시를 다시 굽는다.
- 지형 도구의 **무작위 지형**은 해수면 튜닝 값(`sea.level`)에 맞춰 바다가 `SEA_FRACTION`(0.4, `objects/terrain.ts`)만큼 되게 뽑는다. 저장 지형도 이 몫이다: 바다가 너무 많다는 사용자 요청으로 0.55에서 줄였다 (2026-12-22, 땅 44% → 58%, 대륙 모양은 그대로 바닷가가 넓어졌다).

## 단계

| 단계 | 담는 것 |
|---|---|
| 1 | 구 땅, 도는 카메라, 해·둘레 빛, 높이 띠 색, 단색 바다, 지형 도구 붓 넷·되돌리기·저장·반영 |
| 2 (지금) | 코지한 수채화 모습 (2026-12-21 사용자 결정, PC 품질에 맞춘다). 편집 쪽: 압축 저장(형식 2), 무작위 지형, 울퉁불퉁 붓, 해상도 128. 보이는 쪽: 수채화 후처리, 얕은 물·물결·해안 거품, 보랏빛 그늘과 산 그림자 |
| 3 | 나무·집·바위를 표면에 놓기. 3-1 손으로 놓는 소품(2026.12.21-7), 3-2 저절로 자라는 숲 ([planet/objects.md](planet/objects.md)) |
| 4 (지금) | 디오라마 연출(위 "디오라마 연출": 구름 띠, 미니어처 흐림, 저절로 돌기, 종이 결은 배경에만. 받침대는 뺐다), 4-1은 2026.12.21-11. 4-2 메인 페이지 목록(`contents.json` "작은 행성")과 코드로 그린 미리 보기(`draw: planet`, [home/drawnPreview.md](home/drawnPreview.md)). 진짜 화면 그림은 로컬에서 찍어 바꾼다 |

## 함정

- 수채화·그림자·거품 값은 클라우드 세션에서 화면 없이 정했다. 로컬에서 보고 튜닝으로 맞춘다. 낮밤 경계에서 땅이 제 그림자에 얼룩지면 `shadow.normalBias`를 키운다.

- `terrain.json`이 깨지면 콘솔에 알리고 매끈한 구로 연다. 테스트(`planet.test.ts`)가 저장 파일을 읽어 본다.
- 바탕 반지름을 바꾸면 높이·해수면·붓 반지름·땅 색 높이 띠가 모두 그 단위라 함께 다시 맞춰야 한다.
