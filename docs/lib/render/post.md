# render 층 후처리 (`lib/render/post/`)

<!-- 색인: render 층 후처리·실제 GPU 확인 | `lib/render/post/`, `ScreenPassChain`·`PostProgram`·`PostRunner`, `setScreenPasses`, Dawn `npm run test:gpu` -->

[render.md](../render.md)에서 나눈 문서. 화면 후처리 체인과 그 확인 도구. 모듈(블룸·SSAO 따위)의 식과 튜닝은 [screenPass.md](../screenPass.md) "gpu판", 포팅 단계는 [plans/webgpuPort.md](../../plans/webgpuPort.md) 단계 5.

- **기준:** main `5070a0b` + 단계 5 (2026-12-21)

## 후처리

순서·차례·내부 해상도·키우기 규칙(`passPlan.ts`, 옛 three 길 `NodeScreenPassChain`과 같다)을 렌더 그래프 위의 기능 하나(`ScreenPassChain`, 이름 `post`)로 돌린다. 콘텐츠는 `RenderContext.setScreenPasses([...])`로 모듈을 넘기고(실행 틀의 `graphics.setScreenPasses`도 같다), 내부 해상도는 `RenderContext.post.renderScale`이다.

```
prepare      켜진 모듈이 있으면 setSceneTarget: 메인 패스를 rgba16float(선형)에, 깊이를 읽는 모듈이 있으면 깊이를 남긴다
ScenePass    MSAA 4 → 풀어 'scene color'. 재질은 frame.outputLinear = 1이라 선형 값을 낸다
afterScene   깊이 풀기(멀티샘플 표본 0 → r32float 'post depth') → [입구 변환+밉맵] → 모듈 차례 → [키우기] → display → 캔버스
```

| 파일 | 하는 일 |
|---|---|
| `passPlan.ts` | 순서 규칙 `validatePassOrder`, 차례 `planChain`, 내부 해상도 `scaledSize`·`scaledStepCount` (옛 자리 `lib/shading/post/screenPass.ts`는 다시 내보내기) |
| `screenPass.ts` | `ScreenPass`(모듈)·`ScreenPassContext`(`gpu`·`graph`·`post`·`size`·`depth`·`camera`)·`ScreenPassIO`(`input`·`output` 그래프 자원) |
| `screenPassChain.ts` | `ScreenPassChain`: 기능. 사이 타깃은 그래프의 임시 타깃(`rgba16float`, 밉맵이 필요하면 `mips: 'full'`) |
| `postProgram.ts` | `PostProgram`: 셰이더 한 장 = WGSL 몸통 + uniform 스키마 + 텍스처 자리 + 굽는 값 |
| `postRunner.ts` | `PostRunner`: 셰이더를 그래프에 그린다 (파이프라인·uniform 버퍼·바인드 그룹, 장치마다 하나) |
| `builtins.ts` | 체인 부품: 옮기기·키우기·깊이 풀기·밉맵 한 단계, `generateMips` |

**셰이더 한 장 (`PostProgram`).** 몸통은 `@fragment fn fs(p: PostIn) -> @location(0) vec4f` 하나다. 머리가 붙이는 것:

- `params`(그룹 0 자리 0): 늘 `resolution`·`texel`(그리는 타깃 픽셀 크기와 역수)이 앞에 오고 스키마가 뒤에 온다.
- 샘플러 셋 `linearSampler`(쌍선형, 밉 사이도 섞음)·`nearestSampler`·`repeatSampler`(쌍선형 되풀이), 텍스처 자리마다 `<이름>Texture`.
- 좌표 도구: 왼쪽 아래 원점(옛 TSL판과 같은 말이라 식을 그대로 옮겼다). `postUv(p)`(vUv)·`postCoord(p)`(fragCoord)·`flipUv(uv)`. 읽기 함수 `<이름>At(uv)`·`<이름>AtLod(uv, lod)`·`<이름>Nearest(uv)`가 텍스처 좌표로 뒤집어 읽는다. 거르지 않는 자리(`unfilterable`, 깊이)는 `<이름>At(uv)`가 가장 가까운 텍셀을 `textureLoad`로 읽는다 (1/4 텍셀 밀기).
- `postOutput(c)`: 캔버스에 쓸 때만(`ENCODE_SRGB`) 선형을 sRGB로 바꾼다. 모듈은 마지막 줄을 이것으로 낸다.
- 굽는 값(`defines`, `const 이름 = 값;`): 표본·걸음 수처럼 반복 횟수. 정의에 기본을 모두 적고 그릴 때 바꾼다. 값마다 파이프라인이 다르다.
- `#import`는 렌더 창구의 조각 모음(`shaders`)이 펼친다. 후처리가 부르는 공용 조각은 프레임을 읽지 않는 것(`color`·`hash`·`noise`)뿐이다 (`toneMap`은 조각 `tone`).

