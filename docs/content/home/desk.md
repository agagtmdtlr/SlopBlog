# 책상 소품과 게임기

메인 페이지의 책상과 그 위 소품(게임기, 키보드, 마우스, 장패드, 디스크, 잡지, 시계, 물컵, 커피 머그잔, 스마트폰, 필기도구, 멀티탭·충전기, 게임 컨트롤러, 달력, 이어폰, 스피커, 컴퓨터 본체, 나무 라디오와 그 위 화분·카세트테이프, 본체 위 카세트테이프), 책상 앞 의자의 모양·리소스·놓임을 다룬다. 벽에 붙인 포스터와 벽걸이 에어컨은 [posters.md](posters.md), 물컵·머그잔은 [cups.md](cups.md), 게임 컨트롤러는 [gamepad.md](gamepad.md), 볼 마우스는 [mouse.md](mouse.md), 나무 라디오와 그 위 화분·카세트테이프, 본체 위 카세트테이프는 [radio.md](radio.md), 포켓 다이어리는 [diary.md](diary.md), 회전의자는 [chair.md](chair.md), 책상 밑 선풍기는 [fan.md](fan.md). [home.md](../home.md)에서 나눈 문서다.

- **기준:** main `966f8c7` (2026-12-13)
- **규칙:** [rules.md](../../rules.md)의 "컨셉"(실제 회사 이름·로고·캐릭터를 쓰지 않음), "리소스"

## 고칠 곳

