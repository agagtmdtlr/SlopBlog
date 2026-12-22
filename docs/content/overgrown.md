# 이끼 낀 게임기 (`?content=overgrown`)

<!-- 색인: 이끼 낀 게임기 | `content/overgrown/`, `?content=overgrown`, 풀밭 섬, 돌·통나무·덩굴·버섯, 이끼·바람, 액정 화분 놀이 -->

메인 페이지의 게임기가 돌·통나무·풀·덩굴·버섯과 한 몸이 된 작은 풀밭 섬이다. 끌어서 돌려 보고 바퀴로 다가가며, 게임기 버튼을 누르면 액정의 화분이 자란다 (2026-12-16 사용자 요청: 픽셀 그림보다 오브제의 결합과 구도가 핵심).

- **규칙:** [rules.md](../rules.md)의 "WebGPU", "공용 셰이더"
- **관련:** [lib/handheld.md](../lib/handheld.md)(게임기 모델), [lib/sceneObjects.md](../lib/sceneObjects.md)(배치 파일), [lib/sceneLights.md](../lib/sceneLights.md)

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/overgrown/`) |
|---|---|
| 게임기·돌·통나무·풀포기의 자리 | `layout.json` (편집기 "오브젝트 배치"), 종류와 모양 값은 `placement.ts` |
| 덩굴·덤불·빨간 버섯·선반버섯·이끼의 자리 | `objects/growth.ts` (게임기 겉면 좌표) |
| 게임기의 두께·묻힌 깊이·기운 각 | `objects/device.ts` (`DEVICE`) |
| 섬 윤곽, 땅 높이 | `objects/terrain.ts` |
| 섬·돌·통나무·버섯·잎·풀 모양 | `graphics/gpu/shapes.ts` |
| 잎 색, 잎 여러 장 한 번에 그리기 | `graphics/foliageColors.ts`, `graphics/gpu/growth.ts` (인스턴스) |
| 겉면의 이끼·녹물·흙때 | `graphics/gpu/overgrownTypes.ts` (`overgrown.device`·`overgrown.nature`), 짙기는 튜닝 `weather.moss` |
| 잎과 풀의 바람 | `graphics/gpu/overgrownTypes.ts` (`overgrown.foliage`), 세기는 튜닝 `wind.strength` |
| 화분 놀이의 규칙과 그림 | `objects/plantToy.ts`, 액정에 그리기는 `graphics/lcd.ts` |
| 키와 누르기 | `index.ts` (`KEYS`) |
| 재질, 해 그림자, 조립 | `graphics/gpu/overgrownGpuScene.ts` (`OvergrownGpuScene`) |
| 빛, 배경, 시야각, 후처리 | `tuning.ts`·`tuning.json`, 카메라 시작 자리는 `index.ts` |

## 구도

- 게임기가 하나뿐인 높은 수직 덩어리다. 왼쪽 돌무더기, 앞 통나무, 오른쪽 작은 돌이 밑을 넓혀 삼각형을 만든다.
- 왼쪽 아래의 무거운 돌과 오른쪽 위의 덤불·빨간 버섯이 대각선으로 균형을 잡는다.
- 색을 잇는다: 액정 초록 ↔ 풀·잎, 자주색 버튼 ↔ 빨간 버섯, 베젤의 주황 줄 ↔ 통나무·선반버섯, 푸른 회색 베젤 ↔ 돌.
- 화면, 십자 키, A·B는 가리지 않는다. 앞면 덩굴은 `overgrown.test.ts`가 지킨다.

## 게임기에 붙이기

붙어 자란 것은 `onDevice(면, u, v, 띄움)`으로 적은 겉면 좌표에 놓고 게임기와 같은 무리에 넣는다. 게임기를 옮기거나 `DEVICE`의 두께·기운 각을 바꿔도 따라간다. 돌·통나무는 배치 파일의 오브젝트라 따로 움직인다.

## 겉면

이끼와 얼룩은 공용 PBR의 콘텐츠 막(`pbrCoatMaterial`, [lib/shading/wgsl.md](../lib/shading/wgsl.md))으로 바탕색과 거칠기만 바꾼다.

- **게임기 (`deviceCoat`):** 이끼는 땅, 덤불 둘레, 덩굴이 붙은 모서리, 윗면에서 번진다. 앞면은 낮게만 오른다. 녹물은 선반버섯과 윗모서리 밑으로 흐른다. 좌표가 `onDevice`와 같아 게임기를 옮겨도 따라간다. 버튼과 렌즈에는 입히지 않는다.
- **돌·통나무 (`natureCoat`):** 위를 보는 면과 땅에 닿은 둘레에 앉는다. 월드 좌표라 편집기로 옮기면 무늬가 바뀐다.

## 바람

잎 모양의 `sway`(둘째 uv `uv1.x`)가 끝에서 흔들리는 거리다. 이끼는 거의 움직이지 않는다. 버튼을 누르면 돌풍(`PRESS_GUST`)이 일었다가 잦아든다. 움직임 줄이기면 바람이 없다.

## 버튼

누르기는 `controlAt`이 광선으로 찾는다. 통나무·돌에 가린 버튼은 눌리지 않고, 풀과 잎은 비켜 누른다.

| 버튼 | 키 | 화분 |
|---|---|---|
| A, 십자 위, 액정 | X, ↑ | 자란다 (씨앗 → 싹 → 잎 → 봉오리 → 꽃) |
| B, 십자 아래 | Z, ↓ | 줄어든다 |
| 십자 왼쪽·오른쪽 | ←, → | 기운다 |
| SELECT | 오른쪽 Shift | 밤낮이 바뀐다 |
| START | Enter | 씨앗부터 다시 |

## 그림자

해 그림자는 공용 `ShadowFeature`(빛 카메라: 원점에서 해 쪽 6, 앞뒤 0.5~12, 반 너비 2.2)가 깊이 그림으로 그린다. 해 방향이나 오브제 자리가 바뀔 때만 다시 그린다. 비치는 메시(렌즈, 오림 글자)는 그림자를 드리우지 않는다. 바람에 흔들린 잎의 그림자는 멈춘 자리 그대로다.

## 알려진 한계

- 잔디는 만들 때의 게임기 자리를 비켜 심는다. 편집기로 게임기를 옮기면 새로 고쳐야 잔디가 맞춰진다.
- 기본 시점에서 통나무가 SELECT·START를 일부 가린다. 돌려 보거나 키로 누른다.

## 미리 보기 구도

거리 7.2, `yaw` -0.56, `pitch` 0.4, 화분은 잎 단계.

## 그리기 길

순수 WebGPU 길로 그린다 (그림 코드는 `preload`로 받는다). WebGPU 포팅 단계 6([plans/webgpuPort/contentPort.md](../plans/webgpuPort/contentPort.md) "overgrown")에서 옮겼고, three 길은 단계 8c에서 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)). WebGPU가 없는 브라우저는 안내만 본다.

- 그림: `graphics/gpu/overgrownGpuScene.ts`(`OvergrownGpuScene`, 모양 `gpu/shapes.ts`, 잎·붙어 자란 것 `gpu/growth.ts`). 재질: WGSL `graphics/gpu/overgrownTypes.ts`.
- 재질 타입: 게임기 플라스틱 `overgrown.device`(이끼·녹물·흙때 막, 월드 → 게임기 행렬 `toDevice`), 돌·통나무 `overgrown.nature`, 잎·풀 `overgrown.foliage`(꼭짓점 막 `pbrWorld`로 바람, 흔들리는 거리는 둘째 uv `uv1.x`), 액정·제목 그림 `overgrown.picture`.
- 게임기는 three 없는 공용 모델(`lib/handheld/model.ts`, [lib/handheld.md](../lib/handheld.md) "두 그리기 길")이다. 버튼 고르기는 화면 광선과 메시 삼각형으로 한다 (`lib/geometry` `intersectGeometry`, 인스턴스인 풀·잎은 비켜 누른다).
- 편집기(오브젝트 배치, 포팅 단계 7)는 `OvergrownGpuScene.pick`(`ScenePicker`)과 `editables`를 쓴다.
- 확인: `tools/gpu/content.gpucheck.ts`의 `overgrown`이 gpu 길을 그려 three 길을 지우기 전에 잰 기준값(`tools/gpu/content.reference.json`)과 견준다 (액정·제목 그림은 문서가 없어 숨긴다).