**그리기 (`PostRunner.draw`).** `{ program, output, size, textures, values, defines, blend, outputMip }`. 텍스처 자리에는 그래프 자원, 그 자원의 밉 한 단계(`{ handle, mip }`), 모듈이 지키는 `GpuTexture`를 꽂는다.

- 파이프라인이 준비되기 전에는 타깃을 지우기만 하고 `pending`을 센다. render 층이 `RenderStats.pending`에 더해 LOAD 줄 `ready`가 후처리까지 기다린다. 돌려받는 `{ ran }`으로 모듈이 그린 프레임만 셀 수 있다 (HDR 카메라의 적응 값).
- uniform 버퍼는 셰이더마다 프레임 안 그리기 차례로 다시 쓰고, 바인드 그룹은 (버퍼·텍스처) 조합으로 캐시한다.
- 프레임 사이에 남아야 하는 것(적응 노출 1×1 두 장, 빗방울 노이즈)은 모듈이 `GpuOwned`로 장치마다 만들어 `importTexture`로 들여온다. 장치를 잃으면 다른 `GpuContext`가 와서 새로 만든다.

**렌더 그래프에 더한 것 (단계 5).** `createTexture(desc)`(패스 밖에서 이번 프레임 임시 타깃을 먼저 만든다, 처음 쓰는 패스가 밝힌다), `canvasTexture()`, `formatOf(handle)`, 임시 타깃의 `mips`, `PassContext.mipView(handle, mip)`. 차례 규칙에 하나를 더했다: 읽고 쓰는 패스(제자리에서 고치는 밉맵 만들기)는 저보다 먼저 더한 읽기 뒤에 돈다.

**메인 패스 출력 (`SceneTarget`).** 기능이 `prepare`에서 `setSceneTarget({ format, linear, size, keepDepth })`를 부르면 메인 패스가 캔버스 대신 그 타깃에 그린다. 프레임 uniform `outputLinear`가 1이 되어 재질 머리의 `outputFromLinear`(선형 계산 색)·`outputFromSrgb`(툰·외곽선의 sRGB 계산 색)가 선형 값을 낸다. 지우기 색도 선형으로 바꾼다. 색 형식은 파이프라인 변형 키에 든다. 반투명은 이때 선형으로 섞인다.

**모듈 쓰는 법.** 모듈은 [screenPass.md](../screenPass.md) "gpu판" (`lib/shading/post/gpu/`). 새 모듈은 `ScreenPass` 하나: `record(ctx, io)`에서 `ctx.post.draw`로 셰이더를 그린다. 여러 단 타깃은 `ctx.graph.createTexture`로 만든다 (풀이 다시 쓴다).

**확인 모드.** `?content=box-stack&post=check`: 둘레 빛 가림 → 블룸 → 필름 룩 (모듈 코드는 이 모드에서만 받는다).

## 확인

클라우드에는 브라우저 GPU가 없어, Dawn의 Node 바인딩(npm `webgpu`)과 소프트웨어 Vulkan(Mesa lavapipe)으로 실제 WebGPU를 돌린다 (`tools/gpu/headless.ts`). 단계 8e 전까지는 three 길 `WebGPURenderer`(`headlessThree`)도 같은 Dawn 위에서 돌려 견줬다.

