# 순수 WebGPU 길 (`lib/gpu/`)

three.js 없이 WebGPU를 직접 부르는 gpu 층과, 그것으로 그리는 길(`?engine=gpu`). 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 1판이다 (단계 0은 시험 씬만 그렸다).

- **기준:** main `d43b664` + 단계 1 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "three.js"(포팅 공존 기간의 예외), "구조"

## 한눈에

- 길은 콘텐츠 단위로 고른다 (결정 N6). 콘텐츠가 `ContentDefinition.engines`에 그릴 수 있는 길을 적고(첫 값이 기본), 주소 `?engine=three|gpu`가 고른다 (`runtime/engine.ts`의 `chooseEngine`). WebGPU가 없거나 장치를 얻지 못하면 three 길로 간다 (N2).
- gpu 길이면 실행 틀(`runtime/app.ts`)이 `GpuDevice`를 만들고 그 위에 gpu 층 창구 `GpuContext`를 세워 `GpuGraphics.gpu`로 연다. three.js는 받지 않는다. 단계 3부터 콘텐츠는 이 위의 render 층 창구 `graphics.renderContext`에 장면을 더하고 실행 틀이 그린다 ([render.md](render.md)). 직접 그리려면 `draw`에서 `graphics.gpu`를 쓴다 (그때는 장치를 잃으면 이어 그리지 못한다).
- 콘텐츠는 `preload(engine)`으로 고른 길의 그림 코드만 받는다. 단계 8c부터 두 길이 다 있는 것은 메인 페이지뿐이고, gpu 길만 있는 콘텐츠는 `graphics/gpu/`만 받는다.
- 포팅 단계 8a부터 메인 페이지와 holo를 뺀 콘텐츠는 gpu 길이 기본이다. 단계 8b부터 box-stack·materials·sponza·sausage·씬 실행기, 8b2부터 spheres·holo, 8c부터 planet·overgrown·meadow는 gpu 길만 있다 (`engines: ['gpu']`, [plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)).

## 층과 객체

`navigator.gpu`는 `device.ts`(와 `available.ts`)만 만지고, 이 폴더는 three.js도 프로파일러도, scene·render 층도 가져오지 않는다 (`src/layers.test.ts`). 위 층(render 층 [render.md](render.md))은 `GpuContext` 하나만 받는다.

```
GpuContext ─ 창구: 자원 만들기, 캐시 넷, 메모리 표, 그리기 세기, 타임스탬프, beginFrame
  ├ backend: GpuBackend ← GpuDevice (어댑터·장치·캔버스, 기능, 장치 손실)
  ├ SamplerCache · ShaderModuleCache · BindGroupLayoutCache · PipelineCache
  ├ GpuMemory · GpuDrawStats · GpuTimestamps
  └ beginFrame() → GpuFrame (인코더 하나) → beginRenderPass() → GpuRenderPass (세는 패스)
값(GPU 없이 도는 데이터): VertexLayout · PipelineDesc/pipelineKey · UniformLayout/UniformBlock · 정렬 키 · textureBytes
```

| 파일 | 하는 일 |
|---|---|
| `backend.ts` | `GpuBackend`: 위 층이 보는 장치 인터페이스. 구현은 `GpuDevice` 하나 (WebGL2는 계획에 없다, N2) |
| `device.ts` | `GpuDevice`: 어댑터·장치·캔버스 컨텍스트(불투명), 있으면 `timestamp-query`를 켠다(`features`), 장치 손실 알림(`onLost`, 여럿 들을 수 있다), 캔버스를 화면 × 기기 픽셀 비율(최대 2)에 맞추기, `idle()` |
| `context.ts` | `GpuContext`: 창구. 장치를 잃으면 캐시를 비운다. 프로파일러가 읽는 모양을 갖췄다 (아래 "재기") |
| `buffer.ts`·`texture.ts`·`memory.ts` | 자원과 메모리 표 (아래 "자원") |
| `sampler.ts`·`shader.ts`·`bindGroupLayout.ts`·`pipeline.ts` | 캐시 넷 (아래 "캐시") |
| `vertexLayout.ts`·`uniformLayout.ts`·`sortKey.ts` | 데이터 구조 (아래 "꼭짓점 레이아웃", "uniform 레이아웃", "정렬 키") |
| `frame.ts`·`renderPass.ts`·`stats.ts`·`timestamps.ts` | 프레임과 재기 (아래 "프레임") |
| `frameTarget.ts` | `FrameTarget`: 메인 패스의 MSAA 4 색·`depth24plus` 깊이를 캔버스 크기에 맞춰 두고 캔버스로 푼다. 단계 3부터 render 층은 렌더 그래프의 `ScenePass`가 이 일을 하고, 이것은 직접 그리는 길에만 남았다 |
| `hash.ts`·`flags.ts`·`available.ts` | FNV-1a 해시, 쓰임 표시 상수(DOM 정의에 없어서), `gpuAvailable()` |

