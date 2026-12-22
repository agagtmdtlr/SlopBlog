# render 층 (`lib/render/`)

<!-- 색인: render 층 | `lib/render/`, `RenderContext`·`MaterialType`·`#import` 조립·`RenderGraph`·`RenderFeature`·`ShadowFeature`, 장치 손실 -->

scene 데이터([scene.md](scene.md))를 gpu 층([gpu.md](gpu.md))으로 그리는 층과, 콘텐츠에 여는 창구 `RenderContext`. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md) 단계 3~6의 판이다. 나눈 문서: 후처리 [render/post.md](render/post.md), 그리는 순서·뒷배경·환경 [render/sceneReads.md](render/sceneReads.md), 정적 묶음 [render/batching.md](render/batching.md). 공용 WGSL 조각과 재질 타입은 [shading/wgsl.md](shading/wgsl.md).

- **기준:** main `5070a0b` + 단계 5 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "WebGPU"

## 한눈에

- 콘텐츠는 GPU를 만지지 않는다. 공용 조각·재질 타입을 넣고(`installShading(renderContext)`, 자기 것은 `shaders.register`·`materials.register`), scene 데이터(`Scene`·`Mesh`·`InstanceSet`·`Material`)를 만들어 `addScene`으로 더한 뒤, `render(alpha)`에서 값을 쓰고 카메라·빛(`FrameView`)을 돌려준다. 실행 틀이 `renderContext.render(view)`로 그린다 (옛 three 길의 `addLayer` + `render` 자리, 단계 8e에 지웠다).
- 확장은 등록으로 한다: 새 재질 = `MaterialType` 하나, 새 패스 = `RenderPass` 하나, 여러 콘텐츠가 켜는 기능 = `RenderFeature` 하나. 코어(`SceneRenderer`)는 고치지 않는다.
- 데이터와 GPU 자원이 나뉘어 있다: scene 객체는 `version`만 올리고, render 층이 그 수를 보고 GPU 짝을 만들거나 다시 올린다. 그래서 장치를 잃었다 다시 얻어도 장면은 그대로 이어 그린다 ("장치 손실").
- 빛은 프레임 묶음 하나(`frame`)로 모든 재질이 같이 읽는다: 해·하늘·땅·판 광원·톤 매핑 ("빛 묶음"). 해 그림자는 기능 하나(`ShadowFeature`)가 깊이 그림을 그려 패스 묶음(그룹 1)으로 넘긴다 ("그림자").
- 후처리는 기능 하나(`ScreenPassChain`, `setScreenPasses`로 켠다)가 메인 패스를 선형 Half-float 타깃에 그리게 하고 모듈을 그래프에 잇는다 ([render/post.md](render/post.md) "후처리").
- 모든 콘텐츠가 이 층으로 그린다 (단계 6에 옮기고 단계 8에 three 길을 지웠다). 가장 작은 본보기는 box-stack (`?content=box-stack`, 공용 툰. `&shading=pbr`이면 공용 PBR과 그림자).

## 층과 객체

```
RenderContext ─ 창구 (장치가 바뀌어도 남는다): materials(MaterialRegistry) · shaders(ShaderLibrary) · lights · tone · scenes · features · post · setScreenPasses · render(view) · attach(gpu) · reset()
  └ SceneRenderer ─ 장치 하나에 묶인 쪽 (장치를 잃으면 통째로 새로 만든다)
      ├ GeometryBuffers   Geometry·InstanceSet → 꼭짓점·색인·인스턴스 버퍼
      ├ MaterialBindings  Material → uniform·텍스처·바인드 그룹·작은 번호
      ├ 변형 표           (타입·변형·꼭짓점 흐름·상태) → PipelineDesc → GpuPipeline
      ├ RenderQueue       DrawItem 평평한 목록 + 정렬 키 (메인 카메라 하나, 기능이 부탁한 보기마다 하나)
      ├ DrawView          보기 하나 (깊이만 그리는 그림자 지도): 제 프레임 묶음·절두체·그리기 목록
      └ RenderGraph       RenderPass들 (ScenePass + 기능이 더한 패스), 임시 타깃 풀
```

