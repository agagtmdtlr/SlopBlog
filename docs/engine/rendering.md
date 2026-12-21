# three.js 렌더러

실행 틀의 렌더러 구조, three.js가 맡는 것과 우리 코드가 맡는 것의 경계, 그리기 순서, 셰이더(TSL) 규약, 색공간·톤 매핑, 새 재질을 만들 때와 브라우저로 확인하는 방법. WebGPU 렌더러로 옮길 때(2026-12-14) 정한 결정과 함정도 여기에 남긴다.

- **기준:** main `c64a952` (2026-12-16), `three`·`@types/three` 0.187
- **규칙:** [rules.md](../rules.md)의 "three.js"

## 한눈에

렌더링은 three.js가 한다. 우리 코드는 GPU API(WebGPU·WebGL2)를 직접 부르지 않고, three.js 위에서 장면·재질·렌더 타깃·후처리 순서를 짠다 (아래 "three.js와 우리 코드의 경계"). 렌더러는 `three/webgpu`의 `WebGPURenderer` 하나이고, 이름과 달리 그리는 API는 three.js가 고른다: WebGPU가 있으면 WebGPU로, 없으면 같은 노드 재질을 WebGL2 백엔드로 그린다. 우리 쪽에는 백엔드를 고르는 코드나 주소 옵션이 없다. 실행 틀의 `Renderer`는 콘텐츠를 모르고, 콘텐츠가 `Graphics`로 등록한 하늘 상자·층·후처리를 프레임마다 받은 카메라와 빛(`FrameView`)으로 그린다 ([architecture.md](architecture.md) "그래픽 등록"). 지오메트리·셰이더·uniform은 모두 콘텐츠 층(`RenderLayer`)이 갖는다.

그리는 길은 둘이다.

| 길 | 쓰는 곳 | 하는 일 |
|---|---|---|
| 층 (`ContentInstance.render`) | 씬 넷 | `Renderer.render`가 배경 → 층 → 후처리 → 덧그리는 층 차례로 그린다. 자동 지우기를 끈다 |
| 직접 (`ContentInstance.draw`) | 메인 페이지 | 콘텐츠가 `graphics.webgpu`(같은 `WebGPURenderer`)로 제 장면을 그린다. three.js 기본값(자동 지우기)이고, 후처리 체인도 직접 쓴다 ([content/home.md](../content/home.md)) |

추상화 보기(`layout/`)는 제 `WebGPURenderer` 둘(작업 화면·비율 띠)을 만든다.

이 문서는 three 길이다. three.js에서 순수 WebGPU로 옮기는 동안(2026-12-21~, [plans/webgpuPort.md](../plans/webgpuPort.md)) 옮긴 콘텐츠는 `?engine=gpu`로 gpu 길(`lib/gpu/`, `Graphics.gpu`, [lib/gpu.md](../lib/gpu.md))에서도 그린다. 실행 틀은 고른 길의 코드만 받는다 (three 길이면 three.js, gpu 길이면 `lib/gpu`).

## three.js와 우리 코드의 경계

GPU를 다루는 일은 three.js가, 무엇을 어떤 순서로 그릴지는 우리 코드가 정한다 (2026-12-16 사용자 요청: 두 영역을 나눠 적는다). 그래서 three.js 안에서 드는 비용(TSL 변환·파이프라인 컴파일, 장면 훑기)은 우리가 직접 줄이기 어렵고, 줄일 수 있는 것은 그리는 양·횟수·타깃 크기다.

