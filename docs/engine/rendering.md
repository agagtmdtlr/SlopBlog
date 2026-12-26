# 렌더링 (WebGPU)

<!-- 색인: 렌더링 (WebGPU) | `runtime/render/`, `Graphics`·`GpuGraphics`·`NoGraphics`, 층과 맡는 일, 장치 얻기·WebGPU 없을 때, WGSL 규약, 색공간, 브라우저 확인 -->

실행 틀이 그래픽을 여는 법, 그리는 층(gpu 층 → render 층 → scene 데이터)과 각 층이 맡는 일, 셰이더(WGSL) 규약, 색공간·톤 매핑, 새 재질을 만들 때와 브라우저로 확인하는 방법. 층의 구현은 [lib/render.md](../lib/render.md)와 [lib/gpu.md](../lib/gpu.md)에 있다.

- **기준:** main (2026-12-22, WebGPU 포팅 단계 8e: three.js를 지운 뒤)
- **규칙:** [rules.md](../rules.md)의 "WebGPU"

## 한눈에

렌더링은 WebGPU를 직접 부른다. 그래픽 라이브러리는 없다 (three.js는 2026-12-22 WebGPU 포팅 단계 8에 의존성째 지웠다, [plans/webgpuPort.md](../plans/webgpuPort.md)). 실행 틀(`runtime/app.ts`)이 WebGPU 장치를 한 번 얻어 그래픽 창구 `Graphics`(`runtime/render/graphics.ts`, 구현 `GpuGraphics`)로 콘텐츠에 연다 ([architecture.md](architecture.md) "그래픽 등록"). 콘텐츠는 render 층 창구 `graphics.renderContext`에 재질 타입과 scene 데이터를 더하고, 프레임마다 `render(alpha)`에서 카메라·빛(`FrameView`)을 돌려준다. 실행 틀이 그 값으로 `renderContext.render(view)`를 부른다.

그리는 길은 하나다. 길 고르기(`?engine=`, `ContentDefinition.engines`)와 콘텐츠가 직접 그리는 길(`ContentInstance.draw`)은 단계 8e에 지웠다.

## 층과 맡는 일

예전에 three.js가 하던 일(장치·자원·파이프라인·셰이더 변환·장면 훑기)을 이제 우리 층이 한다.

| 층 | 자리 | 하는 일 |
|---|---|---|
| 실행 틀 | `runtime/app.ts`, `runtime/render/` | 장치 얻기와 잃었을 때 다시 얻기(`GpuGraphics.recover`), 콘텐츠를 바꿀 때 등록 지우기(`renderContext.reset`), 프레임 고리, 프로파일러 붙이기, 실패 안내 |
| render 층 | `lib/render/` | 재질 타입·셰이더 조립·그리기 목록·정렬·렌더 그래프·기능(그림자·하늘 가림·환경 맵)·후처리 체인, scene 데이터의 GPU 짝 ([lib/render.md](../lib/render.md)) |
| gpu 층 | `lib/gpu/` | 장치·버퍼·텍스처·샘플러·셰이더 모듈·파이프라인 캐시, 꼭짓점·uniform 레이아웃, 타임스탬프·그리기 세기 ([lib/gpu.md](../lib/gpu.md)). `navigator.gpu`는 여기만 만진다 |
| scene 데이터 | `lib/scene`, `lib/geometry`, `lib/texture` | `Node`·`Mesh`·`InstanceSet`·`Material`·`Geometry`·그림. GPU를 모르고 `version`만 올린다 ([lib/scene.md](../lib/scene.md)) |
| 공용 셰이더 | `lib/shading/wgsl/`, `lib/shading/post/gpu/` | WGSL 조각, 공용 재질 타입 `toon`·`outline`·`pbr`, 후처리 모듈 ([lib/shading/wgsl.md](../lib/shading/wgsl.md), [lib/screenPass.md](../lib/screenPass.md)) |
| 콘텐츠 | `content/<id>/graphics/gpu/` | 제 재질 타입(`<id>.<이름>`)과 장면 짓기, 프레임마다 재질 값 쓰기 |

우리가 직접 다루는 함정: 파이프라인은 비동기로 준비된다(준비 전 그리기는 건너뛴다), 깊이는 0~1, 그림 원점, 장치 손실, 꼭짓점 버퍼 한도 (아래 "함정·한계").

## 장치 얻기