| 파일 | 하는 일 |
|---|---|
| `renderContext.ts` | `RenderContext`: 창구. 장면·기능·재질 타입을 지키고, 장치 쪽(`SceneRenderer`)을 만들고 바꾼다 |
| `sceneRenderer.ts` | `SceneRenderer`: 한 프레임의 차례 (아래 "그리는 차례"), 객체 칸, 화면 밖 고르기, 오류 알리기 |
| `materialType.ts` | `MaterialType`·`MaterialRegistry`·`MaterialState` (아래 "재질 타입") |
| `shaderAssembly.ts` | `assembleShader`: 템플릿 앞에 머리를 붙이고 `#import`를 펼친다 (아래 "셰이더 조립") |
| `shaderLibrary.ts` | `ShaderLibrary`: 셰이더 조각 등록과 `#import` 펼치기 |
| `frameUniforms.ts` | 바인드 그룹 0(`FRAME_LAYOUT`, 빛 묶음), 1(`PASS_LAYOUT`·`PASS_GROUP`, 해 그림자), 3(`OBJECT_LAYOUT`, 칸 256바이트) |
| `drawView.ts` | `DrawView`·`DrawViewDesc`: 메인 카메라 말고 따로 그리는 보기 (아래 "보기") |
| `features/shadowFeature.ts` | `ShadowFeature`·`DepthViewPass`: 해 그림자 (아래 "그림자") |
| `geometryBuffers.ts`·`materialBindings.ts` | GPU 짝 (아래 "GPU 짝") |
| `renderQueue.ts` | `RenderQueue`·`DrawItem` (아래 "그리기 목록") |
| `renderGraph.ts`·`scenePass.ts` | `RenderGraph`·`RenderPass`·`ScenePass` (아래 "렌더 그래프") |
| `renderFeature.ts` | `RenderFeature` (아래 "기능") |
| `unlitMaterial.ts` | 기본 재질 타입 `unlit` (색 하나, 빛 없음, `opacity` < 1이면 반투명 통) |
| `testing/fakeGpu.ts` | GPU 없이 시험하는 가짜 장치 (`render.test.ts`). 이름 붙은 버퍼의 내용을 따라 적어 uniform 값을 읽는다 |
| `testing/wgslLint.ts` | 조립한 WGSL을 GPU 없이 훑는 검사 (아래 "함정·한계") |
| `post/` | 후처리 체인·셰이더 한 장·그리기 ([render/post.md](render/post.md)) |

## 재질 타입

`MaterialType`은 WGSL 템플릿 + 값 스키마 + 텍스처 자리 + 파이프라인 상태 + 변형 이름이다. 재질 인스턴스(scene `Material`)는 타입 이름과 값만 갖는다.

| 칸 | 뜻 |
|---|---|
| `name` | 등록 이름. 콘텐츠만의 타입은 `<콘텐츠>.<이름>` (`box-stack.toon`). render 층 기본 타입은 점이 없다 (`unlit`) |
| `params` | uniform 스키마 `{ name, type, default }` → 셰이더 `material.<이름>`. gpu 층 `UniformLayout`이 struct 글과 바이트 자리를 만든다 |
| `textures` | 자리 `{ name, sampler? }` → 셰이더 `<이름>Texture`·`<이름>Sampler` (비면 흰 1×1) |
| `buffers` | 저장 버퍼 자리의 이름 → 셰이더 `<이름>Buffer` (`array<vec4f>`, 읽기 전용). 꽂는 것은 `BufferRef` ([scene.md](scene.md) "버퍼 이름표") |
| `vertex`·`optionalVertex` | 늘 읽는 지오메트리 속성과, 있으면 읽는 속성. 이것만 끼운 흐름 하나로 올린다 |
| `defines` | 쓸 수 있는 변형 이름(대문자). 재질이 `define`으로 켠 값이 `const`가 된다 (끈 것은 `false`) |
| `state` | `bucket`(opaque·cutout·transparent·overlay)·`blend`·`depthWrite`·`depthCompare`·`cull`·`castShadow`(주지 않으면 불투명·잘라내기 통만 참). 값에 따라 바뀌면 함수로 (`unlit`의 반투명) |

