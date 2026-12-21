# render 층 (`lib/render/`)

scene 데이터([scene.md](scene.md))를 gpu 층([gpu.md](gpu.md))으로 그리는 층과, 콘텐츠에 여는 창구 `RenderContext`. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 3판이다.

- **기준:** main `20c31c3` + 단계 3 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js"(포팅 공존 기간의 예외)

## 한눈에

- 콘텐츠는 GPU를 만지지 않는다. 재질 타입을 등록하고(`renderContext.materials.register`), scene 데이터(`Scene`·`Mesh`·`InstanceSet`·`Material`)를 만들어 `addScene`으로 더한 뒤, `render(alpha)`에서 값을 쓰고 카메라·빛(`FrameView`)을 돌려준다. 실행 틀이 `renderContext.render(view)`로 그린다 (three 길의 `addLayer` + `render`와 같은 꼴).
- 확장은 등록으로 한다: 새 재질 = `MaterialType` 하나, 새 패스 = `RenderPass` 하나, 여러 콘텐츠가 켜는 기능 = `RenderFeature` 하나. 코어(`SceneRenderer`)는 고치지 않는다.
- 데이터와 GPU 자원이 나뉘어 있다: scene 객체는 `version`만 올리고, render 층이 그 수를 보고 GPU 짝을 만들거나 다시 올린다. 그래서 장치를 잃었다 다시 얻어도 장면은 그대로 이어 그린다 ("장치 손실").
- 지금 이 층으로 그리는 콘텐츠: box-stack (`?content=box-stack&engine=gpu`).

## 층과 객체

```
RenderContext ─ 창구 (장치가 바뀌어도 남는다): materials(MaterialRegistry) · scenes · features · render(view) · attach(gpu) · reset()
  └ SceneRenderer ─ 장치 하나에 묶인 쪽 (장치를 잃으면 통째로 새로 만든다)
      ├ GeometryBuffers   Geometry·InstanceSet → 꼭짓점·색인·인스턴스 버퍼
      ├ MaterialBindings  Material → uniform·텍스처·바인드 그룹·작은 번호
      ├ 변형 표           (타입·변형·꼭짓점 흐름·상태) → PipelineDesc → GpuPipeline
      ├ RenderQueue       DrawItem 평평한 목록 + 정렬 키
      └ RenderGraph       RenderPass들 (ScenePass + 기능이 더한 패스), 임시 타깃 풀
```

| 파일 | 하는 일 |
|---|---|
| `renderContext.ts` | `RenderContext`: 창구. 장면·기능·재질 타입을 지키고, 장치 쪽(`SceneRenderer`)을 만들고 바꾼다 |
| `sceneRenderer.ts` | `SceneRenderer`: 한 프레임의 차례 (아래 "그리는 차례"), 객체 칸, 화면 밖 고르기, 오류 알리기 |
| `materialType.ts` | `MaterialType`·`MaterialRegistry`·`MaterialState` (아래 "재질 타입") |
| `shaderAssembly.ts` | `assembleShader`: 템플릿 앞에 머리를 붙인다 (아래 "셰이더 조립") |
| `frameUniforms.ts` | 바인드 그룹 0(`FRAME_LAYOUT`)과 3(`OBJECT_LAYOUT`, 칸 256바이트) |
| `geometryBuffers.ts`·`materialBindings.ts` | GPU 짝 (아래 "GPU 짝") |
| `renderQueue.ts` | `RenderQueue`·`DrawItem` (아래 "그리기 목록") |
| `renderGraph.ts`·`scenePass.ts` | `RenderGraph`·`RenderPass`·`ScenePass` (아래 "렌더 그래프") |
| `renderFeature.ts` | `RenderFeature` (아래 "기능") |
| `unlitMaterial.ts` | 기본 재질 타입 `unlit` (색 하나, 빛 없음, `opacity` < 1이면 반투명 통) |
| `testing/fakeGpu.ts` | GPU 없이 시험하는 가짜 장치 (`render.test.ts`) |

## 재질 타입

