# 공용 셰이더 WGSL판 (`lib/shading/wgsl/`)

순수 WebGPU 길(`?engine=gpu`)의 공용 셰이더: 조각(`*.wgsl`)과 공용 재질 타입 `toon`·`outline`·`pbr`. three 길 TSL판([../shading.md](../shading.md), `lib/shading/node/`·`styles/`)과 이름·식이 같다. 포팅 계획 [plans/webgpuPort.md](../../plans/webgpuPort.md)의 단계 4다. 조립하는 쪽은 [../render.md](../render.md) "셰이더 조립".

- **기준:** main `4ac0294` + 단계 4 (2026-12-21)
- **규칙:** [rules.md](../../rules.md)의 "구조". 이 폴더는 three.js를 가져오지 않는다 (기본값은 three 없는 `styles/pbr/pbrDefaults.ts`·`styles/toon/toonMaterial.ts`에서 읽는다)

## 쓰는 법

```ts
import { installShading, PBR_MATERIAL } from '../../lib/shading/wgsl';
installShading(renderContext); // 공용 조각 + 공용 재질 타입 (여러 번 불러도 된다, 콘텐츠를 바꿔도 남는다)
const wood = new Material(PBR_MATERIAL.name, { baseColor: [0.4, 0.25, 0.1], roughness: 0.6 }).define('SURFACE', true).set('surface', SURFACE_KINDS.wood);
```

- 게임·씬마다 셰이더를 따로 만들지 않고 먼저 이 재질을 쓴다. 콘텐츠만의 셰이더는 `<콘텐츠>.<이름>` 타입으로 등록하고, 템플릿에서 `#import hash, noise`처럼 공용 조각을 부른다.
- 빛은 재질이 아니라 프레임 묶음에서 온다: `renderContext.lights`(scene `SceneLights`), 톤 매핑은 `renderContext.tone`. 해 그림자는 `renderContext.enable(new ShadowFeature())`와 노드의 `castShadow`·`receiveShadow`.

## 조각

| 이름 | 파일 | 함수 | TSL판 |
|---|---|---|---|
| `hash` | `hash.wgsl` | `pcg`·`hash`·`pcg2d`·`pcg3d`·`sinHash`·`sinHash2`·`hash3` | `node/hash.ts` |
| `noise` | `noise.wgsl` | `valueNoise2`·`fbm2`·`valueNoise3`·`fbm3` (`hash`를 부른다) | `node/noise.ts` |
| `color` | `color.wgsl` | `srgbToLinear`·`linearToSrgb`·`luminance`·`adjustSaturation`·`acesFilm`·`agxFilm`·`toDisplay` (프레임을 읽지 않아 후처리 셰이더도 부른다) | `node/color.ts` |
| `tone` | `tone.wgsl` | `toneMap`(프레임 `tone`, `color`를 부른다. 단계 5에 `color`에서 나눔) | `node/color.ts` |
| `fog` | `fog.wgsl` | `distanceFog`·`applyFog(srgb, world, scale)` (프레임 `fog`·`background`) | `node/fogFrame.ts` |
| `toon` | `toon.wgsl` | `toonShade`·`toonRim` | `node/toon.ts` |
| `pbr` | `pbr.wgsl` | `grazing`·`pbrF0`·`pbrDirect`·`pbrAmbientLit`·`pbrAmbient`·`pbrSheen`·`pbrSheenAmbient`, 판 광원 `panelHit`·`pbrPanels`(판마다 머리의 `panelShadow`로 가린다) | `node/pbr.ts`, `pbrNodeMaterial.ts`의 화면 빛 |
| `surface` | `surface.wgsl` | `surfacePattern(kind, p, n, axis)`(15가지, `SURFACE_KINDS`)·`surfacePlane`·`surfaceBump` | `node/surface.ts` |
| `wear` | `wear.wgsl` | `wearTriplanar`·`wearEdge`·`wearRoughness` | `pbrNodeMaterial.ts`의 wear 갈래 |

한두 콘텐츠만 쓰는 조각은 공용 묶음(`SHARED_CHUNKS`)에 넣지 않는다: 안 쓰는 콘텐츠 번들에 실리지 않게 쓰는 콘텐츠가 제 조각으로 등록한다 (`render.shaders.register(조각)`, 콘텐츠를 바꾸면 지워진다).

| 이름 | 파일 | 함수 | TSL판 | 쓰는 곳 |
|---|---|---|---|---|
| `voronoi` | `voronoi.wgsl`, 묶음 `voronoi.ts`의 `VORONOI_CHUNK` | `voronoi3(p, flow, stretch, jitter)` → 첫째·둘째 점과 거리 차이 | `node/voronoi.ts` | 작은 행성 붓 조각 |

## 콘텐츠 막

