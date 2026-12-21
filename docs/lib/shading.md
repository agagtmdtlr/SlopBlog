# 공용 셰이더 (lib/shading)

게임·씬이 함께 쓰는 셰이더 스타일(툰, 외곽선, PBR)의 TSL 노드 재질, 재질 프리셋, 환경 맵을 모은 `src/lib/shading/`의 구조와 쓰는 법을 다룬다.

- **기준:** main (2026-12-14, 단계 9: GLSL 길 삭제)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **조립 모듈:** 공용 TSL 조각(해시·노이즈·색·안개·회전)은 [shading/modules.md](shading/modules.md), gpu 길 WGSL판은 [shading/wgsl.md](shading/wgsl.md)
- **관련:** 후처리 [screenPass.md](screenPass.md), 렌더러·색공간 [engine/rendering.md](../engine/rendering.md), 튜닝 [tools/editor.md](../tools/editor.md)

## 한눈에

- **스타일:** `createToonNodeMaterial`, `createOutlineNodeMaterial`, `createPbrNodeMaterial`. 모두 `three/webgpu`의 노드 재질(TSL)이고 창구는 `node.ts`다. `WebGPURenderer`는 `ShaderMaterial`을 그리지 못한다.
- **값 넘기기:** 옵션은 배열(재질마다 복사), `Vector2`·`Vector3`(그 객체를 참조), `{ value }` 공유 uniform(그대로 참조)을 받는다. 튜닝 값은 `{ value: 튜닝 배열 }`이나 `Tuning.uniform(페이지, 키)`로 넘겨야 편집기에서 바꾼 값이 바로 보인다.
- **셰이더 쓰는 법:** 콘텐츠만의 셰이더는 `content/<id>/shaders/*.ts`에 TSL로 쓰고, 공용 함수(`color`·`toon`·`pbr`·`surface`)는 `node.ts`에서 가져온다 (`import`, GLSL `#include` 같은 것은 없다).
- `index.ts`는 `three/webgpu` 없이 쓰는 값·타입(옵션, 프리셋, 표면 무늬 번호, 톤 매핑 공유 값)이고, `node.ts`는 `three/webgpu`를 가져온다. `lib/` 안에서 three.js를 가져올 수 있는 곳은 여기뿐이다 (`src/layers.test.ts`).

## 파일

| 자리 | 하는 일 |
|---|---|
| `index.ts` | 공개 창구: 옵션 타입·기본값(`PBR_DEFAULTS`, `TOON_DEFAULTS`), 톤 매핑 `PBR_TONE`·`PBR_TONE_CONTRAST`, 표면 무늬 번호, 재질 프리셋 |
| `node.ts`, `node/` | TSL판: `color`, `toon`, `pbr`(`pbrDirect`, 반구·환경 둘레 빛), `surface`(`surfacePattern`, `surfaceBump`), `uniforms`, `environment` (아래 "TSL 구현"), 조립 모듈 `hash`·`noise`·`fogFrame`·`math` ([shading/modules.md](shading/modules.md)) |
| `sceneLights.ts` | 장면 광원 묶음 `SceneLights`와 펴기 ([sceneLights.md](sceneLights.md)) |
| `uniforms.ts` | 옵션 값 타입 `Vec3Input`, `Vec2Input`, `FloatInput`, `SharedUniform` |
| `surfaceKinds.ts`, `materialPresets.ts` | 표면 무늬 번호 `SURFACE_KINDS`, 재질 프리셋. three.js 없이 읽는다 (튜닝 스키마·편집기) |
| `environment.ts` | 환경 맵 타입 `EnvironmentMap`, `RoomEnvironmentOptions` (만드는 함수는 `node/environment.ts`) |
| `wear.ts` | 해진 느낌 그림 `drawWearMap`·`createWearTexture` (아래 "해진 느낌") |
| `styles/<이름>/` | 스타일 하나: `<이름>Material.ts`(옵션 타입·기본값, three.js 없는 값), `<이름>NodeMaterial.ts`(노드 재질) |
| `post/` | 스크린 패스 체인과 모듈 ([screenPass.md](screenPass.md)) |
| `batching/` | 멈춘 메시를 재질별로 한 메시로 잇는 `StaticBatcher`. 무늬·해진 느낌을 쓰는 PBR은 구운 좌표를 읽는 쌍둥이로 묶는다 ([batching.md](batching.md)) |
| `shading.test.ts`, `wear.test.ts` | 재질 프리셋, 톤 매핑 기본값, 해진 느낌 그림과 노드 재질 |

