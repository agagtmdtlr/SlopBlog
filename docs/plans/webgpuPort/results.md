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

## 단계 3 `render`·`scene` 틀

콘텐츠가 GPU를 만지지 않고 scene 데이터만 두면 render 층이 그리는 틀을 만들고, box-stack gpu 길을 그 위로 옮겼다 (화면은 단계 2와 같아야 한다). 쓰는 법은 [lib/render.md](../../lib/render.md), [lib/scene.md](../../lib/scene.md).

**만든 것.**

- `lib/scene`: `Node`(바뀐 것만 월드 행렬, `worldVersion`, `userData`)·`Scene`·`Mesh`·`InstanceSet`(의미 스키마로 칸 끼우기)·`Material`(타입 이름 + 값·텍스처·변형, `version`·`layoutVersion`)·`Camera`(깊이 0~1).
- `lib/render`: 재질 타입 등록부(`MaterialType` = 템플릿 + 스키마 + 텍스처 자리 + 상태 + 변형, 기본 `unlit`), 셰이더 조립(머리 uniform·변형 `const`·레이아웃에서 만든 `VertexIn`과 읽기 함수), GPU 짝(지오메트리·인스턴스·재질, `version`으로 다시 올리기, 오래 안 쓰면 놓기), 그리기 목록(`DrawItem`, 정렬 키), 렌더 그래프(`RenderPass` 읽기·쓰기 밝힘 → 차례·건너뛰기·임시 타깃 풀), 메인 패스 `ScenePass`, 기능(`RenderFeature`), 창구 `RenderContext`.
- 실행 틀: gpu 길 콘텐츠도 `render`(카메라·빛 돌려주기)로 그린다 (`Graphics.renderContext`). 장치를 잃으면 같은 캔버스에 다시 얻어 render 층만 옮겨 이어 그린다 (60초에 세 번까지, 단계 1에서 미룬 일).
- 층 규칙: scene 층은 gpu·render 층을, gpu 층은 scene·render 층을 모르고, render 층은 three.js·프로파일러·공용 TSL을 가져오지 않는다 (`src/layers.test.ts`).

**계획에서 정한 것을 좁힌 곳.**

- 객체 그룹(바인드 그룹 3)은 저장 버퍼 인덱스 대신 uniform 버퍼 하나의 256바이트 칸을 동적 오프셋으로 고른다. 직접 그리기에서 객체 번호를 넘길 길이 `firstInstance`뿐인데, 그것은 인스턴스 묶음이 인스턴스 속성에 쓰기 때문이다. 객체마다 바인드 그룹을 만들지 않는 것은 같다. 그래서 월드 행렬은 노드마다 제 배열에 두고, 그리는 노드만 프레임마다 칸에 옮긴다.
- 렌더 그래프의 차례 규칙은 "한 자원을 쓰는 패스는 더한 차례, 읽는 패스는 쓰는 패스 모두 뒤"다. 되먹임은 타깃 둘을 들여와 번갈아 쓴다.
- 재질 타입 이름은 콘텐츠만의 것을 `<콘텐츠>.<이름>`으로 짓는다. box-stack 툰은 콘텐츠의 `box-stack.toon`이고, 공용 툰·PBR은 단계 4에서 `lib/shading/wgsl/`로 등록한다 (계획 표의 "PBR 한 벌"은 단계 4로 미뤘다: box-stack은 두 길 모두 툰이다).
- 콘텐츠만의 꼭짓점 속성(`aSeed` 따위)의 셰이더 자리는 아직 없다 (재질 타입은 표준 의미만 읽는다). 그런 속성을 쓰는 콘텐츠를 옮길 때(단계 4·6) 더한다.
- 단계의 PR은 하나로 냈다 (계획은 둘). 틀과 box-stack 옮기기가 서로를 시험하기 때문이다.
- 메인 페이지의 렌더 타깃(깊이만 그리는 그림자 지도와 그 캐시, 깊이 없는 화면 텍스처, MSAA 마스크, 후처리 체인)은 그래프의 임시 타깃·들여온 타깃·`output` 바꾸기로 담도록 잡았다. 실제로 맞춰 보는 것은 단계 4~6이다.

