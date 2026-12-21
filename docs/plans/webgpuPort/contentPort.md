# WebGPU 포팅 단계 6: 콘텐츠 이식 결과

[../webgpuPort.md](../webgpuPort.md) 단계 6의 콘텐츠마다 무엇을 옮겼고 무엇을 쟀는지 적는다. 단계 0~5는 [results.md](results.md).

계획의 차례대로 콘텐츠를 하나씩 gpu 길로 옮긴다 (콘텐츠당 PR 하나). 옮긴 콘텐츠도 기본은 three 길이고 `?engine=gpu`로 새 길을 연다 (단계 8 전까지 두 길을 같은 배포 버전에서 견준다). 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다: 실행 틀의 three `Renderer`와 콘텐츠 층, `RenderContext`와 콘텐츠 scene 데이터를 같은 카메라·빛, MSAA 4로 그려 캔버스 픽셀을 비교한다 (192 × 128, Dawn + lavapipe).

| 차례 | 콘텐츠 | 픽셀 평균 차이 (/255) | 최대 | 8 넘는 픽셀 | 번들 gzip three → gpu | 콘텐츠 그리기 코드 three / gpu |
|---|---|---|---|---|---|---|
| 2 | train | 0.006 | 1 | 0% | 367.4KB → 102.7KB | 65줄 / 63줄 (+ 두 길 공용 11줄) |
| 3 | giant-hand | 0.082 | 64 | 0.21% | 371.5KB → 106.6KB | 96줄 / 64줄 (+ 두 길 공용 75줄) |

**train.** 지형 메시와 상자 칸 둘을 공용 툰(`toon`)으로 그린다. 툰 값·지형 판 크기는 두 길이 함께 읽는 `graphics/shape.ts`로 뺐다. 콘텐츠가 그림 코드를 `preload`로 받게 해 gpu 길은 three.js를 받지 않는다 (three 길은 366.3KB → 367.4KB gzip, 그림 코드가 따로 갈렸다). 처음 잰 값(PR #254, 2026.12.21-34)은 평균 0.065·8 넘는 픽셀 0.53%였고 넘는 곳은 MSAA 가장자리였다. giant-hand에서 원인을 찾아 고친 뒤 표의 값이다 (아래). 기차 그림 코드에 TSL이 따로 없어(공용 툰 TSL판만 쓴다) 지울 TSL이 없다. 공용 TSL과 three 층은 단계 8에서 지운다.

**giant-hand.** 큐브마다 툰 면과 모서리 선, 풀밭·바위·연못 메시. 새로 필요했던 것: 공용 툰의 `DOUBLE_SIDED` 변형(컬링만 끈다, TSL판 `side: DoubleSide`와 같다), `lib/geometry`의 `edgesGeometry`(three `EdgesGeometry`와 같은 식, 시험으로 견줌), 선은 render 층 기본 `unlit` 재질에 `line-list` 모양으로 그린다. 지형·연못 삼각형과 큐브 자세 계산은 두 길이 함께 쓰는 `graphics/shape.ts`로 뺐다 (three 없음).

처음 비교는 평균 1.88/255, 8 넘는 픽셀 12%였다. 모서리 선을 빼도 3.7%여서 가장자리를 보니 MSAA를 푸는 공간이 달랐다: three 길은 선형 버퍼에서 풀고 sRGB로 내보내는데, gpu 길은 sRGB 값을 캔버스에서 바로 풀었다. 그래서 render 층 메인 패스가 캔버스의 sRGB 보기(`bgra8unorm-srgb`, `GpuContext.canvasSrgbFormat`)로 그리고 재질이 선형을 내게 했다 ([../../lib/gpu.md](../../lib/gpu.md) "색과 깊이"). 체인 없이 그리는 반투명도 이제 선형으로 섞인다. 고친 뒤 남은 차이(최대 64)는 모서리 선과 면이 같은 깊이에서 겹치는 곳(z 싸움)과 오리·연못처럼 맞닿은 면이다. 후처리 모듈 비교·체인 비교·재질 컴파일(Tint)은 그대로 통과하고, 조립한 공용 재질 WGSL(툰 `DOUBLE_SIDED`·unlit 포함)은 naga 31로도 오류가 없다 (`GPU_DUMP=<폴더> npm run test:gpu` 뒤 `naga <파일>`).