| 영역 | three.js가 하는 일 | 우리 코드가 하는 일 (자리) |
|---|---|---|
| 그래픽 API | `init()`에서 WebGPU·WebGL2 백엔드 고르기, 장치·컨텍스트, 장치 손실 알림 | 렌더러를 한 번 만들기(`createWebGPURenderer`). 둘 다 없을 때 안내 화면(`webgpuBackendAvailable`, 고르지는 않음). 고른 백엔드를 콘솔·로딩 트레이스에 적기 |
| 셰이더 | TSL 노드 그래프를 WGSL(WebGPU)·GLSL(WebGL2)로 바꾸고 처음 그릴 때 컴파일, 파이프라인 캐시 | 셰이더 내용을 TSL로 쓰기(`lib/shading/`, `content/<id>/shaders/`). uniform 값을 프레임마다 채우기(`update(view)`) |
| GPU 자원 | 버퍼·텍스처·바인드 그룹·파이프라인 만들기와 올리기, 상태 전환, 명령 만들기·제출 | 지오메트리·텍스처 만들기와 `dispose`, 갱신 표시(`needsUpdate`), 꼭짓점 속성 묶기(8개 한도) |
| 장면 그리기 | 장면 훑기, 행렬 갱신, 화면 밖 버리기, 불투명·반투명 정렬, 인스턴싱 | 층과 그 순서(`addLayer`), 하늘 상자 → 층 → 후처리 → `overlay` 차례(`Renderer.render`), 정적 묶음(`?batch`), 움직인 것이 없으면 안 그리기(메인 페이지) |
| 렌더 타깃 | 타깃 텍스처 만들기, MSAA 풀기, 크기 바꾸기 실행 | 어떤 타깃을 얼마 크기로 둘지(픽셀 비율 ≤ 2, 메인 페이지 내부 해상도 튜닝 `renderScale`), 언제 지울지(`autoClear`) |
| 후처리 | 노드 패스 실행 | 체인 구성과 순서(SSAO·빛줄기·레트로 등), 모듈 셰이더 ([lib/screenPass.md](../lib/screenPass.md)) |
| 그림자·창빛 | 깊이 타깃에 그리기 실행 (내장 `shadowMap`은 안 씀) | 빛 쪽 깊이 타깃을 언제 다시 그릴지(바뀔 때만), 범위 맞추기, 창빛 가림을 초당 몇 번 그릴지(W4, [content/home/outside.md](../content/home/outside.md)) |
| 색 | 마지막 sRGB 출력 변환 | 톤 매핑을 셰이더에서 하기(렌더러 톤 매핑은 끔, W2) |
| 측정 | `info.render` 세기, GPU 타임스탬프 | 프로파일러 구간·표시(`?profile`, [lib/profiler.md](../lib/profiler.md)) |

## 구조·파일

| 자리 | 하는 일 |
|---|---|
| `src/runtime/render/renderer.ts` | `Renderer` (`Graphics` 구현): 밖에서 만든 렌더러 하나, 하늘 상자 장면, 층마다 장면 하나, `PerspectiveCamera` 하나, 노드 후처리 체인. 렌더러 만들기 `createWebGPURenderer`, 미리 받기 `preloadWebGPU` |
| `src/runtime/render/graphics.ts` | `Graphics`, `RenderLayer`, `GraphicsOptions` 타입 |
| `src/runtime/render/noGraphics.ts` | 렌더러 없이 연 콘텐츠의 빈 창구 (`webgpu`는 `null`) |
| `src/runtime/app.ts` | 렌더러를 한 번 만들기(비동기 `App.create`), 장치 손실 안내 |
| `src/lib/shading/` | 공용 셰이더 스타일(툰·외곽선·PBR)과 후처리 `post/` ([lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md)) |
| `src/content/<id>/graphics/`, `shaders/` | 콘텐츠의 층과 TSL 셰이더 |

**렌더러 설정**

- `createWebGPURenderer`가 `three/webgpu`를 그때 동적으로 받아 `WebGPURenderer({ canvas, alpha: true, antialias, powerPreference, trackTimestamp })`를 만들고 `await init()`한다. 콘솔에 `렌더러: WebGPU` / `렌더러: WebGL2 대체`가 찍힌다. `antialias`는 첫 콘텐츠의 `GraphicsOptions`(기본 `true`, 메인 페이지는 `false`). `powerPreference: 'default'`는 WebGPU에 없어 힌트를 주지 않는다. `trackTimestamp`는 프로파일러 자세히 재기가 켜져 있으면(디버그 패널, 기본. `?profile=0`이면 끔) 켠다.
- `alpha: true`는 지운 영상 화면(캔버스 구멍) 때문에 켰다. 배경은 알파 1로 지운다. 메인 페이지는 투명한 바탕에 페이지 색이 비친다.
- `resizeToDisplay()`: 캔버스 CSS 크기에 그리기 버퍼를 맞추고 픽셀 비율은 `devicePixelRatio`를 최대 2로 자른다.
- 카메라: `CameraView`로 프레임마다 `fov`·`aspect`·`near`·`far`를 정하고, `lookAt` 전에 `camera.up`을 갱신한다.
- 장치를 잃으면(`onDeviceLost`) 실패 안내를 띄운다. 셰이더(노드) 오류는 three.js가 콘솔에 찍는다. 렌더러는 한 번만 만든다.
- `Graphics.webgpu`가 렌더러이고(렌더러 없이 연 콘텐츠는 `null`), 층의 `prepare`는 이것을 받는다.
- 프로파일러는 `info.render`(그리기 호출·삼각형·선·점, 인스턴스·정점 수 없음)를 프레임마다 지우고 읽고, GPU 시간은 `resolveTimestampsAsync`로 잰다. 풀이가 비동기라 몇 프레임을 묶어 나눈다.
- 첫 로딩: 메인 페이지는 `main.ts`의 `prefetchHome()`이 `three/webgpu`·체인·핸드헬드 모듈·TSL 재질 모듈을 한꺼번에 내려받게 시작한다 (직렬로 받으면 첫 화면이 늦다). 노드 재질은 처음 그릴 때 컴파일하므로 첫 프레임이 끊길 수 있다 (`compileAsync`는 아직 안 씀).