- 등록부: 같은 객체를 다시 등록하면 그대로, 같은 이름의 다른 정의는 예외. 콘텐츠를 바꾸면 기본 타입만 남긴다 (`resetContent`). 없는 타입은 등록된 이름을 적어 알린다.
- 튜닝·편집기는 스키마 이름으로 `material.set(이름, 값)`한다. 같은 값이면 `version`이 오르지 않아 다시 올리지 않는다.

## 셰이더 조립

`assembleShader`가 템플릿 앞에 붙이는 것 (결정 N3: 조립된 글이 그대로 셰이더·파이프라인 캐시 키다):

- `frame`(그룹 0: 투영·뷰, 카메라 자리, 시간, 빛 묶음, 배경 색, 안개, 해상도, 톤 매핑), `passData`·`shadowMap`·`shadowSampler`(그룹 1), `object`(그룹 3: `world`·`normalMatrix`·`flags`), `material`(그룹 2 자리 0)과 텍스처 자리.
- 변형 `const` (타입의 `defines` 모두, 그리고 `INSTANCED`·`INSTANCE_COLOR`(인스턴스 색이 있다)·`DEPTH_PASS`(깊이만 그리는 보기)).
- 해 그림자 읽기 `sunShadow(world, normal)`·`receivedShadow(world, normal)` (노드의 `receiveShadow`가 거짓이면 1), 하늘 가림 `skyVisibility(world, normal)`.
- 꼭짓점에 `skinIndex`·`skinWeight`가 있으면(뼈로 움직이는 메시) 그룹 3 자리 1의 뼈 행렬과 `skinMatrix(v)`를 넣고 `modelMatrix(v)`가 스킨 행렬, `normalMatrix(v)`가 스킨 법선 행렬(three.js와 같은 식)이 된다 ([scene.md](scene.md) "뼈와 셰이프 키").
- 꼭짓점 레이아웃에서 만든 `struct VertexIn` (자리는 gpu 층 의미 표, 인스턴스 행렬은 `instanceMatrix0`~`3`, `instanceIndex`).
- 읽기 함수: `modelMatrix(v)`(객체 × 인스턴스 행렬), `instanceTransform(v)`(인스턴스 행렬만, 아니면 단위), `normalMatrix(v)`, `instanceColor(v)`(없으면 1), `instanceData(v)`·`instanceData1(v)`(vec4)·`instanceTag(v)`(vec2, 없으면 0), `vertexNormal`·`vertexUv`·`vertexUv1`·`vertexTangent`·`vertexColor` (없으면 기본값). 그래서 템플릿 하나가 인스턴싱 여부와 지오메트리 속성에 상관없이 컴파일된다.

템플릿은 `@vertex fn vs(v: VertexIn)`와 `@fragment fn fs(…)`만 두면 된다 (예: `lib/shading/wgsl/toonMaterial.wgsl`).

**조각 (`#import`).** 템플릿과 조각의 `#import 이름, 이름` 줄은 `RenderContext.shaders`(`ShaderLibrary`)가 그 조각 글로 바꾼다. 조각은 한 셰이더에 한 번만, 부르는 조각이 먼저 들어간다. 없는 조각은 등록된 이름을, 서로 부르는 고리는 그 길(`a → b → a`)을 적어 그 그리기를 건너뛰고 한 번 알린다. 같은 이름에 다른 글을 다시 등록하면 예외. 공용 조각은 콘텐츠를 바꿔도 남고(`register(chunk, true)`), 콘텐츠 조각(`<콘텐츠>.<이름>`)은 `reset`이 지운다.

## GPU 짝

- `GeometryBuffers.geometry(geometry, 속성들)`: 지오메트리 하나와 속성 고르기 하나마다 꼭짓점·색인 버퍼. `geometry.version`이 바뀌면 다시 올린다. 지오메트리에 없는 속성을 타입이 늘 읽으면 예외 (그 그리기를 건너뛰고 한 번 알린다).
- `GeometryBuffers.instanceSet(set)`: 인스턴스 버퍼 하나. `version`·`count`가 바뀌면 앞 `count`칸만 올린다.
- `MaterialBindings.get(material, 타입)`: uniform 한 벌·버퍼·바인드 그룹·정렬용 번호(12비트, 놓은 번호는 다시 쓴다). 값이 바뀌면 바뀐 바이트만, 텍스처·변형·버퍼가 바뀌면 바인드 그룹을 다시 만든다. 스키마에 없는 값 이름은 오타로 보고 알린다. 그림은 `ImageTexture`마다 `GpuImageTexture` 하나 ([texture.md](texture.md)).
- 몇 프레임(300) 쓰지 않은 짝은 60프레임마다 치운다. 콘텐츠를 바꾸면 모두 놓는다.

