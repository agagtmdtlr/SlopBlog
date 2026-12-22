# 메인 페이지 이식 결과

[homePort.md](../homePort.md)의 PR마다 한 일과 확인. 그때의 기록이라 three 길 파일(`handheld/graphics/`의 three 파일, `shaders/`)과 `?engine=gpu`가 나온다. 둘 다 단계 8d에 지웠고 지금 메인 페이지는 gpu 길 하나다 ([../finishPort.md](../finishPort.md) "8d 결과").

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

**H4d 화면 빛 그림자.** render 층에 판 광원 그림자 기능 `PanelShadowFeature`를 더했다 (패스 묶음 자리 7·8, 머리의 `panelShadow`, 공용 PBR `pbrPanels`가 판마다 곱한다, [../../lib/render/sceneReads.md](../../../lib/render/sceneReads.md) "판 광원 그림자"). 하늘 가림의 층 깊이 패스를 `LayeredDepthPass`로 꺼내 같이 쓴다. 메인 방 화면 빛 그림자의 카메라 값과 놓는 셈은 three 없는 `look/screenShadow.ts`로 옮겨 three 길도 그 값으로 놓는다 (같은 점이 같은 그림 자리에 맺힌다, `screenShadow.test.ts`). gpu 길은 판과 바닥 사이 상자로 그림자를 확인했다 (`tools/gpu/panelShadow.gpucheck.ts`). 움직이는 동안의 소품을 빼는 판단(three 길 `ShadowCasterTracker`)은 그리기 길을 잇는 H5에서 `invalidate`로 맞춘다. three 길 화면은 그대로다.

**H4e 커튼.** 커튼 자락의 모양·바람·재질(`graphics/deskCurtain.ts`)과 면 결(`curtainWeave.ts`)을 three 없는 `look/curtain.ts`·`look/curtainWeave.ts`로 옮겨 방 노드에 단다 ([../../content/home/curtain.md](../../../content/home/curtain.md) "두 길"). 소품 재질 값 묶음에 비침·커튼 가림 그림(이름표 `HOME_CURTAIN_MASK`, gpu 길 `graphics/gpu/curtainMask.ts`)·바뀌는 노멀 세기를 더했고, 공용 PBR WGSL판에 uv로 읽는 해짐(`wearUvScale`, three 길 `wear.uvScale`)을 더했다. three 길은 전에 늘려 둔 경계 구 대신 꼭짓점을 고칠 때마다 경계 구를 다시 잰다 (커튼 고운 격자 약 5천 점). 지문은 main과 같다. gpu 길은 `tools/gpu/curtain.gpucheck.ts`로 비침과 흔든 모양 다시 올리기를 봤다.

**H5a gpu 길 방 장면.** `?engine=gpu`면 메인 페이지가 `graphics/gpu/homeGpuScene.ts`로 three 없는 장면 트리(`deskSceneNodes`)를 그린다. 빛은 three 길 광원 묶음과 같은 값이다: 노을 창빛과 그 그림자(`ShadowFeature`, 2048², 둘레 반지름 17), 창빛 가림 그림(`WindowMaskFeature`, 커튼 그늘 포함), 노을 방 환경 큐브(`enableDuskEnvironment`), 모니터 화면 빛 둘과 천장 등(판 광원)과 화면 빛 그림자, 커튼 비침 그림, 해진 느낌 그림(같은 저장본, 상자 거르기 밉맵). 빛 안 받는 재질 묶음은 새 재질 타입 `home.unlit`(three `MeshBasicMaterial`처럼 선형 색·톤 매핑 고르기), 커피 김은 `home.steam`(TSL판과 같은 식)으로 그린다 (`graphics/gpu/homeTypes.ts`). 아직 없는 것: glTF 모델(게임기·모니터·이어폰·가디건), 소품 움직임·카메라 조작(H5b), 화면 그림(CRT·로파이, 그동안 화면 빛은 꺼진 화면의 옅은 푸른빛), 반사띠 판(게임기 액정 자리가 필요), 창밖 풍경, 후처리(H6), 고르기·편집기(H7). 메인 페이지 콘텐츠가 three 길 코드를 정적으로 가져와 gpu 길도 three 코드를 받는다 (three 길을 지울 때 함께 푼다). Node에는 캔버스 그림이 없어 가짜 GPU로 장면을 짓고 그려 본다 (`tools/gpu/homeGpu.gpucheck.ts`: 오류 없음, 그리기 312, 깊이·창빛·환경 패스). DOM 흉내는 지문 도구와 함께 `tools/gpu/fakeDom.ts`로 뺐다. 새 WGSL 두 벌은 Dawn에서 컴파일된다. 실제 화면은 로컬 브라우저에서 `?engine=gpu`로 본다.

