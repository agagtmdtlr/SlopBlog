# 초원의 기차 (`?content=train`)

초원에 멈춰 선 기차를 고정 카메라로 내려다보는 씬. 지금은 참고 그림의 구도에 맞춘 배치 단계다: 기차는 상자 두 개, 지형은 완만한 언덕, 디테일 요소는 없다.

- **기준:** main `48c2af5` (2026-12-13)
- **규칙:** [rules.md](../rules.md)의 "구조", "공용 셰이더"

## 화면

- 조작과 시작·멈춤 화면이 없다. `create`에서 `index.html`의 "불러오는 중" 카드를 걷는다.
- 카메라는 높은 곳에서 비스듬히 내려다본다. 앞 칸은 왼쪽 아래에 크게, 뒤 칸은 오른쪽 위로 이어지고, 지평선은 화면 위쪽에 있다.
- 구도는 세로 그림(736×996)에 맞췄다. 가로 화면은 세로 범위를 지키고 양옆이 더 보인다. 더 좁은 화면은 시야각을 넓힌다 (`world.ts` `cameraView`).
- 메인 페이지(`contents.json`)에는 아직 올리지 않았다.

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/train/`) |
|---|---|
| 카메라 자리·각, 기차 크기·방향·색, 언덕, 하늘·해 | `tuning.json` (편집기 페이지 "구도", "기차", "지형", "하늘과 빛") |
| 칸 배치 계산, 지형 높이 식 | `world.ts` |
| 지형 판 크기, 공용 툰 재질의 음영 경계 (두 길이 같이 쓴다) | `graphics/shape.ts` |
| three 길 층 / gpu 길 장면 | `graphics/trainLayer.ts` / `graphics/gpu/trainGpuScene.ts` |

## 함정

- 기차 자리는 배치 파일(`layout.json`)이 아니라 튜닝에 있다. 오브젝트가 늘면 [lib/sceneObjects.md](../lib/sceneObjects.md)로 옮긴다.
- 공용 툰 스타일은 그림자를 받지 않는다. 기차 그림자는 없다.
- 두 길로 그린다 (WebGPU 포팅 단계 6, [plans/webgpuPort.md](../plans/webgpuPort.md)): 기본은 공용 툰 WGSL판(`lib/shading/wgsl` `toon`), `?content=train&engine=three`면 실행 틀의 three.js 렌더러와 툰 TSL판(`createToonNodeMaterial`). 해 방향은 three 길은 층이, gpu 길은 프레임 빛이 읽는다. 툰 값을 고치면 `shape.ts` 한곳만 고친다.
- 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다 ([lib/render/post.md](../lib/render/post.md) "확인").
- 지형을 고치면 `world.ts`의 평지가 기차를 덮는지 본다 (`train.test.ts`).