## 그리기 목록

결정 N4의 평평한 목록. 장면 트리를 훑어 그리는 노드(`instanceCount` > 0인 `Mesh`, `count` > 0인 `InstanceSet`)마다 `DrawItem` 하나(파이프라인·지오메트리·재질 짝·인스턴스·객체 칸 오프셋·통·거리)를 넣고, gpu 층 정렬 키로 차례를 정한다: 통 → 패스 → 불투명은 파이프라인 → 재질 → 앞→뒤, 반투명은 뒤→앞. 항목 객체와 키 배열은 프레임 사이에 다시 쓴다.

- 객체 칸: 그리기마다 월드·법선 행렬을 버퍼 하나의 256바이트 칸에 쓰고(한 번에 올린다), 그리기마다 동적 오프셋으로 고른다. 객체마다 바인드 그룹을 만들지 않는다. 법선 행렬(역전치)은 월드가 바뀐 노드만 다시 계산한다.
- 화면 밖 고르기: `Mesh`는 지오메트리 경계 구 × 월드(가장 큰 축 크기), `InstanceSet`은 `bounds`가 있을 때만 (없으면 늘 그린다).

## 렌더 그래프

`RenderPass`는 `setup(builder)`에서 읽고 쓸 타깃을 밝히고 `execute(context)`에서 그린다. 그래프가 그 밝힘으로 차례·임시 타깃·건너뛰기를 정한다.

- 자원: `builder.create({ label, format, size, samples })`(임시 타깃, 형식 `'canvas'`는 캔버스 색 형식, 크기는 `'canvas'`·`{ scale }`·`{ width, height }`), `builder.canvas`(이번 프레임 캔버스), `graph.importTexture(gpuTexture)`(그래프 밖에서 지키는 타깃: 그림자 지도 캐시, 되먹임).
- 차례: 한 자원을 쓰는 패스들은 더한 차례대로, 읽는 패스는 쓰는 패스 모두 뒤. 그래서 더한 순서와 의존이 달라도 된다. 고리와 쓰기 전 읽기는 예외. 지난 프레임 내용이 필요하면 타깃 둘을 들여와 번갈아 쓴다.
- 건너뛰기: 결과가 캔버스·들여온 타깃·부작용(`builder.sideEffect()`)에 닿지 않는 패스는 돌리지 않는다.
- 임시 타깃 풀: `(크기, 형식, 표본 수, 쓰임)`이 같으면 다시 빌린다. 마지막으로 쓴 패스 뒤 돌려줘 같은 프레임 뒤 패스도 다시 쓴다. 120프레임 쓰지 않으면 놓는다. 크기가 캔버스를 따르므로 창 크기 바꾸기도 여기서 끝난다.
- `ScenePass`: 그리기 목록 전체를 MSAA 4 색·`depth24plus` 깊이(임시 타깃)에 그려 `output`(기본 캔버스)으로 푼다. 기능이 `prepare`에서 `setSceneTarget`을 부르면 그 형식·크기의 임시 타깃(`colorHandle`)에 풀고 깊이를 남긴다(`depthHandle`, 후처리).
- 메인 페이지가 쓰는 꼴(깊이만 그리는 그림자 지도와 그 캐시, 깊이 없는 화면 텍스처, MSAA 마스크, 후처리 체인)을 담도록 잡았다. 맞춰 보는 것은 단계 4~6이다.

## 기능

`RenderFeature { name, attach?(gpu), prepare?(frame), beforeScene?(frame), afterScene?(frame), detach?() }`. 콘텐츠가 `renderContext.enable(feature)`로 켜고(같은 이름이면 바꾼다), render 층이 프레임마다 부른다.