**확인.** 가짜 장치로 도는 시험 15개(render: 등록부·조립·그래프 차례·건너뛰기·풀·정렬·파이프라인 기다리기·바뀐 것만 올리기·고르기·오류 한 번만·장치 다시 얻기·콘텐츠 바꾸기·메인 패스), scene 6개, 실행 틀의 장치 다시 얻기 2개(옮기기·60초에 세 번 상한·얻지 못함). 클라우드에서는 WGSL 컴파일과 실제 화면을 볼 수 없어, 배포 버전에서 `?content=box-stack&engine=gpu`의 화면이 단계 2와 같은지, 처음 몇 프레임 배경색 뒤 그림이 뜨는지, LOAD 줄에 `gpu:pipeline`·`ready`가 뜨는지 로컬에서 본다.

**번들 (클라우드에서 잼, 2026-12-21).** box-stack gpu 길 JS·CSS 원본 489.9KB, gzip 132.9KB (단계 2보다 gzip 10.3KB 늘었다: render·scene 층). three 길은 418.3KB gzip (실행 틀이 0.3KB 늘었다).

**코드 줄 수.** box-stack gpu 그리기가 355줄(뷰 292·WGSL 63)에서 131줄(장면 64·재질 타입 21·WGSL 템플릿 46)이 됐다: 파이프라인·버퍼·바인드 그룹·프레임을 다루던 몫이 공용으로 갔다. 공용으로 `lib/render` 1,712줄(13파일), `lib/scene` 435줄(7파일), 시험은 따로 595줄.

**판단 (N1).** 번들은 three 길의 3분의 1 아래로 그대로이고, 확연히 나빠진 숫자가 없다. 프레임 시간은 사용자 기기 측정을 기다린다 (파이프라인이 둘로 늘었다: 바닥 메시와 인스턴스 묶음의 꼭짓점 레이아웃이 다르다).

## 단계 4 공용 셰이더 WGSL

공용 셰이더를 WGSL 조각과 공용 재질 타입으로 옮기고, 빛 묶음을 프레임 묶음에 올리고, 해 그림자를 render 층 기능으로 만들었다. box-stack gpu 길은 공용 툰으로 그린다 (화면은 단계 3과 같아야 한다). 쓰는 법은 [lib/shading/wgsl.md](../../lib/shading/wgsl.md), [lib/render.md](../../lib/render.md) "빛 묶음"·"그림자"·"보기".

**만든 것.**

- 조각 조립기: `ShaderLibrary`(`RenderContext.shaders`)가 템플릿·조각의 `#import`를 펼친다 (한 번만, 부르는 조각 먼저, 고리·없는 조각은 알린다). 결정 N3대로 펼친 글이 캐시 키다.
- 공용 조각 8개(`lib/shading/wgsl/`): 해시·노이즈·색(ACES·AgX·톤 매핑)·안개·툰·PBR(직사광·반구·보풀·판 광원)·표면 무늬 15가지와 범프·해진 느낌. TSL판과 같은 식.
- 공용 재질 타입 `toon`·`outline`·`pbr` (`installShading`). PBR은 변형 10개(바탕색·노멀·금속 거칠기 그림, 무늬, 해짐, 보풀, 비침, 알파 자르기, 그림 요철, 양면), 반투명은 미리 곱한 알파.
- 빛 묶음: scene 층 `SceneLights`(해·하늘·땅·위쪽·판 광원 3·방 빛 세기·그림자 둘레)를 `RenderContext.lights`에 두면 프레임 uniform에 쓴다. 톤 매핑은 `RenderContext.tone`. 판 광원 때문에 gpu 층 uniform 레이아웃에 배열(`count`, vec4f·mat4x4f)을 더했다.
- 그림자(W4 직접 깊이): 기능이 그리기 목록을 모으기 전에 보기를 부탁하는 `prepare`와 `DrawView`(제 프레임 묶음·절두체·그리기 목록, 객체 칸은 나눠 씀)를 더하고, `ShadowFeature`가 정사영 깊이 그림을 그려 패스 묶음(그룹 1)으로 넘긴다. 깊이 파이프라인은 같은 템플릿을 `DEPTH_PASS`로 조립해 조각 단계 없이 만든다. 노드의 `castShadow`·`receiveShadow`(객체 칸 `flags`).
- 확인 모드: `?content=box-stack&engine=gpu&shading=pbr`이면 상자·공·바닥을 공용 PBR(무늬 13·7)로 그리고 해 그림자를 켠다.

