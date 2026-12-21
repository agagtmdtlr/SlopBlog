# WebGPU 포팅 단계 결과

[webgpuPort.md](../webgpuPort.md)의 단계마다 무엇을 만들었고 무엇을 쟀는지 적는다. 숫자는 그 단계 PR의 클라우드 빌드에서 쟀다 (실제 GPU 숫자는 로컬에서 보신다).

## 단계 0 시험·측정

box-stack을 두 길로 그린다: `?content=box-stack`(three 길), `?content=box-stack&engine=gpu`(gpu 길, [lib/gpu.md](../../lib/gpu.md)). 같은 툰 식, MSAA 4, 그리기 셋(바닥·상자·공)이다.

**번들 (클라우드에서 잼, 2026-12-21, `node tools/gpu/bundleSize.mjs`).** box-stack을 열 때 받는 JS·CSS:

| 길 | 원본 | gzip | 차이 |
|---|---|---|---|
| three (단계 0 전) | 1,539.0KB | 415.5KB | |
| three (단계 0 뒤) | 1,543.5KB | 417.8KB | +2.3KB gzip (길 고르기·preload) |
| gpu | 417.9KB | 107.3KB | three 길보다 310KB gzip 적다 |

물리 엔진 WASM(원본 3,010KB, gzip 1,148KB)은 두 길이 같아 표에서 뺐다. 단계 0에서 실행 틀이 three.js를 정적으로 가져오지 않게 했다 (three 길만 받는다). 메인 페이지는 전처럼 미리 받는다.

**코드 줄 수.** three 길의 box-stack 전용 그리기 코드는 108줄(`boxStackLayer.ts`, 공용 툰 TSL과 실행 틀 렌더러는 따로)이다. gpu 길은 687줄: gpu 층 253줄(공용), box-stack 그리기 401줄(뷰 258·모양 70·WGSL 73), 실행 틀 창구 33줄. 틀이 없어 콘텐츠가 파이프라인·버퍼를 직접 다룬 탓이다. 단계 2(모양 → `lib/geometry`)와 단계 3(재질 등록·그리기 목록)에서 콘텐츠 몫을 three판 수준으로 줄이는 것이 목표다.

**첫 프레임 시간.** 클라우드는 실제 WebGPU 화면을 오래 못 보므로(헤드리스 Chromium) 재지 않았다. 배포 버전에서 두 주소를 번갈아 열고 디버그 패널 LOAD 줄의 `ready`(첫 프레임을 GPU가 끝낸 때)와 `@ready … net`(받은 바이트)을 견준다. gpu 길은 `gpu:device`·`gpu:pipeline`, three 길은 `renderer:init`·`three/webgpu 내려받기`가 그 안의 큰 단계다.

**판단 (N1).** 번들은 확연히 작고, 줄 수는 틀이 생기기 전이라 크다. 첫 프레임은 사용자 기기 측정을 기다린다. 확연히 나빠진 숫자가 없어 단계 1로 간다. 기기에서 gpu 길 `ready`가 three 길보다 확연히 늦으면 단계 1 전에 다시 논의한다.

## 단계 1 `gpu` 층

계획의 `gpu` 층 객체를 만들고 box-stack gpu 길을 그 위로 옮겼다 (화면은 단계 0과 같아야 한다). 자세한 쓰는 법은 [lib/gpu.md](../../lib/gpu.md).

**만든 것.** 창구 `GpuContext` 하나가 장치(`GpuBackend` ← `GpuDevice`) 위에 자원(`GpuBuffer`·`GpuTexture`·메모리 표), 캐시 넷(샘플러·셰이더 모듈·바인드 그룹 레이아웃·파이프라인), 프레임(`GpuFrame` → 세는 패스 `GpuRenderPass`), 타임스탬프를 둔다. GPU 없이 도는 데이터 구조는 `VertexLayout`(의미 → 자리 표), `pipelineKey`, `UniformLayout`·`UniformBlock`(스키마 → WGSL struct·바뀐 범위만 올리기), 정렬 키(`writeSortKey`·`sortDraws`)다.

**계획에서 정한 것을 좁힌 곳.**

- 바인드 그룹 레이아웃을 캐시가 만든다 (`layout: 'auto'`를 쓰지 않는다). auto는 파이프라인 전용이라 프레임 그룹을 나눠 쓸 수 없기 때문이다. 쓰지 않는 그룹 자리에는 빈 그룹을 꽂아 `BIND_GROUP` 번호(0 프레임, 1 패스, 2 재질, 3 객체)를 지킨다.
- `GpuBackend`는 위 층이 보는 장치 인터페이스로 두고 WebGL2 구현은 두지 않았다 (N2가 WebGL2를 three 길에 맡겼다).
- 장치 손실은 안내까지 한다 (캐시를 비우고 고리를 멈춘다). 장치를 다시 얻어 이어 그리기는 장면 데이터와 GPU 자원이 나뉜 단계 3에서 한다.
- 정렬 키·uniform 레이아웃은 render 층이 쓸 값이지만 GPU 규칙(번호 폭, WGSL 정렬)에 묶여 있어 gpu 층에 두었다.

**프로파일러.** gpu 길의 디버그 패널이 three 길과 같은 꼴이 됐다: GPU 줄은 타임스탬프(장치에 `timestamp-query`가 있을 때), DRAW·GEOM은 세는 패스의 값(인스턴스·정점 수까지), MEM은 `gpu N MB`(만든 버퍼·텍스처 바이트)를 더한다.