- `App.create(canvas, definition)`는 `navigator.gpu`가 있으면(`lib/gpu/available.ts`) `lib/gpu`와 `runtime/render/gpuGraphics`를 그때 받아 `GpuDevice.create(canvas, { powerPreference })`로 장치를 얻는다. `powerPreference`는 첫 콘텐츠의 `GraphicsOptions`(기본 `'high-performance'`, `'default'`면 힌트를 주지 않는다), `antialias`(기본 `true`)는 MSAA다. 콘솔에 `렌더러: WebGPU`, LOAD 정보 `backend`에 `WebGPU`(타임스탬프가 없으면 그 뜻도)를 적는다. 장치는 한 번만 얻는다 (`definition.graphics`는 처음 연 콘텐츠의 것만 읽는다).
- WebGPU가 없으면 "이 브라우저는 WebGPU를 지원하지 않습니다 / Chrome·Edge 최신판이나 Safari 26 이상에서 열어 주세요." 안내만 띄우고 콘텐츠를 열지 않는다. 장치를 얻지 못하면 "그래픽을 초기화하지 못했습니다". 예외는 `graphics.optional` 콘텐츠(메인 페이지)로, 안내 없이 `NoGraphics`(그리지 않음, `gpu`·`renderContext`는 `null`)로 열어 게임기 액정 그림만 평면으로 보인다 (결정 N2, [plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md) "WebGPU 없는 브라우저 (N2)").
- 장치를 잃으면 같은 캔버스에 다시 얻어 이어 그린다 ([lib/render.md](../lib/render.md) "장치 손실"). 다시 얻지 못하거나 60초 안에 세 번을 넘으면 고리를 멈추고 "그래픽 장치와 연결이 끊겼습니다 / 새로 고치면 다시 그립니다. 되풀이되면 브라우저를 다시 열어 주세요."를 띄운다.
- render 층 오류(셰이더 컴파일 실패 따위)와 `ctx.onError`는 "그래픽을 초기화하지 못했습니다" 안내를 띄우고 고리를 멈춘다.
- 첫 로딩: `main.ts`는 메인 페이지를 열 때 `lib/gpu`, `runtime/render/gpuGraphics`, 메인 페이지 gpu 보기를 한꺼번에 미리 받는다 (직렬로 받으면 첫 화면이 늦다).

## 그리는 차례

프레임마다(`App.frame`) `ContentLoop.advance` → `content.render(alpha)` → `renderContext.render(view)`. 그래픽 없이 연 콘텐츠는 그리지 않는다. render 층 안의 차례(빛 묶음 쓰기 → 기능 `prepare` → 장면 훑기·고르기 → 정렬 → 메인 패스 → 후처리 → 보내기)는 [lib/render.md](../lib/render.md) "그리는 차례", 후처리는 [lib/render/post.md](../lib/render/post.md). 기다리는 파이프라인 없이 무언가 그린 첫 프레임이 GPU에서 끝나면 LOAD 줄 `ready`다 (메인 페이지는 다 보인 때를 알아 먼저 찍는다). 공용 프로파일러가 프레임·GPU 시간을 잰다 ([lib/profiler.md](../lib/profiler.md)).

## 셰이더 규약

- 셰이더는 WGSL이다. 재질 타입 하나가 템플릿·값 스키마·텍스처 자리·변형(`define`)을 갖고, 변형 키마다 파이프라인 하나를 만든다 ([lib/render.md](../lib/render.md) "재질 타입", "셰이더 조립"). 공용 조각은 템플릿에서 `#import hash, noise`처럼 부른다 ([lib/shading/wgsl.md](../lib/shading/wgsl.md) "조각").
- 공용 재질은 `installShading(renderContext)`로 넣고, 콘텐츠만의 셰이더는 그 콘텐츠의 `graphics/gpu/`에서 `materials.register`로 `<콘텐츠>.<이름>` 타입을 등록한다.
- 보이는 값은 재질 값(`Material.set`)으로 두고 튜닝 페이지로 밝힌다 ([rules.md](../rules.md) "공용 셰이더").
- GLSL·TSL은 없다.

## 색공간과 톤 매핑

- 메인 패스는 캔버스를 sRGB 보기로 그려 MSAA 풀기·섞기를 선형 값으로 하고, 쓸 때 sRGB로 바뀐다 ([lib/gpu.md](../lib/gpu.md) "색과 깊이").
- W2: 재질은 render 층 머리의 출력 변환으로 낸다. 툰·외곽선·unlit은 sRGB로 계산해 `outputFromSrgb`, PBR은 선형으로 계산해 프레임 톤 매핑(`RenderContext.tone`: ACES 근사식·AgX·없음) 뒤 `outputFromLinear` ([lib/shading/wgsl.md](../lib/shading/wgsl.md) "색"). 톤 매핑 없음이면 후처리의 HDR 카메라 모듈이 노출·톤을 맡는다.
- 후처리가 켜지면 메인 패스는 선형 `rgba16float` 타깃에 그리고, 마지막 모듈이 `postOutput`으로 sRGB로 낸다.
- 지우기 색 `Environment.background`는 sRGB 값이다. 반투명은 선형으로 섞인다.

## 새 재질 만들 때

