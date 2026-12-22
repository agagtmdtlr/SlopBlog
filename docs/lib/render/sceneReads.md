# render 층 그리는 순서 값·뒷배경 읽기·환경 큐브 맵·하늘 가림·판 광원 그림자

<!-- 색인: render 층 그리는 순서 값·뒷배경 읽기·환경 큐브 맵 | `renderOrder`, `readsScene`·`sceneColorAt`, `EnvironmentCubeFeature`·`TextureRef`·큐브 자리 -->

[render.md](../render.md)에서 나눈 문서. 콘텐츠를 옮기며(포팅 단계 6, [plans/webgpuPort.md](../../plans/webgpuPort.md)) 재질 격자([content/materials.md](../../content/materials.md))가 처음 쓴 세 기능과 Sponza([content/sponza.md](../../content/sponza.md))가 처음 쓴 하늘 가림, 메인 페이지가 처음 쓴 판 광원 그림자다. three 길의 `renderOrder`, `viewportMipTexture`, `CubeCamera` + 밉, PBR `occlusion`, 화면 빛 그림자(`screenLights.shadow`)에 해당한다.

- **기준:** main `0565ce7` + 재질 격자 옮기기 (2026-12-21)

## 그리는 순서 값

노드의 `renderOrder`(정수, 기본 0)는 정렬 키의 `pass` 칸(0~15)에 `renderOrder + 8`로 들어간다 (−8~7 밖은 끝으로 자른다). 키 차례는 통(불투명 → 반투명) → `pass` → 파이프라인 → 재질 → 깊이라서, 같은 통 안에서 작은 값을 먼저 그린다 (three.js와 같다). 반투명 통 안의 뒤→앞 정렬은 같은 `pass` 안에서만 한다.

## 뒷배경 읽기

재질 상태 `readsScene: true`인 재질(반투명 유리 따위)은 자기보다 먼저 그린 화면을 읽는다. 셰이더는 패스 묶음(그룹 0)의 `sceneColorTexture`·`sceneColorSampler`를 읽는 도우미 둘을 쓴다:

- `screenUv(position)`: 조각 자리(`@builtin(position)`)를 0~1 화면 좌표로.
- `sceneColorAt(uv, mip)`: 그 자리의 뒷배경 색(선형). 밉 수가 클수록 흐리다 (밉마다 2 × 2 평균, three `viewportMipTexture`와 같다). 캔버스에 바로 그릴 때(`outputLinear` 0)는 sRGB를 풀어 돌려준다.

차례: 그리기 목록에서 처음 나오는 읽는 재질 앞에서 메인 패스를 둘로 나눈다 (`ScenePass.splitAt`). 앞 패스(`scene (before backdrop)`)가 그 앞까지 그리고 MSAA를 풀어 뒷배경 텍스처(그래프 텍스처 `scene backdrop`, 메인 색 형식, 밉 전부)의 밉 0에 쓰고, 밉을 만든 뒤(`generateMips`), 뒤 패스가 색·깊이를 이어 받아(load) 나머지를 그린다. 읽는 재질이 없으면 나누지 않는다 (패스 하나). 읽는 재질이 여럿이어도 뒷배경은 첫 읽는 재질 앞의 한 장이라서, 읽는 재질끼리는 서로 비치지 않는다 (three 길과 같다: 프레임마다 한 번 복사).

## 환경 큐브 맵

`EnvironmentCubeFeature`(기능)가 큐브 텍스처 하나를 한 번 굽는다: 방향마다 빛(`radiance(dir) -> vec3f` WGSL)을 받아 여섯 면(three `CubeCamera`의 면 차례·방향)에 쓰고 면마다 밉을 만든다 (형식 `rgba16float`, `maxLod = log2(size)`). 구운 텍스처는 `RenderContext.textures`(텍스처 이름표 → GPU 텍스처, [scene.md](../scene.md) "텍스처 이름표")에 걸려 다음 프레임부터 재질의 큐브 자리(`TextureSlot.dimension: 'cube'`, WGSL `texture_cube<f32>`)가 읽는다. 굽기 전에는 검은 큐브를 대신 묶고, 파이프라인을 기다리는 동안 `pending`을 센다.

- 읽는 쪽 방향: three는 면을 가로세로 모두 뒤집어 담는다. 같은 값을 읽으려면 `vec3f(-d.x, d.y, d.z)`로 찾는다 (`ENVIRONMENT_DIRECTION_WGSL`).
- 가져오기는 `lib/render/features/environmentCube`·`lib/shading/wgsl/environment`에서 바로 한다. 색인(`lib/render`·`lib/shading/wgsl`)에 걸면 쓰지 않는 콘텐츠의 공유 덩이에도 들어가 번들이 커진다 (기차 gpu 길 +5KB gzip).
- 밝기 식이 그림을 읽을 때는 `images`(이름마다 `<name>Texture`·`<name>Sampler`, 캔버스는 `flipY`로 뒤집어 올리거나 RGBA 픽셀, 기본 sRGB)로 넘긴다. 굽기 전에 한 번 올린다 (메인 페이지 노을 방 창의 하늘 그림).
- 메인 페이지 노을 방(three 길 `createDuskRoom` + `createNodeSceneEnvironment`)은 `content/home/handheld/graphics/gpu/duskEnvironment.ts`의 `enableDuskEnvironment`가 같은 방을 광선으로 찾는 식으로 굽는다. 확인은 `tools/gpu/duskEnvironment.gpucheck.ts`(면·밉마다 평균 상대 차이 0.02 아래, 가장자리 픽셀 몫): 단계 8d부터 three 길이 낸 기록값(`duskEnvironment.reference.json`)과 견준다.
- 방 환경(three `RoomEnvironment`)의 빛은 [shading/wgsl.md](../shading/wgsl.md) "환경 큐브 맵"의 `enableRoomEnvironment`가 넘긴다. 확인은 `tools/gpu/environment.gpucheck.ts`(면·밉마다 평균 상대 차이 0.005 아래, 단계 8e부터 기록값 `environment.reference.json`과).