**계획에서 정한 것을 좁힌 곳.**

- 환경 큐브 맵(방 빛)·하늘 가림·해 가림 그림·화면 빛 그림자·정적 묶기·보로노이·붓결은 쓰는 콘텐츠를 옮길 때 더한다 (계획 "단계 4·5는 이식할 콘텐츠가 쓰는 만큼만"). 정적 묶기는 메인 페이지·구슬(spheres)만 쓰고, 묶은 메시가 물체 좌표를 구워 넣어야(`PBR_BAKED_LOCAL`) 무늬·해짐이 맞아 그 콘텐츠와 함께 옮긴다.
- 단계의 PR은 하나로 냈다 (계획은 셋). 조각·재질 타입·그림자가 같은 조립기와 시험을 쓰기 때문이다.
- 픽셀 비교(N8)는 클라우드에서 할 수 없어(GPU·브라우저 없음, 셰이더 검사 도구 설치도 막힘) 대신 GPU 없는 WGSL 검사(`lib/render/testing/wgslLint.ts`)를 시험에 넣었다: 공용 재질 셋과 `unlit`을 변형·꼭짓점 흐름·맛 조합 114가지로 조립해 괄호·이름·예약어·모르는 함수·인자 수·`let` 다시 넣기를 본다. 형 검사와 uniformity는 보지 못한다.
- 반투명 PBR은 sRGB 값끼리 섞여 three 길(선형 버퍼)과 밝기가 조금 다를 수 있다. 메인 페이지 유리를 옮길 때 눈으로 맞춘다.

**확인.** 가짜 장치 시험: 조각 모음(펼치기·한 번만·고리·없는 조각·콘텐츠 바꾸기), 빛 묶음(환경에서·묶음에서·판 광원·톤 매핑이 프레임 uniform에 든 값), 그림자(깊이 패스가 메인 패스 앞, 드리우는 불투명 노드만, 깊이 전용 파이프라인, 그림자 묶음 한 번 만들기, 받기 표시, 빛 행렬, 둘레 없으면 그리지 않음, 끄면 놓기), uniform 배열, 빛 묶음 version, WGSL 검사(조각·재질 조합·흔한 오타를 잡는지). 배포 버전에서 로컬로 볼 것: `?content=box-stack&engine=gpu`가 단계 3과 같은지(공용 툰), `&shading=pbr`에서 셰이더가 컴파일되는지(LOAD 줄 `ready`, 디버그 패널 오류 없음)와 상자 그림자·무늬가 보이는지.

**번들 (클라우드에서 잼, 2026-12-21).** box-stack gpu 길 JS·CSS 원본 532.1KB, gzip 147.4KB (단계 3보다 gzip 14.4KB 늘었다: 공용 조각·재질 템플릿 글과 그림자·보기 코드. `installShading`이 조각을 모두 싣는다). three 길은 418.4KB gzip (0.1KB 늘었다: PBR 기본값을 three 없는 파일로 뺐다).

**코드 줄 수.** `lib/shading/wgsl` 944줄(WGSL 691줄, TS 253줄), `lib/render` 2,824줄(단계 3 1,712줄 + 조각 모음·보기·그림자·빛 묶음), 시험은 따로 WGSL 검사 207줄·공용 셰이더 시험 117줄과 render·gpu·scene 시험 더함. box-stack 콘텐츠의 툰 재질 타입·WGSL 84줄을 지웠다.

**판단 (N1).** 번들은 여전히 three 길의 3분의 1 남짓이고 확연히 나빠진 숫자가 없다. 프레임 시간은 사용자 기기 측정을 기다린다 (기본 화면의 파이프라인 수는 단계 3과 같다).