1. 공용 재질 타입(`toon`·`outline`·`pbr`)과 그 값·변형으로 되는지 먼저 본다 ([lib/shading/wgsl.md](../lib/shading/wgsl.md) "재질 타입"). 공용 PBR에 막만 다는 것은 `pbrCoatMaterial` ("콘텐츠 막").
2. 콘텐츠만의 셰이더는 `content/<id>/graphics/gpu/`에 재질 타입으로 둔다. 공용 조각에 있는 식은 `#import`로 부르고 다시 쓰지 않는다.
3. 빛·안개·그림자는 프레임 묶음과 패스 묶음에서 읽는다 ([lib/render.md](../lib/render.md) "빛 묶음", "그림자"). 재질이 따로 채우지 않는다.
4. 시간이 필요하면 상태 클래스가 진행한 시간을 재질 값으로 받는다 (전역 시계 없음).
5. 위쪽을 +Y로 박지 않는다. 카메라 위쪽은 `CameraView.up`.
6. `npm test`(GPU 없는 WGSL 훑기 `wgslLint`)와 `npm run test:gpu`(Dawn의 Tint로 실제 컴파일, 기록값 픽셀 비교)를 돌린다.

## 그림자 (W4)

내장 그림자 없이 render 층 기능(`ShadowFeature`)이 빛 쪽 깊이 그림을 그려 패스 묶음으로 넘기고, 공용 PBR이 비교 샘플로 읽는다. 노드의 `castShadow`·`receiveShadow`로 고른다 ([lib/render/shadows.md](../lib/render/shadows.md) "그림자").

## 함정·한계

- 파이프라인은 비동기라 준비되기 전 몇 프레임은 배경색만 칠한다. 컴파일 오류는 한 번 알리고 그 변형을 더 맡기지 않는다.
- 그리기 하나에 꼭짓점 버퍼 8개 한도 (WebGPU 기본 한도). WebGPU 점은 1px라 알갱이는 인스턴스 네모로 그린다.
- 투영은 깊이 0~1(`mat4PerspectiveZO`), 앞면은 반시계다. 렌더 타깃은 위 원점이다.
- 클라우드의 헤드리스 Chromium(SwiftShader)은 몇 초 뒤 WebGPU 장치를 잃는다. 클라우드는 Dawn(`npm run test:gpu`)으로 컴파일·픽셀을 보고, 실제 화면·성능·반투명 밝기는 로컬과 휴대폰에서 본다.
- WebGPU가 없는 브라우저(2026-11 기준 Intel Mac·Linux·Android의 Firefox 등)에서는 메인 페이지 말고는 열리지 않는다.

## 브라우저로 확인하는 방법

- 서버: 원래 폴더는 `.claude/launch.json`의 `gameblog`(25173). 작업 워크트리의 코드는 워크트리에서 `npm run task:preview` 뒤 `preview`(25180)를 띄운다. `launch.json`은 고치지 않는다 ([dev/environments.md](../dev/environments.md)).
- 개발 서버에서만 `window.__content`가 있다: `id`, `app`, `input`, `session`, `getState()`와 콘텐츠의 `debug`.

1. "시작하기"를 누르거나 `__content.session.play()`. `playing`이어야 고정 걸음이 돈다.
2. 이동은 키 이벤트로 본다. 원시 입력은 `window`에서 받는다.

   ```js
   document.getElementById('game').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
   ```

3. 자리를 옮기려면 콘텐츠의 `debug` 상태를 바꾼다.
4. 콘솔 오류(WGSL 컴파일·검증 오류)가 없는지, 스크린샷을 본다.

브라우저가 없는 클라우드 세션은 `npm run shot`으로 한 장면을 그림 파일로 찍어 본다 ([dev/shot.md](../dev/shot.md)).

## 지운 것

- 엔진 툰 셰이더와 메시 풀·그림자 패스는 2026-12-10에 지웠다 ([architecture.md](architecture.md) "지운 엔진 그리기 경로", 직전 커밋 `7cad6c5`).
- WebGL 길(`WebGLRenderer`, GLSL, `ScreenPassChain`, `PixelPicker`, `?webgl`)과 디퍼드 시험(`?deferred`)은 2026-12-14 three.js WebGPU 렌더러로 옮기며 지웠다 (PR #147~#150).
- 첫 three.js 걷어내기 계획(`plans/threeRemoval.md`, T1~T10)은 2026-12-16에 접었고, 2026-12-21 구조를 우리 것으로 갖는 것을 목표로 다시 세운 계획([plans/webgpuPort.md](../plans/webgpuPort.md), N1~N10)으로 옮겼다.
- three.js 길은 2026-12-22 WebGPU 포팅 단계 8에 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)): `WebGPURenderer` 렌더러(`runtime/render/renderer.ts`, WebGL2 대체 포함), TSL 셰이더(`lib/shading/node*`, `post/node*`, `*NodeMaterial.ts`, 노드 빌드 공유 `pbrShareKey`·우버), 층 등록(`setSkybox`·`addLayer`·`RenderLayer`), 직접 그리기(`draw`·`graphics.webgpu`), 길 고르기(`?engine=`·`engines`·`runtime/engine.ts`), 정적 묶음(`lib/shading/batching`, `?batch`), `three`·`@types/three` 꾸러미. 옛 설명은 그 앞 커밋의 이 문서에 있다.
