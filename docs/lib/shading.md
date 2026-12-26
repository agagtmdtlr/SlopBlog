# 공용 셰이더 (lib/shading)

<!-- 색인: 공용 셰이더 | `lib/shading/`, 툰·외곽선·PBR 옵션·기본값, 톤 매핑, 표면 무늬, 재질 프리셋, 해진 느낌 `wear`, 붓결 그림 -->

게임·씬이 함께 쓰는 셰이더 스타일(툰, 외곽선, PBR)의 값과 그림, 재질 프리셋을 모은 `src/lib/shading/`의 구조와 쓰는 법을 다룬다. 셰이더 자체(WGSL 조각과 재질 타입)는 [shading/wgsl.md](shading/wgsl.md)에 있다.

- **기준:** main (2026-12-22, WebGPU 포팅 단계 8e: TSL판을 지운 뒤)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **나눈 문서:** WGSL 조각·재질 타입 [shading/wgsl.md](shading/wgsl.md), 붓결 그림·조각 짜 맞추기 [shading/modules.md](shading/modules.md)
- **관련:** 후처리 [screenPass.md](screenPass.md), 그리기 층 [render.md](render.md), 렌더링·색공간 [engine/rendering.md](../engine/rendering.md), 튜닝 [tools/editor.md](../tools/editor.md)

## 한눈에

- **셰이더:** 공용 재질 타입 `toon`·`outline`·`pbr`과 조각(`hash`·`noise`·`color`·`tone`·`fog`·`surface`·`wear`·`voronoi`)은 `wgsl/`에 WGSL로 있다. 콘텐츠는 `installShading(renderContext)`로 넣고 `new Material(PBR_MATERIAL.name, 값)`처럼 쓴다 ([shading/wgsl.md](shading/wgsl.md) "쓰는 법").
- **이 폴더의 나머지:** GPU 없이 쓰는 값·타입(스타일 기본값, 톤 매핑 번호, 표면 무늬 번호, 재질 프리셋)과 코드로 그리는 그림(해진 느낌, 붓결)의 픽셀, 후처리 모듈과 그 튜닝 조각(`post/`).
- **값 넘기기:** 보이는 값은 재질 값(`Material.set`)으로 두고 튜닝 페이지로 밝힌다. 콘텐츠가 `render`에서 튜닝 값을 재질에 옮기면 편집기에서 바꾼 값이 바로 보인다.
- TSL판(`node.ts`·`node/`·`styles/*/*NodeMaterial.ts`, 노드 빌드 공유 `pbrShareKey`·우버, 정적 묶음 `batching/`)은 WebGPU 포팅 단계 8e에 지웠다 (2026-12-22, [plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md) "8e 결과").

## 파일

| 자리 | 하는 일 |
|---|---|
| `index.ts` | 공개 창구: 기본값(`PBR_DEFAULTS`, `TOON_DEFAULTS`), 톤 매핑 번호 `TONE_MAPPINGS`, 판 광원·하늘 가림 한도, 표면 무늬 번호, 재질 프리셋, 그림 픽셀 함수 |
| `wgsl/` | WGSL 조각과 공용 재질 타입, 환경 큐브 맵 ([shading/wgsl.md](shading/wgsl.md)) |
| `styles/pbr/pbrDefaults.ts`, `pbrMaterial.ts`, `styles/toon/toonMaterial.ts` | 스타일 기본값과 한도. WGSL 재질 타입(`wgsl/materials.ts`)이 읽는다 |
| `surfaceKinds.ts`, `materialPresets.ts` | 표면 무늬 번호 `SURFACE_KINDS`, 재질 프리셋 (튜닝 스키마·편집기·구체 들판) |
| `wearMap.ts` | 해진 느낌 그림 픽셀 `drawWearMap` (아래 "해진 느낌") |
| `brushStrokeMap.ts` | 붓결 그림 픽셀 ([shading/modules.md](shading/modules.md) "붓결 그림") |
| `post/` | 스크린 패스 모듈(`post/gpu/`), 튜닝 조각(`post/passes/<이름>/params.ts`), 순서 규칙 ([screenPass.md](screenPass.md)) |
| `shading.test.ts`, `wear.test.ts`, `brushStroke.test.ts` | 재질 프리셋, 톤 매핑 기본값, 그림 픽셀 |

`SURFACE_KINDS`: `plain` 0, `wood` 1, `planks` 2, `paper` 3, `metal` 4, `plaster` 5, `fabric` 6, `stone` 7, `foliage` 8, `grass` 9, `glass` 10, `clay` 11, `bark` 12, `plastic` 13(결 있는 무광), `glossyPlastic` 14.

