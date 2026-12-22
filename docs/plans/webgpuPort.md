# three.js → 순수 WebGPU 포팅 계획

<!-- 색인: 끝난 계획: 순수 WebGPU 포팅의 네 층 구조, 결정 N1~N10, 단계별 결과 -->

- **상태:** 끝 (2026-12-22). 결정 N1~N10은 2026-12-21 사용자가 추천대로 정했다 ("추천대로 진행"). 단계 0~8을 모두 마쳤다: 8e에 `three`·`@types/three`, TSL, `?engine`을 지워 사이트는 WebGPU 길 하나로 그린다 ([webgpuPort/finishPort.md](webgpuPort/finishPort.md) "8e 결과"). 지금 구조는 [engine/rendering.md](../engine/rendering.md).
- **원본:** 계획 검토 문서(Claude Doc, 2026-12-21)를 옮겼다. 고칠 때는 이 파일을 고친다.
- **규칙:** [rules.md](../rules.md)의 "WebGPU", 구현은 [lib/gpu.md](../lib/gpu.md)

추천은 렌더링을 네 층(`gpu` 장치·자원, `render` 그리기 틀, `scene` 데이터, 콘텐츠·도구)으로 새로 세우고, 콘텐츠를 가벼운 것부터 하나씩 옮겨 사이트가 매 단계 돌게 하는 것이다. 단계는 0~8, PR로 약 30개다. 결정 N1~N10은 2026-12-21 추천대로 정해졌고, 단계 0부터 시작한다. 기준은 main `37f1fb9`(2026-12-21, 배포 2026.12.21-27), `three` 0.187이다.


## 지금 three.js가 들어간 정도

테스트를 뺀 `src` 454파일 6.66만 줄 중 three를 가져오는 곳은 188파일 3.39만 줄(약 51%)이다. 테스트 25개도 가져온다. TSL(`three/tsl`) 셰이더는 65파일 7.7천 줄로, 이것이 WGSL로 다시 써야 할 양이다.

| 영역 | three 파일 | 그 파일 줄 수 | 주로 쓰는 것 |
|---|---|---|---|
| `content/home` (메인 페이지·게임기) | 66 | 18,232 | 지오메트리 빌더, `CanvasTexture` 25파일, 렌더 타깃(그림자·창빛·모니터) 7파일, GLTF 3파일 |
| `lib/shading` (공용 셰이더·후처리·묶기) | 39 | 4,219 | TSL 28파일: 노드 조각 0.7천 줄, 스타일(PBR·툰·외곽선) 1.1천 줄, 후처리 2.8천 줄(모듈 12개) |
| `content/meadow` | 17 | 2,034 | TSL 10파일, 인스턴싱, 하늘 텔레비전 |
| `editor`·`layout`·`lib/editable` | 7 | 2,645 | `lil-gui`, 광선 고르기 `Raycaster`, 렌더 모드, 추상화 보기 렌더러 둘 |
| 나머지 콘텐츠 10개 | 37 | 6,800 | 대부분 공용 셰이더를 쓰고 제 TSL은 적다 |
| `runtime` | 3 | 465 | `WebGPURenderer` 만들기, 층·후처리 순서 |

쓰는 기능의 모양은 이렇다 (사용 횟수).

- **씬·지오메트리:** `Mesh` 407, `BufferGeometry` 277, `Group` 246, `Object3D` 93, 빌더 15종(Box 62·Cylinder 70·RoundedBox 54·Plane 43·Sphere 36·Extrude 29·Lathe 28·Tube 21 등), `mergeGeometries` 64, `InstancedMesh` 26.
- **수학:** `Vector3` 580, `Vector2` 212, `Matrix4` 148, `Color` 73, `Quaternion` 29. `lib/math`에 자체 `Vec3`·`Quat`·`Mat4`가 이미 있다.
- **재질:** 모두 `MeshBasicNodeMaterial`(135) 위에 우리 TSL을 얹는다. three의 광원·`MeshStandardMaterial`·내장 그림자는 안 쓴다. 빛은 이미 우리 `SceneLights` 묶음이다. 이 점이 이식을 쉽게 한다.
- **텍스처·타깃:** `CanvasTexture` 65, `DataTexture` 22, `RenderTarget` 60, `DepthTexture` 20, 큐브 타깃 7.
- **애드온:** `GLTFLoader` 6파일(Sponza·소시지·씬 모델·메인), `SkinnedMesh`·`SkeletonUtils`(소시지), `RoundedBoxGeometry`, `BufferGeometryUtils`, `RoomEnvironment`, `lil-gui`.
- **이미 three 없음:** `lib/math`, `physics`, `rapier`, `cloth`, `character`, `profiler`, `save`, `tuning`, `runtime`의 `frame`·`loop`·`input`.