- **자리:** 배치 파일 `handheld/layout.json`의 `objects`. 편집기 오브젝트 모드([objects.md](../../tools/editor/objects.md))에서 옮긴다. 종류 명세(이름, 옮길 축, 재질 슬롯)는 `handheld/deskLayout.ts`, 만들기·옮기기는 `look/deskNodes.ts`·`look/deskEditing.ts`. 책상(`studentDesk.ts`)은 고르기만 된다. 소품은 책상 끝(`DESK_EDGES`) 안에, 의자·선풍기는 방 벽(`ROOM`) 안 바닥에 둔다 (`handheld.test.ts`가 본다). 벽 포스터는 [posters.md](posters.md).
- **놓이는 곳:** 공간 표 `look/deskSpaces.ts` 하나가 놓이는 곳(책상 판 `desk`, 방 바닥 `room`, 뒤 벽 `wall`, 창 벽 `windowWall`, 오른쪽 벽 `rightWall`)마다 자리 좌표 → 판 좌표 바탕(`spaceBasis`)과 종류마다 받침(`DESK_PLACES`: 장패드·다이어리 윗면, 게임기 뒷면)을 둔다. 소품 자리(`deskPose`)와 편집기 판 행렬(`look/deskEditing.ts`)이 이 표를 함께 쓴다. three 없음.
- **재질:** 튜닝 `materials`의 슬롯(`<id><슬롯>`, 예 `keyboardKeys`). 그림은 두고 마감만 바꾼다. `original`이 코드의 재질이다.
- **재질 값 묶음:** 소품 재질은 three 없는 값 묶음(`handheld/look/homeMaterial.ts`의 `HomeMaterialSpec`, `homeMaterialSpec`)으로 짓고 `look/homeSceneMaterial.ts`가 scene 재질(공용 PBR)로 바꾼다 ([../../plans/webgpuPort/homePort.md](../../plans/webgpuPort/homePort.md) "재질 묶음"). 소품 파일은 값 묶음 함수(`businessCardSpec` 따위)를 둔다. 케이스(`look/caseMaterial.ts`)·책상 마감(`look/studentDesk.ts`의 `finishSpec`)·팔레트(`look/paletteAtlas.ts`)·게임기 플라스틱(`look/plastic.ts`)도 값 묶음 함수(`caseMaterialSpec`·`finishSpec`·`paletteSpec`·`plasticSpec`)를 거친다. 그리는 동안 바뀌는 색(천장 등 갓, 로봇 눈)은 `{ value }` 객체로 넘긴다.
- **옮긴 소품:** 포스트잇·명함·카세트·다이어리·책상·의자·화분·필기도구·게임 컨트롤러·에어컨·장패드·잡지·선풍기·웹캠·로봇·머그·물컵·시계·달력·전화·라디오·스피커·본체·키보드·마우스·포스터·세계 지도·디스크·멀티탭·모니터 스티커·천장 등은 모양까지 `handheld/look/`의 scene 노드 트리 한 벌이다 (three 길 거울 `graphics/homeThree.ts`는 WebGPU 포팅 단계 8d에 지웠다, [../../plans/webgpuPort/homePort.md](../../plans/webgpuPort/homePort.md) "소품 모양").
- **해진 느낌:** `look/homeMaterial.ts`의 재질 묶음(`WEAR_PROFILES`: 무광·유광 플라스틱, 도자기, 금속, 칠, 무늬목, 천, 종이, 유리, 고무, 필기구)마다 공용 PBR `wear`의 채널 무게를 준다 ([shading.md](../../lib/shading.md) "해진 느낌"). 재질 함수가 묶음을 고르지 않으면 표면 무늬로 고르고(`wearKindFor`), 무늬도 없으면 넣지 않는다 (방 벽·바닥·천장). 그림 한 장(`lib/shading/wearMap.ts`, 올리기는 `gpu/homeGpuScene.ts`)을 모든 소품이 함께 쓰고, 전체 세기는 튜닝 `wear.strength`(편집기 "해진 느낌")다.
- **공용 조각:** 캔버스 그림 텍스처는 `look/canvasImage.ts`의 `canvasImage`·`drawnImage`(`lib/texture` 그림, 색 공간 `srgb`·`linear`), 팔레트 그림(칸마다 색·거칠기·금속성, uv는 칸 가운데)과 그 재질은 `look/paletteAtlas.ts`, 소품마다 방 빛을 더 받는 배율 표 `ROOM_BOOST`는 `look/roomBoost.ts`. 새 소품도 값 묶음에 `roomBoost: ROOM_BOOST.<이름>`을 준다 (빛은 gpu 장면 `gpu/homeGpuScene.ts`가 채운다) ([lib/sceneLights.md](../../lib/sceneLights.md)). three 없는 그림 도우미는 `content/home/canvasArt.ts`(빈 캔버스 `newCanvas`, 글꼴 묶음 `FONT_STACKS`, `prefersReducedMotion`)이고, 씨앗 난수는 `lib/math/random`의 `createRandom`, 16진 색의 선형 값은 `lib/math/color`의 `linearHex`(three `Color`와 비트까지 같다)를 쓴다. 소품마다 따로 짓지 않는다 (2026-12-21 정리). 그림 칸을 면마다 붙인 판·상자(명함꽂이·카세트·다이어리·메모지)는 three 없는 `handheld/look/atlasBox.ts`(`atlasFace`·`atlasBox`), 둥근 네모 윤곽은 `look/roundedRect.ts`, 팔레트 uv 찍기는 `paletteAtlas`의 `paint`·`paintFlat`, 한 번 그리는 아틀라스 그림은 `canvasImage.ts`의 `drawnImage`다.
- **모양:** 각 파일의 대문자 상수(`KEYBOARD`, `MOUSE`, `DESK_MAT`, `CALENDAR`, `SPEAKER`, `COMPUTER`, `CLOCK`, `DISCS` …). 월드 1 = 9cm(게임기 몸체 너비).

## 종류

경로는 `src/content/home/handheld/look/` 기준이다 (모델 소품은 `graphics/gpu/homeModels.ts`가 짓는다).

