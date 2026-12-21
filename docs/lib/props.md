# 공용 소품 (`lib/props/`)

작은 집·등대·뾰족한 나무·둥근 나무·바위를 그림 파일 없이 three.js 기본 도형으로 짓는 낮은 폴리곤 소품이다. 작은 행성([content/planet.md](../content/planet.md) "소품")과 편집기에서 만든 씬([content/scenes.md](../content/scenes.md) "공용 소품")이 함께 쓴다 (2026-12-21 사용자 결정: 행성 소품을 어느 씬에서나 쓰게 옮긴다).

- **기준:** main `ff94738` (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js", "공용 셰이더"

| 바꿀 것 | 자리 |
|---|---|
| 종류, 이름, 바꿀 수 있는 색과 그 처음 색, 대략 높이, 파스텔 색 | `index.ts` (`PROP_KINDS`, `PROP_INFO`, `PROP_COLORS`, three.js 없음) |
| 모양, 고정 색 재질, 나무 도형 | `graphics/propShapes.ts` (`PropShapes`, `treeParts`, `PROP_LINEAR`) |
| gpu 길 모양 (three 없음) | `shapes.ts` (`propParts`, `treeShapes`, `rockShape`, `PROP_LINEAR_COLORS`, 아래 "두 그리기 길") |

## 약속

- **칸 단위:** 모양은 "칸"으로 짓고 밑동이 원점이다 (y가 위, -z가 앞). 작은 집이 약 3칸, 등대 약 5칸 높이다. 칸의 월드 크기는 쓰는 곳이 정한다 (행성 `UNIT` = 0.012, 씬 `PROP_SCALE` = 0.5).
- **색:** 파스텔 색(sRGB 16진 `PROP_COLORS`, 선형 `PROP_LINEAR`)에 PBR이라 수채화 후처리가 그 위에 얹힌다. 종류마다 바꿀 수 있는 한 색(`accent`: 집 지붕, 등대 띠·지붕, 나무 잎, 바위 몸)은 쓰는 곳이 재질을 넘긴다 (`build(kind, accent, seed)`). 그 부분의 거칠기는 `ACCENT_ROUGHNESS`(바위만 0.9, 나머지 0.8)다. 벽·문·줄기·등불은 정한 색이다.
- **재질:** 고정 색 재질은 `PropShapes`가 색·거칠기마다 한 벌을 함께 쓰고 `dispose()`로 지운다. 바꿀 색 재질은 넘긴 쪽 것이다.
- **도형:** `build`가 돌려주는 `BuiltProp`의 `dispose()`가 그 소품의 도형을 지운다. 면마다 법선을 따로 둔 낮은 폴리곤이다.
- **바위:** 정십이면체의 꼭짓점을 씨앗(`seed`, 0~999)으로 밀어 낸다. 같은 자리 꼭짓점은 같이 밀어 틈이 없다. 같은 씨앗이면 같은 모양이다.
- **집 지붕:** 행성은 id로 세 색 중 하나를 고른다 (`pickIndex`). 편집기에서 만든 씬은 종류마다 제 색 재질 하나를 함께 쓰고 재질로 바꾼다 ([content/scenes.md](../content/scenes.md) "재질").
- **나무:** `treeParts`(줄기·잎 두 도형)를 행성의 저절로 자라는 숲도 쓴다.

테스트: `src/lib/props/props.test.ts`(밑동, 바꿀 색 재질, 바위 씨앗), 행성 `planet.test.ts`.

## 두 그리기 길

gpu 길(WebGPU 포팅 단계 6, 작은 행성부터)은 `shapes.ts`로 짓는다: `propParts(kind, seed)`가 조각 목록(도형 `lib/geometry`, 재질 `'accent'` 또는 고정 색·거칠기, 소품 안 자리)을, `treeShapes(kind)`가 숲의 줄기·잎 도형을 준다. 쓰는 곳이 조각마다 `lib/scene` 메시를 단다.

- three 길 `PropShapes.build`·`treeParts`·`rockGeometry`와 같은 도형·차례·자리·색이다. 바위는 같은 난수 차례로 꼭짓점을 민다.
- 시험: `props.test.ts`가 종류마다 두 길의 조각 수·꼭짓점·자리·바꿀 색 부분을 견준다. 모양을 고치면 두 파일을 함께 고친다.

## 한계

- 그림자는 쓰는 곳이 정한다 (행성은 해 그림자에 넣고, 씬은 아직 그림자가 없다).
- 종류를 더하려면 `PROP_KINDS`·`PROP_INFO`·`build`의 갈래와, 쓰는 곳(행성 `placement.ts`의 `KIND_SPECS`, 씬 `SCENE_SHAPES`)에 함께 더한다.