**번들 (클라우드에서 잼, 2026-12-21).** box-stack gpu 길 JS·CSS 원본 439.6KB, gzip 115.2KB (단계 0보다 gzip 7.9KB 늘었다). three 길은 418.0KB gzip으로 그대로다.

**코드 줄 수.** gpu 층 2,278줄(22파일, 시험 389줄은 따로), box-stack gpu 그리기 363줄(뷰 300·WGSL 63, 단계 0은 331줄). 콘텐츠 몫은 단계 2(모양 → `lib/geometry`)와 단계 3(재질 등록·그리기 목록)에서 준다.

**확인.** 가짜 장치로 도는 시험 21개(레이아웃·키·캐시 차례·uniform 자리·정렬·메모리·세기·타임스탬프)와 프로파일러 시험 2개. 클라우드에서는 WGSL 컴파일과 실제 화면을 볼 수 없어, 배포 버전에서 `?content=box-stack&engine=gpu`의 화면이 단계 0과 같은지와 GPU·DRAW·MEM 줄이 뜨는지를 로컬에서 본다.

## 단계 2 수학·지오메트리

three.js 없이 모양·수학·그림을 만드는 scene 층 데이터를 만들고, box-stack gpu 길의 전용 모양 코드를 그 위로 옮겼다 (화면은 단계 1과 같아야 한다). 쓰는 법은 [lib/geometry.md](../../lib/geometry.md), [lib/math.md](../../lib/math.md), [lib/texture.md](../../lib/texture.md).

**만든 것.**

- `lib/math`: `Vector2`·`Vector3`·`Matrix4`(깊이 범위 `webgpu`·`webgl`)·`Euler`·`Color`·`Box3`·`Sphere`·`Ray`, 절두체는 `lib/culling`에서 옮겨 WebGPU 깊이도 받는다.
- `lib/geometry`: 순수 데이터 `Geometry`(이름 → 속성 지도, 색인, 재질 칸, 경계, `version`, 꼭짓점 흐름 `vertexStreams`), three와 같은 빌더 18종(상자·판·원판·고리·구·원기둥·원뿔·도넛·매듭·캡슐·돌림 모양·다면체 넷·둥근 상자·관·판 모양·돌출), 곡선·`Path`·`Shape`(earcut), `mergeGeometries`·`mergeVertices`, 광선 닿기, 이름과 값 표로 만드는 종류 등록부와 `GeometryCache`, three `BufferGeometry` 짝 맞추기.
- `lib/texture`: 그림 텍스처 데이터 `ImageTexture`·`CanvasTexture`(설정 낱말은 메인 페이지 `canvasTexture`와 같다), three 짝 맞추기. gpu 층에 `GpuImageTexture`(다시 그린 것만 다시 올리기, CPU 밉 사슬).
- 층 규칙: scene 데이터(`lib/math`·`lib/geometry`·`lib/texture`)와 gpu 층은 서로 가져오지 않고 꼴로만 맞춘다 (`VertexStream` = `VertexBufferDesc`, `ImageTexture` = `GpuImageSource`). `src/layers.test.ts`가 본다.

**계획에서 정한 것을 좁힌 곳.**

- 빌더는 값을 객체 하나로 받는다 (three는 차례대로 받는다). 빠진 값은 three 기본값이라 옮길 때 이름만 붙이면 된다.
- 콘텐츠만의 꼭짓점 속성은 지오메트리에 담기지만 셰이더 자리는 재질 템플릿이 정할 몫이라 단계 3·4로 미뤘다.
- 등록부 기본 종류는 값이 수·참거짓·점 목록뿐인 16종이다. 곡선을 받는 관·판 모양·돌출은 코드로 만든다.
- 밉은 CPU 캔버스 축소로 만든다. GPU 밉 패스는 렌더 그래프(단계 3) 뒤에 본다.

**확인.** three판과 같은 입력에서 속성·색인·재질 칸이 같은지 보는 시험이 빌더마다 있다 (차이는 Float32 반올림만, 상대 1e-5 안). 지오메트리 21개, 수학 10개(행렬·오일러·색·광선·절두체를 three판과 견준다), 텍스처 5개(가짜 장치로 밉 올리기·다시 올리기). 클라우드에서는 실제 화면을 볼 수 없어, 배포 버전에서 `?content=box-stack&engine=gpu`의 화면이 단계 1과 같은지 로컬에서 본다.

**번들 (클라우드에서 잼, 2026-12-21).** box-stack gpu 길 JS·CSS 원본 460.7KB, gzip 122.6KB (단계 1보다 gzip 7.4KB 늘었다: `Geometry`·`Matrix4`·경계 클래스와 빌더 셋). 등록부의 기본 종류는 처음 물을 때 넣어, 가져오기만 해서는 다른 빌더가 번들에 남지 않는다. three 길은 418.0KB gzip으로 그대로다.

**코드 줄 수.** box-stack gpu 그리기가 433줄(뷰 300·모양 70·WGSL 63)에서 355줄(뷰 292·WGSL 63)이 됐다. 공용으로 `lib/geometry`·`lib/texture` 3,524줄(옮겨 온 earcut 697줄 포함, 시험은 따로), `lib/math` 새 클래스 1,307줄. 콘텐츠 몫의 나머지(파이프라인·버퍼·바인드 그룹을 직접 다루는 뷰)는 단계 3의 재질 등록·그리기 목록에서 준다.
