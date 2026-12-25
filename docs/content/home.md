# 메인 페이지

<!-- 색인: 메인 페이지 | `content/home/`, `contents.json`, 미리 보기, 게임기·CRT·책상 소품, 콘텐츠 틀, 링크 지도, 배경 음악 -->

사이트 첫 화면인 진입 콘텐츠 `home`(`src/content/home/`)과, 모든 콘텐츠 작업이 함께 쓰는 콘텐츠 목록·미리 보기 절차를 다룬다.

- **기준:** main `bf595aa` (2026-12-13)
- **규칙:** [rules.md](../rules.md)의 "컨셉"(첫 화면), "구조"(가져오기·콘텐츠 틀), "완료 조건"(미리 보기 최신화)

보기는 해 질 녘 방(벽으로 감싸고 왼쪽 벽에 창) 책상 위 3D 장면 하나다. 주인공은 CRT 모니터 두 대([home/crtMonitor.md](home/crtMonitor.md), 주인공 모니터 위에 제목 글자 끝을 앞에서 가리는 큰 태엽 양철 로봇, 왼쪽 모니터 위에 공 모양 웹캠, 왼쪽 모니터 화면은 로파이 반복 그림, 겉면에 스티커·포스트잇)이고, 휴대용 게임기와 소품은 책상 위에 있다([home/desk.md](home/desk.md)). 벽에는 포스터를 붙이고 모니터 뒤 벽 위에 에어컨을 달았다([home/posters.md](home/posters.md)). 모니터 뒤 벽은 나무 널에 타공판·액자·시계·화분을 걸고 간접 조명 띠를 둘렀다([home/backWall.md](home/backWall.md)). 창문 아래 벽은 액자·포스터·레코드와 선반 두 개로 채웠다([home/windowWall.md](home/windowWall.md)). 벽 아래쪽은 창 벽·뒤 벽·오른쪽 벽을 이어 두른 스카이라인 벽화다([home/wallMural.md](home/wallMural.md)). 수치는 코드 상수와 튜닝이 기준이다.

## 흐름

```
/ (?content= 없음)
 └ main.ts: 노을 표지 로딩 화면을 먼저 띄운다 (bootCover.ts)
 └ 실행 틀이 등록부에서 콘텐츠 home만 받아 연다 (씬 코드는 받지 않는다)
    └ handheldPage.ts: 목록·액정·입력. 3D 장면은 WebGPU 길이 짓는다 (handheld/graphics/gpu/)
 ├ open.content → ?content=<id>: 콘텐츠 틀(iframe)에 띄운다
 └ open.youtube / open.url → 새 탭
틀 안 "메인으로" → 부모에 알림 → 틀을 닫고 메모리에 남은 메인 페이지를 다시 보인다
```

- 메인 페이지도 콘텐츠 하나다 (결정 R5, [architecture.md](../engine/architecture.md)). 다른 콘텐츠와는 주소로만 이어지고, `src/layers.test.ts`가 서로 가져오지 않는지 본다.
- `index.ts`: 게임기 보기(gpu 장면)를 render 층 창구에 더하고 `render`에서 카메라·빛을 돌려주면 실행 틀이 그린다 (`graphics: { antialias: false, powerPreference: 'default', optional: true }`). 놀이 상태는 바로 `playing`, 틀이 덮은 동안 `paused`. 그리기는 WebGPU 하나다 (three 길은 WebGPU 포팅 단계 8d에, 직접 그리던 `draw`는 8e에 지웠다). WebGPU가 없어도 열고(`graphics.optional`) 그래픽 없이 액정 그림만 평면으로 보인다 (알림은 띄우지 않는다).
- 오른쪽 아래 ©가 외부 저작물 목록(`credits.ts`의 `CREDITS`)을 연다. 외부 리소스를 더하거나 빼면 고친다.

## 파일

경로는 `src/content/home/` 기준이다. 테스트 프로젝트는 `home`.