**그리기 순서 (`Renderer.render`)**

1. `autoClear = false`, 카메라 갱신, 모든 층의 `update(view)`, 그다음 모든 층의 `prepare?(renderer)` (제 렌더 타깃: Sponza 그림자 등).
2. 후처리가 있으면 `chain.begin`의 렌더 타깃, 없으면 화면. `setClearColor(background)` → `clear()`.
3. 하늘 상자(`setSkybox`의 큐브맵) → 층을 더한 순서대로. 후처리가 있으면 `overlay` 층은 건너뛴다.
4. 후처리가 있으면 `chain.end`로 화면에 낸 뒤 `clearDepth()` → `overlay` 층.

후처리 구조와 모듈은 [lib/screenPass.md](../lib/screenPass.md). `resetContent()`는 층을 장면에서 빼고 `dispose?()`를 부르고, 후처리 모듈을 `dispose`하고, 하늘 상자 텍스처를 지운다.

## 셰이더 규약

- 셰이더는 TSL(`three/tsl`) 노드로 쓴다. 공용 셰이더는 `lib/shading/`의 TSL 함수·노드 재질(W1), 콘텐츠만의 셰이더는 `content/<id>/shaders/*.ts`다 (이 폴더는 three를 가져와도 된다, `src/layers.test.ts`). GLSL·`#version`·`#include`는 없다.
- `ShaderMaterial`·`RawShaderMaterial`은 `WebGPURenderer`가 그리지 못한다 (노드 라이브러리가 내장 재질만 노드 재질로 바꾼다). 새 재질은 `NodeMaterial` 계열로 만든다.
- 보이는 값은 uniform 노드로 두고 튜닝 페이지로 밝힌다 ([rules.md](../rules.md)).

## 색공간과 톤 매핑

- W2: 렌더러는 톤 매핑 없이(`NoToneMapping`) sRGB로 낸다. 렌더러 톤 매핑은 화면 전체에 걸려 재질마다 끌 수 없고 three.js ACES 식이 우리 근사식과 달라서, 빛을 선형으로 계산하는 PBR이 셰이더에서 톤 매핑한다 (`PBR_TONE`, ACES 근사식·AgX. 없음을 고르면 HDR 그대로 내고 스크린 패스 `hdrCamera`가 톤 매핑한다). 툰·외곽선처럼 sRGB로 계산한 값은 `srgbToLinear`로 내서 렌더러가 다시 sRGB로 바꾸면 같은 색이 된다.
- 지우기 색(배경)도 렌더러 출력 변환을 거친다. `Environment.background`는 sRGB 값이므로 `Color.setRGB(r, g, b, SRGBColorSpace)`로 넣는다.
- 알파 섞기는 프레임 버퍼에서 선형이다. 반투명·가산 층은 옛 sRGB 섞기보다 밝거나 투명하게 보인다. 반투명 PBR(유리)은 sRGB로 바꾼 값을 그대로 내 테두리가 보이게 했다.
- 캔버스·이미지 텍스처는 GL 방향(아래 원점), 렌더 타깃은 위 원점(v=0이 위 행)이다. 렌더 타깃을 화면 메시에 붙일 때 `flipV`를 하지 않는다. 깊이·그림자 행렬은 좌표계별(`camera.coordinateSystem`)로 z·y를 맞춘다.

## 새 재질 만들 때

1. 공용 셰이더([lib/shading.md](../lib/shading.md))의 스타일·함수로 되는지 먼저 본다.
2. 콘텐츠만의 셰이더는 `content/<id>/shaders/`에 두고 `graphics/`의 `RenderLayer`에서 쓴다.
3. 프레임 uniform은 렌더러가 채우지 않는다. 카메라 위치·빛·안개는 `update(view)`의 `camera`, `environment`로 층이 채운다.
4. 시간이 필요하면 상태 클래스가 진행한 시간을 프레임 값으로 받는다 (전역 시계 없음).
5. 위쪽을 +Y로 박지 않는다. 카메라 위쪽은 `CameraView.up`.
6. 반투명 층은 불투명한 층 다음에 더한다 (`addLayer` 차례가 그리는 차례).

## 그림자 (W4)

