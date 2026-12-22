# 수학 (lib/math)

<!-- 색인: 수학 | `lib/math/`, `Vec3`·`Quat`·`Mat4` 튜플, `Matrix4`·`Euler`·`Color`·`Box3`·`Ray`·`Frustum`, 깊이 범위 -->

벡터·사원수·행렬 튜플 도우미와, 포팅 단계 2([plans/webgpuPort.md](../plans/webgpuPort.md))에서 three.js 수학 대신 쓰려고 넓힌 클래스들. 시뮬레이션·지오메트리·render 층이 함께 쓴다.

- **기준:** main `3ee2aaa` + 단계 2 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조"(시뮬레이션 모듈은 DOM과 GPU를 쓰지 않는다)

## 한눈에

- 값을 주고받는 기본 꼴은 튜플이다: `Vec3 = [x, y, z]`, `Quat = [x, y, z, w]`, `Mat4 = Float32Array`(열 우선 16개). 함수형 도우미(`add`·`quatMultiply`·`mat4Multiply`·`mat4PerspectiveZO`…)는 `math.ts`에 있다.
- 클래스는 한 값을 여러 번 고치는 계산(빌더·곡선·카메라 행렬)에서 배열을 새로 만들지 않으려고 둔다. 식과 기본값은 three.js와 같다 (결정 N5, 시험 `classes.test.ts`가 three판이 낸 값과 견준다. WebGPU 포팅 단계 8e부터는 지우기 전 기록값). 옮긴 콘텐츠의 계산이 같은 값을 낸다.
- DOM·GPU를 쓰지 않는다 (`src/layers.test.ts`). gpu 층을 가져오지 않는다.
- 모두 `lib/math`(`index.ts`)에서 가져온다. 예전 경로 `lib/math/math`도 그대로다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `math.ts` | 튜플 꼴과 함수형 도우미 |
| `vector.ts` | `Vector2`·`Vector3`: 고쳐 쓰는 벡터 (`applyMatrix4`·`transformDirection`·`angleTo`…) |
| `matrix4.ts` | `Matrix4`(원소는 `Float64Array`), 깊이 범위 `DepthRange`, `quatFromRotationMatrix` |
| `euler.ts` | `Euler`(라디안, 축 순서 여섯), `eulerFromQuat` |
| `color.ts` | `Color`, `srgbToLinear`·`linearToSrgb` |
| `bounds.ts` | `Box3`(축 정렬 상자)·`Sphere`(경계 구) |
| `ray.ts` | `Ray`, `inverseViewProjection` |
| `frustum.ts` | `Frustum`·`Containment` (단계 2에서 `lib/culling`에서 옮겼다. [culling.md](culling.md)) |
| `random.ts` | `createRandom`: 늘 같은 32비트 난수 |

## 규약

- **열 우선:** `Matrix4.elements`는 열 우선이고 `Mat4`·WGSL `mat4x4f`·three `Matrix4.elements`와 같은 차례다. `set(...)`만 손으로 적기 쉽게 행 우선으로 받는다. GPU에 올릴 때 `toArray(float32Array, offset)`.
- **깊이 범위 `DepthRange`:** `webgpu`는 클립 z가 0~w, `webgl`은 −w~w다. `makePerspective`·`makeOrthographic`의 기본은 `webgpu`. `Frustum.setFromMatrix`의 기본은 `webgl`(옛 three 길 컬링 때 정했다)이라, render 층 카메라 행렬이면 `'webgpu'`를 준다. 다르게 주면 가까운 면이 어긋난다.
- **뷰 행렬:** `makeView(eye, target, up)`은 카메라 뷰 행렬(`mat4LookAt`과 같다). `lookAt`은 three처럼 회전만 바꾸고 물체의 −Z가 target을 보게 한다.
- **인스턴스 행렬:** `Matrix4.writeComposed(out, offset, t, q, s)`가 이동·회전·크기 행렬을 배열 자리에 바로 쓴다 (프레임마다 객체를 만들지 않는다).
- **오일러 각:** 축 순서 이름은 three와 같다 (`XYZ`면 행렬 곱 X·Y·Z). `toQuaternion`·`setFromQuaternion`·`setFromRotationMatrix`.
- **색:** `r`·`g`·`b`는 늘 선형 작업 공간 값이다. 기본 공간은 three(색 관리 켬)와 같다: hex 수·CSS 글(`#rgb`·`#rrggbb`·`rgb()`)은 sRGB, `setRGB`·`setHSL`·`getHSL`은 선형. uniform에는 `toArray`로 선형 값을 넣는다. 이름 색(`'teal'`)은 받지 않는다.
- **광선:** 방향은 늘 정규화한다. 교차는 거리 `t`(>= 0) 또는 `null`. `setFromCamera(ndcX, ndcY, (투영 × 뷰)의 역, depth)`. 삼각형 앞면은 반시계로 보이는 쪽이고 `cullBack`이면 뒷면을 거른다.

## 함정·한계

- 사원수 클래스는 없다. 사원수는 튜플(`Quat`)과 `math.ts`의 함수다.
- `Matrix4.decompose`는 비뚤어진(shear) 행렬에서 회전이 어긋난다.
- `Box3.applyMatrix4`는 여덟 모서리를 다시 감싸므로 돌리면 커진다.