| 자리 | 하는 일 |
|---|---|
| `index.ts`, `handheldPage.ts` | 콘텐츠 정의 / 목록 순서, 미리 보기 불러오기, 액정, 로딩 진행, 입력, 접근성 링크, 4:3 틀 |
| `contents.json`, `previewMedia.ts` | 콘텐츠 목록 / 미리 보기 주소 (R2라 CORS로 받아야 픽셀을 읽는다) |
| `drawnPreviews.ts`, `boxStackPreview.ts`, `planetPreview.ts` | 그림 없이 코드로 그린 미리 보기 ([home/drawnPreview.md](home/drawnPreview.md)) |
| `lcdDither.ts`, `handheld/lcdPaint.ts` | 미리 보기 → 160 × 144 디더링 → 올리브 초록 액정 텍스처 |
| `bootCover.ts`, `sunsetSky.ts`, `titleCardStyle.ts`, `staticScreen.ts` | 로딩 화면(노을 표지)과 돌아올 때의 노이즈 전환 / 노을 하늘 그림 / 제목 카드 글·글꼴 (모두 GPU 없이) |
| `music.ts` | 배경 음악: 스피커로 켜고 끄기, 서서히 키우기·줄이기, 반복 잇기 ([home/sound.md](home/sound.md)) |
| `clickSounds.ts` | 책상 키보드 키·마우스·게임기·모니터 버튼의 효과음 ([home/sound.md](home/sound.md)) |
| `handheld/layout.json`, `deskLayout.ts` | 배치 파일(`camera`, `objects`)과 소품 종류 명세, 놓이는 곳(책상 판 `desk`, 방 바닥 `room`, 뒤 벽 `wall`, 창 벽 `windowWall`) ([sceneObjects.md](../lib/sceneObjects.md)) |
| `handheld/cameraLayout.ts`, `cameraShake.ts`, `cameraLook.ts` | 메인 카메라 값, 손에 든 카메라, 빈 곳을 끌어 둘러보기 |
| `handheld/tuning.ts`, `tuning.json` | 튜닝(id `home`): `objects`, `materials`, `camera`, `handheldCamera`, `screenLight`, `post`와 패스 값 |
| `handheld/view.ts` | 페이지 흐름과 3D 보기 사이의 타입 (`HandheldView`·`HandheldControl`·`MonitorSource`) |
| `handheld/look/deskNodes.ts`, `look/deskEditing.ts`, `graphics/objects.ts` | 책상 장면 트리 / 편집 대상·놓이는 곳 / 추상화 보기 등록부 ([abstractView.md](../tools/abstractView.md)) |
| `handheld/look/deskRoom.ts`, `look/outside.ts`, `look/window.ts`, `look/curtain.ts`·`look/curtainWeave.ts`, `look/room.ts`, `look/windowMask.ts`, `look/homeLights.ts`, `look/screenShadow.ts`, `look/ceilingLight.ts` | 방(벽), 창밖 풍경([outside.md](home/outside.md)), 미닫이 창, 커튼 자락과 천 시뮬레이션(공용 `lib/cloth`)·면 결, 방 치수, 창빛 가림 그림의 그늘 삼각형, 해 방향·빛 이름표, 모니터 화면 빛 그림자 카메라([screenShadow.md](home/screenShadow.md)), 천장 등([ceilingLight.md](home/ceilingLight.md)) |
| `handheld/graphics/gpu/` | WebGPU 보기: `homeGpuView.ts`가 페이지(`handheldPage.ts`)의 보기, `homeGpuScene.ts`가 방 장면·빛·그림자·모델·움직임, `homeCamera.ts` 카메라, `homeModels.ts` 모델(게임기·CRT·이어폰·가디건·침대 이불·담요·베개), `homeTouch.ts`·`homeInput.ts` 장면 누르기·끌기(문턱 값 `touchGestures.ts`), `homePost.ts` 후처리, `homeOutside.ts` 창밖, `homeScreens.ts` 모니터 화면, `duskEnvironment.ts` 환경 맵, `windowMaskFeature.ts`·`curtainMask.ts` 창빛 가림 그림, `screenShadow.ts` 화면 빛 그림자, `titleMaskFeature.ts` 제목 가림, `homeTypes.ts` 재질 WGSL ([plans/webgpuPort/homePort.md](../plans/webgpuPort/homePort.md)) |
| 그 밖의 `handheld/look/*`, `graphics/lofiLoop.ts` | 모니터와 소품 ([crtMonitor.md](home/crtMonitor.md), [desk.md](home/desk.md), [cups.md](home/cups.md), [gamepad.md](home/gamepad.md), [mouse.md](home/mouse.md), [radio.md](home/radio.md), [posters.md](home/posters.md), [backWall.md](home/backWall.md), [windowWall.md](home/windowWall.md), [wallMural.md](home/wallMural.md), [businessCard.md](home/businessCard.md), [stickyPads.md](home/stickyPads.md), [diary.md](home/diary.md), [fan.md](home/fan.md), [bed.md](home/bed.md)) |