| 소품 | 파일 | 요점 |
|---|---|---|
| 게임기 | `../graphics/gpu/homeModels.ts`(재질 값 `plastic.ts`), 모양은 `lib/handheld/` ([lib/handheld.md](../../lib/handheld.md)) | 아래 "게임기". x·y·돌림만 |
| 옛 키보드 | `keyboard.ts` | 101키, 키캡이 눌린다. 윗 케이스 테두리(`topCase`)에 키가 한 단 내려앉고, 키캡은 `capRest`만큼 떠 끝까지 눌러도 밑판에 닿지 않는다 |
| 볼 마우스 | `mouse.ts` | [mouse.md](mouse.md). 키보드 오른쪽, 버튼 둘이 눌린다 |
| 장패드 | `deskMat.ts` | 아래 |
| 디스크 무더기 | `discs.ts`, `discPile.ts` | 물리 없이 하나씩 떨어뜨려 쌓는다(`dropPile`). 잡지·게임기 위에 걸치므로 셋 중 하나를 옮기면 다시 쌓는다. 디스크 둘·케이스 넷에 실제 Wii 라벨·표지 사진(`handheld/disc-*`, `case-*`) |
| 잡지 | `magazine.ts` | 실제 잡지 표지 사진 `handheld/magazine-cover`. 마스트헤드는 블로그 제목 |
| 탁상 시계 | `clock.ts`, `../clockFace.ts` | 80년대 LED 시계, 기기 시각 `HH:MM`. 번트 오렌지 몸체·아이보리 버튼. 0.5초마다 읽어 바뀔 때만 다시 그린다 |
| 물컵 | `glass.ts` | 투명 물컵. 시계와 따로, 마우스와 달력 사이에 놓인다. 물낯에 얼음 세 조각이 뜬다. [cups.md](cups.md) |
| 커피 머그잔 | `mug.ts` | [cups.md](cups.md). 키보드 앞, 커피 위로 김이 오른다 |
| 스마트폰 | `phone.ts` | 아래. 머그 옆에 화면이 위로 눕혀 있고 잠금 화면에 기기 시각이 나온다 |
| 연필꽂이, 연필, 지우개 | `stationery.ts` | 아래 "필기도구". 연필꽂이는 창가 왼쪽, 연필·지우개는 다이어리 위 |
| 포켓 다이어리 | `diary.ts` | [diary.md](diary.md). 라디오 앞 오른쪽, 책상 앞 끝에 조금 걸친다 |
| 멀티탭·충전기 | `powerStrip.ts` | 아래. 책상 오른쪽 앞, 충전기가 꽂혀 있고 케이블이 감겨 묶였다 |
| 레트로 게임 컨트롤러 | `gamepad.ts` | [gamepad.md](gamepad.md). 책상 왼쪽 앞, 디스크 무더기와 이어폰 사이. 줄이 왼쪽으로 돌아 앞에 플러그가 눕는다 |
| 스탠드 달력 | `calendar.ts`, `../calendarPage.ts` | 아래 |
| 유선 이어폰 | `earphones.ts`, 모델 `../graphics/gpu/homeModels.ts` | 외부 모델 `handheld/earphones` (CC BY 4.0) |
| 스피커 한 쌍 | `speaker.ts` | 아래 |
| 컴퓨터 본체 | `computer.ts` | 아래 |
| 나무 탁상 라디오 | `radio.ts` | [radio.md](radio.md). 책상 왼쪽 창가, 누르면 배경 음악을 켜고 끈다 |
| 라디오 위 화분 | `plant.ts` | [radio.md](radio.md) "라디오 위 화분". 라디오 윗면 높이로 들어 올려 놓는다 |
| 라디오 위 카세트테이프 | `cassettes.ts` | [radio.md](radio.md) "라디오 위 카세트테이프 더미". 화분 옆, 라디오 윗면 높이 |
| 본체 위 카세트테이프 | `cassettes.ts` | [radio.md](radio.md) "본체 위 카세트테이프 더미". 본체 윗면, 큰 모니터 받침 오른쪽 뒤 |
| 명함꽂이와 내 명함 | `businessCard.ts` | [businessCard.md](businessCard.md). 마우스 오른쪽·물컵 앞, 명함 앞면이 카메라 쪽 |
| 포스트잇 더미 | `stickyPads.ts` | [stickyPads.md](stickyPads.md). 게임기와 명함꽂이 사이 장패드 위 |
| 공 모양 웹캠 | `webcam.ts` | [crtMonitor.md](crtMonitor.md) "공 모양 웹캠". 왼쪽 모니터 윗면 높이로 들어 올려 놓는다 |
| CRT 모니터 | `monitor.ts`, 모델·화면 `../graphics/gpu/homeModels.ts`·`homeScreens.ts` | [crtMonitor.md](crtMonitor.md) |
| 학생 회전의자 | `chair.ts` (가디건 모델 `../graphics/gpu/homeModels.ts`) | [chair.md](chair.md). 방 바닥(놓이는 곳 `room`)에 놓이고, 끌어서 돌린다 |
| 바닥 선풍기 | `fan.ts` | [fan.md](fan.md). 책상 밑 바닥, 누르면 켜고 끈다 |
| 액자 포스터 세 장 | `poster.ts`, `frames.ts` | [posters.md](posters.md) "액자 포스터". 뒤 벽(놓이는 곳 `wall`) |
| 타공판, 작은 액자, 벽시계, 늘어지는 화분 | `pegboard.ts`, `frames.ts`, `wallClock.ts`, `hangingPlant.ts` | [backWall.md](backWall.md). 모니터 뒤 벽(놓이는 곳 `wall`) |
| 창문 아래 벽의 액자·포스터·레코드·선반 둘·헤드폰·꼬마전구 | `windowWall.ts`, `windowWallArt.ts`, `windowWallShade.ts`, `stringLights.ts` | [windowWall.md](windowWall.md). 놓이는 곳 `windowWall` |
| 세계 지도 포스터 (지금은 놓지 않음) | `worldMapPoster.ts`, `worldMap.ts` | [posters.md](posters.md) |
| 벽걸이 에어컨 | `aircon.ts` | [posters.md](posters.md). 모니터 뒤 벽 위(놓이는 곳 `wall`) |

