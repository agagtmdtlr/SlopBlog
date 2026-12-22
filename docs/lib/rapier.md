# 물리 엔진 Rapier (lib/rapier)

<!-- 색인: 물리 엔진 Rapier | `lib/rapier/`, `@dimforge/rapier3d`(WASM), `PhysicsWorld`, 고정 간격·보간, `ctx.own`으로 풀기 -->

강체 물리 엔진 Rapier(`@dimforge/rapier3d`, Rust를 WASM으로 감싼 공식 JS 바인딩)를 실행 틀의 고정 간격·보간에 붙이는 `src/lib/rapier/`의 규약과 쓰는 절차.

- **기준:** main `2d86df0` (2026-12-14)
- **규칙:** [rules.md](../rules.md)의 "컨셉"(런타임 라이브러리 예외), "구조"

## 한눈에

- 유일하게 허락한 런타임 라이브러리다 (2026-12-14 사용자 결정. 그때 함께 있던 three.js는 2026-12-22 WebGPU 포팅 단계 8에 지웠다). `@dimforge/rapier3d`는 `lib/rapier/`에서만 가져온다 (`layers.test.ts`). 판은 `package.json`에 정확히 고정한다 (지금 0.21.0).
- DOM과 GPU를 쓰지 않는 상태 모듈이다. 쓰는 곳: 상자 쌓기 `content/box-stack/` ([content/boxStack.md](../content/boxStack.md)).
- **불러오기:** 비-compat 패키지라 `.wasm`(3.08MB, gzip 약 1.19MB)이 따로 나가고 JS는 약 290KB(gzip 52KB)다. Vite 8은 플러그인 없이 `.wasm`을 최상위 import로 묶는다. 이 모듈을 정적으로 가져온 콘텐츠만 받고, 등록부(`CONTENT_LOADERS`)의 지연 로드가 WASM 준비까지 기다리므로 `create`는 동기로 둔다.

## 구조

| 이름 | 하는 일 |
|---|---|
| `RAPIER` | 패키지 전체 (`World`, `RigidBodyDesc`, `ColliderDesc`, `EventQueue` …). 콘텐츠는 이것으로 몸과 콜라이더를 만든다 |
| `PhysicsWorld` | `World` 하나와 보간할 몸 목록. `add(bodyDesc, ...colliderDescs)`·`track(body)`가 번호를 돌려준다 |
| `step(dt)` | 지난 자세를 남기고 `World.step()` 뒤 새 자세를 읽는다. `dt`가 바뀌면 `World.timestep`도 맞춘다 |
| `pose(i, alpha)` | 지난 걸음과 이번 걸음 사이 자세 `{ position, rotation }` (자리는 선형, 회전은 `quatNlerp`) |
| `snap(i)` | 몸을 순간 이동시킨 뒤 지난 자세도 맞춰 보간이 끌리지 않게 한다 |
| `dispose()` | `World.free()`. 두 번 불러도 된다 |

## 쓰는 법

1. 콘텐츠의 상태 코드(`world.ts`)에서 `new PhysicsWorld(gravity)`를 만들고, 움직이지 않는 땅은 `world.createCollider`로, 움직이는 몸은 `add`로 넣는다.
2. `fixedStep(dt)`에서 `step(dt)`. 실행 틀 기본 간격은 120Hz라 물리가 무거우면 `ctx.clock.setFixedStep(1 / 60)`으로 줄인다.
3. `render(alpha)`에서 `pose(i, alpha)`를 `graphics/` 층에 넘긴다. 몸이 많으면 `InstancedMesh` 행렬로 쓴다.
4. WASM 메모리는 GC가 풀지 않는다. 세계를 `ctx.own`에 맡기거나 새로 만들 때 옛 것을 `dispose()`한다.
5. 충돌 알림이 필요하면 콜라이더에 `setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)`를 켜고 `new RAPIER.EventQueue(true)`를 `world.step(queue)`에 넘겨 `drainCollisionEvents`로 읽는다 (아직 `PhysicsWorld`에 창구가 없다. 처음 쓰는 콘텐츠가 더한다).

## 함정·한계

- **JS 접착 코드가 두 벌:** 패키지는 `rapier_wasm3d_bg.js`와 `.wasm`이 서로를 가리킨다. 한쪽만 다른 길로 불리면 WASM이 엉뚱한 힙을 보고 `Cannot set properties of undefined`로 죽는다. 그래서 개발 서버는 미리 굽지 않고(`optimizeDeps.exclude`), Vitest는 둘 다 변환한다(`test.server.deps.inline`) (`vite.config.ts`).
- **진입 경로:** 패키지에 `main`·`exports`가 없어 Vitest가 이름으로 찾지 못한다. `@dimforge/rapier3d/rapier.js`를 바로 가져온다. Node가 WASM 모듈 가져오기를 실험 기능이라 경고하지만 테스트는 돈다.
- **결정성:** 기본 빌드는 같은 기기에서만 같은 결과다. 기기 사이에 같아야 하면 `@dimforge/rapier3d-deterministic`(조금 느림)으로 바꾼다.
- **비용:** 몸마다 `translation()`·`rotation()`이 WASM을 부른다. 수백 개까지는 괜찮고(Node에서 상자 500개 스텝당 약 0.2ms, 2000개 약 1.9ms), 더 많으면 묶어 읽는 길을 찾는다.
- 공용 천(`lib/cloth`)과 초원 충돌(`lib/physics`)은 Rapier를 쓰지 않는다. Rapier 0.21에 소프트 바디(천·줄)가 생겼지만 아직 시험하지 않았다.
