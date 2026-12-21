# WebGPU 포팅 단계 6: 메인 페이지 이식

[../webgpuPort.md](../webgpuPort.md) 단계 6의 마지막 콘텐츠, 메인 페이지(`src/content/home`, [../../content/home.md](../../content/home.md))를 gpu 길로 옮기는 계획과 결과다. 다른 콘텐츠의 결과는 [contentPort.md](contentPort.md).

## 정한 것

- **한 벌로 짓고 두 길에 잇기** (2026-12-21 사용자 "1번 한 벌로"): 소품을 three 없이 한 번만 짓고, 작은 짝 코드로 three 길과 gpu 길에 둘 다 붙인다. gpu 길에 따로 한 벌 더 짓는 안(약 1만 줄 늘어남)은 고르지 않았다. 그래서 지금 메인 페이지(three 길) 코드도 바뀌고, PR마다 three 길 화면이 그대로인지 지문으로 확인한다 (아래 "확인").
- **중복 정리 먼저** (2026-12-21 사용자 "정리 먼저 올려"): 메인 방 중복 코드 정리 계획의 A(도우미)·B(아틀라스 상자·팔레트 칠하기)는 #264(2026.12.22-1)로 먼저 들어갔다. C(재질 묶음)는 H1, 그림자 공통 코드는 H4, 공간 표는 H3에서 한다.
- 메인 페이지 파일은 한 번에 한 작업만 고친다 (정리와 이식이 같은 파일을 만진다).

## 층

| 폴더 | 무엇 | three |
|---|---|---|
| `handheld/look/` | 소품의 값·모양·그림: 재질 값 묶음(`homeMaterial.ts`)과 scene 재질 짝(`homeSceneMaterial.ts`), 빛 안 받는 재질 묶음(`homeUnlit.ts`), 아틀라스 상자(`atlasBox.ts`), 캔버스 그림(`canvasImage.ts`), 옮긴 소품의 scene 노드 트리 | 없음 |
| `handheld/graphics/` | three 길: 값 묶음을 three 재질로 바꾸는 짝(`homeMaterial.ts`), scene 노드 트리를 three 객체로 바꾸는 거울(`homeThree.ts`), 아직 옮기지 않은 소품 | 있음 |

아직 옮기지 않은 소품 파일은 값 묶음 함수(`xxxSpec()`)와 three 길 재질(`homeMaterial(xxxSpec())`)을 함께 둔다. 옮긴 소품은 아래 "소품 모양"처럼 `look/`에 한 벌만 있다.

## PR 나누기

계획서가 처음 잡은 3~4 PR보다 크다 (그림 코드 69파일 약 2만 줄). 차례대로 하나씩 병합한다.