`SURFACE_KINDS`: `plain` 0, `wood` 1, `planks` 2, `paper` 3, `metal` 4, `plaster` 5, `fabric` 6, `stone` 7, `foliage` 8, `grass` 9, `glass` 10, `clay` 11, `bark` 12, `plastic` 13(결 있는 무광), `glossyPlastic` 14.

## 스타일

| 스타일 | 모습 | 색공간 | 옵션 (기본값) |
|---|---|---|---|
| `toon` | N·L 세 단계 음영, 빛 쪽 밝은 띠, 종이색으로 바래기, 흰빛 번쩍임 | sRGB 입력 그대로 출력 | `color`, `lightDir` 또는 `lights`, `shadeEdges`(0.35, -0.15), `shadeLevels`(1, 0.86, 0.72), `rim`(0.35), `paper`(흰색), `fade`(0), `flash`(0), `side` |
| `outline` | 뒷면 껍데기를 화면에서 법선 쪽으로 `thickness` 픽셀 밀어낸 테두리 | sRGB | `thickness`, `resolution`(그리기 버퍼 크기), `ink` (모두 필수), `recede`(선택: 스킨 메시처럼 굴곡진 물체에서 껍데기가 접혀 비치는 것을 막는다) |
| `pbr` | 금속성·거칠기 Cook-Torrance(GGX, Smith-Schlick, Schlick 프레넬), 직사광 하나 + 반구 앰비언트 또는 환경 맵 | 선형 입력, ACES·sRGB 출력 | 아래 표 |

- 인스턴싱(`InstancedMesh`)이면 인스턴스마다의 행렬과 `instanceColor`를 쓴다.
- 외곽선은 같은 지오메트리를 툰 메시와 함께 한 번 더 그린다. 뒷면만 그려(`BackSide`) 앞 메시가 가운데를 덮는다. 지오메트리는 꼭짓점을 합친 부드러운 법선(`mergeVertices` 뒤 `computeVertexNormals`)이어야 모서리에서 끊기지 않는다. 해상도는 `Vector2` 하나를 넘기고 화면 크기가 바뀌면 그 객체를 고친다.

### PBR 옵션