**H5b 모델 소품.** gpu 길이 모델 소품을 단다 (`graphics/gpu/homeModels.ts`): 게임기는 공용 모델의 scene 판(`createHandheldScene`)에 이 방의 피부(플라스틱 `plasticSpec`, 액정·제목 스티커는 빛 안 받는 그림. 액정은 아직 빈 초록 바탕), CRT 모니터(모니터마다 한 벌, 케이스 `monitorCaseSpec`, 화면 유리는 꺼진 화면), 이어폰(모델에 든 바탕 그림), 의자에 걸친 가디건(니트 셋과 의자 PVC 단추, 의자 `swivel`에 단다). 모델은 `lib/gltf`로 읽고 노드 이름으로 재질을 고르며, 다 불러오면 해·화면 빛 깊이 그림을 다시 그린다. 재질 값은 three 없는 곳으로 옮겨 three 길도 같은 값을 쓴다 (지문 같음, 가디건 재질은 three 길도 `garmentFinishes`를 쓴다). 장면 트리의 의자 소품은 `chair` 노드를 함께 준다. 확인은 가짜 GPU에 작은 GLB를 내 모델이 제자리에 달리고 이름대로 재질이 입혀지는지 본다 (`tools/gpu/homeGpu.gpucheck.ts`). 실제 모델은 R2에 있어 Node에서는 못 읽었다.

**H5c 움직임과 카메라.** 소품의 저절로 하는 움직임을 소품 노드마다 `animate(frame)`로 모았다 (`look/deskNodes.ts`의 `PropFrame`: 지난 시간·페이지 시계·시각·깜빡임·카메라 자리). 키보드·마우스·스피커·라디오 단추, 시계·달력·전화 화면, 선풍기 날개, 머그 김(카메라 쪽으로 돈다), 로봇 자세·눈빛, 웹캠 표시등이다. gpu 길 프레임 고리(`HomeGpuScene.update`)가 이것과 게임기 단추·창짝을 부른다. 메인 카메라는 `graphics/gpu/homeCamera.ts`의 `HomeCamera`가 three 길 `holdCamera`와 같은 셈(지금 구도 × Euler YXZ 흔들림, 보는 쪽으로 숨)으로 손떨림과 포인터 쪽 고개를 더하고, 움직임 줄이기면 구도 그대로 둔다. 돌림이 three 길과 같은지는 `homeCamera.test.ts`가, 프레임마다 소품이 움직이는지는 `tools/gpu/homeGpu.gpucheck.ts`가 본다. 누르기·끌기(창짝·의자·마우스)는 고르기와 함께 H7에서 잇는다.