```
npm install --no-save webgpu                  # 저장소 의존성에 넣지 않는다
sudo apt-get install mesa-vulkan-drivers      # 리눅스, GPU가 없을 때
npm run test:gpu                              # tools/gpu/*.gpucheck.ts. 준비가 없으면 건너뛴다
GPU_DUMP=/tmp/post npm run test:gpu           # 조립한 후처리 WGSL을 폴더에 적는다 (naga 같은 다른 검사기로)
```

| 시험 | 보는 것 |
|---|---|
| `post.gpucheck.ts` | 모듈마다 같은 입력(HDR 그림·깊이)을 그려 캔버스 픽셀을 기록값(`post.reference.json`, three 길을 지우기 전에 TSL판으로 적었다)과 견준다 (결정 N8). 기준: 평균 차이 1/255 아래, 8/255를 넘는 픽셀 1% 아래 |
| `depthOfFieldSoft.gpucheck.ts` | 피사계 심도의 부드러운 길을 앞뒤 두 판에 그려 번짐·경계·가장자리 흐림을 본다 ([screenPass.md](../screenPass.md)) |
| `chain.gpucheck.ts` | 렌더 창구 전체(장면·그림자 → 체인 → 캔버스): 하는 일 없는 모듈을 거친 그림이 체인 없이 그린 것과 같다, 긴 체인·내부 해상도에서 오류가 없다 |
| `materials.gpucheck.ts` | 공용 재질과 옮긴 콘텐츠 재질 172벌을 실제 컴파일러(Tint)로 (형 검사·uniformity까지) |
| `environment.gpucheck.ts` | 방 환경 큐브 맵 `enableRoomEnvironment`을 면·밉마다 기록값(`environment.reference.json`, 옛 three 길 `createNodeRoomEnvironment`이 낸 값)과 견준다 (평균 상대 차이 0.005 아래) |
| `batch.gpucheck.ts` | 정적 묶음 끈 채·켠 채 무늬 PBR 소품을 그려 픽셀을 견준다 ([render/batching.md](../render/batching.md) "확인") |
| `homeBatchCount.gpucheck.ts` | 메인 방 정적 묶음 후보 세기 (가짜 GPU, 모델 없이): 움직이는 메시를 가려내고 묶음 열쇠별 묶음 수·줄어들 그리기 수를 적는다 ([plans/staticBatch.md](../../plans/staticBatch.md)) |
| `content.gpucheck.ts` | 콘텐츠마다 `RenderContext` + 콘텐츠 scene 데이터를 정한 카메라·빛, MSAA 4로 그려 기록값(`content.reference.json`, 8 × 8 칸 평균, 단계 8b부터)과 견준다 (`contentCompare.ts`). 단계 6에서는 three 길과 견줬다. 새 콘텐츠는 한 줄을 더한다 |
| `shot.gpucheck.ts` | 사진 도구(`npm run shot`)가 상자 쌓기 한 장을 오류 없이 찍는다 ([../../dev/shot.md](../../dev/shot.md)) |

`npm test`에는 들지 않는다 (CI에는 Dawn을 깔지 않는다). 셰이더나 체인을 바꾸면 이것을 돌리고 결과를 PR에 적는다. 2026-12-21 결과는 [plans/webgpuPort/results.md](../../plans/webgpuPort/results.md) 단계 5.

## 함정·한계

- 콘텐츠 화면 한 장은 사진 도구 `npm run shot`으로 본다 ([../../dev/shot.md](../../dev/shot.md)). 움직임·성능은 로컬 브라우저에서 본다 (lavapipe는 소프트웨어라 시간이 뜻이 없다).
- 이 시험들에서는 제목 카드의 셰이더만 그려 본다 (Node에 캔버스가 없다. 캔버스까지 그리는 것은 사진 도구다).
- 렌즈 플레어는 밉맵을 GPU에서 쌍선형으로 줄여, 옮길 때 three 길(렌더러의 밉맵)과 조금 달랐다 (평균 0.15/255, 최대 6/255).
