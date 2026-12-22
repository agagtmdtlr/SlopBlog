# 장면 광원 묶음 (SceneLights)

<!-- 색인: 장면 광원 묶음 | `SceneLights`(`lib/scene/lights.ts`), `RenderContext.lights`, `ROOM_BOOST`, 해·방 빛·판 광원 한곳에 -->

한 장면의 빛(해·하늘·땅·방 빛·판 광원)을 한곳에 모은 묶음이다. 재질은 빛을 하나하나 받지 않고 프레임 묶음에서 함께 읽고, 콘텐츠는 튜닝 값으로 묶음을 채운다 (2026-12-17 사용자 요청: "편집기 뿐만 아니라 코어 요소 구조개선이 있어야돼").

- **기준:** main (2026-12-22, WebGPU 포팅 단계 8e)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **함께 볼 문서:** 묶음 자체 [scene.md](scene.md) "빛 묶음", 재질이 읽는 법 [render.md](render.md) "빛 묶음", [tools/editor.md](../tools/editor.md)(렌더 모드·노을 창빛)

## 묶음

`lib/scene/lights.ts`의 `SceneLights`를 콘텐츠가 `RenderContext.lights`에 두면 render 층이 프레임 uniform에 쓰고 모든 재질이 같이 읽는다.

| 자리 | 넣는 법 | 공용 PBR이 쓰는 곳 |
|---|---|---|
| 해 | `setSun(방향, 색)`, 그림자 둘레 `setShadow` | 직사광, 해 그림자 기능 |
| 앰비언트 | `setAmbient(하늘, 땅, 위쪽?)` | 반구 앰비언트 |
| 방 빛 | `setRoom(세기)` | 환경 큐브 맵 세기 |
| 판 광원 | `setPanels([{ position, normal, color }], 크기)` (최대 3, 모니터 화면·천장 등) | `pbrPanels`, 판 광원 그림자 기능 |

- 값이 바뀔 때만 `version`이 오른다. 묶음이 없으면 render 층이 실행 틀의 `Environment`로 채운다 (`SceneLights.fromEnvironment`).
- 해 가림 그림·환경 맵 세기 배율처럼 재질마다 다른 것은 재질 값·이름표로 넣는다 ([shading/wgsl.md](shading/wgsl.md) "옛 TSL판과 다른 곳").
- 옛 three 길의 묶음(`lib/shading/sceneLights.ts`: `sun`·`ambient`·`room`·`panels`를 재질 옵션으로 펴던 `resolveSceneLights`, 공유 uniform `roomBoost`)은 WebGPU 포팅 단계 8e에 지웠다.

## 쓰는 곳

| 콘텐츠 | 묶음 | 튜닝으로 뺀 값 |
|---|---|---|
| 메인 페이지 | `content/home/handheld/graphics/gpu/homeGpuScene.ts`의 `SceneLights`: 노을 해(창빛 가림 그림, 해 그림자), 방 빛, 판 광원(모니터 화면 둘·천장 등). 값은 `look/homeLights.ts`, 소품마다 방 빛을 더 받는 배율은 `look/roomBoost.ts`(`ROOM_BOOST`, 재질 값 묶음의 `roomBoost`) | `windowSun`(세기·색·방 빛·해 쪽 방향), `screenLight`(세기·판 크기·책상 번짐) |
| Sponza 등 다른 콘텐츠 | 제 `SceneLights`를 `RenderContext.lights`에 둔다 | 콘텐츠 튜닝 |

- 해 쪽 방향(`windowSun.direction`)은 창빛 가림 그림·그림자 카메라·창밖이 처음 한 번 읽으므로 다시 불러야 따른다 (`apply: 'reload'`).
- 책상 번짐(`screenLight.deskGlow`)은 모니터가 다음에 그릴 때 다시 물들인다.

## 새 콘텐츠

1. 장면에 `SceneLights` 하나를 만들어 `renderContext.lights`에 두고, 튜닝 값으로 채운다. 값이 바뀌면 `render`에서 `setSun` 등으로 다시 넣는다 (같은 값이면 `version`이 오르지 않는다).
2. 소품마다 다른 빛 몫은 재질 값(`lightScale`·`envIntensity` 따위)으로 준다.