## 자원

- `GpuBuffer`: 버퍼 하나. 모자라면 두 배로 다시 만들고 `version`을 올린다 (바인드 그룹을 다시 만들 신호). 쓰는 길이는 4바이트 배수로 채운다 (홀수 개 Uint16 인덱스). `GpuContext.buffer`·`bufferWithData`로 만든다.
- `GpuTexture`: 텍스처 하나와 모양. `resize`는 새로 만들고 `version`을 올린다. 기본 보기(`view`)를 한 번 만들어 둔다. 층이 여럿인 텍스처(`layers`)는 배열 보기(`arrayView`, 셰이더 `texture_depth_2d_array` 따위, 바인딩 종류 `texture-depth-array`)와 층 하나 보기(`layerView(i)`, 층마다 그릴 때)를 따로 만들어 둔다. `writeImage`(캔버스·이미지, 밉 층을 고를 수 있다), `write`(바이트).
- `GpuMemory`: 만든 자원의 수(꼭짓점·인덱스 = 지오메트리, 그 밖 버퍼, 텍스처)와 바이트. render 층의 GPU 짝과 그래프 풀도 모두 여기로 센다. 텍셀 바이트는 `TEXEL_BYTES` 표에서 읽는다 (새 형식은 한 줄 더한다). 브라우저가 GPU 메모리를 알려 주지 않으므로 우리가 만든 크기의 합이다.

## 그림 텍스처

`GpuImageTexture(owner, source)`는 그림 텍스처 하나를 GPU에 둔다 (단계 2). `source`는 `GpuImageSource` 꼴(그림·색 공간·밉·위아래 뒤집기·`version`)이고 scene 층 `ImageTexture`([texture.md](texture.md))가 그 꼴을 그대로 갖는다. gpu 층은 그 층을 가져오지 않는다.

- 처음에 올리고, `update()`가 `version`이 바뀐 것만 다시 올린다 (프레임마다 불러도 된다). 크기가 바뀌면 새로 만들고 제 `version`을 올린다 (바인드 그룹을 다시 만들 신호).
- 형식: sRGB 그림은 `rgba8unorm-srgb`(셰이더가 선형으로 읽는다), 값 그림은 `rgba8unorm`.
- 값 그림(scene 층 `DataTexture`, [texture.md](texture.md) "값 그림")은 `GpuDataTexture(owner, source)`가 둔다: 형식 `r16float`·`r32float`·`rgba8unorm`, 배열을 그대로 올리고 `version`이 바뀌면 다시 올린다. `rgba8unorm` 밉은 CPU에서 2 × 2 평균(반올림, `halveRgba8`)으로 줄여 층마다 올린다 (three 길 GPU 밉 패스와 같은 값).
- 밉은 CPU에서 2D 캔버스로 한 단계씩 줄여 층마다 올린다 (`canvasDownscale`, 시험은 줄이기를 바꿔 끼운다). GPU로 밉을 만드는 패스는 렌더 그래프([render.md](render.md)) 위에서 단계 4에 볼 수 있다.

## 캐시

- `ShaderModuleCache`: WGSL 글 → 모듈. 글이 그대로 키다 (결정 N3). 컴파일 오류는 `getCompilationInfo`로 줄·칸을 받아 알린다.
- `BindGroupLayoutCache`: 그룹 레이아웃을 키로 나눠 쓴다. 파이프라인은 `layout: 'auto'`를 쓰지 않는다: auto 레이아웃은 그 파이프라인 전용이라 프레임 그룹 같은 공용 그룹을 다른 파이프라인에 꽂을 수 없다. 그룹 자리는 `BIND_GROUP` (0 프레임, 1 패스, 2 재질, 3 객체)이고, 쓰지 않는 자리에는 `emptyGroup()`을 꽂는다.
- `PipelineCache`: `PipelineDesc` → `GpuPipeline`. 키(`pipelineKey`)는 셰이더 해시·진입점 · 꼭짓점 레이아웃 해시 · 타깃 형식/섞기 · 깊이 · 컬링 · 기본형 · MSAA 수 · 그룹 레이아웃이다. 이름(`label`)은 키에 들지 않는다. `get`은 없으면 만들기를 맡기고 `null`(그 그리기를 건너뛴다), `ready`·`prewarm`은 약속을 준다. 만들기는 비동기이고 맡긴 차례대로 한 번에 4개까지 돈다. `id`는 만든 차례의 작은 수(12비트까지)로 정렬 키에 들어간다.
- `SamplerCache`: 모양(`SamplerDesc`, 기본값을 채워 견준다) → 샘플러. 자주 쓰는 모양은 `SAMPLERS`.