깊이 정밀도: 메인 카메라의 가까운 면(`near`)은 0.4다 (2026-12-23 사용자 요청: 깜빡이는 z 파이팅 해결). 0.1일 때는 겹쳐 붙인 포스터(층 간격 0.0022)·선반·조명 받침판이 벽 멀리에서 깊이 값이 같아져 깜빡였다. 카메라가 0.4(약 3.6cm)보다 가까이 가는 물건은 없다.

## 콘텐츠 목록 (`contents.json`)

```json
{ "title": "바람 부는 초원", "added": "2026-11-25", "updated": "2026-12-02T19:15",
  "preview": { "image": "preview/meadow" }, "open": { "content": "meadow" } }
```

| 키 | 값 |
|---|---|
| `title` | 스크린 리더 이름. 화면에 쓰지 않고 툴팁도 없다 |
| `added` | 더한 날 `YYYY-MM-DD` |
| `updated` | 마지막 최신화 `YYYY-MM-DDTHH:mm`(한국 시각). **놓이는 순서**: 최근 것이 맨 앞, 같으면 `added`가 늦은 것, 그다음 목록 뒤의 것 |
| `preview` | 하나만: `image`·`video`(리소스 `preview/<콘텐츠>`), `youtube`(영상 id → 썸네일), `draw`(그린 미리 보기) |
| `open` | 하나만: `content`(등록부 id), `youtube`, `url`(`https://`) |
| `hidden` | 선택. `true`면 놓지 않는다 (주소로는 열린다) |

맨 위 `title`은 게임기 상표 자리와 잡지 마스트헤드의 오림 글자라 영어만 쓴다 ([ransomText.md](../lib/ransomText.md)). 테스트가 모양, id, 미리 보기 리소스의 종류, 순서를 본다.

**최신화**는 보이는 모습이나 놀이가 바뀐 것이다. 그러면 같은 작업에서 그 항목의 `updated`만 지금 시각으로 고친다. 화면이 그대로인 내부 정리는 넣지 않는다. `task:check`는 콘텐츠 폴더를 바꿨는데 `updated`가 그대로면 알린다. 원래 폴더에서 편집기로 값을 반영하면 그 콘텐츠의 `updated`를 저절로 고친다 ([../dev/workflow.md](../dev/workflow.md) M22).

### 콘텐츠를 넣는 절차

등록은 [architecture.md](../engine/architecture.md)의 새 콘텐츠 추가를 따른다. 메인 페이지에 놓으려면:

1. 미리 보기를 찍어 넣는다 (아래). 파일로 넣을 때는 `npm run assets:draft -- preview/<콘텐츠> <파일>`.
2. `contents` 끝에 오늘 날짜(`added`)와 지금 시각(`updated`)으로 항목을 더한다.
3. `npm run test:only home`, 병합 전에 `npm run assets:promote -- preview/<콘텐츠>` ([assets.md](../tools/assets.md)).