| 묶음 | 옵션 (기본값) | 하는 일 |
|---|---|---|
| 기본 | `baseColor`(0.8 회색), `metallic`(0), `roughness`(0.5, 0.04 아래는 0.04), `emissive`(0), `lightDir` 또는 장면 묶음 `lights`([sceneLights.md](sceneLights.md)), `lightColor`(1.6), `skyColor`, `groundColor`, `up`(+Y), `exposure`(1), `side` | 직사광과 반구 앰비언트 |
| 표면 무늬 | `surface`(-1 없음), `metersPerUnit`(1) | 무늬 번호를 주면 무늬가 밝기·요철·거칠기·금속성을 정하고 바탕색이 곱해진다. 무늬 자리는 물체 좌표 × 모델 배율 × `metersPerUnit`(미터) |
| 반투명 | `opacity`(1) | 1보다 작으면 미리 곱한 알파로 그린다. 몸체 색만 알파를 곱하고 반사는 그대로 더해, 비스듬히 볼수록 불투명하다. 투명한 판은 바탕색을 어둡게 두어야 뿌옇지 않다 |
| 환경 맵 | `envMap`(공유 uniform 가능), `envIntensity`(0), `envMaxLod`(8) | `envIntensity` > 0이면 반구 앰비언트 대신 큐브 맵을 읽는다. 반사는 반사 방향을 `sqrt(거칠기) × envMaxLod` 밉에서, 퍼지는 빛은 법선 방향을 `envMaxLod - 2` 밉에서 |
| 바탕 그림 | `map`, `mapBump`(0, 미터) | sRGB 그림을 메시 `uv`로 읽어 바탕색에 곱한다. 텍스처 `repeat`·`offset`은 쓰지 않으니 uv를 직접 늘린다. `mapBump` > 0이면 그림 밝기로 요철을 건다 |
| 화면 빛 | `screenLights: { count, positions, normals, colors, size }` | 스스로 빛나는 판(모니터 화면)을 앞쪽으로만 퍼지는 작은 면 광원으로 본다. 판 앞쪽 몫(cos) × 1 / (거리² + `size`²). 최대 `PBR_SCREEN_LIGHTS`(3)개 (메인 페이지는 모니터 둘과 아래를 보는 천장 등 하나), 배열을 함께 참조해 값을 고치면 바로 따른다. 빛 가림은 받지 않는다. `shadow`(`PbrScreenShadow`)를 주면 앞 `count`개 빛이 깊이 그림(가로 칸마다 빛 하나, 원근 행렬은 w로 나눔)으로 가린다 (최대 `PBR_SCREEN_SHADOWS` 2) |
| 빛 가림 그림 | `lightMask: { texture, matrix }` | 월드 자리를 `matrix`로 옮긴 xy(0~1)에서 빨강 값을 직사광에 곱한다(라이트 쿠키). 그림 밖은 가린다. 물체가 스스로 가리는 그림자는 아니다 |
| glTF 그림 | `normalMap`, `normalScale`(1), `metalRoughMap`, `alphaTest`(0) | 노멀 맵은 접선 속성 없이 위치·uv의 화면 미분으로 틀을 만들고 glTF 방향(초록 뒤집기)으로 읽는다. 금속성·거칠기 그림은 초록 거칠기·파랑 금속성을 곱한다. `alphaTest`는 alphaMode MASK |
| 그림자 | `shadow: { texture, matrix, bias?, normalBias?, texel }` | 비교 함수 단 `DepthTexture`를 3 × 3 하드웨어 비교로 읽어 직사광을 가린다. 그림 밖은 가리지 않는다. 깊이 그림은 쓰는 쪽이 그린다 |
| 하늘 가림 | `occlusion: { texture, matrices, directions, views, bias?, strength? }` | 하늘 여러 방향(최대 `PBR_OCCLUSION_VIEWS` 16)의 깊이 그림을 한 텍스처에 모아, 방향마다 보이는지를 N·방향 무게로 평균한 몫을 둘레 빛에 곱한다 (반구 앰비언트는 하늘에 그 몫, 땅에 그 반) |
| 해진 느낌 | `wear: { map, weights, edge?, tile?, uvScale?, strength? }` | 긁힘·닳음을 거칠기에. 아래 "해진 느낌" |
| 막, 정점 | `coat`, `position` | [modules.md](shading/modules.md) |
| 천 | `sheen`(0), `sheenRoughness`(0.5), `translucency`(0) | `sheen`은 보풀 광택(Charlie 분포, Neubelt 가림): 면·벨벳처럼 윤곽 쪽이 부옇게 밝다. 직사광·화면 빛에 더하고, 둘레 빛에는 어림값(정면 0.15 ~ 윤곽 0.75 몫)을 더한다. `translucency`는 얇은 천·종이의 비침: 뒤에서 든 직사광이 바탕색 × 이 값 × −N·L(요철 없는 면 법선)만큼 앞으로 배어 나온다. 빛 가림 그림·그림자를 그대로 받으므로 양면 판에 뒤쪽 빛 그림을 주면 뒤가 창인 자리만 밝다. 0이면 계산하지 않는다 |

