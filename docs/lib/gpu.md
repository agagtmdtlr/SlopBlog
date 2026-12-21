# 순수 WebGPU 길 (`lib/gpu/`)

three.js 없이 WebGPU를 직접 부르는 gpu 층과, 그것으로 그리는 길(`?engine=gpu`). 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 0판이다.

- **기준:** main `37f1fb9` + 단계 0 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "three.js"(포팅 공존 기간의 예외), "구조"

## 한눈에

- 길은 콘텐츠 단위로 고른다 (결정 N6). 콘텐츠가 `ContentDefinition.engines`에 그릴 수 있는 길을 적고(첫 값이 기본), 주소 `?engine=three|gpu`가 고른다 (`runtime/engine.ts`의 `chooseEngine`). WebGPU가 없거나 장치를 얻지 못하면 three 길로 간다 (N2 (c)).
- gpu 길이면 실행 틀(`runtime/app.ts`)이 `GpuDevice`를 만들고 그래픽 창구로 `GpuGraphics`(`runtime/render/gpuGraphics.ts`)를 연다. three.js는 받지 않는다. 층·후처리 등록이 없어 콘텐츠가 `draw`에서 `graphics.gpu`로 그린다.
- 콘텐츠는 `preload(engine)`으로 고른 길의 그림 코드만 받는다 (box-stack: `graphics/boxStackLayer.ts` 또는 `graphics/gpu/`).
- 지금 gpu 길로 그리는 콘텐츠: box-stack (단계 0).

## 파일

| 파일 | 하는 일 |
|---|---|
| `device.ts` | `GpuDevice`: 어댑터·장치·캔버스 컨텍스트(`getPreferredCanvasFormat`, 불투명), 장치 손실 알림(`onLost`), 캔버스를 화면 × 기기 픽셀 비율(최대 2)에 맞추기, `idle()`(보낸 일이 끝날 때) |
| `available.ts` | `gpuAvailable()`: 실행 틀이 길을 고를 때 이것만 가져온다 |
| `buffer.ts` | `GpuBuffer`: 버퍼 하나, 모자라면 두 배로 다시 만들고 `version`을 올린다. `alignTo` |
| `frameTarget.ts` | `FrameTarget`: 메인 패스의 MSAA 4 색·`depth24plus` 깊이를 캔버스 크기에 맞춰 두고 패스 끝에 캔버스로 푼다 |
| `flags.ts` | `BufferUsage`·`TextureUsage` 값 (TypeScript DOM 정의에 상수가 없다) |

`navigator.gpu`는 이 폴더만 만지고, 이 폴더는 three.js를 가져오지 않는다 (`src/layers.test.ts`).

## 색과 깊이

- 캔버스 형식(`bgra8unorm` 등)은 sRGB가 아니다. sRGB로 계산하는 셰이더(툰)는 값을 그대로 내고, 지우기 색 `Environment.background`(sRGB)도 그대로 넣는다. three 길(W2: 선형으로 내고 렌더러가 sRGB로)과 화면 값이 같다.
- 투영은 깊이 0~1(`lib/math`의 `mat4PerspectiveZO`). GL판 `mat4Perspective`와 x·y가 같다.
- 앞면은 반시계, `cullMode: 'back'` (three `FrontSide`와 같다).

## 재기

- 디버그 패널의 CPU 줄과 구간 `prep`·`scene`은 두 길이 같다. GPU 시간·그리기 호출 수는 gpu 길에 아직 없다 (단계 1에서 타임스탬프와 함께).
- LOAD 줄: gpu 길은 `gpu:device`, `gpu:pipeline`, `content:preload(id)`, 처음 다 그린 프레임을 GPU가 끝내면 `ready` ([loadTrace.md](loadTrace.md)).
- 번들 표: `npx vite build --manifest --outDir <폴더> --emptyOutDir` 뒤 `node tools/gpu/bundleSize.mjs <폴더>`. 콘텐츠를 옮길 때마다 `PATHS`에 길의 뿌리를 더한다.

## 함정·한계

- 파이프라인은 비동기(`createRenderPipelineAsync`)라 준비되기 전 몇 프레임은 배경색만 칠한다.
- 헤드리스 Chromium(클라우드)은 몇 초 뒤 장치를 잃는다. 실제 화면·성능은 로컬과 휴대폰에서 본다.
- 단계 0판은 틀(재질 등록·그리기 목록·렌더 그래프)이 없어 콘텐츠가 파이프라인·버퍼를 직접 다룬다. 단계 1~3에서 계획의 객체(`PipelineCache`·`MaterialType`·`RenderQueue`·`RenderGraph`·`RenderContext`)로 옮긴다.
- 편집기의 고르기·렌더 모드·추상화 보기는 three 길만 된다 (단계 7).