틀에서 three가 새는 자리는 셋이다: `RenderLayer.object`(`Object3D`), `RenderLayer.prepare(renderer)`, `Graphics.webgpu`(렌더러 그대로 노출). 새 틀은 이 셋을 막는 데서 시작한다.


## 목표와 기대 이득

이번 목표는 로딩을 빠르게 하는 것이 아니라 렌더 경로를 우리 것으로 갖는 것이다: 계층을 나눠 새 재질·패스·기능을 틀을 건드리지 않고 더하고, 자원·파이프라인·그리는 순서를 직접 다룬다.

- **12월 16일에 접은 까닭은 그대로다.** 메인 페이지 컴파일 4.4~4.6초(클라우드) 중 TSL→WGSL JS 변환은 약 0.9~1.0초이고 나머지는 GPU·파이프라인 대기였다 (저장소 docs/lib/loadTrace.md "노드 빌드 시간"). three를 빼도 드라이버 컴파일 시간은 남는다. 그래서 "컴파일 절반"을 계속 조건으로 두지 않는다 (N1).
- **기대하는 이득:** JS 변환 약 1초(휴대폰은 더 큼)가 없어진다. 파이프라인을 `createRenderPipelineAsync`로 우리가 순서대로 미리 만들고, 구조가 같은 재질은 파이프라인 하나를 나눠 쓴다 (지금은 재질마다 노드 빌드 약 243번). `three/webgpu` 번들이 빠진다 (크기는 단계 0에서 잰다). 그리기 호출·상태 전환을 정렬 키로 줄인다.
- **치르는 값:** 렌더 경로 약 1만 줄과 three를 쓰는 3.4만 줄을 손댄다. three가 숨겨 둔 함정(꼭짓점 버퍼 8개 한도, 텍스처 원점, 장치 손실, 깊이 좌표계)을 직접 처리한다. 공존 기간에는 번들에 두 길이 다 실린다.
- **결과 (2026-12-22, 단계 8e):** `three/webgpu`와 TSL이 번들에서 빠졌다. 콘텐츠마다 지우기 전후 번들은 [webgpuPort/finishPort.md](webgpuPort/finishPort.md) "8e 결과"에 있다 (box-stack 417.8KB(단계 0 three 길) → 164.2KB, 메인 페이지 560.4KB(three 길) → 307.2KB).
- **하지 않는 것:** 화면 모양 바꾸기, 새 콘텐츠, 물리·천·입력 손대기 (이미 three 없음). 이식은 같은 화면을 다른 길로 그리는 일이다.


## 렌더링 계층 구조

렌더링은 네 층으로 나누고, 위 층은 바로 아래 층의 인터페이스만 부른다. `navigator.gpu`를 만지는 곳은 `gpu` 층 하나뿐이고, `scene`은 GPU를 모르는 순수 데이터라 GPU 없이 시험된다.

```
콘텐츠·도구  (content/*, editor, layout)      ── RenderContext만 부른다
   ↓
render      MaterialType · RenderQueue · RenderGraph · RenderFeature · ScreenPass
   ↓  ↘
gpu         GpuDevice · GpuBuffer · GpuTexture · PipelineCache   (navigator.gpu는 여기만)
            scene   Node · Mesh · Material · Geometry · InstanceSet · SceneLights  (GPU 모름, version만 올림)
```