**톤 매핑:** 옵션이 아니라 모든 PBR 재질이 함께 읽는 공유 uniform `PBR_TONE`(x 종류 `TONE_MAPPINGS`: 0 ACES 근사식, 1 AgX, 2 없음 / y AgX 노출 / z AgX 채도)이다. 기본은 ACES라 다른 콘텐츠는 그대로이고, 메인 페이지는 튜닝 `toneMapping`으로 AgX를, Sponza는 없음(스크린 패스 `hdrCamera`가 톤 매핑)을 고른다 (`agxFilm`은 three.js `AgXToneMapping` 식에 채도·대비를 더했다). 대비는 공유 uniform `PBR_TONE_CONTRAST`(기본 1)로, 시그모이드 값을 `AGX_CONTRAST_PIVOT`(0.6) 둘레로 거듭제곱해 어두운 쪽만 누른다.

배열 uniform 길이는 재질 `defines`의 `PBR_OCCLUSION_VIEWS`로 넣는다. 받은 배열 길이가 16이면 그 배열을 참조하고, 아니면 채운 새 배열을 쓴다.

### 해진 느낌

쓴 물건의 흔적(긁힘, 손때, 보풀, 닳은 자리)을 거칠기 디테일로 넣는다 (2026-12-13 사용자 요청). 그림 파일 없이 `wear.ts`가 그린다.

- **그림 (`drawWearMap(size, seed)`, `createWearTexture`):** 이어 붙는 RGBA 한 장(기본 512², 밉맵까지 약 1.3MB, 선형·반복). 채널 `WEAR_CHANNELS`: R 긁힘(곧은 잔긁힘, 한쪽으로 몰린 닦은 자국, 휜 쓸림), G 손자국(번진 기름 얼룩, 지문, 물 마른 고리), B 올·섬유(휜 보풀, 보풀 알갱이, 고운 결), A 닳음(넓게 닳은 자리). 바탕은 거의 0이고 흔적만 올라온다. 같은 씨앗이면 같은 그림이다. 그리는 데 약 0.4초(노드 기준) 걸려 쓰는 쪽이 한 번만 만들어 함께 쓴다.
- **읽기:** 물체 자체 좌표(미터) ÷ `tile`(기본 0.15m)을 세 축으로 깔아(트라이플래너) 법선 쪽 무게로 섞는다. 축마다 자리를 어긋나게 둔다. `uvScale` > 0이면 메시 `uv` × 이 값으로 읽는다 (정점이 움직이는 천처럼 자리로 읽으면 흔적이 미끄러지는 메시).
- **더하기:** 표면 무늬·그림이 정한 거칠기 뒤에 `(weights · 채널 + edge × 모서리) × strength`를 더하고 0.04~1로 자른다. 무게가 음수면 그 흔적이 있는 곳이 반들거린다 (손때 묻은 무광 플라스틱·천·종이). 바탕색·요철은 바꾸지 않는다.
- **모서리:** 화면에서 법선이 도는 빠르기 ÷ 자리가 옮는 빠르기(`fwidth`)로 굽은 정도(1/반지름)를 재 반지름 약 8mm에서 오르기 시작해 1.7mm 둘레에서 다 찬다. 닳은 자리·긁힘과 겹친 곳에서 더 세다. 면마다 법선이 끊긴 각진 모서리(`BoxGeometry`)는 잡지 못하고, 연필처럼 가는 원통은 몸 전체가 조금 모서리로 잡힌다.
- **비용:** 그리기 호출은 늘지 않는다. 해진 느낌을 단 재질의 픽셀마다 그림 세 번(uv면 한 번)과 `fwidth` 둘을 더 읽는다.