## 단계 5 후처리 WGSL

후처리 체인을 render 층 기능(`ScreenPassChain`)으로 만들고, 모듈 열둘을 모두 WGSL로 옮겼다. 그리고 클라우드에서 실제 WebGPU를 돌리는 확인 도구를 처음 갖췄다. 쓰는 법은 [lib/render/post.md](../../lib/render/post.md), 모듈은 [lib/screenPass.md](../../lib/screenPass.md) "gpu판".

**만든 것.**

- 체인: three 길과 같은 규칙(`passPlan.ts`로 옮겨 두 길이 함께 쓴다). 켜진 모듈이 있으면 메인 패스를 `rgba16float` 선형 타깃에 그리고(`FeaturePrepare.setSceneTarget`), 깊이를 남겨 `r32float`로 풀고, 모듈을 그래프에 잇고, 마지막 모듈이 캔버스에 sRGB로 쓴다. 입구 변환·밉맵(`generateMips`, GPU)·내부 해상도와 키우기·display 모듈까지.
- 셰이더 한 장(`PostProgram`: WGSL 몸통 + uniform 스키마 + 텍스처 자리 + 굽는 값)과 그리기(`PostRunner`: 파이프라인·uniform·바인드 그룹, 준비 전 그리기는 `pending`으로 세어 LOAD 줄 `ready`가 기다린다).
- 재질 출력 변환: render 층 머리의 `outputFromLinear`·`outputFromSrgb`가 프레임 uniform `outputLinear`를 보고 캔버스면 sRGB, 체인이면 선형을 낸다. 툰·외곽선·PBR·unlit이 이것으로 낸다. 프레임을 읽는 `toneMap`은 조각 `tone`으로 나눴다 (후처리가 `color`를 부를 수 있게).
- 렌더 그래프: 패스 밖에서 만드는 임시 타깃(`createTexture`), 밉 단계(`mips`, `mipView`), 제자리에서 고치는 패스의 차례.
- 모듈 열둘 (`lib/shading/post/gpu/`): 렌즈 왜곡·필름 룩·레트로·피사계 심도·수채화·블룸·렌즈 플레어·SSAO·HDR 카메라·젖은 렌즈·부피 빛줄기·제목 카드. `standaloneGpuPassFactories`.
- 확인 도구 (`tools/gpu/`, `npm run test:gpu`): Dawn의 Node 바인딩(npm `webgpu`, 저장소 의존성에 넣지 않음)과 Mesa lavapipe로 실제 WebGPU를 돌린다. three 길 `WebGPURenderer`도 같은 Dawn 위에서 돌아, 같은 입력을 두 길로 그려 픽셀을 견준다 (결정 N8).
- 확인 모드: `?content=box-stack&engine=gpu&post=check` (SSAO → 블룸 → 필름 룩).

**WGSL 컴파일 검증 (단계 4에서 막혔던 것).** 클라우드에서 `cargo install naga-cli`(naga 31)와 npm `webgpu`(Dawn의 Tint)를 깔 수 있었다. 단계 4 공용 재질 조합 96벌(이번 출력 변환 뒤 114벌)과 후처리 셰이더 62벌이 naga와 Tint 모두에서 오류 없이 통과했다. Tint 검사는 `tools/gpu/materials.gpucheck.ts`로 남겼다.

**픽셀 비교 (160 × 96, 캔버스 8비트, 2026-12-21).**

| 모듈 | 평균 차이 (/255) | 최대 | 8 넘는 픽셀 |
|---|---|---|---|
| 렌즈 왜곡 | 0.028 | 1 | 0% |
| 필름 룩 (시각 둘) | 0.018 | 1 | 0% |
| 레트로 | 0.000 | 0 | 0% |
| 피사계 심도 | 0.023 | 1 | 0% |
| 수채화 (배경에만·모두) | 0.026 | 1 | 0% |
| 블룸 | 0.022 | 1 | 0% |
| 렌즈 플레어 | 0.147 | 6 | 0% (밉맵을 만드는 법이 달라서) |
| SSAO | 0.017 | 1 | 0% |
| HDR 카메라 (수동·자동 AgX·ACES, 세 프레임) | 0.021 | 1 | 0% |
| 젖은 렌즈 | 0.005 | 1 | 0% |
| 부피 빛줄기 | 0.018 | 1 | 0% |