외부 사진·그림·모델은 모두 `credits.ts`의 `CREDITS`에 권리 표시가 있다.

## 책상

90년대 학생 책상 (`look/studentDesk.ts`, 2026-12-13 사용자 요청: 레트로 샘플 시트 여섯 후보에서 골랐다. 전에는 화면을 덮는 호두나무 판 한 장).

- **모양 (`DESK`):** 150 × 80cm 상판(두께 약 3cm), 높이 75cm. 둥근 갈색 PVC 테두리 상자 위에 참나무 무늬 라미네이트 판을 얹어 윗면 둘레에 PVC 띠가 보인다. 오른쪽 아이보리 서랍장(서랍 셋, 라미네이트 앞판, 갈색 손잡이), 왼쪽 옆판, 뒤 가림판. 뒤 끝은 벽에 붙고 아래는 장판이다 (`room`, 고르지 않음).
- **구도:** 메인 카메라에 상판 전체와 앞 모서리, 서랍장 윗부분이 걸친다. CRT 깊이(약 40cm)가 커서 모니터는 벽 쪽 뒤 줄에, 키보드·장패드와 작은 소품은 앞 30cm 띠에 모은다.
- **빛:** 그림(라미네이트·벽지·장판)은 캔버스로 그린다. 창빛 배율은 상판 `sunBoost`, 몸통 `bodyBoost`. PVC·서랍·옆판은 방 빛을 `fillBoost`배 받는다. 벽·바닥은 방(`look/deskRoom.ts`, [home.md](../home.md) "게임기와 책상 보기")에 있다.

## 게임기

- **모델:** 파츠 자리를 정면 그림 좌표(몸체 100 × 164)로 `layout.ts`에 적고 `toModel`로 옮겨 파츠(케이스, 테두리, 액정, 표시등, 제목, 십자, A·B, SELECT·START, 스피커, 렌즈)가 그대로 합쳐진다. 0.01배(몸체 너비 1). 책상 판은 36° 눕힌다(`POSE`). 상표·글은 없다.
- **구멍 (`lib/handheld/`의 `sockets.ts`, `model.ts`):** 버튼은 앞면 구멍에서 나온다: 테두리 → 입술 → 얕은 접시 → 버튼과 틈(`SOCKET.gap`)을 둔 벽 → 짙은 밑바닥(`depth`). 윤곽은 three.js 없는 점 목록이라 테스트가 겹침·틈·깊이를 본다.
- **함정:** 케이스 밀기의 둥근 깎기(`bevel`)는 `Shape.holes`에도 걸려 구멍이 좁아진다. 그래서 밀어 낸 몸체에서 앞 뚜껑만 빼고 같은 윤곽(같은 `curveSegments`)에 구멍을 뚫은 면을 끼운다(`lib/handheld/model.ts`).

## 장패드

키보드 밑 긴 천 장패드(`deskMat`, 슬롯 `deskMatPrint`), 리소스 없음. 약 77 × 39cm, 두께 3mm, 고무 옆면과 박음질 띠. 방 빛에 묻혀 인쇄면에 `printGain`을 곱한다.