**H6a 후처리 체인.** gpu 길이 메인 페이지 후처리를 단다 (`graphics/gpu/homePost.ts`, three 길 `shaders/screenPasses.ts`의 짝): 순서는 튜닝 `post.chain`(SSAO → 창 틈새 빛줄기 → 제목 카드 → 레트로 열화 → 필름 룩), `?post=off`·`?retro=off`, 내부 해상도 `post.renderScale`이고 편집기에서 바꾸면 따라간다 (`connectHomePost`). 모듈은 render 층 gpu판(`lib/shading/post/gpu`)이다. 빛줄기는 gpu 창빛 가림 그림을 빛 상자(`LIGHT_SHAFT_BOX`, three 없는 `look/homeLights.ts`로 옮겼다)로 읽고, 색은 튜닝 `windowSun`을 프레임마다 따른다. 제목 카드는 글꼴을 다 불러오면 그린다. 제목을 가리는 로봇 그림은 아직 없어 gpu 길에서는 제목이 로봇 위에 덮인다 (H6b). 확인은 가짜 GPU로 체인의 셰이더가 모두 장면 뒤에 그려지는지 본다 (`tools/gpu/homeGpu.gpucheck.ts`).

**H6b 제목 가림.** gpu 길에서도 모니터 위 로봇이 제목 글자를 앞에서 가린다 (three 길 `titleMask.ts`의 짝 `graphics/gpu/titleMaskFeature.ts`). render 층 깊이 보기에 `only`(고른 노드만 그린다, 그림자를 드리우지 않아도)를 더해 로봇 메시만 메인 카메라로 깊이 그림 한 장에 그리고, 제목 카드 gpu판이 그 깊이 그림을 가림으로 읽는다 (`maskIsDepth`: 지운 값 1이 아닌 자리의 글자를 지운다). 가리는 메시는 장면 트리의 로봇 소품이 `titleMask`로 준다. 확인은 Dawn으로 깊이 가림 셰이더가 글자를 지우는지(`tools/gpu/post.gpucheck.ts`), 가짜 GPU로 로봇 깊이 보기와 깊이 가림 제목 카드가 그려지는지(`homeGpu.gpucheck.ts`), `only` 보기가 고른 노드만 담는지(`render.test.ts`) 본다.

**H6c 창밖 풍경.** 창밖 이웃 지붕·건물·전봇대·전깃줄과 나뭇가지·잎의 모양, 흔들림, 잎 그늘 셈을 three 없는 `look/outside.ts`로 옮겼다 (`lib/geometry`, three 길 `outsideView.ts`는 이것을 three 지오메트리로 바꿔 쓴다, 지문 같음. `lib/math` `Vector3`에 three와 같은 식의 `negate`·`applyAxisAngle`을 더했다). gpu 길은 `graphics/gpu/homeOutside.ts`의 재질 `home.outside`(TSL판과 같은 식의 WGSL: 노을빛·잎 비침·잎맥·나무껍질 결·불 켜진 창·하늘 판 색으로 옅어지는 안개, `BRANCH`면 가지·잎 흔들림)로 그리고, 꼭짓점 값은 gpu 층 의미 자리(색+창 시드, uv, uv1 잎·출렁임, tangent 굽힘·떨림·씨앗)로 묶는다. 잎 그늘(잎 테두리 점만 CPU로 옮긴 것, 초당 12번까지)은 커튼 그늘과 합쳐 창빛 가림 그림에 넣는다. 확인은 naga로 재질 변형이 컴파일되는지(`materials.gpucheck.ts`), 가짜 GPU로 창밖 재질이 그려지고 잎 그늘이 들어가는지(`homeGpu.gpucheck.ts`) 본다.