## 하늘 가림

`SkyOcclusionFeature`(`features/skyOcclusionFeature.ts`, 옛 three 길 PBR `occlusion`과 같은 식): 회랑 안·기둥 뒤처럼 하늘이 덜 보이는 곳의 둘레 빛(하늘·땅 반구 앰비언트)을 줄인다.

1. 콘텐츠가 하늘 쪽 방향들(최대 `SKY_OCCLUSION_VIEWS` 16)과 둘레 구(`setArea({ center, radius })`), 읽는 값(`setReading(bias, strength)`: 법선 쪽으로 밀어 읽는 거리, 세기)을 준다.
2. `prepare`: 처음 한 번(둘레를 바꾸거나 `invalidate()`면 다시) 방향마다 깊이 보기를 부탁한다. 카메라는 해 그림자와 같은 꼴이다: 둘레 가운데에서 지름만큼 물러나 반지름 0.5~3.5배 깊이, 위쪽은 `upFor`. 깊이 보기는 기본 양면(`cull: 'none'`)이다.
3. `beforeScene`: 그린 프레임에는 층이 방향 수인 깊이 그림 묶음(`depth32float`, 한 변 기본 512)의 층마다 지우고 그린다 (`layerView(i)`). 덜 준비돼 빠진 그리기가 있으면 다음 프레임에 다시 그리고 `pending()`에 더한다. 매 프레임 패스 묶음에 넘긴다 (`passInputs.useSkyOcclusion`).
4. 메인 패스: 그룹 1 자리 5(`OCCLUSION_LAYOUT`: 방향별 행렬·방향, `params` = 방향 수·밀기·세기)와 자리 6(`texture_depth_2d_array`, 비교 샘플러는 그림자 것)에 꽂는다. 기능이 없으면 방향 수 0인 빈 묶음이라 재질의 `skyVisibility`가 1이다.

- 재질: 머리의 `skyVisibility(world, normal)`가 방향마다 하늘이 보이는지(깊이 비교, 0.002 치우침) 보고 면이 그 방향을 향한 만큼 무게를 준 평균을 낸다. 무게가 작으면 고른 평균으로 옮겨 가고, 세기만큼 1에서 섞는다. 공용 PBR은 하늘 빛을 그 몫만큼, 땅 빛은 그 절반만큼 줄인다.
- 옛 three 길은 4×4 칸 하나짜리 그림(아틀라스)에 그렸다. 지금은 층 묶음이라 칸 가장자리에서 옆 칸을 읽지 않는다 (둘레 밖은 비어 있어 화면은 같았다).

## 판 광원 그림자

`PanelShadowFeature`(`features/panelShadowFeature.ts`, 옛 three 길 PBR `screenLights.shadow`와 같은 식): 판 광원(`SceneLights.setPanels`, 모니터 화면 빛)마다 원근 깊이 그림으로 그 판의 빛을 가린다.

1. 콘텐츠가 판 수의 최대(`panels`, 1~`PANEL_SHADOW_VIEWS` 4)와 카메라 값(`fov` 기본 130°, `near`·`far`, 한 변 `size`)을 주고, 판마다 카메라(`setPanel(i, { eye, target, up })`), 그림자를 쓰는 판 수(`setCount`), 읽는 값(`setReading(bias, normalBias)`)을 준다.
2. `prepare`: 카메라를 놓은 앞쪽 판(`setCount` 안, 처음 빈 판 앞까지)만 깊이 보기를 부탁한다. 카메라가 옮기거나 판 수가 바뀌거나 `invalidate()`일 때만 다시 그려 평소 프레임에는 비용이 없다. 깊이 보기는 기본 양면이다.
3. `beforeScene`: 하늘 가림과 같은 층 깊이 패스(`LayeredDepthPass`)로 판마다 한 층을 그리고 패스 묶음에 넘긴다 (`passInputs.usePanelShadow`).
4. 메인 패스: 그룹 1 자리 7(`PANEL_SHADOW_LAYOUT`: 판별 행렬, `params` = 판 수·깊이 치우침·법선 밀기·칸 크기)과 자리 8(`texture_depth_2d_array`)에 꽂는다. 기능이 없으면 판 수 0이라 1이다.

- 재질: 머리의 `panelShadow(i, world, normal)`이 판 i의 그림 자리에서 1.5칸 간격 네 점을 비교해 평균한다. 그림 밖(가장자리 1.5칸 안쪽 밖, 시야 뒤, 깊이 1 넘음)과 그림자를 쓰지 않는 판은 1이다. 공용 PBR의 `pbrPanels`가 판마다 빛에 곱한다 (요철 없는 면 법선으로 민다, 반투명의 반사도 같이).
- 옛 three 길은 가로 칸 아틀라스 한 장에 그렸다. 지금은 층 묶음이라 칸 경계를 넘어 읽지 않는다 (1.5칸 안쪽만 읽어 화면은 같았다).
- 견주기는 `tools/gpu/panelShadow.gpucheck.ts`: 판과 바닥 사이 상자가 바닥에 그림자를 드리우고, 그 밖은 기능이 없을 때와 같다. 메인 페이지 카메라 값은 `content/home/handheld/look/screenShadow.ts`에 있다 (`screenShadow.test.ts`가 같은 점이 같은 그림 자리에 맺히는지 본다).