`MaterialType`은 WGSL 템플릿 + 값 스키마 + 텍스처 자리 + 파이프라인 상태 + 변형 이름이다. 재질 인스턴스(scene `Material`)는 타입 이름과 값만 갖는다.

| 칸 | 뜻 |
|---|---|
| `name` | 등록 이름. 콘텐츠만의 타입은 `<콘텐츠>.<이름>` (`box-stack.toon`). render 층 기본 타입은 점이 없다 (`unlit`) |
| `params` | uniform 스키마 `{ name, type, default }` → 셰이더 `material.<이름>`. gpu 층 `UniformLayout`이 struct 글과 바이트 자리를 만든다 |
| `textures` | 자리 `{ name, sampler? }` → 셰이더 `<이름>Texture`·`<이름>Sampler` (비면 흰 1×1) |
| `vertex`·`optionalVertex` | 늘 읽는 지오메트리 속성과, 있으면 읽는 속성. 이것만 끼운 흐름 하나로 올린다 |
| `defines` | 쓸 수 있는 변형 이름(대문자). 재질이 `define`으로 켠 값이 `const`가 된다 (끈 것은 `false`) |
| `state` | `bucket`(opaque·cutout·transparent·overlay)·`blend`·`depthWrite`·`depthCompare`·`cull`. 값에 따라 바뀌면 함수로 (`unlit`의 반투명) |

- 등록부: 같은 객체를 다시 등록하면 그대로, 같은 이름의 다른 정의는 예외. 콘텐츠를 바꾸면 기본 타입만 남긴다 (`resetContent`). 없는 타입은 등록된 이름을 적어 알린다.
- 튜닝·편집기는 스키마 이름으로 `material.set(이름, 값)`한다. 같은 값이면 `version`이 오르지 않아 다시 올리지 않는다.

## 셰이더 조립

`assembleShader`가 템플릿 앞에 붙이는 것 (결정 N3: 조립된 글이 그대로 셰이더·파이프라인 캐시 키다):

- `frame`(그룹 0: 투영·뷰, 카메라 자리, 시간, 해 방향·색, 하늘·땅·배경 색, 안개, 해상도), `object`(그룹 3: `world`·`normalMatrix`), `material`(그룹 2 자리 0)과 텍스처 자리.
- 변형 `const` (타입의 `defines` 모두, 그리고 `INSTANCED`).
- 꼭짓점 레이아웃에서 만든 `struct VertexIn` (자리는 gpu 층 의미 표, 인스턴스 행렬은 `instanceMatrix0`~`3`, `instanceIndex`).
- 읽기 함수: `modelMatrix(v)`(객체 × 인스턴스 행렬), `normalMatrix(v)`, `instanceColor(v)`(없으면 1), `instanceData(v)`, `vertexNormal`·`vertexUv`·`vertexUv1`·`vertexTangent`·`vertexColor` (없으면 기본값). 그래서 템플릿 하나가 인스턴싱 여부와 지오메트리 속성에 상관없이 컴파일된다.

템플릿은 `@vertex fn vs(v: VertexIn)`와 `@fragment fn fs(…)`만 두면 된다 (예: `content/box-stack/graphics/gpu/toon.wgsl`). 조각 모음(`#import`, 공용 조각 `lib/shading/wgsl/`)은 단계 4에서 이 조립기에 더한다.

## GPU 짝

- `GeometryBuffers.geometry(geometry, 속성들)`: 지오메트리 하나와 속성 고르기 하나마다 꼭짓점·색인 버퍼. `geometry.version`이 바뀌면 다시 올린다. 지오메트리에 없는 속성을 타입이 늘 읽으면 예외 (그 그리기를 건너뛰고 한 번 알린다).
- `GeometryBuffers.instanceSet(set)`: 인스턴스 버퍼 하나. `version`·`count`가 바뀌면 앞 `count`칸만 올린다.
- `MaterialBindings.get(material, 타입)`: uniform 한 벌·버퍼·바인드 그룹·정렬용 번호(12비트, 놓은 번호는 다시 쓴다). 값이 바뀌면 바뀐 바이트만, 텍스처·변형·버퍼가 바뀌면 바인드 그룹을 다시 만든다. 스키마에 없는 값 이름은 오타로 보고 알린다. 그림은 `ImageTexture`마다 `GpuImageTexture` 하나 ([texture.md](texture.md)).
- 몇 프레임(300) 쓰지 않은 짝은 60프레임마다 치운다. 콘텐츠를 바꾸면 모두 놓는다.