`render`는 `scene`의 `version`을 보고 GPU 쪽 짝을 만들거나 다시 올린다. 공존 기간에는 이 그림 옆에 지금의 three 길이 그대로 있고, 콘텐츠마다 어느 길로 그릴지 고른다 (N6).


## 핵심 객체와 데이터 구조

원칙은 넷이다. 첫째, 데이터(무엇을 그릴지)와 GPU 자원(어떻게 그릴지)을 나눈다: `scene`의 객체는 GPU 핸들을 갖지 않고 `version` 숫자만 올리며, `render`가 그 숫자를 보고 GPU 쪽 짝을 만들거나 다시 올린다. 둘째, 확장은 등록으로 한다: 새 재질·패스·기능은 인터페이스를 구현해 등록하고 코어 코드는 고치지 않는다. 셋째, 바뀌는 빈도대로 묶는다 (프레임·패스·재질·객체). 넷째, 같은 모양은 키 하나로 나눠 쓴다 (파이프라인·바인드 그룹·샘플러 캐시).

| 객체 | 층 | 맡는 일 | 확장점 |
|---|---|---|---|
| `GpuDevice` | gpu | 어댑터·장치·캔버스 컨텍스트, 장치 손실 알림, 기능(타임스탬프 등) 확인. `navigator.gpu`를 만지는 유일한 자리 | `GpuBackend` 인터페이스 뒤에 둔다. WebGL2 구현을 나중에 더할 자리 (N2) |
| `GpuBuffer`·`GpuTexture`·`SamplerCache` | gpu | 자원 만들기·올리기·지우기, 크기·형식 기록(메모리 표시) | 새 형식은 표에 한 줄 |
| `ShaderModuleCache`·`PipelineCache` | gpu | WGSL 텍스트 → 모듈, `PipelineKey` → 파이프라인 (비동기 미리 만들기, 대기열 순서) | 키에 들어갈 상태를 더하면 끝 |
| `Geometry` | scene | 꼭짓점 흐름 묶음과 인덱스, 경계 상자·구, `version` | 새 의미(semantic)는 열거에 추가 |
| `MaterialType` | render | WGSL 템플릿 + 파라미터 스키마 + 파이프라인 상태(섞기·깊이·컬링) + 변형(define) 목록. 한 번 등록 | 새 재질 = 새 `MaterialType` 등록. PBR·툰·외곽선·수채가 각각 하나 |
| `Material` (인스턴스) | scene | 타입 이름과 파라미터 값·텍스처, `version`. 튜닝 값이 여기에 묶인다 | 없음 (데이터) |
| `Node`·`Transform` | scene | 위치·회전·크기·자식, 월드 행렬은 더러운 것만 다시 계산 | `Mesh`·`InstanceSet`·`Camera`·`LightRef`가 `Node`를 잇는다 |
| `InstanceSet` | scene | 같은 메시를 여러 번: 행렬·색 등 인스턴스 속성 배열 | 속성은 스키마로 |
| `SceneLights` (지금 것) | scene | 해·방 빛·판 광원 묶음. 그대로 두고 GPU 업로드만 새로 | 이미 콘텐츠 공용 |
| `DrawItem`·`RenderQueue` | render | 그리기 하나(파이프라인·지오메트리·재질 바인드 그룹·객체 범위·정렬 키). 불투명·반투명·덧그리기 통 | 통을 더하면 패스가 고른다 |
| `RenderGraph`·`RenderPass` | render | 패스가 읽고 쓰는 타깃을 선언하면 그래프가 순서·임시 타깃 풀·크기 바꾸기를 맡는다 | 새 패스 = `RenderPass` 구현 하나 |
| `RenderFeature` | render | 여러 콘텐츠가 쓰는 기능 묶음: 그림자, 후처리 체인, 렌더 모드(광원·와이어·노멀), 고르기 | 콘텐츠가 켜는 플러그인 |
| `ScreenPass` (지금 `NodeScreenPass` 자리) | render | 후처리 모듈 하나. 이름·순서 규칙은 지금 것 그대로 | 새 효과 = 모듈 하나 |
| `RenderContext` | render | 콘텐츠에 열어 주는 창구: 층 더하기, 기능 켜기, 후처리 정하기. 장치는 감춘다 | 지금 `Graphics`를 잇는다 |