**환경 맵:** `createNodeRoomEnvironment(renderer, { size, rotation, extras })`는 three.js `RoomEnvironment`(스튜디오 방, `rotation`으로 조명 자리, `extras`로 더 놓을 물체)를, `createNodeSceneEnvironment(renderer, scene, size)`는 직접 꾸민 장면(빛나는 판은 1을 넘는 밝기, `toneMapped: false`)을 원점에서 한 번 그린다. 256 큐브, 반정밀 실수, 상자 필터 밉맵이고 돌려주는 `maxLod`를 `envMaxLod`로 넘긴다.

## 재질 프리셋

편집기의 재질 슬롯이 고르는 공용 목록이다 (결정 C6, [tools/editor.md](../tools/editor.md)).

- **프리셋:** 스타일 + 이름표 + 표면 무늬(또는 `null`) + 바탕색(선형) + 거칠기 + 금속성. **목록 (PBR 13):** `paper.matte`, `paper.glossy`, `plastic.matte`, `plastic.glossy`, `plastic.black`, `metal.brushed`, `metal.chrome`, `metal.gold`, `wood.light`, `wood.dark`, `fabric`, `stone`, `clay`.
- **처음 재질 `original`:** 콘텐츠가 만든 그대로다. 슬롯 기본값으로 두면 화면이 바뀌지 않는다.
- **함수:** `materialOptions(style)`(`original` + 그 스타일 이름), `materialLabel(id)`, `presetLook(id)`(`PbrLook`, `original`·모르는 이름이면 `null`).
- **슬롯 `pbrNodeLookSlot(...materials)`:** `apply(look)`은 프리셋 값(바탕색·거칠기·금속성·무늬)을 넣고, `apply(null)`은 처음 값으로 되돌린다(튜닝 연결이 다시 산다). 셰이더는 다시 짓지 않는다. `map`은 그대로라 그림 위에 바탕색이 곱해진다.
- 슬롯은 자기 스타일 프리셋만 받는다 (스타일마다 정점 속성과 빛 환경이 달라서). 지금은 PBR 프리셋뿐이다.
- 새 프리셋은 목록에 한 줄 더하면 편집기에 바로 나온다. 이름은 저장 값이라 바꾸지 않는다.

## 쓰는 곳

| 곳 | 쓰는 것 |
|---|---|
| 메인 페이지 책상·게임기 (`content/home/handheld/graphics/`) | `pbr` 스타일: 표면 무늬, 반투명 렌즈·유리, 해 질 녘 방 환경 맵(`createNodeSceneEnvironment`), 창 모양 빛 가림 그림(`windowLight.ts`), 모니터 화면 빛과 그 그림자(`screenLight.ts`·`screenShadow.ts`), 햇빛 그림자(`sunShadow.ts`), 바탕 그림, 커튼의 보풀 광택·비침(`look/curtain.ts`), 소품마다의 해진 느낌(`wear.ts`). 재질 슬롯(`deskMaterials.ts`). [content/home.md](../content/home.md) |
| 추상화 보기의 메인 페이지 장면 (`content/home/handheld/graphics/objects.ts`) | `outline` 스타일 (몸은 내장 `MeshToonMaterial`) |
| Sponza (`content/sponza/graphics/sponzaLayer.ts`) | `pbr` 스타일: glTF 그림, 그림자, 하늘 가림 |
| 구체 들판·홀로그램 들판 (`content/spheres/shaders/`) | `toon`·`pbr`·`surface` 함수 (`node.ts`). 재질 프리셋 값(`objects/materials.ts`의 `presetLook`) |
| 초원 (`content/meadow/shaders/`) | `color` 함수 (`node.ts`) |
| 상자 쌓기·기차·거인의 손 (`content/box-stack`·`train`·`giant-hand`의 `graphics/`) | `createToonNodeMaterial` |

## TSL 구현