## 그리기 목록

결정 N4의 평평한 목록. 장면 트리를 훑어 그리는 노드(`Mesh`, `count` > 0인 `InstanceSet`)마다 `DrawItem` 하나(파이프라인·지오메트리·재질 짝·인스턴스·객체 칸 오프셋·통·거리)를 넣고, gpu 층 정렬 키로 차례를 정한다: 통 → 패스 → 불투명은 파이프라인 → 재질 → 앞→뒤, 반투명은 뒤→앞. 항목 객체와 키 배열은 프레임 사이에 다시 쓴다.

- 객체 칸: 그리기마다 월드·법선 행렬을 버퍼 하나의 256바이트 칸에 쓰고(한 번에 올린다), 그리기마다 동적 오프셋으로 고른다. 객체마다 바인드 그룹을 만들지 않는다. 법선 행렬(역전치)은 월드가 바뀐 노드만 다시 계산한다.
- 화면 밖 고르기: `Mesh`는 지오메트리 경계 구 × 월드(가장 큰 축 크기), `InstanceSet`은 `bounds`가 있을 때만 (없으면 늘 그린다).

## 렌더 그래프

`RenderPass`는 `setup(builder)`에서 읽고 쓸 타깃을 밝히고 `execute(context)`에서 그린다. 그래프가 그 밝힘으로 차례·임시 타깃·건너뛰기를 정한다.

- 자원: `builder.create({ label, format, size, samples })`(임시 타깃, 형식 `'canvas'`는 캔버스 색 형식, 크기는 `'canvas'`·`{ scale }`·`{ width, height }`), `builder.canvas`(이번 프레임 캔버스), `graph.importTexture(gpuTexture)`(그래프 밖에서 지키는 타깃: 그림자 지도 캐시, 되먹임).
- 차례: 한 자원을 쓰는 패스들은 더한 차례대로, 읽는 패스는 쓰는 패스 모두 뒤. 그래서 더한 순서와 의존이 달라도 된다. 고리와 쓰기 전 읽기는 예외. 지난 프레임 내용이 필요하면 타깃 둘을 들여와 번갈아 쓴다.
- 건너뛰기: 결과가 캔버스·들여온 타깃·부작용(`builder.sideEffect()`)에 닿지 않는 패스는 돌리지 않는다.
- 임시 타깃 풀: `(크기, 형식, 표본 수, 쓰임)`이 같으면 다시 빌린다. 마지막으로 쓴 패스 뒤 돌려줘 같은 프레임 뒤 패스도 다시 쓴다. 120프레임 쓰지 않으면 놓는다. 크기가 캔버스를 따르므로 창 크기 바꾸기도 여기서 끝난다.
- `ScenePass`: 그리기 목록 전체를 MSAA 4 색·`depth24plus` 깊이(임시 타깃)에 그려 `output`(기본 캔버스)으로 푼다. 후처리(단계 5)는 `output`을 임시 타깃으로 바꾸고 뒤에 패스를 잇는다.
- 메인 페이지가 쓰는 꼴(깊이만 그리는 그림자 지도와 그 캐시, 깊이 없는 화면 텍스처, MSAA 마스크, 후처리 체인)을 담도록 잡았다. 맞춰 보는 것은 단계 4~6이다.

## 기능

`RenderFeature { name, attach?(gpu), beforeScene?(frame), afterScene?(frame), detach?() }`. 콘텐츠가 `renderContext.enable(feature)`로 켜고(같은 이름이면 바꾼다), render 층이 프레임마다 메인 패스 앞·뒤에서 불러 패스를 더하게 한다. 받는 `FeatureFrame`은 gpu 창구·그래프·장면들·카메라·`FrameView`·메인 패스다. GPU 자원은 `attach`에서 만들고 `detach`에서 놓는다. 그림자·후처리 체인·렌더 모드·고르기가 단계 4~7에서 기능이 된다.

