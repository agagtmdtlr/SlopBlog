# 시야 절두체 컬링 (lib/culling)

<!-- 색인: 시야 절두체 컬링 | `lib/culling/`, `Frustum`, `ChunkGrid` -->

많은 객체 중 카메라 시야에 드는 것만 골라 한 번의 인스턴스 그리기로 그리게 하는 `src/lib/culling/`의 규약과 쓰는 절차를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "구조"

## 한눈에

- 객체 단위 컬링(옛 three.js `frustumCulled`, render 층의 노드 고르기)은 인스턴스 하나하나를 거르지 못한다. 그래서 구를 격자 칸으로 묶어 칸 단위로 거르고, 보이는 구간만 인스턴스 버퍼에 모은다.
- GPU와 DOM에 의존하지 않는다. 쓰는 곳은 구체 들판·홀로그램 들판의 `content/spheres/graphics/gpu/spheresGpuScene.ts`(구는 구간째 복사, 도형은 여러 메시를 감싸는 구로 한 격자에 묶고 종류별 버퍼에 나눠 담기)다 ([content/spheres.md](../content/spheres.md)).

## 파일

| 자리 | 하는 일 |
|---|---|
| `frustum.ts` | `lib/math/frustum.ts`의 `Frustum`을 다시 내보낸다 (단계 2에서 옮겼다, [math.md](math.md)). 투영 × 뷰 행렬에서 면 여섯 개를 뽑고(`setFromMatrix`, render 층 카메라 행렬이면 깊이 범위 `'webgpu'`), 상자(`containsBox` → `Containment.Outside`·`Inside`·`Partial`, `intersectsBox`)와 구(`intersectsSphere`)를 검사한다 |
| `chunkGrid.ts` | `ChunkGrid`: 구를 격자 칸으로 묶어 칸 단위로 거른다. `VisibleRanges`: 보이는 연속 구간 목록과 수 |
| `index.ts` | 위를 다시 내보낸다 |
| `culling.test.ts` | 면 뽑기, 상자·구 검사, 칸 컬링 = 하나씩 검사한 결과, 구간 합치기, 빈 입력 |

## 규약

- **행렬:** 열 우선 16개(`lib/math`의 `Mat4`, three.js `Matrix4.elements`와 같다), 기본은 WebGL 클립 공간(z가 -w~w), render 층 행렬이면 `'webgpu'`(0~w). 면은 `(nx, ny, nz, d)`이고 법선은 안쪽을 향하며 정규화돼 있다. 점 p가 안쪽이면 `n·p + d >= 0`이다.
- **구 배열:** 구마다 `(x, y, z, 반지름)` 4개의 `Float32Array`.
- **정렬:** `ChunkGrid`는 만들 때 구를 칸 순서로 다시 늘어놓는다(세는 정렬). 정렬한 배열은 `spheres`, 정렬 자리 → 원래 번호는 `order`다. 구에 딸린 값(색 등)은 쓰는 쪽이 `order`로 같은 순서로 늘어놓는다.
- **칸:** 한 변은 만들 때 정하고 빈 칸은 버린다. 칸 상자는 그 칸 구들의 반지름까지 감싼다.
- **거르기 `cull(frustum, ranges)`:** 칸 상자가 밖이면 건너뛰고, 통째로 안이면 그 칸 구간을 그대로, 걸치면 구를 하나씩 본다. 결과는 정렬 배열 안의 `(시작, 개수)` 구간이고 붙은 구간은 합친다. 돌려주는 값은 보이는 구 수다. `VisibleRanges`는 프레임마다 다시 써서 새로 만들지 않는다.

## 쓰는 절차

1. 객체를 경계 구로 나타낸 `Float32Array`로 `new ChunkGrid(spheres, cellSize)`.
2. 딸린 값을 `grid.order` 순서로 늘어놓는다.
3. 그리는 쪽(`graphics/`)에서 동적 인스턴스 버퍼(`DynamicDrawUsage`)를 구 수만큼 잡는다.
4. 프레임마다 투영 × 뷰 행렬로 `frustum.setFromMatrix(m)`, `grid.cull(frustum, ranges)` 뒤 구간마다 `TypedArray.set(subarray)`로 버퍼 앞쪽에 모은다. `addUpdateRange(0, 쓴 길이)`로 그 범위만 올리고 `instanceCount`를 보이는 수로 둔다. 행렬이 지난번과 같으면 건너뛴다.
5. 그 메시의 `frustumCulled`는 끈다.

**칸 크기:** 작으면 칸 검사가, 크면 걸친 칸의 구 하나씩 검사가 는다. 시야 끝 거리의 1/7~1/5쯤이 알맞다 (구 30만 개, 시야 끝 450에서 64~96이 가장 빨랐고 한 번 거르기 0.6 ms). 구체 들판은 튜닝 `field.cellSize`(기본 64)로 둔다.

## 함정·한계

- 구 검사는 면마다 따로 봐서 절두체 모서리 근처에서는 안 보이는 구도 보인다고 할 수 있다 (덜 거를 뿐 잘못 지우지는 않는다).
- 칸은 균일 격자 한 층뿐이다. 공간이 아주 넓고 성기면 칸 수가 는다. 그때는 칸을 묶는 위 단계(옥트리)를 더한다.
- 움직이는 객체는 칸을 다시 만들어야 한다 (만들 때 한 번 정렬). 움직임이 칸보다 작으면 칸 상자를 그만큼 넓혀 두는 방법도 있다.
- 다른 객체에 가려진 객체는 거르지 않는다 (오클루전 컬링 없음).