## 꼭짓점 레이아웃

`VertexLayout`은 버퍼 몇 개와 속성의 형식만 모은 값이다. 속성은 의미(`semantic`)로 부르고, 의미마다 셰이더 자리가 정해져 있다 (`SEMANTICS`): position 0, normal 1, uv 2, tangent 3, color 4, uv1 5, skinIndex 6, skinWeight 7, instanceMatrix 8~11(열마다 하나), instanceColor 12, instanceData 13, instanceTag 14, instanceData1 15. 위치(`offset`)를 빼면 앞 속성 뒤에 붙인다. 버퍼 8개·속성 16개 한도와 자리 겹침을 만들 때 막는다. `key`·`hash`가 파이프라인 키에 들어간다.

## uniform 레이아웃

- `UniformLayout(struct 이름, 스키마)`: 스키마 `{ name, type, default? }`에서 WGSL 정렬 규칙대로 바이트 위치와 `struct` 글(`wgsl`)을 만든다. 크기는 16바이트 배수. 형: `f32 i32 u32 vec2f vec3f vec4f mat3x3f mat4x4f`. 배열은 한 줄의 `count`로 (`array<vec4f, 3>`): uniform 배열은 원소 보폭이 16바이트 배수여야 해서 `vec4f`·`mat4x4f`만 받고, 값은 원소를 이어 붙인 수 목록이다 (단계 4, 판 광원).
- `UniformBlock(layout)`: 값 한 벌. `Float32Array` 하나에 이름으로 쓰고(`set`), 바뀐 바이트 범위만 `flush`로 올린다. 같은 값이면 올리지 않고 `version`도 그대로다. `mat3x3f`는 9개를 받아 열마다 빈 칸을 둔다.
- 셰이더는 struct 글을 앞에 붙여 이름으로 읽는다. render 층의 셰이더 조립이 재질 타입 스키마로 이 글을 만들어 붙인다 ([render.md](render.md) "셰이더 조립"). 튜닝·편집기도 같은 이름을 쓴다.

## 정렬 키

`writeSortKey`가 64비트 키를 32비트 둘로 `Uint32Array`에 쓴다. 통(불투명·잘라내기·반투명·덧그리기)이 먼저, 그다음 패스. 불투명은 파이프라인 → 재질 → 깊이(앞→뒤), 반투명은 깊이(뒤→앞) → 파이프라인 → 재질이다. 깊이는 `depthBits`(near~far를 24비트). `sortDraws`가 그리기 번호를 키 차례로 늘어놓는다 (같으면 넣은 차례). render 층의 `RenderQueue`가 쓴다 ([render.md](render.md) "그리기 목록").

## 프레임

- `GpuContext.beginFrame()` → `GpuFrame`: 명령 인코더 하나. 그리는 프레임마다 하나 만들고 `submit()`으로 한 번 보낸다.
- `frame.beginRenderPass(desc)` → `GpuRenderPass`: 타임스탬프 자리를 서술자에 넣고 패스를 감싼다. 같은 파이프라인·바인드 그룹·꼭짓점 버퍼를 다시 꽂으면 건너뛰고, 그리기마다 호출·인스턴스·정점·삼각형(선·점)을 센다 (기본형은 파이프라인이 안다). 감싸지 않은 일은 `pass.encoder`로 한다.
- `FrameTarget.begin(frame, 지우기 색)`이 메인 패스를 연다.

## 색과 깊이