## 스타일

| 스타일 | 모습 | 색공간 |
|---|---|---|
| `toon` | N·L 세 단계 음영(`shadeEdges` 0.35, -0.15 / `shadeLevels` 1, 0.86, 0.72), 빛 쪽 밝은 띠(`rim` 0.35), 종이색으로 바래기, 흰빛 번쩍임 | sRGB로 계산 |
| `outline` | 뒷면 껍데기를 화면에서 법선 쪽으로 `thickness` 픽셀 밀어낸 테두리. 같은 지오메트리를 몸 메시와 함께 한 번 더 그린다. 지오메트리는 꼭짓점을 합친 부드러운 법선이어야 모서리에서 끊기지 않는다 | sRGB |
| `pbr` | 금속성·거칠기 Cook-Torrance(GGX, Smith-Schlick, Schlick 프레넬), 해 + 판 광원 + 반구 앰비언트 또는 환경 맵, 표면 무늬·그림·해짐·천 광택·비침 | 선형으로 계산해 프레임 톤 매핑 |

값과 변형은 [shading/wgsl.md](shading/wgsl.md) "재질 타입". 빛은 재질 값이 아니라 프레임 묶음(scene `SceneLights` → `RenderContext.lights`)에서 온다 ([sceneLights.md](sceneLights.md)).

**톤 매핑:** 모든 PBR 재질이 프레임 묶음의 톤 매핑(`RenderContext.tone`: `TONE_MAPPINGS` 0 ACES 근사식, 1 AgX, 2 없음 / 노출 / 채도 / 대비)을 함께 읽는다. 기본은 ACES이고, 메인 페이지는 튜닝 `toneMapping`으로 AgX를 고른다 (`agxFilm`은 three.js `AgXToneMapping` 식에 채도·대비를 더했다). 대비는 시그모이드 값을 0.6 둘레로 거듭제곱해 어두운 쪽만 누른다. 없음(2)이면 후처리 HDR 카메라 모듈이 톤을 맡는다.

### 해진 느낌

쓴 물건의 흔적(긁힘, 손때, 보풀, 닳은 자리)을 거칠기 디테일로 넣는다 (2026-12-13 사용자 요청). 그림 파일 없이 `wearMap.ts`가 그리고, 공용 PBR의 `WEAR` 변형이 읽는다 (조각 `wear.wgsl`).

- **그림 (`drawWearMap(size, seed)`):** 이어 붙는 RGBA 한 장(기본 512², 밉맵까지 약 1.3MB, 선형·반복). 채널 `WEAR_CHANNELS`: R 긁힘(곧은 잔긁힘, 한쪽으로 몰린 닦은 자국, 휜 쓸림), G 손자국(번진 기름 얼룩, 지문, 물 마른 고리), B 올·섬유(휜 보풀, 보풀 알갱이, 고운 결), A 닳음(넓게 닳은 자리). 바탕은 거의 0이고 흔적만 올라온다. 같은 씨앗이면 같은 그림이다. 그리는 데 약 0.4초(노드 기준) 걸려 쓰는 쪽이 한 번만 만들어 함께 쓴다 (메인 페이지 `paintJobs.ts`).
- **읽기:** 물체 자체 좌표(미터) ÷ `wearTile`(기본 0.15m)을 세 축으로 깔아(트라이플래너) 법선 쪽 무게로 섞는다. 축마다 자리를 어긋나게 둔다. `wearUvScale` > 0이면 메시 `uv` × 이 값으로 읽는다 (정점이 움직이는 천처럼 자리로 읽으면 흔적이 미끄러지는 메시).
- **더하기:** 표면 무늬·그림이 정한 거칠기 뒤에 `(wearWeights · 채널 + wearEdge × 모서리) × wearStrength`를 더하고 0.04~1로 자른다. 무게가 음수면 그 흔적이 있는 곳이 반들거린다 (손때 묻은 무광 플라스틱·천·종이). 바탕색·요철은 바꾸지 않는다.
- **모서리:** 화면에서 법선이 도는 빠르기 ÷ 자리가 옮는 빠르기(`fwidth`)로 굽은 정도(1/반지름)를 재 반지름 약 8mm에서 오르기 시작해 1.7mm 둘레에서 다 찬다. 닳은 자리·긁힘과 겹친 곳에서 더 세다. 면마다 법선이 끊긴 각진 모서리는 잡지 못하고, 연필처럼 가는 원통은 몸 전체가 조금 모서리로 잡힌다.
- **비용:** 그리기 호출은 늘지 않는다. 해진 느낌을 단 재질의 픽셀마다 그림 세 번(uv면 한 번)과 `fwidth` 둘을 더 읽는다.

