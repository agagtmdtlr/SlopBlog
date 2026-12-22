# WebGPU 포팅 단계 8: three 길 걷어내기

계획서 [../webgpuPort.md](../webgpuPort.md) "단계"의 단계 8. three.js 의존성, TSL, `?engine`을 지우고 규칙·문서를 고친다. 계획서는 PR 하나로 잡았지만 시작할 때 three를 직접 가져오는 파일이 217개(약 2.2만 줄, 테스트 33개)라 PR 다섯으로 나눴다 (2026-12-22 사용자 승인 "진행", 계획 검토 문서는 Claude Doc).

- **기준:** main `1df321d` (2026-12-22, 단계 7 끝 2026.12.22-31 뒤, 메인 페이지 gpu 길 색감 개선 fix/gpu-home-look 병합 뒤)

## PR 나누기

| PR | 하는 일 |
|---|---|
| 8a | 메인 페이지를 뺀 콘텐츠의 기본 길을 gpu로 (`engines: ['gpu', 'three']`). `?engine=three`와 WebGPU 없는 브라우저의 three 대체(N2 (c))는 그대로 |
| 8b | 작은 콘텐츠 다섯(box-stack·materials·sponza·sausage·scenes)의 three 길: `graphics/*Layer.ts`, `index.ts`의 three 갈래, 그 테스트. gpu 길 확인 도구를 지우기 전 기록값과 견주게 바꾼다 |
| 8b2 | 단계 6에서 빠진 holo(구체 들판의 무지개빛 크롬 파생 씬)를 gpu 길로 옮기고, spheres·holo의 three 길을 지운다 |
| 8c | planet·overgrown·meadow의 three 길과 그 콘텐츠만 쓰던 공용 three 짝(`lib/heightField/graphics`, `lib/props/graphics`, `lib/tv`) |
| 8d | 메인 페이지 기본 길을 gpu로 하고 three 길(`handheld/graphics/`의 three 쪽, `lib/handheld/graphics`, `lib/editable/graphics`)을 지운다. 사용자가 메인 gpu 화면을 괜찮다고 한 뒤에만 연다 |
| 8e | `lib/shading` TSL, 실행 틀의 three 갈래(`renderer.ts`, `Graphics`의 three 부분, `?engine`, `chooseEngine`), `main.ts` 미리 받기, `three`·`@types/three`. WebGPU 없는 브라우저 안내(N2), 규칙·문서, 번들 크기 전후 |

## 지키는 것

- gpu 길 화면은 바뀌지 않는다. PR마다 지우기 전후 `npm run test:gpu`(Dawn) 결과가 같아야 한다.
- 두 길이 같이 쓰던 값(예: three 쪽 `toonMaterial.ts`의 `TOON_DEFAULTS`)은 three 없는 파일로 옮겨 남긴다.
- three 결과와 견주던 테스트(지오메트리·수학·텍스처)는 지우기 전에 three가 낸 값을 기록 파일로 남겨 계속 견준다.

## WebGPU 없는 브라우저 (N2)

8e 뒤로는 WebGPU가 없으면 안내만 띄운다. 2026-11 gpuweb 구현 현황표 기준으로 Firefox는 Windows(141~)·Apple 실리콘 Mac(145~)만 켜져 있고, Intel Mac·Linux·Android는 아직이다. Chrome은 Windows·macOS·ChromeOS·Android 12+, Safari는 26부터 켜져 있다. 사용자는 이대로 가기로 했다 (2026-12-22 "진행").

## 8a 결과

- 메인 페이지와 holo를 뺀 콘텐츠를 그냥 열면 gpu 길로 그린다 (기차·거인의 손은 같은 날 다른 작업에서 콘텐츠째 지웠다). `?engine=three`면 three 길, WebGPU가 없으면 three 길로 간다 (`chooseEngine`, 시험 `runtime/engine.test.ts`).
- `main.ts`는 메인 페이지 밖에서 `?engine=three`일 때만 three 렌더러 모듈을 미리 받는다. WebGPU가 없어 three로 가는 브라우저는 길을 고른 뒤에 받는다.
- 기본 길만 바뀌어 콘텐츠의 첫 번들이 줄어든다 (단계 6에서 잰 표, [contentPort.md](contentPort.md)). gpu 길 그림 코드는 그대로다.