| PR | 하는 일 | 상태 |
|---|---|---|
| H1 | 재질 값 묶음 한 벌 (정리 C): 소품마다 따로 있던 재질 감싸개를 묶음 하나로, 캔버스·값 그림을 three 없는 텍스처로 | #265 |
| H2 | 소품 모양 한 벌: 모양을 `lib/geometry`로, 소품을 scene 노드 트리로 짓고 three 짝이 바꾼다. 빛 안 받는 재질(화면·번짐) 묶음, 이어폰 glTF. 소품이 많아 여러 PR로 나눈다 (H2a 거울과 아틀라스 상자 소품 넷 #266, H2b 책상·의자·팔레트 #267, H2c 정적 소품 다섯 #268, H2d 움직이는 소품 다섯 #269, H2e 시계·달력·전화 #270, H2f 음악 기기·본체·키보드·마우스 #271, H2g 벽 포스터·디스크·멀티탭 #272, H2h 모니터 스티커·천장 등 #273. 방·창·창밖은 H3, 커튼은 H4) | #266~#273 |
| H3 | 방 구성: 책상 장면 트리·배치(`deskScene`·`spawnLayout`)를 scene 데이터로, 공간 표(정리 9) 하나로. H3a 공간 표 #274, H3b 방 벽·창·하늘 판 #275, H3c 장면 트리 | H3c 이 PR |
| H4 | 조명·그림자: 해 그림자·창 가림·화면 빛·천장 등·커튼 (그림자 공통 코드, 정리 6). H4a 공용 PBR에 빛 배율·환경 맵·창빛 가림 변형 #277, H4b 창빛 가림 그림 #278, H4c 노을 방 환경 #279, H4d 화면 빛 그림자 #280, H4e 커튼 #281 | #277~#281 |
| H5 | gpu 그리기: 메인 페이지 보기(`handheldView`)의 gpu 짝, 정적 묶기, `?engine=gpu`. H5a 방 장면·빛·그림자, H5b glTF 모델·움직임·카메라 조작 | H5a 이 PR |
| H6 | 후처리 체인: ssao·빛줄기·제목 카드·레트로·필름 느낌 | |
| H7 | 고르기·편집기 잇기, 문서 정리 | |

## 재질 묶음

`look/homeMaterial.ts`의 `HomeMaterialSpec`은 공용 PBR 옵션 이름을 따르는 값 묶음이다 (바탕색·거칠기·금속성·스스로 빛·표면 무늬·해진 느낌·그림·보풀 광택·불투명도·양면·깊이 쓰기·깊이 당기기). 빛은 모두 메인 방 광원 묶음(`HOME_LIGHTS`)에서 오고, 재질은 그 빛을 얼마나 받는지만 정한다:

- `roomBoost`: 방 빛(환경 맵) 배율 (그늘에 묻히는 소품을 띄우는 꾀, 소품별 값은 `materials.ts` `ROOM_BOOST`).
- `sunBoost`: 노을 창빛 배율 (책상·방·벽). three 짝이 `DUSK.sunColor × 배율`을 그리기마다 읽는 값으로 넘긴다.
- `slotted`: 편집기 재질 슬롯 재질이다 (무늬 코드를 늘 넣어 셰이더가 크므로 슬롯이 있는 소품만, 2026-12-15 휴대폰 트레이스).

해진 느낌 묶음 값(`WEAR_PROFILES`, 2026-12-13 사용자 요청)과 표면 무늬로 묶음을 고르는 표도 이 파일로 옮겼다. three 짝(`graphics/wear.ts`)은 모두가 함께 쓰는 그림 한 장과 튜닝 세기(`wear.strength`)를 붙인다. `homeMaterialSpec(옵션, 기본색)`은 16진 sRGB 색(`srgb`)과 표면 무늬로 고르는 해진 느낌, 잣대 9cm 기본값을 채운다.

그림은 `ImageTexture`(캔버스, `canvasImage`·`drawnImage`)나 `DataTexture`(니트 노멀 맵·마우스 손때)다. three 짝은 `linkThreeTexture`·`linkThreeDataTexture`로 그림 하나에 three 텍스처 하나를 짓고, 다시 그리면(`needsUpdate()`) 따라간다 ([../../lib/texture.md](../../lib/texture.md) "three와 짝"). 그리는 동안 바뀌는 색(천장 등 갓, 로봇 눈)은 `{ value }` 객체로 넘긴다.

scene 짝 `homeSceneMaterial(spec)`(`look/`)은 scene `Material`(공용 PBR 타입 `pbr`)을 짓고, 그림이 있으면 그 변형(`MAP`·`MAP_BUMP`·`METAL_ROUGH_MAP`·`NORMAL_MAP`·`SURFACE`·`WEAR`·`SHEEN`·`ALPHA_TEST`·`DOUBLE_SIDED`)을 켠다. 바뀌는 색은 `syncHomeSceneMaterial`이 다시 넣는다. 방 빛·해 배율과 해진 느낌 그림(이름표 `home.wear`)·세기는 광원 묶음이 gpu 길에 들어올 때(H4·H5) 잇는다.

아직 묶음 밖인 것: 직접 짠 TSL 셰이더(창밖·먼지·김·CRT, H4~H6).

## 소품 모양

옮긴 소품은 `look/<소품>.ts` 한 파일에 치수·그림·모양·재질 값 묶음과 scene 노드 트리 함수(`stickyPadsNode()` 따위)를 둔다. 모양은 `lib/geometry`(`Geometry`, `mergeGeometries`, 아틀라스 면 `atlasFace`·`atlasBox`)로 짓고, 메시 재질은 `homeSceneMaterial(값 묶음)`이다. three 길 파일(`graphics/desk<소품>.ts`)은 이름을 다시 내보내고 `homeThreeObject(노드)`로 three 객체를 받는 몇 줄만 남는다 (`createDeskStickyPads` 따위는 그대로라 장면 짜기는 안 바뀐다).

`homeThree.ts`는 공용 거울(`lib/scene/graphics/three.ts`의 `ThreeMirror`, [../../lib/scene.md](../../lib/scene.md) "three와 짝")에 재질 바꾸기를 끼운 것이다: scene 재질의 `userData.home`(값 묶음)을 `homeMaterial`로 바꾸고, 같은 scene 재질은 three 재질 하나를 함께 쓴다 (카세트 두 더미). 지오메트리는 `toThreeGeometry`로 바꾸며 three 빌더와 꼭짓점 차례가 같다. 움직이는 소품은 노드를 고치고 보기가 그리기 전에 `syncHomeThree()`를 부른다 움직이는 소품은 자세·색을 시각으로 정하는 함수를 scene 노드 쪽(`look/`)에 두고(선풍기 `FanMotion.pose`, 로봇 `pose`·`glow`, 웹캠 `blink`, 물컵 `iceTick`, 머그 `steamPose`), three 길은 지금처럼 그리기 직전(`onBeforeRender`)에 그 함수를 부른 뒤 그 노드만 옮긴다(`syncHomeThreeNode`). gpu 길은 프레임 고리에서 같은 함수를 부른다 (H5). 거울 밖 three 객체가 트리 안 노드나 재질을 쥘 때는 `homeThreeFind`·`homeThreeMaterialOf`를 쓴다 (의자 `swivel`을 three 길 보기가 돌리고, 불러온 가디건 단추가 의자 PVC 재질을 함께 쓴다).

glTF 모델(모니터 몸체, 이어폰, 게임기, 의자에 걸친 가디건)은 길마다 불러온다: three 길은 지금처럼 `GLTFLoader`로, gpu 길은 `lib/gltf`(`parseGlb`·`buildGltfScene`)로 같은 리소스를 읽어 scene 노드로 짓는다 (H5). 재질 값 묶음(`monitorCaseSpec` 따위)은 두 길이 함께 쓴다.

여러 소품이 함께 쓰는 짓기 도구도 `look/`에 scene 판이 있다: 책상 치수·마감 재질(`look/studentDesk.ts`의 `finishMaterial`)과 상자 묶음(`SceneParts`, 둥근 상자 저장본은 `cachedSceneGeometry`), 재질별 합치기(`look/chair.ts`의 `mergeByMaterial`), 팔레트 그림(`look/paletteAtlas.ts`). 아직 옮기지 않은 소품이 쓰는 three 판(`Parts`·`finish`·`paletteAtlas`)은 `graphics/`에 남고 그림(`paletteMaps`)과 값 묶음은 같은 것을 쓴다.

## 방 구성

메인 방 장면은 scene 노드 트리 한 벌로도 짓는다 (`look/deskNodes.ts`의 `deskSceneNodes`, three 없음). 눕힌 판(`root`) 아래 책상·방(벽·창·하늘 판·커튼 봉, 천장 등)과 배치 파일 차례의 소품이고, 소품 자리는 공간 표(`look/deskSpaces.ts`의 `deskPose`)가 정한다. 종류마다 노드를 짓는 표(`buildNode`)가 소품 노드 함수(`magazineNodes` 따위)를 부른다. glTF 모델 소품(게임기·모니터·이어폰)은 자리만 잡은 빈 노드이고 모델은 그리는 길이 불러 단다 (모니터 스티커는 붙어 있다). three 길(`graphics/deskScene.ts`)은 지금처럼 three 짝으로 짓고, 지문 도구가 두 트리의 소품·책상·방 월드 행렬이 같은지 견준다 (`tools/gpu/homeScene.gpucheck.ts`). gpu 길(H5)은 이 트리를 그리고, 소품 노드 함수가 돌려준 움직임 함수(선풍기 `FanMotion.pose` 따위)를 프레임 고리에서 부른다.

## 빛

메인 방 빛은 공용 PBR의 재질 값·변형으로 gpu 길에 잇는다 (`lib/shading/wgsl`의 `pbr` 타입, [../../lib/shading/wgsl.md](../../lib/shading/wgsl.md)). three 길 광원 묶음(`graphics/materials.ts`의 `HOME_LIGHTS`)과 같은 몫이다:

- **해:** 방향·색은 프레임 빛 묶음, 소품마다 받는 배율(`sunBoost`)은 재질 값 `lightScale`, 그림자는 해 그림자 기능(`ShadowFeature`).
- **창빛 가림 그림:** 변형 `LIGHT_MASK`. 그림 자리 행렬(`windowMaskMatrix`, 월드 → 창 면 uv)은 `look/homeLights.ts`에 있고 three 길 그림도 같은 행렬을 쓴다. 그림은 gpu 길 기능 `WindowMaskFeature`(`graphics/gpu/windowMaskFeature.ts`)가 그려 이름표 `HOME_LIGHT_MASK`에 단다.
- **방 빛:** 변형 `ENV_MAP`(환경 큐브 맵, 이름표 `HOME_ENVIRONMENT`). 큐브는 노을 방(`look/duskEnvironment.ts`: 벽 색, 노을 하늘을 비친 창, 뒤 벽 노을빛 자국, 화면 렌즈 반사띠 판)을 three 길은 장면으로 짓고 `CubeCamera`로, gpu 길은 광선으로 찾는 밝기 식(`enableDuskEnvironment`)으로 굽는다. 세기는 `HOME_ROOM` 세기 × 소품 배율(`roomBoost`)을 `syncHomeSceneMaterial`이 넣는다. 세기 0이면 하늘·땅 빛으로 돌아간다.
- **화면 빛·천장 등:** 판 광원(프레임 `panel*`). 화면 빛 그림자는 render 층 기능 `PanelShadowFeature`(판마다 원근 깊이 그림 한 층)를 `graphics/gpu/screenShadow.ts`의 `enableScreenShadow`가 켜고, 카메라 값·놓는 셈(`look/screenShadow.ts`의 `SCREEN_SHADOW_LOOK`·`screenShadowPose`)은 three 길과 같이 쓴다. 천장 등은 두 길 모두 그림자가 없다.

## 확인

정리와 이식은 three 길 화면을 바꾸지 않는 것이 기준이다. 메인 페이지 three 길은 아직 Dawn 비교 도구(`content.gpucheck.ts`)로 그리지 못해(창 가림·그림자 렌더 타깃·워커) 지문으로 견준다:

```
HOME_FP=/tmp/main.json npx vitest run -c tools/gpu/vitest.gpucheck.config.mjs tools/gpu/homeScene.gpucheck.ts   # main에서
HOME_FP=/tmp/pr.json   npx vitest run -c tools/gpu/vitest.gpucheck.config.mjs tools/gpu/homeScene.gpucheck.ts   # 브랜치에서
node tools/gpu/homeFingerprintDiff.mjs /tmp/main.json /tmp/pr.json
```

`homeScene.gpucheck.ts`는 Node에서 책상 장면(`createDeskScene`)을 짓고 셋을 해시로 뜬다 (날짜·시각 고정, GPU 없음):

- 노드 트리: 이름·종류·보임·그림자·그리는 차례·층·지역 행렬(Float64 비트), 지오메트리 속성·색인 배열(비트), 재질 기본 값.
- PBR 재질 옵션: `createPbrNodeMaterial`에 넘긴 옵션 전부 (수는 유효 숫자 7자리, GPU uniform이 float32라서. 텍스처는 그림 지문과 설정, 공유 uniform은 지금 값, 빠진 값과 `null`은 같게 본다).
- 그림: 2D 캔버스에 부른 그리기 호출 전부 (색·좌표·글자, 난수가 하나라도 다르면 잡힌다).

지문은 튜닝 값을 바꾸면 따라 바뀌므로 CI 시험이 아니라 손으로 견주는 도구다. 반투명·톤 매핑처럼 실제 GPU에서만 보이는 차이는 로컬에서 배포 버전을 열어 본다.

## 결과

**H1 재질 묶음.** PBR 소품 재질 감싸개(케이스·책상 마감·팔레트·게임기 플라스틱과 소품 파일마다의 `material()` 열일곱 곳)를 값 묶음 하나로 모았다. 지문은 두 곳만 다르고 둘 다 표기 차이다: 천장 등 갓과 로봇 눈의 스스로 빛을 three `Vector3` 대신 `{ value }` 객체로 넘긴다 (재질이 같은 객체를 참조해 그리기마다 읽는 것은 같다). 케이스 재질의 16진 색 → 선형 식이 셋에서 하나(`linearHex`, three `Color`와 같은 식)가 되어 바탕색의 끝자리(1e-11쯤)가 달라졌다 (float32 아래라 화면에 닿지 않는다).

**H2a 거울과 상자 소품.** scene 노드 트리 → three 객체 거울(`ThreeMirror`)과 포스트잇·명함·카세트·다이어리 넷을 `look/`으로 옮겼다. 지문은 main과 같다 (지오메트리 비트까지).

**H2b 책상·의자·팔레트.** 책상(상자 묶음), 의자(재질별 합치기, 걸친 옷 glTF는 three 길에서 불러 단다), 팔레트 그림과 화분을 옮겼다. 지문은 main과 같고, 재질을 짓는 차례(거울이 트리를 따라 짓는다)와 화분 법선 한 줄의 float32 끝자리(1e-5 아래, 회전 사원수 식)만 다르다.

**H2c 정적 소품 다섯.** 필기도구 셋·게임 컨트롤러(팔레트), 에어컨(재질별 합치기), 장패드·잡지(재질 슬롯은 three 길이 `homeThreeMaterialOf`로 거울이 지은 재질에 단다)를 옮겼다. 장패드 그림(`deskMatArt.ts`)도 `look/`으로. 지문은 main과 같다 (재질 차례, float32 끝자리 두 줄만).

**H2d 움직이는 소품 다섯.** 선풍기·웹캠·로봇·머그·물컵을 옮겼다. 빛 안 받는 재질 묶음(`look/homeUnlit.ts`, 웹캠 표시등·물컵 바닥 그늘, three 길은 `MeshBasicMaterial`)과 머그 김 재질 타입(`home.steam`, uniform 객체를 three 노드 셰이더가 그대로 함께 쓴다)을 더했다. 지문은 main과 같다 (지문 도구는 이제 행렬의 `-0`과 `0`을 같게 본다: 노드는 같은 값을 다시 넣으면 건너뛰어 `-0`이 `0`으로 남는다).

**H2e 시계·달력·전화.** 시각으로 그림을 다시 그리는 소품 셋을 옮겼다 (`update`는 scene 쪽 함수이고 그림은 `ImageTexture.needsUpdate()`로 three 텍스처가 따라간다). 숫자 창·잠금 화면·시계 숫자 빛 번짐은 빛 안 받는 재질 묶음이다 (더하기 섞기 `blending: 'additive'`를 더했다). 지문은 main과 같다. 지문 도구는 이제 PBR 재질 옵션을 장면을 다 지은 뒤에 뜬다 (거울이 재질을 늦게 지어, 그림을 칠한 뒤의 모습이 같으면 같다).

**H2f 음악 기기·본체·키보드·마우스.** 라디오·스피커(켜고 끌 때 움직임)·본체·키보드(키 누르기)·마우스(끌기·버튼)를 옮겼다. 모니터 크기·색 값(`look/monitor.ts`)과 케이스 재질(`look/caseMaterial.ts`)도 three 없는 쪽으로. 보기가 쥐는 three 메시(키캡·버튼)는 거울이 지은 것이고, 짝이 scene 노드로 되짚는다. 마우스를 끌 때 광선과 면을 만나게 하는 셈만 three 길에 남고, 선 관은 같은 배열에 정점을 다시 써 거울이 따라간다. 지문은 main과 같다.

**H2g 벽 포스터·디스크·멀티탭.** 포스터·세계 지도 포스터(둘레 소품, 지도 그림 `worldMap.ts`도 `look/`으로)·디스크 무더기(쌓기 `discPile.ts`, 기준 자리 값 `look/placement.ts`)·멀티탭을 옮겼다. 창·방 치수(`WINDOW`·`ROOM`)는 `look/room.ts`로 옮기고 `graphics/windowLight.ts`가 다시 내보낸다. 디스크를 다시 쌓으면 scene 노드 자리를 바꾸고 짝이 그 노드만 맞춘다. 지문은 main과 같다. 지문 도구는 이제 행렬을 1e-9로 반올림해 본다 (사원수를 짓는 셈 차례 차이로 마지막 자리가 다르다).

**H2h 모니터 스티커·천장 등.** 모니터 스티커·포스트잇(자리 `monitorDecals.ts`·그림 `monitorDecalArt.ts`·메시 `monitorDecalMesh.ts`)과 천장 등(`look/ceilingLight.ts`, 갓 빛은 재질이 `glow` 객체를 함께 참조)을 옮겼다. 이것으로 H2를 닫는다: 방 벽·창·창밖 풍경은 방 구성(H3), 커튼은 천과 창 가림이 얽혀 조명(H4)에서 옮긴다. 지문은 main과 같다.

**H3a 공간 표.** 놓이는 곳 넷(책상 판·방 바닥·뒤 벽·창 벽)의 바탕과 종류마다 받침(장패드·다이어리 윗면, 게임기 뒷면)을 `look/deskSpaces.ts` 표 하나로 모았다. 전에는 소품을 놓는 셈(`deskObjects.ts`의 `placeOnWall`·`placeOnFloor`…, `deskPlacement.ts`의 `windowWallBasis`)과 편집기 판 행렬(`deskScene.ts`)이 같은 바탕을 따로 적었다. 이제 소품 자리는 `deskPose`(three 없음)가 구하고 three 길은 `applyPose`로 옮기기만 한다. gpu 길은 같은 값을 `placeNode`로 scene 노드에 넣는다 (H5). 지문은 main과 같다.

**H3b 방 벽·창·하늘 판.** 방 벽·천장·바닥(`look/deskRoom.ts`), 미닫이 창(`look/window.ts`)과 창짝 자리·열린 몫(`look/sash.ts`, 창빛 가림 그림은 `watchWindowOpen`으로 따라간다), 커튼 봉, 창밖 하늘 판(빛 안 받는 재질 묶음)을 옮겼다. 커튼 자락과 창밖 풍경(직접 짠 흔들림 셰이더)은 three 길 짝(`graphics/deskRoom.ts`)이 붙이고, 그리는 차례가 전과 같게 커튼을 하늘 판 앞에 끼운다. 창을 끌어 여닫는 고르기 판만 three 길에 남는다 (고르기는 H7). 지문은 main과 같다.

**H3c 장면 트리.** 메인 방 장면을 three 없는 scene 노드 트리로 짓는 `deskSceneNodes`를 더했다 (위 "방 구성"). three 길은 그대로이고, 지문 도구가 두 트리에서 배치 파일의 소품마다, 책상·방·천장 등과 디스크 조각마다 월드 행렬이 같음을 확인한다 (`npm run test:gpu`, CI에는 Dawn이 없어 로컬에서 돈다).

**H4a 빛 변형.** 공용 PBR WGSL판에 해 배율(`lightScale`), 환경 큐브 맵(`ENV_MAP`, three 길 `envMap`과 같은 식), 직사광 가림 그림(`LIGHT_MASK`)을 더했고, 소품 scene 재질이 이것을 켠다 (위 "빛"). 창빛 그림의 해 방향·범위·행렬은 `look/homeLights.ts`로 옮겨 three 길도 같은 값을 쓴다. three 길 화면은 그대로다 (지문 같음). 변형마다 WGSL은 Dawn에서 컴파일된다 (`tools/gpu/materials.gpucheck.ts`).

**H4b 창빛 가림 그림.** 그림의 그릴 거리(창 구멍 캔버스, 커튼·잎·움직이는 창짝 그늘 층 삼각형)를 three 없는 `look/windowMask.ts`로 옮기고, gpu 길 render 층 기능 `WindowMaskFeature`가 three 길과 같은 차례(그늘 층 → 가로·세로 가우스 흐림 × 창 구멍)로 그린다. gpu 층 섞기에 곱하기(`multiply`)를 더했다. 두 길 그림은 줄 차례만 뒤집혀 같다 (`tools/gpu/windowMask.gpucheck.ts`, three는 렌더 타깃을 uv 위아래 뒤집어 읽는다). three 길 화면은 그대로다 (지문 같음).

**H4c 노을 방 환경.** 환경 큐브 맵의 노을 방 값(벽·천장·바닥 색, 창 밝기, 노을빛 자국, 반사띠 판 자리 `reflectionStripFrame`)을 three 없는 `look/duskEnvironment.ts`로 옮겨 three 길(`graphics/duskRoom.ts`)도 그 값으로 짓는다. gpu 길은 같은 방을 광선으로 찾는 밝기 식(`duskEnvironmentWgsl`)을 `EnvironmentCubeFeature`로 굽고(창 하늘 그림은 새 `images` 옵션으로 넘긴다) 이름표 `HOME_ENVIRONMENT`에 단다. 두 길 큐브는 면·밉마다 평균 상대 차이 1% 안이다 (`tools/gpu/duskEnvironment.gpucheck.ts`, 크기 32에서 0번 밉 0.009: 판 가장자리 픽셀). three 길 화면은 그대로다.

**H4d 화면 빛 그림자.** render 층에 판 광원 그림자 기능 `PanelShadowFeature`를 더했다 (패스 묶음 자리 7·8, 머리의 `panelShadow`, 공용 PBR `pbrPanels`가 판마다 곱한다, [../../lib/render/sceneReads.md](../../lib/render/sceneReads.md) "판 광원 그림자"). 하늘 가림의 층 깊이 패스를 `LayeredDepthPass`로 꺼내 같이 쓴다. 메인 방 화면 빛 그림자의 카메라 값과 놓는 셈은 three 없는 `look/screenShadow.ts`로 옮겨 three 길도 그 값으로 놓는다 (같은 점이 같은 그림 자리에 맺힌다, `screenShadow.test.ts`). gpu 길은 판과 바닥 사이 상자로 그림자를 확인했다 (`tools/gpu/panelShadow.gpucheck.ts`). 움직이는 동안의 소품을 빼는 판단(three 길 `ShadowCasterTracker`)은 그리기 길을 잇는 H5에서 `invalidate`로 맞춘다. three 길 화면은 그대로다.

**H4e 커튼.** 커튼 자락의 모양·바람·재질(`graphics/deskCurtain.ts`)과 면 결(`curtainWeave.ts`)을 three 없는 `look/curtain.ts`·`look/curtainWeave.ts`로 옮겨 방 노드에 단다 ([../../content/home/curtain.md](../../content/home/curtain.md) "두 길"). 소품 재질 값 묶음에 비침·커튼 가림 그림(이름표 `HOME_CURTAIN_MASK`, gpu 길 `graphics/gpu/curtainMask.ts`)·바뀌는 노멀 세기를 더했고, 공용 PBR WGSL판에 uv로 읽는 해짐(`wearUvScale`, three 길 `wear.uvScale`)을 더했다. three 길은 전에 늘려 둔 경계 구 대신 꼭짓점을 고칠 때마다 경계 구를 다시 잰다 (커튼 고운 격자 약 5천 점). 지문은 main과 같다. gpu 길은 `tools/gpu/curtain.gpucheck.ts`로 비침과 흔든 모양 다시 올리기를 봤다.

**H5a gpu 길 방 장면.** `?engine=gpu`면 메인 페이지가 `graphics/gpu/homeGpuScene.ts`로 three 없는 장면 트리(`deskSceneNodes`)를 그린다. 빛은 three 길 광원 묶음과 같은 값이다: 노을 창빛과 그 그림자(`ShadowFeature`, 2048², 둘레 반지름 17), 창빛 가림 그림(`WindowMaskFeature`, 커튼 그늘 포함), 노을 방 환경 큐브(`enableDuskEnvironment`), 모니터 화면 빛 둘과 천장 등(판 광원)과 화면 빛 그림자, 커튼 비침 그림, 해진 느낌 그림(같은 저장본, 상자 거르기 밉맵). 빛 안 받는 재질 묶음은 새 재질 타입 `home.unlit`(three `MeshBasicMaterial`처럼 선형 색·톤 매핑 고르기), 커피 김은 `home.steam`(TSL판과 같은 식)으로 그린다 (`graphics/gpu/homeTypes.ts`). 아직 없는 것: glTF 모델(게임기·모니터·이어폰·가디건), 소품 움직임·카메라 조작(H5b), 화면 그림(CRT·로파이, 그동안 화면 빛은 꺼진 화면의 옅은 푸른빛), 반사띠 판(게임기 액정 자리가 필요), 창밖 풍경, 후처리(H6), 고르기·편집기(H7). 메인 페이지 콘텐츠가 three 길 코드를 정적으로 가져와 gpu 길도 three 코드를 받는다 (three 길을 지울 때 함께 푼다). Node에는 캔버스 그림이 없어 가짜 GPU로 장면을 짓고 그려 본다 (`tools/gpu/homeGpu.gpucheck.ts`: 오류 없음, 그리기 312, 깊이·창빛·환경 패스). DOM 흉내는 지문 도구와 함께 `tools/gpu/fakeDom.ts`로 뺐다. 새 WGSL 두 벌은 Dawn에서 컴파일된다. 실제 화면은 로컬 브라우저에서 `?engine=gpu`로 본다.