## 재질 프리셋

편집기의 재질 고르기가 쓰는 공용 목록이다 (결정 C6, [tools/editor.md](../tools/editor.md)).

- **프리셋:** 스타일 + 이름표 + 표면 무늬(또는 `null`) + 바탕색(선형) + 거칠기 + 금속성. **목록 (PBR 13):** `paper.matte`, `paper.glossy`, `plastic.matte`, `plastic.glossy`, `plastic.black`, `metal.brushed`, `metal.chrome`, `metal.gold`, `wood.light`, `wood.dark`, `fabric`, `stone`, `clay`.
- **처음 재질 `original`:** 콘텐츠가 만든 그대로다. 기본값으로 두면 화면이 바뀌지 않는다.
- **함수:** `materialOptions(style)`(`original` + 그 스타일 이름), `materialLabel(id)`, `presetLook(id)`(`PbrLook`, `original`·모르는 이름이면 `null`). 구체 들판이 재질 값으로 옮긴다 (`spheres/objects/materials.ts`).
- 자기 스타일 프리셋만 받는다. 지금은 PBR 프리셋뿐이다. 새 프리셋은 목록에 한 줄 더하면 편집기에 바로 나온다. 이름은 저장 값이라 바꾸지 않는다.
- three 길의 재질 슬롯(`pbrNodeLookSlot`, 그 자리에서 프리셋 값을 넣고 되돌리기)은 단계 8e에 지웠다. 메인 페이지 튜닝 `materials`의 값은 모두 `original`이라 보이는 차이는 없다. 필요하면 render 층 재질 값으로 다시 만든다.

## 쓰는 곳

| 곳 | 쓰는 것 |
|---|---|
| 메인 페이지 책상·게임기 (`content/home/handheld/graphics/gpu/`) | 공용 PBR: 표면 무늬, 반투명 렌즈·유리, 해 질 녘 방 환경 맵(`gpu/duskEnvironment.ts`), 창 모양 빛 가림 그림(`gpu/windowMaskFeature.ts`), 모니터 화면 빛과 그 그림자(`gpu/homeGpuScene.ts`·`gpu/screenShadow.ts`), 햇빛 그림자, 바탕 그림, 커튼의 보풀 광택·비침(`look/curtain.ts`), 소품마다의 해진 느낌(`look/homeSceneMaterial.ts`). [content/home/room.md](../content/home/room.md) |
| 추상화 보기의 메인 페이지 장면 (`content/home/handheld/graphics/objects.ts`) | `toon`과 `outline` (빛·그림자·텍스처 없이) |
| 상자 쌓기·재질 격자·Sponza·소시지·씬 실행기·구체 들판·홀로그램 들판·행성·수풀·초원 | 공용 재질 타입과 조각, 콘텐츠 막(`pbrCoatMaterial`) ([shading/wgsl.md](shading/wgsl.md)) |

## 새 스타일·함수 더하기

1. 공용 재질 타입의 값·변형으로 되는지 먼저 본다. 여러 곳에 쓸 새 스타일이면 `wgsl/`에 재질 타입으로 더하고, 기본값은 GPU 없이 읽히게 `styles/<이름>/`에 둔다. 색공간을 주석에 밝힌다 (sRGB로 계산하면 `outputFromSrgb`, 선형이면 톤 매핑 뒤 `outputFromLinear`, W2).
2. 여러 셰이더가 함께 쓸 계산은 `wgsl/<이름>.wgsl` 조각으로 두고 `#import`로 부른다 ([shading/wgsl.md](shading/wgsl.md) "조각").
3. `npm test`(GPU 없는 WGSL 훑기)와 `npm run test:gpu`(Tint 컴파일)를 돌리고, 이 문서의 "스타일"과 "쓰는 곳"을 고친다.

## 함정·한계

- 환경 맵 밉맵이 상자 필터라 아주 거친 면의 반사는 실제 사전 필터보다 덜 고르다.
- 공용 툰은 해 그림자를 받지 않는다. 그림자가 필요하면 공용 PBR을 쓴다.

## 남은 일

- 지운 엔진 툰 셰이더의 조명(4단계 툰, 하프톤)을 다시 쓰게 되면 공용 툰 스타일의 조각으로 옮긴다 ([engine/architecture.md](../engine/architecture.md) "지운 엔진 그리기 경로").
- 편집기 재질 슬롯을 다시 둘지 (위 "재질 프리셋").