## 그리는 차례

`RenderContext.render(view)` → `SceneRenderer.render`:

1. 캔버스 크기 맞추기, 카메라(`Camera.setFromView`, 깊이 0~1 투영).
2. `prep` 구간: 프레임 uniform 쓰기 → 장면마다 `updateWorld`(바뀐 것만) → 보이는 노드 훑기(고르기, GPU 짝, 변형 고르기, `DrawItem`) → 객체 칸 올리기 → 정렬.
3. `scene` 구간: `GpuFrame` 하나 → 기능 `beforeScene` → `ScenePass` → 기능 `afterScene` → 그래프 돌리기 → 보내기.
4. 돌려주는 값: 그린 수·고른 수·파이프라인을 기다린 수·오류로 건너뛴 수 (`RenderStats`).

파이프라인은 변형 키(타입·변형·꼭짓점 흐름·상태·기본형)마다 한 번 맡긴다 (`PipelineCache.ready`). 준비되기 전 그리기는 건너뛰고(그 프레임은 배경색만), 컴파일 실패는 한 번 알리고 그 변형을 더 맡기지 않는다 (같은 오류로 프레임마다 다시 컴파일하지 않게). 구간 시간은 실행 틀이 넣은 `RenderTimer`(공용 프로파일러)로 잰다. render 층은 프로파일러를 가져오지 않는다.

실행 틀(`runtime/app.ts`): gpu 길이고 콘텐츠에 `render`가 있으면 이 창구로 그린다. 기다리는 파이프라인 없이 무언가 그린 첫 프레임을 GPU가 끝내면 LOAD 줄 `ready`, 그때까지가 `gpu:pipeline`이다. 오류(`onError`)는 실패 안내를 띄우고 고리를 멈춘다.

## 장치 손실

장치를 잃으면(드라이버 재시작, 탭이 오래 가려짐, GPU를 너무 오래 붙잡음) 실행 틀이 `GpuGraphics.recover()`를 부른다: 옛 장치를 놓고 같은 캔버스에 새 장치를 얻어 `RenderContext.attach(새 gpu)`. 장치 쪽(`SceneRenderer`: 버퍼·바인드 그룹·파이프라인·그래프 풀)만 새로 만들고, 기능은 `detach` → `attach`. 장면·재질 타입은 GPU 핸들이 없어 다음 프레임에 다시 올라간다 (파이프라인 몇 프레임 동안 배경색만). LOAD 정보 줄 `gpu`에 "장치를 다시 얻음 (n번째)"를 적고 프로파일러를 새 장치에 다시 붙인다.

- 60초 안에 세 번을 넘으면 그만두고 "그래픽 장치와 연결이 끊겼습니다" 안내를 띄운다 (새 장치를 얻지 못해도 같다).
- 직접 그리는 콘텐츠(`draw` + `graphics.gpu`)는 옛 장치를 붙잡고 있어 옮길 수 없어 안내만 띄운다.

## 함정·한계

- 클라우드(헤드리스)에서는 WGSL 컴파일과 실제 화면을 볼 수 없다. 단위 시험은 가짜 장치로 차례·올리기·키만 본다. 실제 화면은 배포 버전에서 `?engine=gpu`로 로컬에서 본다.
- 인스턴스 행렬의 법선은 고른 크기로 본다 (위 3×3을 그대로 곱하고 조각에서 정규화). 고르지 않은 크기 인스턴스는 단계 4에서 본다.
- 지오메트리 재질 칸(`groups`)은 아직 읽지 않는다: 메시 하나 = 재질 하나 (여러 재질은 콘텐츠 이식 때).
- 그림자·빛 묶음(`SceneLights`) 업로드·후처리·하늘 상자는 아직 없다 (단계 4·5). `setScreenPasses`는 빈 목록만 받는다.
- `prep` 구간을 디버그 패널에서 끄면 지난 그리기 목록을 그대로 그린다.
