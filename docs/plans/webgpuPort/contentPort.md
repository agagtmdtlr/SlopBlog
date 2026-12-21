# WebGPU 포팅 단계 6: 콘텐츠 이식 결과

[../webgpuPort.md](../webgpuPort.md) 단계 6의 콘텐츠마다 무엇을 옮겼고 무엇을 쟀는지 적는다. 단계 0~5는 [results.md](results.md).

계획의 차례대로 콘텐츠를 하나씩 gpu 길로 옮긴다 (콘텐츠당 PR 하나). 옮긴 콘텐츠도 기본은 three 길이고 `?engine=gpu`로 새 길을 연다 (단계 8 전까지 두 길을 같은 배포 버전에서 견준다). 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다: 실행 틀의 three `Renderer`와 콘텐츠 층, `RenderContext`와 콘텐츠 scene 데이터를 같은 카메라·빛, MSAA 4로 그려 캔버스 픽셀을 비교한다 (192 × 128, Dawn + lavapipe).

| 차례 | 콘텐츠 | 픽셀 평균 차이 (/255) | 최대 | 8 넘는 픽셀 | 번들 gzip three → gpu | 콘텐츠 그리기 코드 three / gpu |
|---|---|---|---|---|---|---|
| 2 | train | 0.065 | 16 | 0.53% | 367.4KB → 102.4KB | 65줄 / 63줄 (+ 두 길 공용 11줄) |

**train.** 지형 메시와 상자 칸 둘을 공용 툰(`toon`)으로 그린다. 툰 값·지형 판 크기는 두 길이 함께 읽는 `graphics/shape.ts`로 뺐다. 콘텐츠가 그림 코드를 `preload`로 받게 해 gpu 길은 three.js를 받지 않는다 (three 길은 366.3KB → 367.4KB gzip, 그림 코드가 따로 갈렸다). 8을 넘는 픽셀은 MSAA 가장자리와 툰 띠 경계다. 기차 그림 코드에 TSL이 따로 없어(공용 툰 TSL판만 쓴다) 지울 TSL이 없다. 공용 TSL과 three 층은 단계 8에서 지운다.