내장 그림자(`shadowMap`) 대신 콘텐츠가 `prepare`에서 빛 쪽 깊이 타깃을 직접 그리고(`count: 0`, 색 첨부 없음), 공용 PBR이 비교 샘플로 읽는다 (Sponza `sunShadow`, 메인 페이지 햇빛). 범위 맞추기(`fitSunShadow`)·부드러움·창 빛 가림이 그대로 남는다.

## 함정·한계

- TSL: 분기 안 텍스처 읽기는 `.level()`, 화면 미분은 `If` 밖에서, `mat3(숫자 9개)`는 행 순서(GLSL처럼 하려면 `vec3` 열 셋), 텍스처 노드는 셰이더 함수 안이 아니라 재질을 만들 때(또는 첫 빌드 때 한 번) 만든다 (그래야 `onRenderUpdate`로 값을 갈아 끼운다).
- 그리기 하나에 꼭짓점 버퍼 8개 한도 (속성을 `vec3`로 묶는다). WebGPU 점(`Points`)은 1px이라 알갱이는 인스턴스 네모로 그린다. 1성분 Uint8 속성은 없다 (Float32).
- 렌더러에 base `Camera`를 넘기면 죽는다 (`OrthographicCamera`를 쓴다). WebGPU는 가위와 상관없이 타깃 전체를 지운다.
- 빈 공유 텍스처로 짠 재질은 값이 생기면 `material.needsUpdate` (2~3프레임 뒤 반영). 빈 텍스처의 필터가 진짜와 다르면 흐린 반사가 검게 나온다. `cubeTexture` 노드는 이미지 큐브에서 x를 뒤집는다 (렌더 타깃 큐브는 아님).
- 작은 타깃이 깊이를 읽을 때 픽셀 가운데가 깊이 텍셀 경계라 줄무늬가 생긴다 (1/4 텍셀 밀어 읽는다).
- 한 픽셀을 동기로 읽을 수 없어 편집기 고르기는 광선(`RayPicker`)이다.
- 장치를 오래 못 쓴다: 클라우드의 헤드리스 Chromium(SwiftShader)은 몇 초 뒤 WebGPU 장치를 잃는다. 클라우드에서는 `navigator.gpu`를 숨겨 WebGL2 대체로 화면을 비교하고, 실제 WebGPU 화면·성능·반투명 밝기는 로컬에서 본다.
- three.js 버전을 올리면 위 함정과 색공간 처리를 다시 본다.

## 브라우저로 확인하는 방법

- 서버: 원래 폴더는 `.claude/launch.json`의 `gameblog`(25173). 작업 워크트리의 코드는 워크트리에서 `npm run task:preview` 뒤 `preview`(25180)를 띄운다. `launch.json`은 고치지 않는다 ([dev/environments.md](../dev/environments.md)).
- 개발 서버에서만 `window.__content`가 있다: `id`, `app`, `input`, `session`, `getState()`와 콘텐츠의 `debug`.

1. "시작하기"를 누르거나 `__content.session.play()`. `playing`이어야 고정 걸음이 돈다.
2. 이동은 키 이벤트로 본다. 원시 입력은 `window`에서 받는다.

   ```js
   document.getElementById('game').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
   ```

3. 자리를 옮기려면 콘텐츠의 `debug` 상태를 바꾼다.
4. 콘솔 오류(노드 오류)가 없는지, 스크린샷을 본다.

## 지운 것

- 엔진 툰 셰이더와 메시 풀·그림자 패스는 2026-12-10에 지웠다 ([architecture.md](architecture.md) "지운 엔진 그리기 경로", 직전 커밋 `7cad6c5`).
- WebGL 길(`WebGLRenderer`, GLSL, `ScreenPassChain`, `PixelPicker`, `?webgl`)과 디퍼드 시험(`?deferred`)은 2026-12-14 WebGPU 전환에서 지웠다 (PR #147~#150, 되살릴 때는 그 앞 커밋).
- three.js를 걷어내고 WebGPU를 직접 쓰는 계획(`plans/threeRemoval.md`, 결정 T1~T10)은 2026-12-16 사용자 결정으로 접고 계획 문서를 지웠다. 잰 컴파일 시간의 대부분이 TSL 변환이 아니라 GPU·파이프라인 대기여서([lib/loadTrace.md](../lib/loadTrace.md) "노드 빌드 시간"), three.js를 빼도 계획 스스로 정한 계속 조건(T1: 컴파일 절반 이하)에 못 미친다고 봤다. 렌더러는 three.js WebGPU 렌더러로 둔다 (되살릴 때는 이 변경 앞 커밋).