- **그림 (`deskMatArt.ts`, 2026-12-13 사용자 요청: 지금 테마에 어울리는 일러스트로, 전에는 남의 일러스트 사진 리소스):** 창밖 노을과 같은 색의 바닷가 노을 풍경을 캔버스(2048 × 1038)에 도형으로 그린다. 오른쪽 마우스 자리에 아래를 줄무늬로 끊은 낮은 해와 물빛 줄, 왼쪽에 겹친 언덕과 창에 불 켜진 지붕 두 줄, 왼쪽 끝 전봇대에서 뻗은 처진 전선 셋과 그 위 새 셋, 앞 띠에 기와지붕과 그 위 오른쪽에 웅크린 고양이. 캔버스 위가 장패드 뒤다.
- **구도:** 키보드가 가운데 왼쪽(가로 0.12~0.72)을, 머그·스마트폰·게임기가 앞 띠(가로 0.35·0.54·0.72)를 덮으므로 볼거리는 키보드 밖 오른쪽과 뒤 띠에 둔다 (`DESK_MAT_ART`). 그림은 칠할 목록(`deskMatArt`)과 칠하기(`paintDeskMatArt`)로 나눠 `deskMatArt.test.ts`가 자리를 본다. 평균 밝기는 전 사진과 거의 같게 맞춰 `printGain`은 그대로다.

- 키보드 가운데와 머그잔·스마트폰 바닥 가운데가 장패드 위면 두께만큼 든다(`look/deskEditing.ts`의 `ON_MAT_KINDS`). 장패드를 옮기면 셋을 다시 놓는다. 다른 소품은 들지 않아 장패드 위에 두면 3mm 묻힌다.

## 스마트폰

머그잔 옆에 화면이 위로 보이게 눕힌 스마트폰(`phone`, 2026-12-13 사용자 요청: 스마트폰을 만들어 머그잔 옆에, 화면부가 보이게 눕혀서), 리소스 없음, 상표 없음. 케이스까지 약 7.1 × 14.7 × 0.9cm.

- **모양 (`PHONE`):** 바랜 라벤더색 무광 실리콘 케이스(둥근 모서리 판을 돌출해 가장자리를 둥글리고 옆 단추 셋을 합친 한 메시)에 검은 유리 한 장이 얹힌다. 원점은 폰 바닥 가운데, 돌림 0이면 화면 위쪽이 뒤(+y)다.
- **잠금 화면 (`drawLockScreen`):** 유리 판 전체가 캔버스 한 장이다. 둘레는 검은 테두리, 안쪽 둥근 화면에 노을 하늘 배경화면(별, 지는 해, 겹친 언덕), 상태 표시줄, 자물쇠, 날짜(`M월 D일 X요일`), 큰 시각(`HH:MM`, 24시간), 지금 재생 중 카드, 손전등·카메라 단추, 홈 막대를 그리고 옅은 유리 반사를 덮는다. 글자는 `lockText`(DOM 없음, 테스트). 시계 타이머(`handheldView.ts`)가 함께 읽어 분·날짜가 바뀔 때만 다시 그린다.
- **빛:** 케이스는 공용 PBR에 머그와 같은 `roomBoost`. 화면은 빛을 받지 않는 재질(`home.unlit`, 톤 매핑 없음)에 `screenGain`을 곱해 어두운 방에서도 켜진 화면으로 보인다. 책상에 빛을 내지는 않는다.
- **놓임:** 머그처럼 바닥 가운데가 장패드 안이면 장패드 두께만큼 든다. 장패드를 옮기면 다시 놓는다.
- **그리기:** 메인 그림에 케이스·화면 2개, 그림자 깊이 그림에 케이스 1개. 삼각형은 700개쯤이다.

## 필기도구

책상 왼쪽 창가의 빈 띠(디스크 무더기 왼쪽, 커튼 뒤 자락 앞)에 둔 필기도구 셋(2026-12-13 사용자 요청: 연필·펜·지우개 같은 필기도구와 연필꽂이), 리소스 없음, 상표·글자 없음. 종류는 `pencilCup`·`pencil`·`eraser`이고 따로 옮긴다. 연필·지우개가 있던 창가 자리에는 나무 라디오를 두었고([radio.md](radio.md) "놓임"), 연필·지우개는 라디오 앞 오른쪽 포켓 다이어리 표지 위에 놓인다(같은 날 사용자 요청, [diary.md](diary.md)).