- `prepare`: 그리기 목록을 모으기 전. `FeaturePrepare.addView`로 보기를 부탁한다 (아래 "보기").
- `beforeScene`·`afterScene`: 메인 패스 앞·뒤. 받는 `FeatureFrame`은 gpu 창구·그래프·장면들·카메라·`FrameView`·빛 묶음·메인 패스·`drawer`(보기 그리기)·`passInputs`(메인 패스 묶음에 넘길 것)다. 앞 패스의 결과를 메인 패스가 읽게 하려면 `scenePass.read(handle)` (그래프가 차례를 맞춘다).
- GPU 자원은 `attach`에서 만들고 `detach`에서 놓는다. `pending()`이 있으면 그래프를 돌린 뒤 기다린 파이프라인 수를 `RenderStats.pending`에 더한다. 그림자(단계 4)·후처리 체인(단계 5)에 이어 렌더 모드·고르기가 단계 7에서 기능이 된다.
- 바꿔 그리기 (`RenderContext.override`, `DrawOverride`, 단계 7): 메인 패스의 그리기마다 `material(node, material, state)`가 대신 그릴 재질을 고르고(`null`이면 숨김), `lines`면 바꾼 그리기를 삼각형의 변(`line-list`, `GeometryBuffers.geometry(…, lines)`)으로, `clay`면 프레임 uniform `clay`로 공용 PBR이 회색 흙이 된다. 깊이 보기는 원래대로다. 편집기 렌더 모드가 쓴다 ([../tools/editor/renderModes.md](../tools/editor/renderModes.md) "gpu 길").
- `FeaturePrepare.setSceneTarget(target)`: 메인 패스를 캔버스 대신 그릴 타깃 (후처리). 색 형식이 파이프라인 변형을 가르므로 그리기 목록을 모으기 전에 정한다.

## 보기

메인 카메라 말고 따로 그리는 보기 (`DrawView`). 기능이 `prepare`에서 `addView({ name, flavor: 'depth', view, projection, position, near, far, depthFormat, depthBias?, slopeBias?, cull?, only? })`로 부탁하면, render 층이 메인 그리기 목록과 같은 훑기에서 그 보기의 절두체로 고르고 제 그리기 목록에 넣는다. 보기마다 제 프레임 묶음(투영·뷰·자리만 다르다)을 갖고, 객체 칸은 메인과 나눠 쓴다 (한 노드는 한 프레임에 칸 하나). 한 프레임 부탁하지 않은 보기는 놓는다.

- 깊이 보기(`flavor: 'depth'`)는 그림자를 드리우는 노드(`castShadow`)와 재질(`MaterialState.castShadow`)만 넣는다. `only`(노드 모음)를 주면 그 노드만 넣는다 (그림자를 드리우지 않아도. 메인 페이지 제목 가림처럼 고른 메시의 깊이). 파이프라인은 같은 템플릿을 `DEPTH_PASS = true`로 조립해 조각 단계 없이(`fragmentEntry: null`) 그 보기의 깊이 형식·치우침으로 따로 만든다 (변형 키에 맛과 깊이 형식이 든다). 재질 타입의 `depthFragment: { entry, when }`이 있으면 변형 `when`을 켠 재질만 그 조각 함수(`discard`만 한다)를 단다 (공용 PBR의 `fsDepth`: 알파로 자르는 잎·천이 깊이에도 구멍을 낸다). 보기의 `cull`을 주면 재질의 면 고르기 대신 쓴다 (`none`: 한쪽 면 벽도 깊이에는 양면으로, Sponza).
- 패스는 `frame.drawer.drawView(pass, view)`로 그린다: 보기의 프레임 묶음과 그림자 없는 패스 묶음을 꽂는다.
- 새 종류(반사 카메라, 고르기 번호 그림)는 맛을 더해 같은 길로 그린다.

## 빛 묶음

모든 재질이 같은 프레임 묶음(`frame`)으로 빛을 읽는다. 재질마다 빛을 넣지 않는다.

- `RenderContext.lights`(scene 층 `SceneLights`, [scene.md](scene.md) "빛 묶음")가 있으면 그 해·하늘·땅·위쪽·판 광원(최대 3)·방 빛 세기를, 없으면 `FrameView.environment`의 해·하늘·땅을 쓴다.
- `RenderContext.tone`: 톤 매핑 `{ kind: 0 ACES | 1 AgX | 2 없음, exposure, saturation, contrast }` (옛 three 길 `PBR_TONE`·`PBR_TONE_CONTRAST`). 공용 PBR의 `toneMap`이 읽는다.
- 판 광원은 uniform 배열(`array<vec4f, 3>`, gpu 층 `UniformField.count`)이다.