## 미리 보기 최신화

콘텐츠의 보이는 모습(장면, 색, 모양, 화면 구성, 카메라)이 바뀌면 같은 작업에서 미리 보기를 다시 찍는다. 화면이 그대로면 찍지 않는다.

1. 미리 보기 자리에서 콘텐츠를 열고 특징이 잘 보이는 장면을 만든다. HUD는 숨기거나 잘라 낸다.
2. 편집기의 **"미리 보기 자리에"** 버튼으로 찍는다 ([editor.md](../tools/editor.md)): 지금 미리 보기 크기(없으면 900 × 600)로 가운데를 잘라 JPEG(0.85)로 `preview/<콘텐츠>` 로컬 시험 자리에 넣는다. 손으로 찍으면 `render` 바로 뒤에 `toDataURL('image/jpeg', 0.85)`.
3. 그림은 모니터에 4:3, 게임기 액정에 10:9 디더링으로 가운데가 잘린다. 주인공을 가운데에 두고 빈 공간이 많은 구도는 피한다.
4. 메인 페이지에서 보고 `npm run assets:promote -- preview/<콘텐츠>`(편집기 "확정")로 확정한다. `assets/manifest.json`을 커밋하고 `updated`를 고친다.
5. 다시 쓸 구도는 그 콘텐츠 문서에 한 줄로 적는다.

## 게임기와 책상 보기