같은 스타일의 노드 재질이다 ([engine/rendering.md](../engine/rendering.md), 결정 W1~W4). 창구는 `node.ts`이고 `index.ts`와 따로 둔다: `three/webgpu`를 가져오기 때문이다. 옵션 타입과 기본값은 `styles/<이름>/<이름>Material.ts`에 있다.

| 자리 | 하는 일 |
|---|---|
| `node.ts` | TSL판 공개 창구 |
| `node/uniforms.ts` | `floatNode`·`vec2Node`·`vec3Node`: 옵션 값을 uniform 노드로. 공유 uniform은 `onRenderUpdate`로 그리기마다 읽는다 |
| `node/color.ts`, `node/toon.ts`, `node/pbr.ts`, `node/surface.ts` | 공용 함수 `Fn`. `surface`는 `surfacePattern`(무늬 종류 0~14, 셰이더의 `Fn` 안에서 부르는 JS 함수)과 `surfaceBump` |
| `styles/toon/toonNodeMaterial.ts` | `createToonNodeMaterial` (`fragmentNode`) |
| `styles/outline/outlineNodeMaterial.ts` | `createOutlineNodeMaterial` (`vertexNode`·`fragmentNode`) |
| `styles/pbr/pbrNodeMaterial.ts` | `createPbrNodeMaterial(옵션, 만듦새)` (`fragmentNode`): 위 PBR 옵션을 모두 받는다. `pbrNodeLookSlot`(재질 슬롯)·`pbrNodeInfo` |
| `node/environment.ts` | `createNodeRoomEnvironment`·`createNodeSceneEnvironment` (`CubeRenderTarget`에 그린다) |

- **색:** 렌더러는 톤 매핑 없이(`NoToneMapping`) sRGB 변환만 한다 (W2). sRGB 값으로 계산하는 툰·외곽선은 마지막에 `srgbToLinear`로 내고, PBR은 셰이더에서 `PBR_TONE`대로 톤 매핑(ACES 근사식·AgX)한 선형 값을 낸다. 그러면 예전 GLSL 길과 같은 값이 화면에 나온다.
- **PBR 텍스처:** 바탕·노멀·금속성 거칠기 그림, 빛 가림 그림은 만들 때 준 텍스처를 쓴다. 환경 맵·그림자·하늘 가림·해진 느낌 그림은 공유 uniform이면 그리기마다 값을 읽는다. 텍스처 노드는 첫 그리기 때 지으므로 그때 값이 있으면 그대로 쓰고, 없으면 빈 텍스처로 짠 뒤 값이 생긴 프레임에 재질을 다시 짓는다 (두세 프레임 뒤 반영. 빈 텍스처의 필터 설정이 진짜와 달랐을 때 흐린 반사가 검어지던 것을 이렇게 피했다). 노드를 재질 만들 때가 아닌 셰이더 함수 안에서 지으면 값 갈아 끼우기가 일부 재질에만 닿는다. 그림자·하늘 가림은 `texture(...).compare(깊이)`로 읽는다. 환경 맵은 three.js 큐브 텍스처 규약을 따른다: 렌더 타깃 큐브(`CubeCamera`)는 그대로, 그림 여섯 장으로 만든 큐브는 x가 뒤집혀 읽힌다.
- **반투명 PBR (`opacity` < 1):** 선형 프레임 버퍼에서 섞고 마지막에 sRGB로 바꾼다. 예전 GLSL 길은 sRGB 값을 캔버스에서 섞었어서 같은 재질이 더 투명하게(덜 하얗게) 보인다. 유리 테두리가 사라지지 않게 sRGB로 바꾼 값을 선형처럼 낸다.
- **인스턴싱:** three.js가 `positionLocal`·법선에 인스턴스 행렬을 곱해 둔다. 툰은 `builder.object.instanceColor`가 있으면 그 색을 `color` 대신 쓴다 (노드 재질 기본 동작처럼 곱하지 않는다).
- **법선:** 툰은 `normalWorldGeometry`(뒷면에서 뒤집지 않음)를 쓴다.
- **확인:** 옮길 때 같은 장면을 GLSL 길과 TSL 길(WebGPU와 WebGL2 대체)로 그려 픽셀을 비교했다 (2026-12-14, 헤드리스 Chromium SwiftShader): 툰·외곽선은 채널당 1 이하, PBR은 반투명 구 말고 같다. 표면 무늬 14종·해진 느낌은 WebGL2 대체 최대 1/255, 실제 WebGPU 평균 0.3/255 (잔알갱이 해시 정밀도 차이).
- **표면 무늬·해진 느낌 (3c):** `surface`·`wear`는 GLSL 때와 같은 식이다. 자리는 물체 자체 좌표(`positionGeometry` × 모델 배율)이고, 정적 묶음 메시는 정점에 구운 `aLocalPos`·`aLocalNormal`을 읽는다 (`PbrNodeBuild.bakedLocal`). 슬롯으로 무늬를 켤 재질은 `switchableSurface`로 만든다 (무늬 코드를 항상 넣는다).
- **재질 슬롯·묶음:** `pbrNodeLookSlot`은 `pbrLookSlot`과 같이 프리셋 값(바탕색·거칠기·금속성·무늬)을 넣고 되돌린다. 정적 묶음(`batching`)은 무늬·해진 느낌을 쓰는 노드 재질에만 구운 좌표를 읽는 쌍둥이(`userData.batchTwin`)를 만들고, 슬롯 값 uniform은 나눠 쓴다. 쓰지 않는 재질은 그대로 묶는다.

