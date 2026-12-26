# 천 시뮬레이션 (lib/cloth)

<!-- 색인: 천 시뮬레이션 | `lib/cloth/`, 성긴 격자 위치 기반 동역학, 메시 천 묶기, 바람 `gust`·`flutter`, 메인 커튼·Sponza 천 -->

천을 성긴 격자로 바람에 흔들고 그 움직임을 고운 메시에 나눠 주는 `src/lib/cloth/`의 규약과 쓰는 절차를 다룬다.

- **기준:** main `f45a7b9` (2026-12-14)
- **규칙:** [rules.md](../rules.md)의 "구조"

## 한눈에

- 2026-12-14 사용자 요청("cloth sin cloth mesh 공용 모듈로 빼고 sponza 씬에도 천 메쉬에 시뮬레이션을 적용하자")으로 메인 페이지 커튼의 천 시뮬레이션(`curtainCloth.ts`)을 공용으로 뺐다. 메인 커튼 움직임은 옮기기 전과 비트까지 같다 (Node에서 0·2·5·9.5초 자리·법선 비교).
- GPU와 DOM에 의존하지 않는다. 쓰는 곳: 메인 페이지 커튼 `content/home/handheld/look/curtain.ts`([room.md](../content/home/room.md) "방"), Sponza 천 `content/sponza/graphics/sponzaCloth.ts`([sponza.md](../content/sponza.md)).

## 파일

| 자리 | 하는 일 |
|---|---|
| `cloth.ts` | `createCloth`: 성긴 격자를 위치 기반 동역학(Verlet + 거리 제약)으로 푸는 `Cloth`. `CLOTH_PHYSICS`(메인 커튼 값), `CLOTH_STEP`(1/60초) |
| `drape.ts` | `bindCloth`: 고운 점마다 격자 칸과 쌍선형 무게를 정해 두고, 격자가 옮겨 간 몫(`dx·dy·dz`)·모인 정도(`gather`)·바람 없는 자리를 나눠 준다. `turnNormals`는 고운 법선을 격자 면이 돈 만큼 돌린다 |
| `meshCloth.ts` | `createMeshCloth`: 모델의 천 메시(정점 자리만) 위에 격자를 저절로 깔아 묶는다. 바람 없는 모양이 모델 모양이다 |
| `wind.ts` | `gust`(세졌다 잦아드는 0~1), `flutter`(천을 타고 오르는 물결, 1 둘레) |
| `index.ts` | 위를 다시 내보낸다 |
| `cloth.test.ts` | 걸린 줄 고정, 앞뒤 한계·바닥, 쓰지 않는 점, 메시 천의 앞쪽만 움직이기 |

## 규약

- **천 틀 좌표:** x는 천 면에 수직(+x가 앞, 바람이 미는 쪽), y는 천 폭, z는 위. 쓰는 쪽이 제 좌표를 이 틀로 옮겨 넘기고 결과를 되돌린다. 단위는 아무것이나 되고 `metersPerUnit`(한 단위가 몇 미터)로 중력을 맞춘다.
- **격자:** `columns × rows` 칸, 점 번호는 `j × (columns + 1) + i`(j가 위로). 기본으로 맨 윗줄(`j = rows`)이 걸려 있다(`pinned`). `active`가 거짓인 점은 쓰지 않는다(메시가 덮지 않는 자리). 걸린 점에 닿지 못하는 점은 걸린 것으로 친다.
- **힘과 묶음:** 중력, 바람(면에 수직인 몫, 천에 대한 상대 속도로 `drag`), 제자리로 돌아가려는 힘(`memory`, 위아래는 `memoryUp`). 이웃 거리는 가로는 늘어남만 단단히(`slack`만큼 느슨), 대각 `shear`, 한 칸 건너 굽힘 `bend`, 걸린 점까지의 끈(제 무게에 늘어나지 않게). `bounds(x, y, z)`가 앞뒤 x 한계, `floor`가 z 바닥이다.
- **시간:** `advance(초, 바람)`은 `step`(기본 1/60초) 고정 걸음으로 따라잡고 푼 걸음 수를 돌려준다. 첫 부름과 오래 건너뛴 뒤에는 바람 없는 자리로 되돌아가고 따라잡지 않는다.
- **메시 천 (`createMeshCloth`):** 메시 점을 (y, z) 평면에 펴 `spacing` 칸 격자를 깐다. 격자 점의 앞뒤 자리는 둘레 메시 점의 무게 평균이고, 메시 점이 그 면에서 떨어진 몫(모델 주름)은 그대로 두되 천이 모이면(`gather`) 깊어진다. `front`를 주면 가장 앞에서 그 거리 안의 점만 움직인다(난간에 걸친 천의 뒤 꼬리는 그대로). 위에서 `pinBand` 안 격자 점이 걸린다. 앞뒤 한계는 바람 없는 자리에서 뒤로 `back`, 앞으로 `reach`다. `update`는 걸음을 푼 프레임에만 자리(와 법선)를 쓰고 `true`를 돌려준다.

## 쓰는 절차

1. 천 메시 자리를 천 틀로 옮긴 `Float32Array`를 만든다.
2. `createMeshCloth({ positions, spacing, metersPerUnit, back, reach, ... })` (직접 격자를 짤 때는 `createCloth` + `bindCloth`).
3. 프레임마다 `update(초, 바람, 자리, { source: 바람 없는 법선, target })`가 `true`면 자리·법선을 메시로 되돌려 쓰고 그림자를 고친다.

## 함정

- 격자 점 수가 늘면 걸린 점까지의 끈을 만드는 데 점 수의 제곱이 든다(만들 때 한 번). 천 한 장에 수백 점까지만 쓴다.
- 고운 점이 많으면 풀이보다 나눠 주기(`binding.update`, `turnNormals`)가 더 든다. Node에서 고운 점 3천·격자 약 110점 천 한 장의 한 걸음이 풀이 약 0.08ms, 나눠 주기 약 0.13ms였다.
- 바람 없는 자리로 돌아가려는 힘이 없으면 모델 주름이 시간이 지나며 평평해진다. 메시 천은 `memory`를 켜 둔다.

## 한계

- 천끼리, 천과 다른 물체의 충돌은 없다 (앞뒤 한계·바닥만).