- **목록:** 오른쪽 모니터에 지금, 게임기 액정에 지금 콘텐츠. 왼쪽 모니터는 로파이 반복 그림을 띄우고, 누르면 다음 콘텐츠로 넘어간다 ([crtMonitor.md](home/crtMonitor.md) "로파이 반복 그림"). 보던 번호는 `sessionStorage`의 `gameblog.handheldIndex`.
- **입력:** 3D를 레이캐스트로 누른다. 십자 ←↑·B 이전, →↓ 다음, SELECT 처음, A·START·화면 열기(모니터 버튼도 같다). 화면 좌우 밀기, 화살표·Home·End·Enter, 휠. 보이지 않는 링크·버튼(`.handheld-a11y`)이 스크린 리더와 Tab을 받는다. 누를 수 있는 것에 포인터를 올리면 말풍선이 쓰는 법을 알린다 ([hoverHint.md](home/hoverHint.md)). 의자는 끌어서 돌린다 ([chair.md](home/chair.md) "돌리기").
- **4:3 틀:** PC 화면 전용(2026-12-12)이고 늘 4:3 틀(`.handheld-frame`)에 그린다. 다른 비율은 둘레가 어두운 띠다 (좁고 긴 창이면 위아래). 배치는 1024 × 768 같은 4:3에서 본다.
- **방 (모양 `look/deskRoom.ts`, 2026-12-13 사용자 요청):** 책상을 뒤·왼쪽·오른쪽·앞 벽, 천장, 바닥이 감싼다. 왼쪽 벽에 미닫이 창(`look/window.ts`: 두 홈이 있는 창틀, 안쪽 모서리를 깎은 창짝 두 개와 유리·잠금쇠, 몰딩, 앞이 둥근 창턱. 단면을 밀어 낸 막대를 재질별 한 메시로 모아 그리기 호출 셋)이 있고 커튼을 반쯤 쳤다(앞 자락이 창 앞쪽을 가리고 뒤 자락은 모아 둠). 창은 닫혀 있고 오른쪽 짝을 끌어 연다 (2026-12-14 사용자 요청, 바람은 트인 자리 `windowOpening`으로 들어 열려야 커튼이 날린다, [outside.md](home/outside.md) "창 여닫기"). 창밖은 이웃 지붕·전깃줄·나뭇가지(잎 그림자가 책상·벽에 진다)와 뒤 노을 하늘 판(`drawSunsetSky`, 로딩 화면과 같은 하늘이고 그려 둔 지붕 실루엣은 뺐다)이다 ([outside.md](home/outside.md)). 커튼의 무늬·면 결·비침·바람은 [home/curtain.md](home/curtain.md). 치수는 `look/room.ts`의 `ROOM`·`WINDOW`(판 좌표)에 모으고 방·창빛·환경 맵·그림자 범위가 함께 쓴다. 방은 고르지 않고 그림자를 드리우지 않는다.
- **빛 (2026-12-13 사용자 결정: 해 질 녘, 노을과 모니터 화면 빛이 비슷한 몫):** 해(`SUN_ON_DESK`, 판 좌표 왼쪽 앞에서 약 22°)가 노을빛(튜닝 `windowSun`)으로 창을 지나 책상을 오른쪽 뒤로 가로질러 뒤 벽에 닿는다. 창빛 가림 그림(`gpu/windowMaskFeature.ts`)은 창틀 안쪽 트인 자리에서 창짝마다 막대 테를 가린 그림(창틀·창짝마다 들어간 깊이만큼 해 쪽으로 옮김)과 벽 구멍 안팎 면 그림에 커튼 그늘(빛 `transmit` 몫만 비침, 바람에 따라 다시 그림)을 곱해 창 면에 그린 것이고, 받는 점을 해 쪽으로 거슬러 창 면에 닿은 자리로 읽는다. 커튼·잎 그늘은 GPU에서 그린다 ([outside.md](home/outside.md) "창빛 가림 그림"). 방은 같은 방 상자로 찍은 따뜻한 환경 맵이다. 재질은 공용 PBR([shading.md](../lib/shading.md)). `gpu/homeGpuScene.ts`가 그림자를 드리우는 메시를 깊이 그림(2048², `ShadowFeature`)에 그리고 공용 PBR이 읽는다. 매 프레임 다시 그리지 않고(`redraw: 'changed'`), 그림자를 드리우는 것이 움직였을 때만 다시 그린다. 범위는 반지름 17의 둘레(`SUN_SHADOW`)로 책상과 방 벽을 덮는다. three 길의 정적·움직이는 그림 나누기(`shadowCasters.ts`)는 단계 8d에 지웠다.
- **제목 카드 (2026-12-13 사용자 요청):** 로파이 영상 표지처럼 화면 위쪽에 블로그 제목(Fraunces, 겨자색의 평평한 글자, 2026-12-14에 레트로 블록 글자에서 되돌림)을 얹는다. 손글씨 부제 `stay a while`은 2026-12-14 사용자 요청으로 뺐다 (그리기는 `gpu/homePost.ts`, 글·글꼴은 `titleCardStyle.ts`, [titleCard.md](../lib/titleCard.md)). 자리·크기·불투명도는 튜닝 `titleCard`(가로 자리 `offsetX`는 0, 가운데). 주인공 모니터 위 태엽 로봇이 글자 끝을 앞에서 가린다 (2026-12-13 사용자 요청, `gpu/titleMaskFeature.ts`, [crtMonitor.md](home/crtMonitor.md) "태엽 양철 로봇").
- **톤 매핑:** PBR 재질은 AgX (튜닝 `toneMapping`, 2026-12-13 사용자 선택, [shading.md](../lib/shading.md)). 화면·그림 같은 내장 재질은 하지 않는다.
- **스크린 패스:** 튜닝 `post.chain`(처음 `[ssao, lightShafts, titleCard, retro, filmLook]`, [screenPass.md](../lib/screenPass.md)). 끝 둘은 레트로 느낌(2026-12-13 사용자 요청)이고 `?retro=off`면 뺀다. `?post=off`면 제목 카드만 남기고 모두 뺀다(2026-12-14 성능 비교). 피사계 심도는 2026-12-12에 사용자 요청으로 뺐다. 내부 해상도 `post.renderScale`(편집기 "후처리 순서 → 내부 해상도")을 1보다 작게 하면 장면·SSAO·빛줄기를 작게 그리고 제목 카드 앞에서 키운다(`post.sharpness`). 2026-12-14 GPU 줄이기로 0.75, SSAO 해상도 0.5였으나 2026-12-18 사용자 요청으로 둘 다 1(기본 품질)로 되돌렸다. 먼지 점 크기도 그 크기에 맞춘다. 편집기에서 순서에 `depthOfField`를 다시 넣으면 초점은 오른쪽 모니터 화면이고 모니터가 걸친 깊이를 `focusSpread`만큼 선명하게 두며, 시계 숫자 창은 늘 선명하다(`keepSharp`).
- **먼지:** 2026-12-18 사용자 요청으로 꺼 두었다 (`DUST_MOTES.enabled = false`, 나중에 다듬어 다시 넣는다). 끄면 만들지 않아 그리기·갱신 비용이 없다. 켜면 4000알이 창 빛줄기와 모니터 빛(`screenLight.dustGlow`) 안에서 반짝이고, 상자는 `fit`이 메인 카메라 시야의 초점(모니터) 깊이 구간에 맞추며, 움직임 줄이기가 아니면 늘 다시 그린다.
- **그리기 호출:** 멈춘 소품 메시를 묶지 않는다. 묶음(2026-12-14, `lib/shading/batching`)은 three 길에만 있었고 단계 8d·8e에 지웠다.