**데이터 구조**

- **꼭짓점:** `Geometry.attributes`는 의미 → `{ format, data: TypedArray, offset, stride }`이다. 위치·법선·UV·탄젠트·색·인스턴스 속성을 의미로 부른다. `VertexLayout`은 형식만 모은 값이고 그 해시가 파이프라인 키에 들어간다. 그리기 하나에 버퍼 8개 한도는 레이아웃이 만들 때 검사한다.
- **파이프라인 키:** `셰이더 변형 해시 · 꼭짓점 레이아웃 해시 · 타깃 형식들 · 섞기 · 깊이 · 컬링 · 기본형 · MSAA 수`를 묶은 문자열이다. 같은 키 = 같은 파이프라인이라 재질 수가 아니라 구조 수만큼만 컴파일한다.
- **바인드 그룹 넷:** `@group(0)` 프레임(카메라·시간·`SceneLights`·환경), `@group(1)` 패스(그림자 맵 등), `@group(2)` 재질(파라미터 uniform·텍스처), `@group(3)` 객체(월드 행렬을 저장 버퍼 하나에 모아 인덱스로 읽는다). 객체마다 바인드 그룹을 만들지 않는다.
- **uniform 레이아웃:** 파라미터 스키마 `{ name, type: 'f32'|'vec3f'|..., default }`에서 WGSL 정렬 규칙대로 `struct` 텍스트와 바이트 위치를 만든다. 값은 `Float32Array` 하나에 쓰고 바뀐 범위만 올린다. 튜닝(`lib/tuning`)은 스키마 이름으로 값을 넣는다.
- **변환:** 월드 행렬을 `Float32Array` 풀(객체당 16칸)에 모아 둔다. `Node`는 풀의 자리 번호를 갖고, 더러운 표시가 아래로 번진다. 바뀐 범위만 저장 버퍼로 올린다.
- **정렬 키:** 64비트(두 32비트)로 `통 · 패스 · 파이프라인 번호 · 재질 번호 · 깊이`를 넣는다. 불투명은 앞→뒤, 반투명은 뒤→앞이다. 상태 전환을 키 순서로 줄인다.
- **렌더 그래프:** 패스마다 `reads`·`writes`를 핸들로 적고, 그래프가 의존 순서를 정한다. 임시 타깃은 `(크기, 형식, 샘플 수)`가 같으면 풀에서 다시 빌린다.


## 셰이더 쓰는 법

셰이더는 `*.wgsl` 텍스트 파일로 쓰고(`?raw` import), 작은 조립기가 조각을 이어 붙인다 (N3). 변환 단계가 없으니 조립된 문자열이 그대로 캐시 키가 된다.

- **조각:** 지금 `lib/shading/node`의 해시·노이즈·보로노이·색·안개·표면, `styles`의 PBR·툰·외곽선, `wear`·`brushStroke`를 `lib/shading/wgsl/` 조각으로 옮긴다. 조각은 `#import hash` 같은 줄로 서로를 부르고, 조립기가 한 번씩만 넣는다.
- **재질 템플릿:** 정점·조각 진입점과 "끼울 자리"(정점 이동, 표면 색, 스스로 내는 빛)를 둔다. 콘텐츠가 TSL로 `positionNode`·`colorNode`를 끼우던 것을 WGSL 함수 끼우기로 바꾼다. 소품별 재질은 대부분 같은 템플릿에 값만 다르다.
- **변형:** `define`(예: 그림자 받기, 슬롯 무늬, 개발용 회색 흙)으로 조각을 넣거나 빼고, 변형마다 파이프라인 키가 다르다. 변형 수를 프로파일러 LOAD 줄에 적어 늘어나는 것을 본다.
- **uniform:** 스키마에서 `struct`를 만들고 셰이더는 이름으로 읽는다 (`material.roughness`). 편집기 셰이더 페이지와 튜닝은 같은 스키마 이름을 쓴다.
- **옮길 양:** TSL 65파일 7.7천 줄. 공용(`lib/shading`)이 28파일이고, 후처리 모듈 12개(블룸·DOF·필름·HDR 카메라·렌즈 왜곡·렌즈 플레어·빛줄기·레트로·SSAO·제목 카드·수채·젖은 렌즈)가 2.8천 줄로 가장 크다.
- **TSL 함정의 대응:** 분기 안 텍스처 읽기(`textureSampleLevel`), 화면 미분은 균일 흐름에서만, `mat3` 열 순서는 WGSL이 정한 대로 쓴다. three가 해 주던 sRGB 출력 변환은 마지막 패스가 직접 한다 (톤 매핑은 이미 셰이더에서 한다, W2).