## 노드 빌드 공유

three는 재질마다 노드 id로 캐시 키를 만들어, 모습이 같아도 재질마다 TSL → WGSL 변환(노드 빌드)을 다시 한다. 메인 페이지에는 구조가 같은 PBR 재질이 수십 개라 휴대폰 로딩 시간 대부분이 이 변환이었다 (노드 빌드 243번, 2026-12-15).

- **키:** `pbr/pbrShareKey.ts`가 옵션에서 재질마다 다른 값(색·거칠기·금속성·발광·노출·방 빛 세기·직사광 색·표면 번호·요철 세기·불투명도·해진 느낌 값·그림 세 장)을 뺀 나머지를 문자열로 만든다. 숫자·문자는 값으로, 객체(텍스처·Vector3·공유 uniform)는 객체 자체로 가르고, 뺀 값 중 틀을 가르는 것(무늬 유무, 요철 사용, 반투명)은 따로 넣는다. 그림은 틀을 가르는 모양(형식·색 공간·필터)만 넣고 되풀이 방식은 뺀다. 없는 옵션과 `null`은 같다. 재질의 `customProgramCacheKey`가 이 키를 낸다.
- **값 읽기:** 뺀 값은 `node/uniforms.ts`의 `objectFloat`·`objectVec3`·`objectVec4`·`objectTexture`로 그리기 직전에 그 물체의 재질(`userData.pbrParams`)에서 읽는다. 공유하는 재질끼리는 첫 재질의 노드 그래프를 쓰므로, 재질마다 다른 값은 모두 이렇게 읽거나 키에 들어 있어야 한다. 새 옵션을 더할 때 둘 중 하나를 꼭 고른다.
- **우버 (`pbr/uber.ts`, 기본 꺼짐):** 표면 무늬 코드를 모든 불투명 PBR에 넣고 번호로 켜면 구조가 35 → 약 20종, 프로그램이 92 → 73개로 준다(클라우드). 폰에서는 이득이 확인되지 않았다 (`#162` 트레이스 한 쌍: `home:compile` 켬 6.5초, 끔 4.9초, 표본이 하나라 유의하지 않음). 셰이더가 커지는 위험이 있어 기본은 끄고 주소 `?uber=1`로만 켠다. 더 묶는 것은 하지 않았다.
- **슬롯:** `pbrNodeLookSlot`이 쓰는 보이는 값(`look`)도 그 물체의 재질에서 읽는다.
- **늦게 생긴 공유 텍스처:** 값이 생기면 키의 `epoch`를 올려 공유하는 재질을 모두 다시 짓는다.
- **효과:** 클라우드(CPU 렌더링) 노드 빌드 342 → 143번. 휴대폰 `ready` 20.6 → 14.3초 (컴파일 10.0 → 6.0초). 재질 구조 키 51 → 35종 (null 정리·노출·되풀이 방식, 2026-12-15).