## 소리

배경 음악(스피커·라디오)과 책상 키보드·마우스·게임기·모니터 버튼 효과음은 [home/sound.md](home/sound.md).

## 카메라

- **메인 카메라 (결정 L5):** 소품과 따로 선 자리다. 값은 `layout.json`의 `camera`(`fovY`, `position`, `target`, 월드)이고 추상화 보기의 카메라 개체를 끌거나([abstractView.md](../tools/abstractView.md) "카메라 개체"), 튜닝 `camera`(셰이더 창 "메인 카메라") 숫자로 바꾸거나, 자유 카메라로 잡고 **지금 시점을 카메라로**를 누른다. 화면 위쪽은 책상 면 법선이라 자유 카메라에서 본 그대로 들어간다. 모니터를 옮겨도 카메라는 그대로이고, 피사계 심도·먼지 초점(`screenCenter`)만 모니터를 따라간다.
- **둘러보기 (`cameraLook.ts`, 2026-12-23 사용자 요청: 책상 오른쪽 침대를 보려고 카메라를 조금 돌리기):** 누를 물건이 아닌 빈 곳(벽·바닥·책상 판·침대)을 끌면 카메라가 제자리에서 고개를 돌린다. 마우스와 터치 모두 되고 장면이 손가락을 따라간다. 좌우는 책상 면 법선 둘레로 돌려(`homeCamera.ts`의 `lookCamera`) 벽 세로선이 기울지 않는다. 범위는 오른쪽 55°·왼쪽 7°, 아래 20°·위 10°(`CAMERA_LOOK`, 침대 쪽 벽 포스터를 붙이며 오른쪽 40°·위 4°에서 넓혔다)이고 방은 사방이 막혀 있어 방 밖이 드러나지 않는다. 용수철로 따라가고 놓으면 그 자리에 머문다 (다시 열면 처음 구도). 빈 곳 위 커서는 `grab`. 손떨림·포인터 고개는 그 위에 얹히고, 움직임 줄이기면 출렁임 없이 바로 돈다. 편집기 자유 카메라로 보는 동안에는 끌기를 받지 않는다. 침대는 [home/bed.md](home/bed.md).
- **손에 든 카메라 (`cameraShake.ts`):** 노이즈 손떨림·기울기·숨·흘렀다 돌아오기와 포인터 쪽 고개(`followTarget`). 흔들려도 가장자리가 비지 않게 `zoom`을 `1 + overscan`으로 키우고 그림자는 넓은 시야(`shadowView`)로 맞춘다. 세기는 튜닝 `handheldCamera`, 모양·각 한계는 상수. 움직임 줄이기나 편집기 자유 카메라에서는 모두 없다.

## 로딩 화면