- **연필꽂이 (`pencilCup`):** 위가 조금 넓은 청록 도자기 컵(지름 약 7.5cm, 높이 약 9cm, 입술 아래 크림색 띠, 안쪽 크림색)에 노란 연필 둘(하나는 촉을 아래로), 양쪽을 깎은 빨강·파랑 색연필, 흰 육각 볼펜(촉을 아래로), 남색 뚜껑과 쇠 클립의 파란 펜이 꽂혀 있다. 막대는 바닥에 닿는 점에서 입술 안쪽에 기대는 점으로 15~20°쯤 기운다 (`CUP_ITEMS`, `cupItemAxis`). 원점은 컵 바닥 가운데다.
- **연필 (`pencil`):** 눕혀 둔 쓰던 노란 연필(약 14cm). 육각 면 하나로 눕고 쇠 띠·분홍 지우개 끝과 깎은 나무·심이 있다. 원점은 연필 가운데 밑, 돌림 0이면 촉이 +x다.
- **지우개 (`eraser`):** 모서리가 둥근 흰 지우개(약 4.5 × 2.2 × 1.1cm)에 크림색 줄이 있는 파란 종이 띠를 둘렀다.
- **그리기:** 부품마다 색을 바꾸지 않고 4 × 4 팔레트 그림 한 장(`PALETTE`: 칸마다 sRGB 색, 거칠기, 금속성)을 색 그림과 거칠기·금속성 그림으로 쓰고 부품의 uv를 칸 가운데로 찍는다(`swatchUv`). 그래서 소품마다 메시 하나다: 메인 그림과 그림자 깊이 그림에 각각 그리기 호출 3개(연필꽂이 약 2,700, 연필 150, 지우개 320 삼각형). 그림은 셋이 함께 쓰고 재질은 소품마다 만든다 (추상화 보기가 재질을 갈아 끼우고 버린다). 칸끼리 섞이지 않게 `NearestFilter`이고, 연필꽂이 윤곽은 칸이 바뀌는 곳에 아주 조금 띄운 점을 하나 더 둔다(`cupProfile`). 방 빛은 `roomBoost`(1.1)배 받는다.
- **놓임:** 다이어리 표지 위면 표지 윗면에, 장패드 위면 머그처럼 장패드 두께만큼 든다. 연필꽂이 막대는 왼쪽으로 책상 끝을 조금 넘어 걸치고(높이에서), 뒤쪽 커튼 자락(판 좌표 y 1.0~3.6)은 바람에 방 쪽으로 약 14cm 나오므로 연필꽂이를 그보다 뒤로 옮기지 않는다. 오른쪽 뒤 스피커 쪽으로 옮기면 메인 카메라에서 스피커에 가린다.

## 멀티탭·충전기

책상 오른쪽 앞(명함꽂이 오른쪽, 달력 앞)의 흰 2구 멀티탭과 꽂힌 휴대폰 충전기(`powerStrip`, 2026-12-13 사용자 요청: 보낸 사진처럼 콘센트와 충전기 장비를 만들어 배치), 리소스 없음, 상표·글자 없음.