## 그림자

`ShadowFeature`(`features/shadowFeature.ts`, 계획 W4 "직접 깊이"): 해 그림자 둘레(`SceneLights.setShadow({ center, radius })`, 없으면 기능의 `area`)를 덮는 정사영으로 깊이 그림(`depth32float`, 기본 2048)을 그린다.

1. `prepare`: 해 쪽으로 지름만큼 물러난 자리에서 둘레를 보는 뷰·정사영, 빛 행렬과 `shadowParams`(켬, 깊이 치우침, 법선 치우침, 칸 크기)를 기능의 uniform 버퍼에 쓰고 깊이 보기를 부탁한다.
2. `beforeScene`: 깊이 그림을 그래프에 들여와(`importTexture`) `DepthViewPass`로 그리고, 메인 패스가 읽는다고 밝혀(`scenePass.read`) 차례를 맞추고, 패스 묶음에 넘긴다 (`passInputs.useShadow`).
3. 메인 패스: 그룹 1에 그 버퍼·그림·비교 샘플러를 꽂는다. 기능이 없거나 둘레가 없으면 render 층의 그림자 없는 묶음(켬 0, 1×1 깊이)을 꽂는다. 재질은 `receivedShadow(world, normal)`로 3×3 비교 샘플을 읽는다.

- 노드 표시: `Mesh`·`InstanceSet`의 `castShadow`(깊이 그림에 그린다)·`receiveShadow`(객체 칸 `flags.x`). 둘 다 기본 거짓이다.
- 깊이 그림은 기능이 지키는 텍스처라 장치를 잃으면 `detach` → `attach`로 새로 만든다.
- 둘레 값: `distance`를 주면 그 거리에 카메라를 두고 앞뒤를 둘레 반지름만큼 자른다 (작은 행성). `softness`는 3×3 비교 간격(칸 수)이다. `range: [near, far]`는 앞뒤 자르는 거리를, `fromOrigin`은 원점에서 해 쪽으로 물러난 카메라 자리를 따로 준다 (이끼 낀 게임기). `direction`은 그림자만 쓰는 해 방향이다 (작은 행성의 도는 해).
- 그림자 캐시 (`redraw: 'changed'`, 단계 6 작은 행성): 빛 행렬이 그대로이고 `invalidate()`가 없으면 깊이 그림을 다시 그리지 않고 지난 그림을 읽는다. 드리우는 것이 움직이거나 바뀌면 쓰는 곳이 `invalidate()`를 부른다. 파이프라인이 덜 준비돼 빠진 그리기가 있으면(`DrawView.pending`) 다음 프레임에 다시 그리고, 그 수를 `pending()`으로 `RenderStats.pending`에 더한다 (첫 프레임 판정·확인 도구가 다 그린 그림을 기다린다).
- 기능의 `cull` 옵션은 깊이 보기의 면 고르기다 (Sponza는 `none`).
- 하늘 가림(방향 여럿의 깊이 그림으로 둘레 빛 줄이기)은 [render/sceneReads.md](render/sceneReads.md) "하늘 가림", 판 광원 그림자(판마다 원근 깊이 그림)는 같은 문서 "판 광원 그림자".
- 아직 없는 것: 화면 빛(판 광원) 그림자, 그림자 둘레를 칸에 맞춰 떨림 줄이기. 메인 페이지를 옮길 때(단계 6) 더한다.

## 그리는 차례

`RenderContext.render(view)` → `SceneRenderer.render`:

1. 캔버스 크기 맞추기, 카메라(`Camera.setFromView`, 깊이 0~1 투영).
2. `prep` 구간: 프레임 uniform 쓰기(빛 묶음·톤 매핑) → 기능 `prepare`(보기 부탁) → 장면마다 `updateWorld`(바뀐 것만) → 보이는 노드 훑기(메인과 보기마다 고르기, GPU 짝, 변형 고르기, `DrawItem`) → 객체 칸 올리기 → 정렬.
3. `scene` 구간: `GpuFrame` 하나 → 기능 `beforeScene` → `ScenePass` → 기능 `afterScene` → 그래프 돌리기 → 보내기.
4. 돌려주는 값: 그린 수·고른 수·파이프라인을 기다린 수·오류로 건너뛴 수 (`RenderStats`).