**H6d 모니터 화면.** gpu 길 모니터 화면을 `graphics/gpu/homeScreens.ts`의 `MonitorScreen`이 맡는다 (three 길 `deskMonitor.ts`의 화면·빛 번짐 짝): 화면 그림(4:3로 가운데를 잘라 그린 640×480 캔버스, 로파이 같은 픽셀 그림은 그 캔버스를 가장 가까운 픽셀로)을 CRT 재질 `home.crt`(TSL판과 같은 식, 주사선·RGB 무늬·번지는 빛·유리 광택·바꿀 때 번쩍임)로 화면 유리에 바로 그린다. three 길은 렌더 타깃에 그린 뒤 입히므로 RGB 무늬는 화면 그림 픽셀 칸으로 잰다. 화면 평균색이 화면 빛 색과 책상 빛 번짐 판 색이 된다 (평균색 셈은 three 없는 `look/screenColor.ts`로 옮겼다). 옆 모니터는 로파이 반복 그림을 띄우고, 주인공 모니터는 플레이 버튼을 켠 빈 화면이다 (콘텐츠 미리 보기는 고르기와 함께 H7). 확인은 naga로 재질 컴파일, 가짜 GPU로 화면 둘이 달리고 모델 유리에 CRT 재질이 입혀지는지 본다.

**H7a 페이지 흐름.** gpu 길도 three 길과 같은 메인 페이지 흐름(`handheldPage.ts`: 콘텐츠 목록·액정 그림과 넘기기·모니터 미리 보기·음악·효과음·로딩 막·콘텐츠 틀)을 쓴다. 페이지가 보기를 짓는 길을 받게 했다 (`HandheldViewFactory`: three 길 `threeHandheldView`, gpu 길 `graphics/gpu/homeGpuView.ts`의 `createGpuHandheldView`). gpu 보기는 `HandheldView`를 장면에 잇는다: 액정을 다시 그리면 액정 그림을 다시 올리고, 미리 보기는 주인공 모니터 화면(H6d)에, 음악은 스피커·라디오 노드(`deskNodes.ts`의 `music`)에, 키보드 단추는 게임기 단추에 잇는다. 그리기는 실행 틀이 하므로 `draw`는 장면을 한 프레임 나아가게만 한다. 콘텐츠 틀 덮기·탭 감시는 두 길이 함께 쓴다 (`index.ts`의 `watchHome`). 장면 속 물건을 누르고 끄는 입력은 H7b다. 확인은 가짜 GPU로 보기가 액정·미리 보기·음악·단추를 잇고 멈춤을 따르는지 본다.

**H7b 장면 누르기·끌기.** gpu 길에서도 장면 속 물건을 누르고 끈다. `graphics/gpu/homeTouch.ts`가 화면 자리의 광선으로 누를 수 있는 메시만 골라(three 길처럼 다른 소품은 가리지 않는다) 게임기 단추·화면, 모니터 화면(플레이 버튼·화면 자리)·아래 띠 버튼, 키캡, 마우스, 스피커·라디오, 로봇, 선풍기, 의자, 창 고르기 판을 가리고, `graphics/gpu/homeInput.ts`가 three 길 `handheldView.ts`와 같은 포인터 손짓(누르는 순간 동작, 화면은 뗄 때 밀기·누르기 가리기, 마우스·의자·창 끌기, 옆 모니터 포인터와 머그, 말풍선 안내)을 잇는다. 두 길이 함께 쓰는 것: 손짓 문턱 값과 창 끌기 셈(`touchGestures.ts`), 모니터 버튼 자리(`look/monitor.ts`의 `MONITOR_BUTTONS`), 소품 노드의 누르기 손잡이(`deskNodes.ts`의 `pickables`·`keyboard`·`mouse`·`fan`·`robot`), 마우스 끌기 셈(`look/mouse.ts`의 `mouseGrab`, three 길은 아직 제 셈을 쓴다), 창 고르기 판 모양(`look/window.ts`의 `windowHandleGeometry`). lib에는 닿은 곳의 꼭짓점 값 읽기(`attributeAt`, 화면 uv)와 메시 고르기(`lib/scene`의 `intersectMeshes`)를 더했다. H7a에서 빠졌던 것도 고쳤다: 메인 페이지 캔버스를 4:3 틀에 넣지 않아 gpu 길 그림이 보이지 않았다. 확인은 가짜 GPU와 포인터 사건 흉내로 단추·키캡·선풍기 소리와 동작, 마우스·의자·창 끌기가 장면에 적히는지 본다 (`tools/gpu/homeGpu.gpucheck.ts`). 지문은 main과 같다.