`pbrCoatMaterial({ name, coat, params, textures })`는 공용 PBR에 콘텐츠 막을 단 재질 타입을 만든다 (TSL판 `PbrOptions.coat`). 빛·그림자·톤 매핑·변형은 PBR 그대로이고, 막 함수 `fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface`가 빛을 받기 전 바탕색·거칠기·금속성을 고친다 (`normal`은 요철 전 면 법선). 막 값·텍스처 자리는 PBR 것 뒤에 붙는다. 템플릿의 `//#coat` 자리에 들어가고, 막 없는 PBR은 그대로 돌려주는 막을 쓴다. 작은 행성 땅·바다가 쓴다 ([../../content/planet.md](../../content/planet.md) "두 그리기 길").

꼭짓점 막(`world` 옵션, TSL판 `PbrOptions.position`)은 `fn pbrWorld(v: VertexIn) -> vec4f`로 꼭짓점의 월드 자리를 낸다 (템플릿의 `//#world` 자리). 인스턴스 행렬은 `instanceTransform(v)`, 객체 행렬은 `object.world`로 읽고, 깊이 맛(`DEPTH_PASS`)에서도 불린다. 막 없는 PBR은 `modelMatrix(v)`를 곱한다. 이끼 낀 게임기의 잎·풀 바람이 쓴다 ([../../content/overgrown.md](../../content/overgrown.md) "두 그리기 길").

## 재질 타입

| 타입 | 값 (재질 `set` 이름) | 변형 | 상태 |
|---|---|---|---|
| `toon` | `color`(sRGB)·`shadeEdges`·`shadeLevels`·`rim`·`fade`·`paper`·`flash` | `DOUBLE_SIDED` | 불투명. 인스턴스 색이 있으면 `color` 대신 그 색. `DOUBLE_SIDED`는 컬링만 끈다 (TSL판 `side: DoubleSide`처럼 뒷면도 지오메트리 법선 그대로) |
| `outline` | `ink`(sRGB)·`thickness`(타깃 픽셀)·`recede` | `RECEDE` | 앞면을 버린다, 그림자를 드리우지 않는다 |
| `pbr` | `baseColor`(선형)·`metallic`·`roughness`·`emissive`·`opacity`·`exposure`·`sheen`·`sheenRoughness`·`translucency`·`surface`·`metersPerUnit`·`mapBump`·`normalScale`·`alphaTest`·`wearWeights`·`wearEdge`·`wearStrength`·`wearTile`·`wearUvScale`(0보다 크면 해짐을 uv로 읽는다)·`lightScale`·`envIntensity`·`envMaxLod`·`lightMaskMatrix` | `MAP`·`MAP_BUMP`·`METAL_ROUGH_MAP`·`NORMAL_MAP`·`SURFACE`·`WEAR`·`SHEEN`·`TRANSLUCENCY`·`ALPHA_TEST`·`DOUBLE_SIDED`·`ENV_MAP`·`LIGHT_MASK` | `opacity` < 1이면 반투명 통·미리 곱한 알파·그림자 드리우지 않음 |

- `pbr` 텍스처 자리: `map`(바탕색, sRGB)·`metalRough`(초록 거칠기·파랑 금속)·`normalMap`(glTF 꼴)·`wear`(`drawWearMap` 그림)·`env`(큐브, 환경 맵)·`lightMask`(빨강이 직사광 받는 몫, 가장자리 늘이기). 변형을 켜야 읽는다.
- `pbr` 빛: 해(`frame.lightDirection`·`lightColor` × 재질 `lightScale` × `receivedShadow`, `LIGHT_MASK`면 × 가림 그림: `lightMaskMatrix`가 월드 자리를 그림 uv로 옮기고 그림 밖은 0) + 판 광원 + 둘레 빛(`ENV_MAP`이고 `envIntensity` > 0이면 환경 큐브 맵: 반사 방향을 거칠기 밉 `sqrt(거칠기) × envMaxLod`에서, 퍼지는 빛을 `envMaxLod − 2`에서 읽어 하늘 가림만큼 줄인다. TSL판 `envMap`과 같다. 아니면 하늘·땅 반구 앰비언트(하늘 가림 `skyVisibility`만큼 하늘 빛, 그 절반만큼 땅 빛을 줄인다, [../render/sceneReads.md](../render/sceneReads.md) "하늘 가림")) + `emissive`, × `exposure`, 프레임 톤 매핑 뒤 `outputFromLinear`로 낸다. 톤 매핑 없음(2)은 HDR 카메라 모듈이 노출·톤을 맡는다 (후처리 체인의 선형 타깃).
- 깊이 보기(그림자·하늘 가림)에서 `ALPHA_TEST` 재질은 조각 함수 `fsDepth`로 바탕색 그림 알파를 잘라 버린다 (타입의 `depthFragment`).
- 무늬(`SURFACE`)·해짐(`WEAR`)은 물체 자체 좌표 × 객체 크기에 붙는다 (three 길 `positionGeometry × modelScale.x`).