파이프라인은 변형 키(타입·변형·꼭짓점 흐름·상태·기본형)마다 한 번 맡긴다 (`PipelineCache.ready`). 준비되기 전 그리기는 건너뛰고(그 프레임은 배경색만), 컴파일 실패는 한 번 알리고 그 변형을 더 맡기지 않는다 (같은 오류로 프레임마다 다시 컴파일하지 않게). 구간 시간은 실행 틀이 넣은 `RenderTimer`(공용 프로파일러)로 잰다. render 층은 프로파일러를 가져오지 않는다.

실행 틀(`runtime/app.ts`): 프레임마다 콘텐츠의 `render`가 돌려준 값으로 이 창구에 그린다 (그래픽 없이 연 콘텐츠는 그리지 않는다). 기다리는 파이프라인 없이 무언가 그린 첫 프레임을 GPU가 끝내면 LOAD 줄 `ready`, 그때까지가 `gpu:pipeline`이다. 오류(`onError`)는 실패 안내를 띄우고 고리를 멈춘다.

## 장치 손실

장치를 잃으면(드라이버 재시작, 탭이 오래 가려짐, GPU를 너무 오래 붙잡음) 실행 틀이 `GpuGraphics.recover()`를 부른다: 옛 장치를 놓고 같은 캔버스에 새 장치를 얻어 `RenderContext.attach(새 gpu)`. 장치 쪽(`SceneRenderer`: 버퍼·바인드 그룹·파이프라인·그래프 풀)만 새로 만들고, 기능은 `detach` → `attach`. 장면·재질 타입은 GPU 핸들이 없어 다음 프레임에 다시 올라간다 (파이프라인 몇 프레임 동안 배경색만). LOAD 정보 줄 `gpu`에 "장치를 다시 얻음 (n번째)"를 적고 프로파일러를 새 장치에 다시 붙인다.

- 60초 안에 세 번을 넘으면 그만두고 "그래픽 장치와 연결이 끊겼습니다" 안내를 띄운다 (새 장치를 얻지 못해도 같다).

## 함정·한계

- 단위 시험은 가짜 장치로 차례·올리기·키만 본다. 실제 컴파일과 그리기는 Dawn으로 Node에서 돌리는 `npm run test:gpu`가 본다 ([render/post.md](render/post.md) "확인", 단계 5부터). 실화면·성능은 배포 버전을 로컬에서 본다.
- 조립한 WGSL은 `testing/wgslLint.ts`가 GPU 없이도 훑는다 (`npm test`): 괄호 짝, 펼치지 않은 `#import`, 겹친 이름, 예약어(`pass`·`filter`·`target`·`set` 따위)를 이름으로 씀, 모르는 함수·이름, 선언한 함수의 인자 수, `let`에 다시 넣기. 형 검사와 uniformity(미분·`textureSample`은 고른 흐름에서)는 보지 않아 `npm run test:gpu`(실제 Tint 컴파일)가 본다. 공용 재질은 변형·흐름·맛 조합마다 이 검사를 돈다 (`lib/shading/wgsl/wgsl.test.ts`).
- 인스턴스 행렬의 법선은 고른 크기로 본다 (위 3×3을 그대로 곱하고 조각에서 정규화). 고르지 않은 크기 인스턴스는 단계 4에서 본다.
- 지오메트리 재질 칸(`groups`)은 아직 읽지 않는다: 메시 하나 = 재질 하나 (여러 재질은 콘텐츠 이식 때).
- 하늘 상자(옛 `setSkybox`)는 render 층에 없다. 환경 큐브 맵은 [render/sceneReads.md](render/sceneReads.md) "환경 큐브 맵".
- 깊이 보기는 재질의 알파 자르기를 모른다 (잘라내기 통도 꽉 찬 모양으로 그림자를 드리운다). 잎처럼 구멍 난 그림자가 필요한 콘텐츠를 옮길 때 깊이 맛에 조각 단계를 더한다.
- `prep` 구간을 디버그 패널에서 끄면 지난 그리기 목록을 그대로 그린다.