## 단계

단계는 9개, PR은 약 30개다. 어느 단계에서 멈춰도 사이트는 돈다: 콘텐츠마다 길을 고르고(`ContentDefinition.renderer: 'three' | 'gpu'`), 주소 `?engine=three|gpu`로 바꿔 볼 수 있다 (N6). 옮긴 콘텐츠도 단계 8 전까지는 `?engine=three`로 옛 길을 열 수 있어 같은 배포 버전에서 전후를 견준다. PR은 모두 초안으로 열고 배포 버전 이름을 적는다.

| 단계 | 하는 일 | 위험 | 확인 | 크기 |
|---|---|---|---|---|
| 0 시험·측정 | box-stack 상자·바닥을 최소 `gpu`로 그려 three판과 견준다. 번들 크기, 첫 프레임까지 시간, 코드 줄 수를 재 기록한다 | 낮음. 여기서 숫자가 나쁘면 멈추고 다시 논의 (N1) | 프로파일러 CPU·GPU 밀리초, LOAD 줄, 빌드 크기 표 | 작음, PR 1 |
| 1 `gpu` 층 | 장치·자원·샘플러·셰이더 모듈·파이프라인 캐시, 장치 손실 안내, 타임스탬프·그리기 호출 세기를 프로파일러에 | 중간. 장치 손실·크기 바꾸기 | GPU 없이 되는 단위 시험(키·레이아웃·정렬), 프로파일러 숫자가 three판과 같은 꼴 | 중간, PR 2 |
| 2 수학·지오메트리 (1과 동시) | `lib/math` 넓히기(`Matrix4`·`Euler`·`Color`·`Frustum`·광선), `lib/geometry/` 빌더 15종·`mergeGeometries`·`RoundedBox`, 캔버스 텍스처 | 낮음. GPU와 무관 | 같은 입력에서 three판과 정점·인덱스가 같은지 시험 | 중간, PR 3 |
| 3 `render`·`scene` 틀 | `Node`·`Mesh`·`Material`·`RenderQueue`·`RenderGraph`·`RenderContext`, 콘텐츠별 길 고르기와 `?engine`, box-stack을 새 길로 | 중간. 틀 모양이 나중 콘텐츠에 안 맞을 수 있다 | box-stack 전후 화면·프로파일러 비교 | 중간, PR 2 |
| 4 공용 셰이더 WGSL | PBR·툰·외곽선·환경·`wear`·`brushStroke`·안개, `SceneLights` 업로드, 그림자 기능(W4 직접 깊이), 정적 묶기 | 높음. 색·반투명 밝기가 조금씩 다를 수 있다 | 같은 입력의 픽셀 비교 (N8), 재질 격자 콘텐츠로 눈 비교 | 큼, PR 3 |
| 5 후처리 WGSL | 모듈 12개를 `ScreenPass`로, 체인 순서 규칙·`post.chain` 쓰는 법은 그대로 | 중간. 모듈마다 깊이·MRT 쓰는 법이 다르다 | 모듈별 픽셀 비교 | 큼, PR 3 |
| 6 콘텐츠 이식 | 아래 순서대로 콘텐츠당 PR 하나(메인은 3~4). 옮길 때 그 콘텐츠의 TSL을 지운다 | 중간~높음. 메인 페이지가 가장 크다 | 콘텐츠의 전후 화면·프로파일러, 휴대폰 30fps | 큼, PR 약 13 |
| 7 도구 | 편집기 고르기·렌더 모드·추상화 보기(렌더러 둘), GLTF 읽기·스키닝(소시지·Sponza·씬 모델 파일), `lil-gui` | 중간 | `src/editor`·`src/layout`이 three 없이 도는지, 편집기로 씬 저장·다시 열기 | 중간, PR 3 |
| 8 끝내기 (끝, 2026-12-22) | `three` 의존성·TSL·`?engine` 지우기, 규칙·문서 갱신, 번들 비교 기록. 실제로는 PR 다섯(8a~8e, [webgpuPort/finishPort.md](webgpuPort/finishPort.md)) | 낮음 | `package.json`에 `three` 없음 | 작음, PR 1 |