열 때마다 로파이 표지 같은 노을 화면으로 페이지 전체를 덮는다 (`bootCover.ts`의 `BootCover`, 2026-12-13 사용자 요청: 메인 페이지 테마에 맞춤). 2026-12-06~12-13에는 신호 없는 TV 노이즈였다.

- **모습:** 창밖과 같은 노을 하늘(`drawSunsetSky`, 반 해상도로 그려 키움)에 움직이는 필름 알갱이와 가장자리 그늘. 장면 제목 카드와 같은 자리(`bootTitleBox`: 4:3 틀 안, 튜닝 `titleCard`의 `width`·`top`·`offsetX`)·같은 그림(`drawTitleCard`)으로 블로그 제목. 아래 지붕 그늘에 가는 크림색 진행 줄과 손글씨 `loading…`. 색과 크기는 `style.css`의 `.home-boot*`.
- **글꼴:** 로딩 화면이 제목 글꼴을 먼저 부르고 장면 제목이 같은 것을 쓴다 (`loadTitleCardFonts`가 한 번만 받는다). 글꼴이 오기 전에는 제목과 글을 숨겨 대체 글꼴이 번쩍이지 않게 한다. `loading…`에는 페이드를 걸지 않는다 ([LCP](../lib/loadTrace.md)).
- **진행:** 3D 0.45, 지금 그림 0.35, 제목 글꼴 0.1(늦으면 3초 뒤 채움), 최소 시간(1.2초) 0.1 몫(`bootTarget`). 다 차면 0.95초 동안 진행 줄, 하늘, 제목 순으로 빠지며(`revealOpacity`) 장면이 드러난다. 제목은 밑의 장면 제목과 같은 자리라 그대로 남는 것처럼 보인다. 움직임 줄이기면 바로 걷고 알갱이도 멈춘다. 끝날 때까지 입력을 받지 않는다.
- 실행 틀을 받기 전에 `main.ts`가 `showBootCover`로 띄우고 게임기 보기가 `takeBootCover`로 잇는다. 그래서 `bootCover.ts`와 가져오는 것(`sunsetSky.ts`, `titleCardStyle.ts`, `lib/titleCard`, 제목 카드 `params.ts`)은 GPU 코드를 가져오지 않는다 (첫 화면 번들).
- **돌아올 때:** 콘텐츠에서 돌아오면 로딩 대신 짧은 노이즈 전환(`StaticVeil`, `staticScreen.ts`, 2026-12-08 사용자 결정)이 0.95초 동안 알갱이째 걷힌다.
- **함정:** 장면 제목은 뒤 장면 밝기를 조금 따른다(튜닝 `sceneLight`). 그래서 걷힐 때 로딩 화면 제목과 색이 살짝 다를 수 있다. 제목 자리 튜닝을 바꾸면 로딩 화면은 저장된 `tuning.json` 값을 따른다.
- **함정:** 로딩 화면이 가린 동안 3D는 첫 장면 한 장만 그리고 멈춘다(`setPaused`). GPU 없는 브라우저(swiftshader 같은 소프트웨어 렌더러)는 가려진 장면을 계속 그리면 프레임이 넘어가지 않아 덮개가 남는다.

## 콘텐츠 틀

메인 페이지에서 콘텐츠를 열면 페이지를 옮기지 않고 화면을 덮는 iframe(`.content-frame`)에 띄운다. 메인 페이지의 모델·텍스처·GPU 자원은 메모리에 두고 그리기·영상·입력만 멈춘다. 코드는 `lib/contentFrame/`(주소, 틀 안 쪽)와 `overlay.ts`(여는 쪽).