## 색

gpu 길 메인 패스는 캔버스를 sRGB 보기로 그린다 ([../gpu.md](../gpu.md) "색과 깊이"): 재질이 선형 값을 내면 풀기·섞기가 선형으로 되고 쓸 때 sRGB로 바뀐다. 그래서:

- 재질은 render 층 머리의 출력 변환으로 낸다 (단계 5): 툰·외곽선·unlit은 sRGB로 계산해 `outputFromSrgb`, PBR은 선형으로 계산해 톤 매핑하고 `outputFromLinear`. 캔버스 sRGB 보기나 후처리 체인의 선형 타깃에 그리면(`frame.outputLinear`) 선형 값이, sRGB 보기가 없는 캔버스면 화면 값(sRGB)이 나온다. three 길과 같은 값이다.
- 반투명은 선형으로 섞인다 (단계 6부터 체인이 없어도). 반투명 PBR(`opacity` < 1)은 three 길처럼 톤 매핑한 값을 sRGB로 한 번 더 바꿔 선형 값처럼 내고, three 노드 재질의 미리 곱한 알파 출력(`premultipliedAlpha`)처럼 알파를 한 번 더 곱한다 ("반사가 또렷하게", 작은 행성 바다의 픽셀 비교로 맞췄다).

## 환경 큐브 맵

`enableRoomEnvironment(render, { size?, rotation?, label? })`(`environment/`)는 three 길 `createNodeRoomEnvironment`(three `RoomEnvironment`를 `CubeCamera`로 래스터화)의 gpu판이다. 방 상자·상자 여섯·빛 상자 여섯·점광을 래스터화하는 대신 방향마다 광선으로 처음 닿는 면을 찾고, 그 면을 three와 같은 식(흰 MeshStandard, 거칠기 1: Lambert × (1 − F) + GGX, DFG 표로 여러 번 튐 보정)으로 점광에 비춘 값을 낸다 (`roomEnvironmentWgsl`). 굽기는 render 층 기능 `EnvironmentCubeFeature`가 한다 ([../render/sceneReads.md](../render/sceneReads.md) "환경 큐브 맵"). 돌려주는 `ref`(텍스처 이름표)를 재질의 큐브 자리에 걸고 `maxLod`로 거칠기마다 밉을 고른다.

- DFG 표(`environment/dfgLut.ts`)는 three `DFGLUT`(16 × 16 반정밀도)를 그대로 옮겼다. `dfgLut(roughness, dotNV)`로 읽는다.
- 두 길 견주기: `tools/gpu/environment.gpucheck.ts`(크기 32, 면·밉마다 평균 상대 차이 0.0000).

## TSL판과 다른 곳

- 화면 빛 그림자·편집기 회색 흙 보기는 아직 없다 (`coat`는 위 "콘텐츠 막"). 메인 페이지를 옮길 때 더한다. 해 가림 그림·환경 맵 세기는 TSL판처럼 빛 묶음에서 오지 않고 재질 값·이름표로 넣는다 (메인 페이지 `look/homeLights.ts`). 하늘 가림(`occlusion`)은 재질 값이 아니라 render 층 기능(`SkyOcclusionFeature`)이 패스 묶음으로 넘긴다.
- 재질 값을 그리기마다 읽는 공유(`pbrShareKey`·`objectFloat`)는 필요 없다: 값은 재질 uniform, 구조는 변형 키라 같은 구조는 파이프라인 하나다.
- 알파 자르기는 조각 끝에서 버린다 (미분·`textureSample`을 고른 흐름에 두려고).

## 확인

- `wgsl.test.ts`: 조각마다, 그리고 공용 재질 타입 셋과 `unlit`을 변형(끔·하나씩·모두)·꼭짓점 흐름(메시·자리만·인스턴스)·맛(색·깊이) 조합마다 조립해 GPU 없는 검사(`lib/render/testing/wgslLint.ts`)를 돈다. 형·uniformity는 보지 않는다.
- `tools/gpu/materials.gpucheck.ts` (`npm run test:gpu`): 같은 조합과 옮긴 콘텐츠의 제 재질 타입(재질 격자 `materials.*`, 구체 들판 `spheres.*`, 작은 행성 `planet.*`) 336벌을 실제 컴파일러(Dawn의 Tint)로 컴파일한다 ([../render/post.md](../render/post.md) "확인"). 2026-12-21 naga로도 모두 통과했다.
- 실제 화면은 배포 버전에서 `?content=box-stack&engine=gpu`(공용 툰, three 길과 같아야 한다)와 `&shading=pbr`(공용 PBR 무늬·판 없는 해·반구 앰비언트·해 그림자)를 로컬에서 본다.