## 8b 결과

- box-stack·materials·sponza·sausage·씬 실행기는 gpu 길만 있다 (`engines: ['gpu']`). three 길 층·TSL 셰이더 15파일을 지웠다 (box-stack `boxStackLayer.ts`, materials `materialsLayer.ts`·`labels.ts`·`shaders/{common,emissive,glass,metal}.ts`, sponza `sponzaLayer.ts`·`skyDome.ts`, sausage `sausageLayer.ts`·`shaders/casing.ts`, scenes `sceneLayer.ts`·`models.ts`).
- WebGPU가 없는 브라우저에서 이 콘텐츠를 열면 "이 브라우저는 WebGPU를 지원하지 않습니다" 안내만 뜬다 (`runtime/app.ts`, N2).
- 확인 도구 `tools/gpu/content.gpucheck.ts`는 three 길과 견주지 않고 기록값(`content.reference.json`, 8 × 8 칸 평균 24 × 16)과 견준다. 기록값은 지우기 전 main에서 적었고, 그때 같은 시험의 three 길 비교도 통과했다. 지우기 전후 gpu 그림 8장(materials·spheres 둘·planet·overgrown·scenes·meadow 둘)이 바이트까지 같았다. Sponza·소시지 시험은 모델 리소스가 있을 때만 돌아 기록값이 없다.
- 번들(gzip JS·CSS, gpu 길): box-stack 167.4KB → 166.8KB, materials 153.0 → 151.8KB, sponza 153.8 → 152.5KB, sausage 126.9 → 126.2KB, scenes 139.5 → 138.7KB (콘텐츠 그림 코드에서 three 갈래가 빠진 만큼).

## 8b2 결과

- holo(홀로그램 들판)를 gpu 길로 옮겼다. 단계 6에서 빠져 three 길만 있던 콘텐츠다. 구체 들판 장면(`SpheresGpuScene`)이 음영 갈래(`FieldGpuLook`)를 받게 하고, 홀로그램 갈래를 WGSL로 옮겼다 (`spheres/holo/graphics/gpu/holoTypes.ts`, 재질 타입 `holo.sphere`·`holo.shape`). 구체 들판 재질 타입은 갈래를 끼워 만드는 꼴(`fieldMaterialTypes`)이 됐다.
- three 길과 견줬다 (Dawn, 192 × 128): 시작 자리 평균 0.037/255(최대 3), 가까이 두 자리 0.144·0.181/255, 8 넘는 픽셀 0.27·0.33%. 구체 들판과 같은 수준이다 (반짝임 점 가장자리). 기록값 `holo`·`holo-close`·`holo-near`를 더했다.
- 구체 들판·holo의 three 길(`sphereLayer.ts`·`shapeLayer.ts`·`fieldMaterial.ts`·`shaders/` 넷·`holoLook.ts`·`holo/shaders/holo.ts`)을 지웠다. 둘 다 `engines: ['gpu']`다. 구체 들판 gpu 그림은 바이트까지 같다.
- 번들(gzip JS·CSS): holo 399.6KB(three) → 152.8KB, 구체 들판 130.5 → 130.0KB.

## 8c 결과

- 행성·수풀·초원은 gpu 길만 있다 (`engines: ['gpu']`). three 층·TSL 셰이더 32파일과, 이 콘텐츠만 쓰던 공용 three 짝(`lib/heightField/graphics`, `lib/props/graphics/propShapes.ts`, `lib/tv/tvGraphics.ts`)을 지웠다.
- three 구현과 견주던 시험(수풀 모양·잎·붙어 자란 것, 높이장 메시·높이 그림, 소품 모양, 텔레비전 부품)은 지우기 전 three 구현이 낸 값을 지문(길이·합·제곱합 등)으로 시험에 적어 계속 견준다. 지울 때 우리 쪽과 three 쪽 값의 차이는 모든 칸에서 0이었다. three 층의 동작 시험(구름 돌기, 숲 그리기, 소품 행렬)은 gpu 장면으로 옮겼다. 초원 TSL 재질 만들기 시험만 지웠다 (gpu 장면 시험이 모든 층을 짓는다).
- 지우기 전후 gpu 그림 11장이 바이트까지 같다.
- 번들(gzip JS·CSS, gpu 길): 행성 243.6KB → 241.9KB, 수풀 174.9 → 173.0KB, 초원 172.7 → 170.7KB.