## 새 스타일·함수 더하기

1. `styles/<이름>/<이름>Material.ts`에 옵션 타입과 기본값(`Vec3Input`, `FloatInput` 등으로 받아 공유 uniform을 쓸 수 있게)을, `<이름>NodeMaterial.ts`에 `create<이름>NodeMaterial(options)`를 둔다. 색공간을 주석에 밝힌다 (sRGB로 계산하면 `srgbToLinear`로 낸다, W2).
2. `node.ts`에서 내보내고, 여러 스타일이 함께 쓸 계산은 `node/<이름>.ts`에 `Fn`으로 둔다.
3. 텍스처 노드는 재질을 만들 때(또는 첫 빌드 때 한 번) 지어야 값 갈아 끼우기가 먹는다. 분기 안 텍스처 읽기는 `.level()`, 화면 미분은 `If` 밖에서 부른다.
4. 브라우저에서 콘솔 오류(노드 오류)를 보고, 이 문서의 "스타일"과 "쓰는 곳"을 고친다.

## 함정·한계

- 환경 맵 밉맵이 상자 필터라 아주 거친 면의 반사는 실제 사전 필터보다 덜 고르다.
- 공용 툰은 three.js 그림자 맵을 받지 않는다. 그림자가 필요한 툰은 내장 `MeshToonMaterial`을 쓴다.
- 재질 `dispose`는 `map` 등 텍스처를 버리지 않는다. 넘긴 쪽이 버린다 (메인 페이지 `handheldView`의 정리가 그림을 버린다).
- **`Fn`은 `setLayout` 없이는 부르는 자리마다 펼쳐진다.** 그 안에서 또 부르는 `Fn`도 펼쳐져, 여러 번 부르는 작은 함수(해시·노이즈·fbm)가 셰이더를 수십 배로 키운다. 표면 무늬 함수가 그랬다: `switchableSurface` PBR 조각 셰이더가 WGSL 약 21만 7천 자, 노드 빌드 약 100ms였고 메인 페이지 재질마다 따로 지어 첫 화면 셰이더 준비가 31초 걸렸다 (2026-12-15 휴대폰). `surfaceHash`·`surfaceNoise`·`surfaceFbm`(지금 `hash3`·`valueNoise3`·`fbm3`)·`surfacePlane`에 `setLayout`을 달아 진짜 셰이더 함수로 만들자 약 2만 2천 자, 약 11ms가 됐다 (같은 식이라 모습은 같다). 여러 번 부르는 공용 `Fn`에는 `setLayout`을 단다. 화면 미분(`dFdx`)을 쓰는 함수는 펼친 채 둔다.
- TSL `mat3`에 숫자 9개를 주면 행 순서다 (열 순서로 쓰려면 `vec3` 열 셋). 한 그리기에 꼭짓점 버퍼 8개 한도, WebGPU 점은 1px (네모 실례로 그린다).

## 남은 일

- 지운 엔진 툰 셰이더의 조명(4단계 툰, 하프톤)을 다시 쓰게 되면 공용 툰 스타일의 조각으로 옮긴다 ([engine/rendering.md](../engine/rendering.md)).
- 공용 툰이 three.js 그림자 맵을 받게 하면 내장 `MeshToonMaterial`을 쓰는 곳도 공용으로 옮길 수 있다.
