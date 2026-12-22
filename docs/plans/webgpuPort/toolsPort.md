# WebGPU 포팅 단계 7: 편집기·도구 이식

계획서 [../webgpuPort.md](../webgpuPort.md) "단계"의 단계 7. 편집기 고르기·렌더 모드·추상화 보기를 gpu 길에서 돌게 하고, 패널 UI `lil-gui`를 npm 패키지로 바꾼다 (결정 N9). GLTF 읽기·스키닝은 단계 6에서 됐다 ([contentPort.md](contentPort.md) sponza·sausage).

- **기준:** main `d170f16` (2026-12-22, 단계 6 끝 H7c #291, 2026.12.22-28)

## PR 나누기

| PR | 하는 일 |
|---|---|
| 7a | render 층 바꿔 그리기(`DrawOverride`)·변 그리기·회색 흙, gpu 렌더 모드(`lib/editable/gpu/renderModes.ts`), scene 노드 고르기(`lib/editable/gpu/scenePicker.ts`). 메인 페이지 렌더 모드, 행성·장면·수풀 편집기를 gpu 길에 잇는다 |
| 7b | 추상화 보기(`src/layout/`)와 메인 페이지 등록부(`objects.ts`)를 render 층으로 다시 쓴다. three 없이 돈다 |
| 7c | `lil-gui` npm 패키지, 남은 것(게임기 액정 반사띠, three 길 마우스 끌기를 `mouseGrab`으로) |

## 7a 결과

- 렌더 모드: [../../tools/editor/renderModes.md](../../tools/editor/renderModes.md) "gpu 길". 고르기: [../../tools/editor/objects.md](../../tools/editor/objects.md) "화면에서 고르기".
- 확인: `tools/gpu/renderModes.gpucheck.ts`(Dawn으로 빨간 PBR 상자를 네 모드로 그려 회색 흙·법선 색·선을 본다), `tools/gpu/homeGpu.gpucheck.ts`(메인 페이지 장면을 네 모드로 오류 없이 그린다: 그리기 실제 337, 광원 341, 와이어 326, 노멀 324), `tools/gpu/materials.gpucheck.ts`(디버그 재질 타입 셋을 Tint로 컴파일, naga도 통과), `src/lib/editable/gpu/gpu.test.ts`(변 색인·그리기 계획·고르기 계획).
- 실제 화면(`?engine=gpu&edit`)은 브라우저에서 본다. 클라우드 세션은 화면을 볼 수 없다.

## 7b 결과

- 추상화 보기를 render 층으로 다시 썼다 ([../../tools/abstractView.md](../../tools/abstractView.md) "구조·파일"). 작업 화면과 비율 띠 칸 셋이 캔버스마다 `RenderContext` 하나를 갖고 GPU 장치 하나를 함께 쓴다. 카메라 개체(`cameraRig.ts`)는 scene 노드이고, 메인 페이지 등록부(`objects.ts`)는 gpu 길 게임기 보기와 같은 책상 노드·편집 대상·모델 읽기를 쓴다. `src/layout/`과 등록부에서 three.js가 빠졌다.
- 확인: `tools/gpu/layout.gpucheck.ts`(등록부 장면과 카메라 개체를 가짜 GPU로 그려 툰·외곽선·선만 쓰는지, 콘텐츠 구도에서 소품이 골라지는지). 실제 화면은 브라우저에서 본다.