**H7c 편집기 창구.** gpu 길에서도 편집기가 메인 방을 다룬다 (`homeGpuView.ts`의 `connectHomeEditing`). 편집 대상·놓이는 곳·고르기 상자·배치 값 따라가기는 three 없는 `look/deskEditing.ts` 한 벌이다 (three 길과 같은 id·판 행렬·상자 셈, 장패드·다이어리·잡지를 옮기면 얹힌 것을 다시 놓는다. 장패드·다이어리 위 종류 목록은 three 길 `deskScene.ts`도 이것을 쓴다). 고르기는 픽셀 그림 대신 광선이 닿는 소품을 가까운 것부터 준다 (화면 빛 번짐 판처럼 고르지 않는 효과는 뺀다). 편집기 자유 카메라는 장면 카메라를 그 자리로 바꾸고, 그동안 말풍선 안내는 띄우지 않는다. 확인은 가짜 GPU로 편집 대상 목록·고르기·배치 값 바꾸기·자유 카메라를 본다.

**메인 페이지 마무리.** `?engine=gpu` 메인 페이지는 three 길과 같은 장면·빛·그림자·후처리·화면·창밖·페이지 흐름·누르기·편집기 창구를 갖췄다. three 길 화면은 H1부터 H7c까지 지문이 main과 같다. 남은 것 (단계 7·8로 넘긴다): 실제 브라우저에서 두 길 견주기와 프로파일러 숫자, 편집기 렌더 모드(광원·와이어·노멀), 게임기 액정 반사띠, three 길 마우스 끌기를 `mouseGrab` 한 벌로, gpu 길 번들에서 three 코드 빼기 (`index.ts`가 페이지를 정적으로 가져와 three 길 보기도 함께 받는다).


**gpu 길 화면 맞추기** (2026-12-22, 사용자가 두 길 캡처를 견줌: gpu 길이 밝고 바래고 접지 그림자가 약함). 로컬 브라우저로 두 길을 같은 구도에서 견주어 세 가지를 고쳤다. three 길 코드는 그대로다.

- **톤 매핑:** gpu 길이 `render.tone`을 넣지 않아 기본 ACES(노출 1)로 그렸다. 이제 `HomeGpuScene.applyLights`가 프레임마다 튜닝 `toneMapping`(AgX·노출·채도·대비)을 넣는다 (three 길 `watchToneMapping`의 짝). 색감·플라스틱 광택·장패드·로봇 채도가 이것으로 맞았다.
- **제목 그림 색 공간:** three 길 제목 그림은 sRGB 텍스처라 하드웨어가 선형으로 바꾼 뒤 제목 카드 셰이더가 한 번 더 `srgbToLinear`한다 (그래서 짙은 노랑). gpu 길도 그림을 `srgb`로 올려 같은 색이 된다.
- **더하기 섞기:** gpu `additive`는 one·one이라 알파를 무시해, 모니터 앞 빛 번짐 판(흰 바탕에 알파 그라데이션)이 통째로 푸르스름한 판이 되어 책상 앞을 덮었다 (접지 그림자가 약하고 장패드가 바래 보인 원인). `home.unlit`에 `additive` 값을 두어 더하기 섞기면 색에 알파를 곱한다 (three `AdditiveBlending`의 src-alpha·one, 시계 숫자·라디오 빛 번짐도 같다). 공용 `additive`는 다른 콘텐츠가 써서 그대로 둔다.

후처리를 끈 두 길(`?post=off`)은 거의 같다. 남은 작은 차이(로봇·오른쪽 구석이 조금 밝음, 창 옆 벽 무늬가 조금 또렷함)는 후처리 체인에서 나며, 사용자가 정확히 맞출 필요는 없다고 해 두었다.
