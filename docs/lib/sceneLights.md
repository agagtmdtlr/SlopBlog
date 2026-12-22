# 장면 광원 묶음 (lib/shading/sceneLights.ts)

한 장면의 빛을 한곳에 모은 묶음 `SceneLights`다. 재질은 빛 옵션을 하나하나 받는 대신 `lights`로 이 묶음 하나를 참조하고, 콘텐츠는 튜닝 값으로 묶음을 채운다 (2026-12-17 사용자 요청: "편집기 뿐만 아니라 코어 요소 구조개선이 있어야돼").

- **기준:** main `54e367a` (2026-12-17)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **함께 볼 문서:** [shading.md](shading.md)(PBR 옵션), [tools/editor.md](../tools/editor.md)(렌더 모드·노을 창빛)

## 묶음

| 자리 | 값 | 펴지는 PBR 옵션 |
|---|---|---|
| `sun` | `direction`, `color`, `shadow?`, `mask?` | `lightDir`, `lightColor`, `shadow`, `lightMask` |
| `ambient?` | `sky`, `ground`, `up?` | `skyColor`, `groundColor`, `up` |
| `room?` | `map`, `maxLod`, `intensity`(공유 uniform) | `envMap`, `envMaxLod`, `envIntensity` |
| `panels?` | `PbrScreenLights` (모니터 화면·천장 등) | `screenLights` |

- `createPbrNodeMaterial`이 맨 앞에서 `resolveSceneLights`로 묶음을 낱낱의 옵션으로 편다. 그 아래(공유 키 `pbrShareKey`, 묶음 쌍둥이 재질)는 편 옵션만 보므로, 같은 값을 직접 넘긴 재질과 셰이더를 함께 쓴다. 빛을 묶음으로 옮겨도 화면과 그리기 비용은 그대로다.
- 재질 옵션에 같은 이름을 직접 주면 그것이 이긴다 (커튼의 `lightMask`, 책상·가구 `finish`의 배율 곱한 `lightColor`).
- `roomBoost`: 재질마다 방 빛을 더 받는 배율. 방 빛 세기 × 배율을 그리기마다 읽는 값이 되어 방 빛을 편집기에서 고쳐도 함께 따른다. 숫자·공유 uniform·함수(`() => number`)를 받는다. 묶음에 `room`이 없으면 쓸 수 없다.
- 툰(`createToonNodeMaterial`)도 `lights`를 받아 해 방향만 쓴다.
- `lights`도 `lightDir`도 없으면 재질을 만들 때 멈춘다.

## 쓰는 곳

| 콘텐츠 | 묶음 | 튜닝으로 뺀 값 |
|---|---|---|
| 메인 페이지 | gpu 길 `content/home/handheld/graphics/gpu/homeGpuScene.ts`의 `SceneLights`: 노을 해(창빛 가림 그림, 해 그림자), 방 빛, 판 광원(모니터 화면 둘·천장 등). 값은 `look/homeLights.ts`, 소품 배율은 `look/roomBoost.ts` (three 길 `HOME_LIGHTS`는 단계 8d에 지웠다) | `windowSun`(세기·색·방 빛·해 쪽 방향), `screenLight`(세기·판 크기·책상 번짐) |

- Sponza는 WebGPU 포팅 단계 8b부터 gpu 길만 있어 이 묶음을 쓰지 않는다. scene 층 `SceneLights`([scene.md](scene.md) "빛 묶음")를 `RenderContext.lights`에 둔다.
- 해 쪽 방향(`windowSun.direction`)은 창빛 가림 그림·그림자 카메라·창밖이 처음 한 번 읽으므로 다시 불러야 따른다 (`apply: 'reload'`).
- 책상 번짐(`screenLight.deskGlow`)은 모니터가 다음에 그릴 때 다시 물들인다.

## 새 콘텐츠

1. 장면에 `SceneLights` 하나를 만들고 튜닝 값으로 채운다. 바꿀 수 있는 값은 배열·`Vector3`·공유 uniform으로 두고 그 객체를 고쳐 넣는다 (재질이 함께 참조한다).
2. 재질마다 `lights`를 넘기고, 소품마다 다른 것은 `roomBoost`나 직접 옵션으로 준다.