## 8d 결과

- 메인 페이지는 gpu 길만 있다 (`engines: ['gpu']`, `src/content/home/index.ts`). WebGPU가 없는 브라우저에서는 그래픽 없이 열고(`graphics.optional`, `runtime/app.ts`의 `NoGraphics`) 게임기 액정 그림만 평면으로 보인다. 다른 콘텐츠와 달리 안내는 띄우지 않는다.
- three 길 91파일을 지웠다: `handheld/graphics/`의 three 파일 63개(소품·방·빛·그림자·보기 `handheldView.ts`, `lofiLoop.ts`·`objects.ts`·`gpu/`는 남김), TSL 셰이더 `shaders/` 6개, 점진 공개 `handheld/progressive.ts`, 공용 three 짝 `lib/handheld/graphics/`(13), `lib/editable/graphics/`(4), `lib/geometry/graphics/three.ts`, `lib/scene/graphics/three.ts`, `lib/texture/graphics/three.ts`, `lib/resourceCache/graphics/geometry.ts`.
- 페이지 흐름과 3D 보기 사이의 타입(`HandheldControl`·`HandheldView`·`HandheldViewOptions`·`MonitorSource`)은 `handheld/view.ts`로 옮겼다.
- `main.ts`는 메인 페이지를 열 때 three 렌더러·TSL 대신 `lib/gpu`, `runtime/render/gpuGraphics`, 메인 페이지 gpu 보기를 미리 받는다.
- 장면 트리 확인(`tools/gpu/homeScene.gpucheck.ts`)은 three 장면과 견주지 않고 지우기 전에 떠 둔 기록값(`homeScene.reference.json`)과 견준다. three 길과 견주던 지문 도구(`homeFingerprintDiff.mjs`)는 지웠다.
- 문서: 메인 페이지 문서와 lib 문서(`lib/handheld`, `lib/geometry`, `lib/scene`, `lib/texture`, `lib/resourceCache`)에서 three 길 절을 뺐다. 메인 튜닝 페이지의 `files`는 gpu 길 파일(`lib/shading/post/gpu/`, `graphics/gpu/homeOutside.ts`, `wgsl/tone.wgsl`)을 가리킨다.
- 남는 three: `lib/shading` TSL, `runtime/render/renderer.ts`, `?engine=`, `three` 꾸러미 (8e).
- three 구현과 견주던 gpu 확인 둘(창빛 가림 `windowMask.gpucheck.ts`, 노을 방 환경 `duskEnvironment.gpucheck.ts`)과 게임기 모델 시험(`lib/handheld/handheld.test.ts`)은 지우기 전 three 구현이 낸 값을 기록값(`*.reference.json`)으로 떠 두고 견준다. 창빛 가림은 지금도 픽셀이 똑같다.
- three 길에만 있고 gpu 길에 없는 것: 정적 묶음 그리기(`?batch=off`), 점진 공개 2단(`?progressive=`), 편집기 추상 보기가 덮을 때 그리기 멈춤, 편집기 재질 슬롯 프리셋(튜닝 `materials`, 지금 값은 모두 `original`이라 보이는 차이는 없다). 필요하면 gpu 길에 따로 만든다.
- 번들(gzip JS·CSS): 메인 페이지 560.4KB(three) → 407.4KB (gpu 길은 지우기 전 411.6KB).

## 8e 결과