- **열기:** `installContentFrame`이 같은 경로의 콘텐츠 링크 누르기를 받아 `history.pushState` 뒤 틀을 연다. 새 탭·수정 키는 그대로 둔다. 보기 코드는 링크만 두면 된다.
- **돌아오기:** 틀 안에서 `main.ts`가 `routeHomeLinksToParent()`를 건다. 콘텐츠 아닌 같은 경로 링크(`./`)를 누르면 부모에 `gameblog:home`을 보내고, 부모는 `history.back()` 뒤 `popstate`에서 틀을 지운다. 뒤로·앞으로 가기도 같다. 돌아오면 신호가 잡히는 연출(0.95초)만 다시 보인다.
- **메모리:** 틀을 지우면 브라우저가 문서를 통째로 비워 콘텐츠에 정리 코드가 없어도 GPU 장치가 쌓이지 않는다.
- **주소:** 옛 `?scene=`은 `?content=`로 바꾸고 `?game=`은 지운다(`modernizeContentUrl`, 결정 R2, [architecture.md](../engine/architecture.md)).
- **주의:** 주소로 바로 연 콘텐츠(새로 고침 포함)는 틀 없이 열리고 "메인으로"는 `./`로 새로 연다. 콘텐츠 안의 다른 콘텐츠 링크는 틀 안에서 이동한다.

## 링크 지도

`lib/linkMap`은 다른 콘텐츠를 가져오지 않고 id와 주소로만 가리키는 길잡이 모듈이다 (DOM 없음): `loadContents`(검사, `hidden` 빼기), `newestFirst`, `loadPageTitle`, `targetLink`(주소·새 탭 여부), `youtubeThumbnails`(`maxresdefault`, 없으면 `mqdefault`). 새 보기도 이 위에 만든다 ([removed.md](removed.md)).

## 바닥 재질

방 바닥(`look/deskRoom.ts`의 `flooring`)은 색을 기존 얼룩 그림(`SPECKLES.floor`)으로 두고, 널 틈·결의 요철(노멀)과 거칠기 변화만 CC0 PBR 그림으로 얹는다 (2026-12-26 사용자 요청: PBR 사이트에서 노멀·러프니스를 찾아 R2에 올려 쓴다).

- 출처: ambientCG `Planks037A` (CC0, 재배포·상업 이용 제한 없음). 노멀은 OpenGL(`NormalGL`) 1024², 거칠기는 512²로 줄여 초록에 평균 1로 맞춰 담았다(재질의 `roughness`가 평균 거칠기로 남는다). 두 그림 모두 R2 `handheld/floor-planks-normal`·`handheld/floor-planks-rough`, 읽기는 `look/floorPlanks.ts`다.
- 받는 동안은 한 점짜리 판판한 그림이 자리를 지키다가 받으면 바꿔 끼운다. 세기는 `DESK_ROOM.floorNormal`.
- 벽·벽 그림은 다른 작업(파노라마 벽화)이 바꾸는 중이라 건드리지 않았다. 다음 후보: 책상 상판 라미네이트, 벽지.

## 함정·한계

- 새 소품 재질은 값 묶음(`look/homeMaterial.ts`)으로 만들고, 그림자를 드리울 메시는 `castShadow = true`. 빛줄기 밖 소품은 바탕색 배수로 밝힌다 (`roomBoost`를 올리면 그늘이 뜬다).

## 남은 일

- 둘레 반사띠 방향은 아직 게임기 둘레 기준이다. 빛줄기 상자(`LIGHT_SHAFT_BOX`)는 창 벽에서 뒤 벽까지 덮는다.
- 방 바닥 자리(`space: "room"`)는 의자와, 뒤 벽 자리(`space: "wall"`)는 영화 포스터(에어컨도 쓴다)와, 창 벽 자리(`space: "windowWall"`)는 세계 지도 포스터(지금은 창문 아래 벽 꾸밈)와 함께 생겼다 (2026-12-13, [home/chair.md](home/chair.md), [home/posters.md](home/posters.md)). 오른쪽 벽 자리(`space: "rightWall"`)는 침대 쪽 포스터 무더기와 함께 생겼다 (2026-12-23, [home/posters.md](home/posters.md) "포스터 무더기"). 앞 벽에 거는 자리는 아직 없다.