단계 2는 1과 같이 간다. 단계 4·5는 이식할 콘텐츠가 쓰는 만큼만 먼저 하고, 나머지는 그 콘텐츠를 옮길 때 더한다. 단계마다 새 작업으로 열어 맥락을 짧게 둔다 (N10).


## 콘텐츠 이식 순서

가볍고 공용 셰이더만 쓰는 것부터 올라가, 공용 셰이더와 후처리를 필요한 만큼씩 넓힌다. 작은 행성은 지금 집중하는 콘텐츠라 공용 셰이더·수채 후처리가 갖춰진 직후 여섯째에 둔다. GLTF 읽기는 Sponza 앞에서 만든다.

| 순서 | 콘텐츠 | three를 쓰는 줄 | 새로 시험되는 것 |
|---|---|---|---|
| 1 | box-stack | 108 | 틀 전체, PBR 한 벌, 인스턴싱 (단계 3에서) |
| 2 | train | 70 | 툰·외곽선, 고정 카메라 (2026-12-22 콘텐츠를 지움) |
| 3 | giant-hand | 148 | 큐브 배치, 원화 구도 (2026-12-22 콘텐츠를 지움) |
| 4 | materials | 774 | 스타일 재질 아홉 가지, 반투명·네온·CRT, 뒷배경 흐림 |
| 5 | spheres | 842 | 인스턴싱·임포스터, 그리기 목록 성능 |
| 6 | planet | 969 | `heightField` 정육면체 구, 바다, 수채·종이 후처리, 지형 붓 |
| 7 | overgrown | 967 | 풀·덩굴·이끼, 바람, 렌더 타깃 |
| 8 | sponza | 699 | GLTF 읽기, 직접 깊이 그림자, 천, HDR 카메라 |
| 9 | sausage | 295 | GLTF 스키닝·몸짓 |
| 10 | scenes | 468 | 편집기에서 만든 씬, R2 모델 파일, 공용 소품 |
| 11 | meadow | 2,034 | 잔디·비·번개, 하늘 텔레비전, 캠코더 화면 (TSL 10파일) |
| 12 | home | 18,232 | 게임기·모니터·창빛·거울·`CanvasTexture` 25파일, 후처리 체인. 3~4 PR로 나눈다 (소품 → 창·그림자 → 화면들 → 후처리) |


## 결정

2026-12-21 사용자가 추천대로 정했다. 골랐던 갈래와 까닭은 원본 문서에 있다.