- 실행 틀의 three 갈래를 지웠다: `runtime/render/renderer.ts`(`Renderer`·`createWebGPURenderer`), `runtime/engine.ts`(`chooseEngine`, 시험 `engine.test.ts`), 주소 `?engine=`, `ContentDefinition.engines`, `RuntimeContext.engine`, `preload`의 길 인자, `ContentInstance.draw`, `Graphics`의 `setSkybox`·`addLayer`·`webgpu`와 `RenderLayer`. `ContentInstance.render`는 꼭 있고, `Graphics`는 `setScreenPasses`·`canvas`·`viewProjection()`·`gpu`·`renderContext`만 남았다 ([engine/architecture.md](../../engine/architecture.md) "그래픽 등록").
- WebGPU가 없는 브라우저는 "이 브라우저는 WebGPU를 지원하지 않습니다 / Chrome·Edge 최신판이나 Safari 26 이상에서 열어 주세요." 안내만 보고 콘텐츠는 열리지 않는다 (N2). `graphics.optional`인 메인 페이지만 `NoGraphics`로 열어 평면 액정 그림을 보인다. 장치 손실 안내는 `engine=three`를 더 권하지 않는다.
- `lib/shading`의 TSL을 지웠다: `node.ts`·`node/`, `post/node.ts`·`post/node/`, `styles/*/*NodeMaterial.ts`, 노드 빌드 공유 `pbrShareKey`·우버(`?uber`), 정적 묶음 `batching/`(`?batch`). 몇 파일(`environment.ts`·`uniforms.ts`·`sceneLights.ts`·`wear.ts` 등)의 three 부분도 뺐다. 남은 것은 three 없는 값·타입(옵션 기본값, 톤 매핑 값, 표면 무늬 번호, 재질 프리셋, 해진 느낌·붓결 그림 픽셀), WGSL판 `wgsl/`, 후처리 `post/gpu/`와 튜닝 조각 `post/passes/*/params.ts`다.
- 프로파일러는 gpu 층(`GpuContext`)만 읽는다. three 렌더러의 `info`·타임스탬프 읽기를 뺐다.
- 확인 도구: `tools/gpu/headless.ts`의 `headlessThree`를 지웠다. three와 견주던 gpu 확인은 지우기 전 three 구현이 낸 값을 기록값(`tools/gpu/*.reference.json`)으로 떠 두고 견준다. 지운 뒤 `npm run test:gpu` 13파일 44개 통과, `npm test` 167파일 1310개 통과(1개 건너뜀). 지운 시험 38개는 three 기계(TSL·묶음 그리기·three 렌더러 재기)만 보던 것이다.
- `three`·`@types/three` 꾸러미를 `package.json`에서 뺐다. 이제 어떤 파일도 three.js를 가져오지 않는다.
- 규칙·문서: [rules.md](../../rules.md)의 "WebGPU" 절(옛 three.js 절)을 고쳐 썼다 (새 코드는 three.js를 가져오지 않는다). [engine/rendering.md](../../engine/rendering.md)를 WebGPU 엔진 문서로 다시 쓰고, 구조·lib·콘텐츠 문서에서 three 길·TSL·`?engine`·정적 묶음 설명을 뺐다 (정적 묶음 문서 `lib/batching.md`는 지웠다).
- 8d에서 적은 three 길에만 있던 것(정적 묶음, 점진 공개 2단, 편집기 재질 슬롯 프리셋)은 gpu 길에 없는 채로 둔다. 필요하면 따로 만든다.
- 번들(gzip JS·CSS, 지우기 전 → 뒤): 메인 페이지 407.4KB → 307.2KB, box-stack 165.5KB → 164.2KB, materials 150.1KB → 148.8KB, sponza 150.6KB → 149.3KB, sausage 125.0KB → 123.7KB, scenes 137.3KB → 136.0KB, 구체 들판 130.5KB → 129.2KB, holo 152.1KB → 150.8KB, 행성 240.6KB → 239.3KB, 수풀 171.4KB → 170.1KB, 초원 169.6KB → 168.3KB. 단계 0의 box-stack three 길은 417.8KB였다 ([results.md](results.md) "단계 0 시험·측정").