제목 카드는 그림을 캔버스에서 올려야 해 셰이더만 그려 봤다. 체인 전체(장면·그림자 → 체인 → 캔버스)는 하는 일 없는 모듈을 거친 그림이 체인 없이 그린 것과 평균 0.12/255 안이었다 (8비트 → Half-float → 8비트 반올림).

**계획에서 정한 것을 좁힌 곳.**

- 단계의 PR은 하나로 냈다 (계획은 셋). 틀·모듈·확인 도구가 서로를 시험하기 때문이다.
- 고친 것: HDR 카메라는 파이프라인이 준비되기 전 프레임에 적응 값이 0으로 지워져 어두운 노출에서 시작했다 (두 길 비교로 찾음). 그린 프레임만 세게 했다 (`PostDraw` 결과 `ran`).
- 콘텐츠의 체인 배선(`post.chain` 튜닝, 편집기)은 그 콘텐츠를 옮길 때(단계 6) 한다. 모듈과 `ScreenPassList`는 준비돼 있다.

**번들 (클라우드에서 잼, 2026-12-21).** box-stack gpu 길 JS·CSS 원본 549.3KB, gzip 153.7KB (단계 4보다 gzip 6.3KB 늘었다: render 층 체인·셰이더 그리기. 모듈 코드는 확인 모드에서만 받는다). three 길은 418.7KB gzip (0.3KB, 순서 규칙 파일이 따로 갈렸다).

**코드 줄 수.** `lib/render/post` 992줄(시험 179줄 따로), `lib/shading/post/gpu` 1,707줄(TS 1,297줄, WGSL 410줄. TSL판 모듈은 1,520줄), 확인 도구 `tools/gpu` 721줄.

**판단 (N1).** 번들은 여전히 three 길의 3분의 1 남짓이고 확연히 나빠진 숫자가 없다. 프레임 시간은 사용자 기기 측정을 기다린다 (lavapipe는 소프트웨어라 시간이 뜻이 없다).

## 단계 6 콘텐츠 이식

계획의 차례대로 콘텐츠를 하나씩 gpu 길로 옮긴다 (콘텐츠당 PR 하나). 옮긴 콘텐츠도 기본은 three 길이고 `?engine=gpu`로 새 길을 연다 (단계 8 전까지 두 길을 같은 배포 버전에서 견준다). 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다: 실행 틀의 three `Renderer`와 콘텐츠 층, `RenderContext`와 콘텐츠 scene 데이터를 같은 카메라·빛, MSAA 4로 그려 캔버스 픽셀을 비교한다 (192 × 128, Dawn + lavapipe).

| 차례 | 콘텐츠 | 픽셀 평균 차이 (/255) | 최대 | 8 넘는 픽셀 | 번들 gzip three → gpu | 콘텐츠 그리기 코드 three / gpu |
|---|---|---|---|---|---|---|
| 2 | train | 0.065 | 16 | 0.53% | 367.4KB → 102.4KB | 65줄 / 63줄 (+ 두 길 공용 11줄) |

**train.** 지형 메시와 상자 칸 둘을 공용 툰(`toon`)으로 그린다. 툰 값·지형 판 크기는 두 길이 함께 읽는 `graphics/shape.ts`로 뺐다. 콘텐츠가 그림 코드를 `preload`로 받게 해 gpu 길은 three.js를 받지 않는다 (three 길은 366.3KB → 367.4KB gzip, 그림 코드가 따로 갈렸다). 8을 넘는 픽셀은 MSAA 가장자리와 툰 띠 경계다. 기차 그림 코드에 TSL이 따로 없어(공용 툰 TSL판만 쓴다) 지울 TSL이 없다. 공용 TSL과 three 층은 단계 8에서 지운다.