- 캔버스 형식(`bgra8unorm` 등)은 sRGB가 아니다. 장치는 캔버스를 sRGB 짝(`srgbVariant`, `bgra8unorm-srgb`)으로도 볼 수 있게 연다 (`configure`의 `viewFormats`, `GpuContext.canvasSrgbFormat`). render 층 메인 패스는 그 보기로 그려 MSAA 풀기·섞기를 선형 값으로 하고(재질은 `outputLinear`로 선형을 낸다), 쓸 때 sRGB로 바뀐다. three 길(W2: 선형 버퍼에서 풀고 렌더러가 sRGB로)과 가장자리까지 같은 화면이다 (단계 6 콘텐츠 픽셀 비교에서 찾음: sRGB 값끼리 풀면 대비가 큰 가장자리가 최대 40/255쯤 달랐다).
- sRGB 보기가 없는 캔버스 형식이면 sRGB로 계산하는 셰이더(툰)는 값을 그대로 내고, 지우기 색 `Environment.background`(sRGB)도 그대로 넣는다.
- 투영은 깊이 0~1(`lib/math`의 `mat4PerspectiveZO`). 앞면은 반시계, `cullMode: 'back'` (three `FrontSide`와 같다).

## 재기

`GpuContext`는 프로파일러의 `GpuLayerProfiledRenderer` 모양이라 실행 틀이 `profiler.attach(graphics.gpu)`로 붙인다 ([profiler.md](profiler.md)). 디버그 패널 묶음이 three 길과 같은 꼴로 나온다:

| 줄 | gpu 길에서 |
|---|---|
| GPU | 타임스탬프 쿼리로 잰 패스 시간의 합과 이름(`label`)별 시간 (`GpuTimestamps`). 장치에 `timestamp-query`가 없으면 `n/a`, 잃으면 `lost`. 한 번 보내기 128패스까지(넘으면 `untimed`로 알린다), 결과는 몇 프레임 늦게 오고 읽기가 4프레임 밀리면 그 프레임은 건너뛴다. Chrome은 100µs 단위로 거칠게 준다 |
| DRAW | `GpuRenderPass`가 센 값. 인스턴싱 호출·인스턴스·정점 수까지 정확하다 (three WebGPU 길은 인스턴스·정점을 세지 않는다) |
| MEM | `geometry`(꼭짓점·인덱스 버퍼 수)·`textures`에 `gpu`(만든 버퍼·텍스처 바이트 합)를 더한다 |
| CPU·구간 | 두 길이 같다 (`prep`·`scene`) |

- LOAD 줄: `gpu:device`, `gpu:pipeline`, `content:preload(id)`, 처음 다 그린 프레임을 GPU가 끝내면 `ready` ([loadTrace.md](loadTrace.md)). `backend` 정보에 타임스탬프가 없으면 적는다.
- 번들 표: `npx vite build --manifest --outDir <폴더> --emptyOutDir` 뒤 `node tools/gpu/bundleSize.mjs <폴더>`. 콘텐츠를 옮길 때마다 `PATHS`에 길의 뿌리를 더한다.

## 장치 손실

장치를 잃으면(드라이버 재시작, 탭이 오래 가려짐, GPU를 너무 오래 붙잡음) `GpuDevice`가 듣는 곳에 알리고, `GpuContext`는 캐시를 비우고 `isLost`가 된다. 단계 3부터 장면으로 그리는 콘텐츠는 실행 틀이 같은 캔버스에 장치를 다시 얻어 render 층을 옮겨 이어 그린다 ([render.md](render.md) "장치 손실"). 직접 그리는 콘텐츠이거나 짧은 사이에 되풀이되면 고리를 멈추고 "그래픽 장치와 연결이 끊겼습니다" 안내를 띄운다 (새로 고침, 되풀이되면 `engine=three`).

## 함정·한계

- 파이프라인은 비동기라 준비되기 전 몇 프레임은 배경색만 칠한다.
- 헤드리스 Chromium(클라우드)은 몇 초 뒤 장치를 잃는다. 실제 화면·성능·WGSL 컴파일은 로컬과 휴대폰에서 본다. 단위 시험은 가짜 장치로 GPU 없이 돈다 (`gpu.test.ts`).
- GPU 시간은 `GpuFrame` 하나를 보낼 때마다 한 값이다. 한 프레임에 여러 번 보내면 프레임 값이 나뉘어 들어간다.
- 재질 등록·그리기 목록·렌더 그래프는 render 층에 있다 ([render.md](render.md)).
- 편집기의 고르기·렌더 모드·추상화 보기는 three 길만 된다 (단계 7).