| 번호 | 결정 |
|---|---|
| N1 | 계속할 조건: 구조를 우리 것으로 갖는 것이 목표다. "컴파일 절반" 같은 조건을 두지 않고 단계 0에서 번들·첫 프레임 시간을 재 기록한다. three판보다 확연히 느리거나 커지면 멈추고 여쭙는다 |
| N2 | WebGPU가 없는 브라우저: 공존 기간에는 three 길이 WebGL2 대체를 맡고, 단계 8에서 안내만 띄운다. Firefox는 단계 8 전에 다시 본다 |
| N3 | 셰이더: `*.wgsl` 파일(`?raw`) + 조각 조립기 |
| N4 | 씬: 가벼운 `Node` 트리 + 평평한 그리기 목록 |
| N5 | three 수학·지오메트리: 단계 2에서 필요한 것만 MIT 표기와 함께 `lib/geometry`로 옮기고, 공존 기간에는 three `BufferGeometry`를 우리 `Geometry`로 바꾸는 어댑터를 쓴다 |
| N6 | 길은 콘텐츠 단위로 고른다 (한 프레임에 섞지 않음). `?engine=three\|gpu`로 같은 버전을 전후 비교한다 |
| N7 | 첫 콘텐츠: box-stack |
| N8 | 화면이 같다는 기준: 같은 입력에서 픽셀이 허용 오차 안. 반투명·톤 매핑처럼 실제 GPU에서만 보이는 곳은 로컬에서 눈으로 본다 |
| N9 | 편집기 GUI: `lil-gui`를 npm 패키지로 직접 쓴다 (설치는 그 단계에서 여쭙는다) |
| N10 | 단계마다 새 작업으로 열고, 이 계획서와 그 단계 문서만 읽고 시작한다 |

## 위험과 확인 방법

가장 큰 위험은 일의 양이다: 렌더 경로 약 1만 줄과 three를 쓰는 3.4만 줄을 손대고, 공존 기간에 번들과 유지 비용이 는다. 콘텐츠별 PR로 쪼개 어느 단계에서 멈춰도 main이 돌게 한다.

- **화면이 조금씩 달라질 수 있다.** 색공간, 반투명 밝기, MSAA 풀기, 텍스처 원점(캔버스는 아래, 렌더 타깃은 위)이 three와 다르게 될 수 있다. 렌더링 문서의 "함정·한계" 목록을 출발점으로 단계 4에서 하나씩 시험한다.
- **틀이 나중 콘텐츠에 안 맞을 수 있다.** 메인 페이지가 가장 크고 직접 그리는 길(`draw`)을 쓴다. 단계 3의 틀을 정하기 전에 메인 페이지의 렌더 타깃 7곳과 후처리 체인을 읽어 틀이 담을 수 있는지 확인한다.
- **클라우드에서는 실제 WebGPU 화면을 오래 못 본다.** 헤드리스 Chromium은 몇 초 뒤 장치를 잃는다. 픽셀 시험은 짧게 렌더 타깃을 읽어 끝내고, 실화면·성능·휴대폰 숫자는 로컬에서 보신다. 클라우드 PR에는 "로컬에서 화면 확인 필요"를 적는다.
- **편집기가 마지막 병목이 될 수 있다.** 고르기·렌더 모드·추상화 보기·씬 파일이 모두 `Object3D`를 만진다. 단계 3의 `scene` 데이터에 `userData` 자리(지금 47곳)를 처음부터 둔다.
- **WebGPU 없는 환경이 떨어진다** (N2).

확인은 단계마다 같다: `npm test`·`npm run build`, 바꾼 곳의 픽셀 시험, 프로파일러(CPU·GPU 밀리초, 그리기 호출, 메모리)와 LOAD 줄 전후 비교, 번들 크기 표 한 줄. 배포 뒤에는 PR에 적힌 버전에서 `?engine=three`와 `?engine=gpu`를 번갈아 열어 보시면 된다 (단계 8e 전까지. 8e에 `?engine`을 지웠다).

## 단계 결과

단계마다 잰 숫자와 판단은 [webgpuPort/results.md](webgpuPort/results.md)에 둔다 (단계 0 시험·측정, 단계 1 `gpu` 층, 단계 2 수학·지오메트리, 단계 3 `render`·`scene` 틀, 단계 4 공용 셰이더 WGSL, 단계 5 후처리 WGSL). 단계 6 콘텐츠 이식은 [webgpuPort/contentPort.md](webgpuPort/contentPort.md), 그중 메인 페이지는 [webgpuPort/homePort.md](webgpuPort/homePort.md). 단계 7 편집기·도구는 [webgpuPort/toolsPort.md](webgpuPort/toolsPort.md). 단계 8 three 길 걷어내기와 마지막 번들 크기(8e)는 [webgpuPort/finishPort.md](webgpuPort/finishPort.md).
