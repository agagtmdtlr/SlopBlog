# 공용 소품 (`lib/props/`)

<!-- 색인: 공용 소품 | `lib/props/`, 집·등대·나무·바위, `propParts`, `treeShapes`, 바꿀 색 `accent`, 칸 단위 -->

작은 집·등대·뾰족한 나무·둥근 나무·바위를 그림 파일 없이 기본 도형(`lib/geometry`)으로 짓는 낮은 폴리곤 소품이다. 작은 행성([content/planet/objects.md](../content/planet/objects.md) "소품")과 편집기에서 만든 씬([content/scenes.md](../content/scenes.md) "공용 소품")이 함께 쓴다 (2026-12-21 사용자 결정: 행성 소품을 어느 씬에서나 쓰게 옮긴다).

- **기준:** main `ff94738` (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "WebGPU", "공용 셰이더"

| 바꿀 것 | 자리 |
|---|---|
| 종류, 이름, 바꿀 수 있는 색과 그 처음 색, 대략 높이, 파스텔 색 | `index.ts` (`PROP_KINDS`, `PROP_INFO`, `PROP_COLORS`, three.js 없음) |
| 모양, 나무 도형, 바위, 선형 색 | `shapes.ts` (`propParts`, `treeShapes`, `rockShape`, `PROP_LINEAR_COLORS`, 아래 "모양") |

## 약속

- **칸 단위:** 모양은 "칸"으로 짓고 밑동이 원점이다 (y가 위, -z가 앞). 작은 집이 약 3칸, 등대 약 5칸 높이다. 칸의 월드 크기는 쓰는 곳이 정한다 (행성 `UNIT` = 0.012, 씬 `PROP_SCALE` = 0.5).
- **색:** 파스텔 색(sRGB 16진 `PROP_COLORS`, 선형 `PROP_LINEAR_COLORS`)에 PBR이라 수채화 후처리가 그 위에 얹힌다. 종류마다 바꿀 수 있는 한 색(`accent`: 집 지붕, 등대 띠·지붕, 나무 잎, 바위 몸)은 쓰는 곳이 재질을 단다 (조각의 재질이 `'accent'`). 그 부분의 거칠기는 `ACCENT_ROUGHNESS`(바위만 0.9, 나머지 0.8)다. 벽·문·줄기·등불은 정한 색이다.
- **재질:** 고정 색 조각은 색·거칠기 값만 준다. 재질은 쓰는 곳이 짓고 함께 쓴다 (행성은 색끼리 한 벌).
- **도형:** 면마다 법선을 따로 둔 낮은 폴리곤이다 (색인 없는 도형).
- **바위:** 정십이면체의 꼭짓점을 씨앗(`seed`, 0~999)으로 밀어 낸다. 같은 자리 꼭짓점은 같이 밀어 틈이 없다. 같은 씨앗이면 같은 모양이다.
- **집 지붕:** 행성은 id로 세 색 중 하나를 고른다 (`pickIndex`). 편집기에서 만든 씬은 종류마다 제 색 재질 하나를 함께 쓰고 재질로 바꾼다 ([content/scenes.md](../content/scenes.md) "재질").
- **나무:** `treeShapes`(줄기·잎 두 도형)를 행성의 저절로 자라는 숲도 쓴다.

테스트: `src/lib/props/props.test.ts`(밑동, 바꿀 색 재질, 바위 씨앗), 행성 `planet.test.ts`.

## 모양

`shapes.ts`로 짓는다: `propParts(kind, seed)`가 조각 목록(도형 `lib/geometry`, 재질 `'accent'` 또는 고정 색·거칠기, 소품 안 자리)을, `treeShapes(kind)`가 숲의 줄기·잎 도형을, `rockShape(seed)`가 바위를 준다. 쓰는 곳이 조각마다 `lib/scene` 메시를 단다. three.js로 짓던 짝은 WebGPU 포팅 단계 8c에서 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)).

## 한계

- 그림자는 쓰는 곳이 정한다 (행성은 해 그림자에 넣고, 씬은 아직 그림자가 없다).
- 종류를 더하려면 `PROP_KINDS`·`PROP_INFO`·`propParts`의 갈래와, 쓰는 곳(행성 `placement.ts`의 `KIND_SPECS`, 씬 `SCENE_SHAPES`)에 함께 더한다.
