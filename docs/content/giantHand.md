# 거인의 손

원화의 구도를 큐브와 지형으로 옮겨 잡아 보는 씬 (`?content=giant-hand`). 디테일 전의 배치 단계다.

- **기준:** main `81026e3` (2026-12-13)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js"

## 화면

산비탈에 놓인 거인의 손이 연못을 받쳐 들고, 외투 입은 소녀가 엄지에 손을 대고 있다. 물 위와 하늘에 흰 새, 앞 풀밭에 납작한 돌, 오른쪽 위에 먼 산과 하늘. 모든 대상은 색을 나눈 큐브다.

- 카메라는 고정이다. 원화 비율(736:1308) 밖의 양옆은 어둡게 가리고 F로 걷는다. Esc는 일시 정지 카드("메인으로")를 띄운다.
- 메인 페이지(`contents.json`)에는 아직 걸지 않았다.

## 구도를 맞추는 방법

`objects/view.ts`의 고정 카메라(높이 4.05m, 16° 내려다보기, 세로 시야각 40°)를 두고, 배치는 **원화 픽셀 (u, v) + 시선 방향 깊이(m)**로 적는다. `at`·`onPlane`·`groundAt`이 3D 자리로 바꾸므로 원화에서 좌표를 읽어 그대로 넣으면 화면의 그 자리에 보인다. 카메라 값을 바꾸면 모든 배치의 3D 자리가 함께 움직이고 지형과 어긋날 수 있다.

## 배치

`objects/composition.ts`의 큐브는 두 점을 잇는 막대 하나가 기본이다 (`bar`, 마디를 잇는 `chain`). 땅에 놓는 돌·풀은 밑면의 원화 좌표로(`onGround`), 산비탈의 바위 결·이끼 띠는 원화의 선을 땅에 눕혀(`onSlope`) 만든다.

## 지형

`objects/terrain.ts`의 높이표(`ROWS`: 깊이 줄마다 가로 자리의 높이)를 직선으로 잇는다. `MOUNTAIN_Z`보다 뒤는 바위 색이다.

## 고칠 곳

| 바꿀 것 | 자리 |
|---|---|
| 손·소녀·새·돌·이끼·바위 결의 자리와 크기 | `objects/composition.ts` |
| 지형 높이, 풀밭과 산비탈의 경계 | `objects/terrain.ts` (`ROWS`, `MOUNTAIN_Z`) |
| 색과 빛 방향 | 튜닝 `blockout` (`tuning.json`) |
| 모양 계산 (지형·연못 삼각형, 큐브 자세, 툰 값. 두 길이 같이 쓴다) | `graphics/shape.ts` |
| 그리기 (큐브, 모서리 선, 지형 메시) | three 길 `graphics/blockoutLayer.ts` (공용 툰 TSL판), gpu 길 `graphics/gpu/blockoutGpuScene.ts` (공용 툰 WGSL판 `DOUBLE_SIDED`, 선은 `unlit` `line-list`) |

기본은 gpu 길이고 `?engine=three`로 three 길을 연다 (WebGPU 포팅 단계 6·8, [plans/webgpuPort.md](../plans/webgpuPort.md)). 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다.

## 남은 일

대상마다 큐브를 실제 모양으로 바꾸기, 선 그림 느낌의 음영·빗금, 풀과 꽃, 새의 움직임.