- **멀티탭 (`POWER_STRIP.strip`, `socket`):** 약 13.5 × 6 × 3.7cm. 아랫단 위에 조금 안으로 들어간 윗단을 얹은 두 단 몸체이고, 윗단을 뚫은 둥근 콘센트 구멍 둘(지름 약 3.6cm) 바닥에 핀 구멍 둘과 앞뒤 벽에 놋쇠 접지 집게가 있다. 몸체는 둥근 네모 판을 돌출한 것이고 구멍은 윗단 모양의 구멍(`Shape.holes`)이다.
- **충전기 (`charger`):** −x 구멍에 꽂힌 흰 충전기. 홈이 둘린 목이 구멍 바닥에서 올라오고 둥근 머리 위로 케이블 덮개가 나온다.
- **충전 케이블 (`cable`, `chargerCablePoints`):** 덮개에서 솟아 앞으로 넘어와 멀티탭 앞에 길쭉한 고리로 4번 감기고, 가운데서 검은 철사 끈으로 묶여 잘록하다. 감긴 끝은 왼쪽(−x)으로 풀려 나와 USB-C 머리로 끝난다. 길 점(DOM 없음, 테스트)을 잇는 곡선을 관으로 감쌌다.
- **멀티탭 전선 (`cord`, `cordPoints`):** +x 끝에서 나와 `cord.edge`(원점에서 1.25) 앞에서 책상 끝을 넘어 바닥(`ROOM.floor`)까지 늘어진 뒤 벽 쪽으로 눕는다. 지금 자리(x 8.3)에서 책상 오른쪽 끝에 맞춘 값이라, 멀티탭을 다른 곳으로 옮기면 전선이 허공에서 꺾인다. 옮기면 `cord.edge`도 고친다.
- **그리기:** 필기도구처럼 3 × 3 팔레트 그림(`PALETTE`)을 색·거칠기·금속성 그림으로 쓰고 uv를 칸 가운데로 찍어 메시 하나다. 메인 그림과 그림자 깊이 그림에 그리기 호출 각 1개, 삼각형 약 1만 개(대부분 감긴 케이블 관). 방 빛은 `roomBoost`(1.1)배.
- **놓임:** 장패드 위에 두면 머그처럼 두께만큼 든다. 실제 브라우저에서 아직 안 봤다 (2026-12-13): 물컵·달력과 닿으면 편집기에서 옮긴다.

## 스탠드 달력

왼쪽 모니터 앞의 ㅅ자 탁상 종이 달력(`calendar`, 슬롯 `calendarPaper`), 약 15 × 10cm, 리소스 없음. 맨 앞 장은 기기 날짜로 이번 달을 캔버스에 그린다(일요일 시작, 일 빨강·토 파랑, 오늘에 조금 투명한 빨간 체크). 날짜 칸 계산은 `calendarPage.ts`(DOM 없음, 테스트). 시계 타이머가 날이 바뀔 때만 다시 그린다. 종이에 `paperGain`, 방 빛에 `roomBoost`.

## 스피커

주인공 모니터 양옆의 90년대 스피커(`speakerLeft`·`speakerRight`, 종류 `speaker`, x·y·돌림만), 약 10 × 12 × 20cm, 리소스 없음. 타공 그릴(캔버스 + `mapBump`), 음량 손잡이, 초록 표시등, 고무 받침. 케이스는 모니터 값(`MONITOR.caseColor`·`caseFill`·`roomBoost`)을 그대로 써서 함께 바뀐다. 모니터·달력을 옮겨도 따라가지 않으므로 함께 옮긴다. 누르면 배경 음악을 켜고 끄며, 켜면 음량 손잡이(`knobPivot`)가 시계 방향으로 돈다 ([sound.md](sound.md) "음악").

## 컴퓨터 본체

주인공 모니터 밑에 깐 90년대 가로형 데스크톱 본체(`computer`, 2026-12-13 사용자 요청), 약 43 × 39 × 14cm, 리소스 없음. 앞판 오른쪽에 5.25" CD-ROM 칸과 3.5" 플로피 칸, 왼쪽에 빨간 7세그먼트 MHz 표시창(`COMPUTER.mhz`, 숫자 그리기는 `clockFace.ts`의 `digitSegments`), 표시등 셋(전원·터보 켜짐, HDD 꺼짐), 열쇠 구멍, 리셋·터보·전원 버튼, 아래 띠에 통풍 틈이 있다. 누르기 반응과 움직임은 없다.

- 케이스는 스피커처럼 모니터 값(`MONITOR.caseColor`·`caseFill`·`roughness`)을 쓴다. 재질 값은 둘이 함께 쓰는 `look/caseMaterial.ts`.
- **모니터와 함께 옮긴다:** 모니터는 `layout.json`에서 본체 높이(`COMPUTER.height`, 1.55)만큼 들어 올린 다섯째 값으로 본체 위에 따로 놓여 있다. 본체를 옮기면 모니터도 같은 만큼 옮긴다. 본체 앞면 바로 앞이 키보드 뒤끝이라 키보드를 뒤로 밀면 본체에 묻힌다.
