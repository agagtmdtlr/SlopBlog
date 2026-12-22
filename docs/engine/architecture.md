# 엔진·콘텐츠 계층

실행 틀(`src/runtime/`)과 콘텐츠(`src/content/`)·모듈(`src/lib/`)의 계층, 둘이 만나는 약속, 새 콘텐츠를 더하는 절차와 실행 구조 결정 R.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js"

## 한눈에

콘텐츠는 플레이 방식과 상관없이 실행 틀 하나 위에서 돈다. 실행 틀은 프레임 고리·시계·놀이 상태·원시 입력·렌더러만 갖고, 콘텐츠가 그래픽 층·조작·화면 같은 모듈을 골라 조합한다. 메인 페이지도 진입 콘텐츠 `home`으로 같은 틀에서 돈다.

```
main.ts ── content/index.ts (CONTENT_LOADERS, 연 콘텐츠만 내려받음) ── content/<id>/index.ts (ContentDefinition)
   │                                                                  └ 고른 모듈: runtime/controls/, runtime/ui/playScreen.ts, lib/…
   └── runtime/app.ts (실행 틀) ── loop.ts (프레임 진행), session.ts (놀이 상태), input.ts (원시 입력),
                                  render/renderer.ts (Graphics 구현), physics/ (고정 간격·박자)
```

| 콘텐츠 | 한 줄 | 문서 |
|---|---|---|
| `home` (`content/home/`) | 진입 콘텐츠. 책상 위 3D 장면을 `draw`로 직접 그리고, 다른 콘텐츠를 위에 덮는 틀로 연다 | [content/home.md](../content/home.md) |
| `meadow` | 바람 부는 초원, 1인칭 걷기. 모르는 id의 대신(`FALLBACK_CONTENT`) | [content/meadow.md](../content/meadow.md) |
| `spheres`, `holo` (`content/spheres/`, `spheres/holo/`) | 수십만 개 구를 나는 씬과, 같은 배치를 다른 음영으로 그리는 파생 씬 | [content/spheres.md](../content/spheres.md) |
| `sponza` | glTF Sponza 아트리움을 PBR로 나는 씬 | [content/sponza.md](../content/sponza.md) |
| `train` | 초원에 멈춘 기차를 고정 카메라로 내려다보는 씬 (조작 없음) | [content/train.md](../content/train.md) |
| `giant-hand` | 원화 구도를 큐브와 지형으로 잡는 고정 카메라 씬 | [content/giantHand.md](../content/giantHand.md) |
| `box-stack` | 쌓인 상자를 공으로 무너뜨리는 Rapier 시험 씬 | [content/boxStack.md](../content/boxStack.md) |
| `sausage` | 접시 위 소시지 캐릭터를 돌려 보고 찌르고 몸짓을 시키는 씬 | [content/sausage.md](../content/sausage.md) |
| `overgrown` | 돌·통나무·식물과 한 몸이 된 게임기의 풀밭 섬 | [content/overgrown.md](../content/overgrown.md) |
| `planet` | 땅 높낮이를 편집기 붓으로 고치는 작은 구 행성 디오라마 | [content/planet.md](../content/planet.md) |

## 계층과 가져오기 규칙

| 계층 | 폴더 | 담는 것 | 모르는 것 |
|---|---|---|---|
| 실행 틀 | `src/runtime/` | `app.ts`(실행 틀), `loop.ts`, `session.ts`, `content.ts`(약속), `frame.ts`(카메라·빛 타입), `owned.ts`(정리 목록), `input.ts`, `physics/`(`FixedStepper`, `Ticker`), `render/`(렌더러, `Graphics`, `NoGraphics`), `ui/notice.ts`·`ui/screenCard.ts`. 콘텐츠가 고르는 모듈 `controls/`, `ui/playScreen.ts` | 어떤 콘텐츠가 있는지, 무엇을 그리는지, 어떤 조작을 쓰는지 |
| 모듈 | `src/lib/` | 콘텐츠가 골라 쓰는 것: 나는 카메라(`camera/`), 캐릭터 몸·걸음(`character/`), 텔레비전 모양(`tv/`), 벡터·행렬·난수(`math/`), 충돌(`physics/`), 주소·콘텐츠 틀(`contentFrame/`), 링크 지도(`linkMap/`), 셰이더(`shading/`), 튜닝·기록 등 | 실행 틀 안(약속 타입 `runtime/frame`·`runtime/content`의 `import type`만), 콘텐츠 |
| 콘텐츠 | `src/content/<id>/` | `index.ts`(정의), `world.ts`·`objects/`(상태, GPU·DOM 없음), `graphics/`(three.js 층), `shaders/`(TSL), `tuning.*`, 배치 파일 | 다른 콘텐츠 |

`src/layers.test.ts`(`npm run test:only layers`)가 검사한다.

- `runtime/`은 `content/`를 가져오지 않는다.
- 콘텐츠끼리 가져오지 않는다. 등록부 `content/index.ts`만 모두를 가져온다. 메인 페이지는 등록부와 `main.ts`(로딩 화면 `bootCover.ts`), 추상화 보기만 가져온다.
- `lib/`(테스트 포함)은 `runtime/`·`content/`를 가져오지 않는다. 예외는 약속 타입의 `import type`뿐이다.
- three.js는 `runtime/render/`, `runtime/app.ts`, `lib/shading/`, 경로에 `/graphics/`가 든 파일, `*Graphics.ts`에서만 가져온다 (편집기와 추상화 보기는 three.js를 가져오지 않는다, WebGPU 포팅 단계 7).
- DOM·three.js를 쓰지 않는 상태 코드: `runtime/session.ts`, `loop.ts`, `controls/walkFly.ts`, `runtime/physics/`, `lib/math|physics|rapier|character|camera/`, `lib/tv/tvShape.ts`.
- Rapier(`@dimforge/rapier3d`)는 `lib/rapier/`에서만 가져온다.
- 편집기(`editor/`)와 추상화 보기(`layout/`)의 규칙은 [tools/editor.md](../tools/editor.md), [tools/abstractView.md](../tools/abstractView.md).

### 주소 (`lib/contentFrame/index.ts`)

- 콘텐츠는 `?content=<id>`로 연다 (결정 R2). 없으면 메인 페이지(`HOME_CONTENT_ID` = `home`). 주소를 읽고 만드는 곳은 모두 `contentIdOf`, `contentHref`, `isContentUrl`, `homeHrefOf`를 쓴다.
- 옛 `?scene=<id>`는 같은 id로 읽고, `main.ts`가 `modernizeContentUrl`로 주소창을 `?content=<id>`로 고친다 (`history.replaceState`, 다른 쿼리·순서·값 없는 `&edit`는 그대로). 옛 `?game=`은 지우고 메인 페이지를 연다.
- 등록부(`CONTENT_LOADERS`)는 id마다 내려받는 함수다. 키와 정의의 `id`가 같고 id가 주소에 쓸 수 있는 꼴(`a-z0-9`와 `-`)이다 (`content/index.test.ts`). 모르는 id는 `FALLBACK_CONTENT`(`meadow`)로 연다.
- 메인 페이지에서 연 콘텐츠는 위에 덮는 iframe(`lib/contentFrame/overlay.ts`)에서 `main.ts`가 다시 돈다. 틀 안의 "메인으로" 링크는 `routeHomeLinksToParent`가 부모에 알린다 ([content/home.md](../content/home.md)).

## 실행 틀

`runtime/app.ts`의 `App`.

- `await App.create(canvas, definition)`: 첫 콘텐츠의 `graphics`(`GraphicsOptions`)대로 렌더러를 한 번 만들고 원시 입력(`createDomInput`)을 잇는다. WebGPU도 WebGL2도 없거나 렌더러를 만들지 못하면 실패 안내(`ui/notice.ts`, `#screen`에 단추 없이)를 띄우고 `null`. `optional`이면 안내 없이 `NoGraphics`(그리지 않음, `webgpu`는 `null`)로 연다. WebGPU 장치 손실과 `ctx.onError`도 같은 안내를 띄우고 고리를 멈춘다 (gpu 길의 장치 손실은 먼저 장치를 다시 얻어 이어 그리고, 못 하면 "그래픽 장치와 연결이 끊겼습니다", [lib/render.md](../lib/render.md) "장치 손실").
- `main.ts`가 캔버스를 고른다: 씬은 페이지 전체의 `#game`, 메인 페이지는 새로 만든 캔버스(제 무대 안에 둔다).
- **시계:** `FixedStepper`, 기본 `DEFAULT_FIXED_STEP_SECONDS` = 1/120초, 한 프레임 상한 `MAX_FRAME_SECONDS` = 0.1초(넘는 시간은 버린다). 콘텐츠가 `ctx.clock.setFixedStep(초)`로 바꾸고, 콘텐츠를 바꾸면 기본값으로 돌아간다. 느린 박자는 간격을 늦추지 말고 `physics/ticker.ts`의 `Ticker`로 고정 걸음을 센다 (`advance(dt)`가 찬 박자 수, `progress`가 다음 박자까지 비율).
- **놀이 상태와 입력:** `PlaySession` 하나를 콘텐츠를 바꿔도 계속 쓴다. 실행 틀의 구독이 가장 먼저라, `playing`·`paused`로 갈 때 모듈보다 앞서 `input.clear()`하고 `playing`이면 캔버스에 포커스를 준다. 탭이 가려지면(`visibilitychange`) 멈춘다.
- **프레임:** rAF마다 `ContentLoop.advance`(아래 차례) 뒤, `render`가 있으면 `resizeToDisplay` → `render(alpha)` → `Renderer.render(view, aspect)`, 없으면 `draw?()`. 공용 프로파일러가 프레임·GPU 시간을 잰다 ([lib/profiler.md](../lib/profiler.md)).
- `App.load(definition)`: 지금 콘텐츠의 `dispose?()` → 정리 목록(`ctx.own`) 끊기 → `Renderer.resetContent()`(층·후처리·하늘 상자 지움) → 플레이 중이면 멈춤 → 고정 간격 기본값 → 새 콘텐츠 `create`. 렌더러는 그대로 쓴다 (`definition.graphics`는 처음 것만 읽는다). 놀이 상태는 처음 시작한 뒤로 `ready`로 돌아가지 않는다.
- 개발 서버에서는 `window.__content`에 콘텐츠의 `debug`와 `id`, `app`, `input`, `session`, `getState`를 둔다. 다시 올리기: `__content.app.load(await (await import('/src/content/index.ts')).loadContent('meadow'))`.
- 조작 방식(키 배치, 포인터 잠금)과 시작·멈춤 화면은 모른다 (결정 R4).

## 실행 틀과 콘텐츠의 약속

`runtime/content.ts`.

- `ContentDefinition { id, graphics?, engines?, preload?(engine), create(ctx) }`: 콘텐츠마다 하나. `id`는 주소 값. `graphics`는 바라는 렌더러(`antialias` 기본 `true`, `powerPreference` 기본 `'high-performance'`, `optional`: WebGL2가 없어도 열기). `engines`는 그릴 수 있는 길(기본 `['three']`, 첫 값이 기본, 주소 `?engine=`으로 고른다, `runtime/engine.ts`)이고 `preload`는 `create` 전에 고른 길의 그림 코드만 받는다 (WebGPU 포팅 공존 기간, [plans/webgpuPort.md](../plans/webgpuPort.md) N6).
- `RuntimeContext`: `canvas`, `graphics`(아래 "그래픽 등록"), `engine`(이번에 그리는 길 `three`·`gpu`), `input`([input.md](input.md)), `clock`, `session`, `onError(error)`(비동기 불러오기 실패: 안내를 띄우고 멈춘다), `own(item)`(정리 목록, `runtime/owned.ts`: `dispose()`가 있는 것이나 끊는 함수를 받아 그대로 돌려준다). 길잡이는 `ctx`에 없고 콘텐츠가 고르는 모듈이다 (`lib/linkMap`, `lib/contentFrame`).
- `ContentInstance`: 놀이 상태 말고는 콘텐츠가 다 가진다. 실행 틀이 프레임마다 부르는 차례(`runtime/loop.ts`):
  1. 플레이 중이면 `beforeStep?(seconds)`: 고정 걸음 전에 한 번. 조작 모듈을 읽어 시점을 돌리고 이동 방향을 정한다 (그래야 조작이 한 프레임 늦지 않는다).
  2. 플레이 중이면 `fixedStep?(dt)`를 `clock` 간격으로 여러 번.
  3. `update(seconds, alpha)`: 멈춘 동안에도. 카메라 따라가기, 소리, 패널 같은 프레임 단위 일. 플레이 중인지는 `ctx.session.playing`.
  4. `render?(alpha)`가 돌려준 `FrameView`를 렌더러가 층에 넘기고 그린다. `render`가 없으면 층을 그리지 않고 `draw?()`를 부른다: 콘텐츠가 `graphics.webgpu`로 제 장면을 직접 그린다 (메인 페이지). 움직인 것이 없으면 그리지 않아도 되고, 캔버스에는 마지막 그림이 남는다.
  - `dispose?()`: 떠날 때. `ctx.own`에 맡기지 않은 것만 끊는다. 맡긴 것은 그다음 실행 틀이 넣은 반대 차례로 끊고(하나가 던져도 나머지를 끊고 첫 오류를 던진다), `graphics`에 등록한 것도 실행 틀이 지운다. 지금 콘텐츠(`home`·`meadow`·`spheres`·`holo`·`sponza`)는 모두 `own`으로 맡겨 `dispose`가 없다.
  - `debug`: 개발 서버의 `window.__content`에 더할 제 상태 (초원은 `world`, `camera`).

## 놀이 상태

`runtime/session.ts`의 `PlaySession`. DOM 없이 테스트한다 (`session.test.ts`).

```
ready ──start──▶ playing ──finish──▶ over ──reset──▶ ready
                  pause ⇅ resume
                  paused
```

- `start`·`pause`·`resume`·`finish`·`reset`은 정해진 상태에서만 바꾸고 바꿨으면 `true`. `play()`는 지금 상태에서 플레이로 간다 (`over`면 reset 뒤 시작). 시작 화면 단추가 쓴다.
- `subscribe`는 바뀔 때마다 등록한 차례로 부르고, 끊는 함수를 돌려준다.
- 멈추는 곳: 탭 가림(실행 틀), Esc·일시 정지 버튼(화면 모듈), 포인터 잠금 풀림(조작 모듈), 콘텐츠 틀이 덮을 때(메인 페이지).
- 씬 넷은 `over`로 가지 않는다. 메인 페이지는 시작 화면 없이 `create`에서 바로 `start`하고, 탭에서 돌아오면 스스로 `resume`한다 (덮여 있지 않을 때).

## 콘텐츠가 고르는 모듈

| 모듈 | 파일 | 하는 일 |
|---|---|---|
| 걷기·나는 조작 | `runtime/controls/walkFly.ts`(읽기, DOM 없음), `walkFlyControls.ts` | 원시 입력을 `Controls`로. 포인터 잠금 ([input.md](input.md)) |
| 시작·멈춤 화면 | `runtime/ui/playScreen.ts` (`PlayScreen`, 글 `WALK_SCREEN_TEXT`) | 놀이 상태마다 `#screen` 카드 글·단추, Esc 멈춤. "메인으로"(`#screen-home`)도 이 카드에 있다 |
| 나는 카메라 | `lib/camera/flyCamera.ts` (`FlyCamera`) | 중력 없는 1인칭 비행 (위쪽 +Y). `spheres`·`holo`·`sponza` |
| 도는 카메라, 끌기·누르기 | `lib/camera/orbitCamera.ts` (`OrbitCamera`), `runtime/controls/pointerControls.ts` (`PointerControls`) | 한 점을 돌려 보고 바퀴로 다가간다. 포인터를 잠그지 않는다. `sausage` |
| 캐릭터 몸·걸음, 텔레비전 모양 | `lib/character/`, `lib/tv/` | 초원이 플레이어 몸(`Player`)과 하늘 텔레비전에 쓴다 ([lib/character.md](../lib/character.md)) |
| 수학·충돌 | `lib/math/`, `lib/physics/collision.ts` | 벡터·사원수·행렬, 씨앗 난수(`createRandom`), 구·상자·캡슐·땅 충돌 |
| 물리 엔진 | `lib/rapier/` (`PhysicsWorld`) | Rapier 강체 물리를 고정 간격·보간에 붙인다. 상자 쌓기 ([lib/rapier.md](../lib/rapier.md)) |
| 길잡이 | `lib/contentFrame/`, `lib/linkMap/` | 주소, 콘텐츠 틀, 링크 지도 (메인 페이지) |

씬 넷은 `create`에서 `PlayScreen`과 `WalkFlyControls`를 만들고 `beforeStep`에서 `controls.read()`한다. 조작·화면 모듈은 원시 입력·놀이 상태·화면 카드에 기대므로 `lib/`이 아니라 `runtime/` 안에 둔다.

### 그래픽 등록

`runtime/render/graphics.ts`의 `Graphics`. 구현과 그리기 순서는 [rendering.md](rendering.md), three.js가 맡는 것과 실행 틀·콘텐츠가 맡는 것의 나눔은 [rendering.md](rendering.md) "three.js와 우리 코드의 경계".

| 창구 | 하는 일 |
|---|---|
| `setSkybox(faces)` | 먼 배경 큐브맵의 여섯 면 캔버스(+X, -X, +Y, -Y, +Z, -Z). `null`이면 배경색만 |
| `addLayer(layer)` | `RenderLayer { object, update(view), prepare?(renderer), dispose?, overlay? }`를 배경 다음에 더한 순서대로 그린다. `prepare`는 `update` 다음, 메인 패스 전(제 렌더 타깃을 먼저 그릴 때). `overlay`는 후처리 뒤에 화면에 바로 |
| `setScreenPasses(passes)` | 화면 전체 후처리 모듈(`lib/shading/post`)을 순서대로. 빈 배열이면 끈다. 빠진 모듈과 콘텐츠를 바꿀 때의 모듈은 렌더러가 `dispose`한다 ([lib/screenPass.md](../lib/screenPass.md)) |
| `canvas`, `viewProjection()` | 편집기 창구: 그리는 캔버스와 지난 프레임의 투영 × 뷰 행렬(열 우선 16개, 그리기 전 `null`) ([tools/editor.md](../tools/editor.md)) |
| `webgpu` | 직접 그리는 콘텐츠용 `WebGPURenderer`. `NoGraphics`·gpu 길이면 `null` |
| `gpu` | gpu 길(`?engine=gpu`)의 gpu 층 창구 `GpuContext` ([lib/gpu.md](../lib/gpu.md)). 장치를 다시 얻으면 바뀐다. three 길이면 `null` |
| `renderContext` | gpu 길의 render 층 창구 `RenderContext` ([lib/render.md](../lib/render.md)): 재질 타입 등록, `addScene`, 기능 켜기. 콘텐츠가 장면을 더하고 `render`에서 `FrameView`를 돌려주면 실행 틀이 그린다. three 길이면 `null` |

### 카메라와 빛

`runtime/frame.ts` (three.js 없음).

- `CameraView { position, target, up, fovY(라디안), near, far }`: 렌더러의 `PerspectiveCamera`가 따른다. `up`은 위치마다 다를 수 있다.
- `Environment { lightDirection, lightColor, skyColor, groundColor, background, fog? }`: 색은 선형 RGB, `background`만 화면 출력값(sRGB)이다. `background`는 렌더러가 지우는 색이자 층의 안개 색(`uFogColor`), `fog { near, far }`는 `uFogRange`가 된다. 렌더러가 채우는 공용 uniform은 없고 층이 `update`에서 스스로 채운다.

## 새 콘텐츠 추가 절차

1. `src/content/<id>/index.ts`에 `ContentDefinition`을 만든다. `id`는 주소 값이고 등록부 키와 같아야 한다.
2. `create(ctx)`에서 모듈을 고른다: 걷거나 나는 놀이면 `ctx.own(new PlayScreen(ctx.session))`, `ctx.own(new WalkFlyControls(ctx))`. 다른 조작(누르기, 칸 꺾기)은 그때 모듈로 만든다.
3. 그리는 것은 모두 `graphics/`의 `RenderLayer`로 만들어 `ctx.graphics.addLayer`. 떠날 때 끊을 것(튜닝 `onChange`, 패널)은 `ctx.own`에 맡긴다.
4. 놀이 상태는 GPU·DOM 없이 테스트할 수 있게 `world.ts`·`objects/`에 두고, `render()`에서 층에 상태를 넘기고 `FrameView`를 돌려준다. 120Hz가 아니어야 하면 `ctx.clock.setFixedStep`, 느린 박자는 `Ticker`.
5. 새 셰이더 전에 공용 셰이더(`lib/shading/`, [lib/shading.md](../lib/shading.md))로 되는지 본다. 콘텐츠만의 셰이더는 `content/<id>/shaders/`에 둔다 ([rendering.md](rendering.md) "새 재질 만들 때").
6. `src/content/index.ts`의 `CONTENT_LOADERS`에 `id: () => import('./<id>').then((m) => m.<이름>)`을 더한다. 새 폴더는 테스트 프로젝트가 자동으로 생긴다.
7. 메인 페이지에서 들어가게 하려면 `src/content/home/contents.json`에 `"open": { "content": "<id>" }`와 미리 보기를 넣는다 ([content/home.md](../content/home.md)).
- 코드 없이 편집기에서 만드는 씬은 이 절차 대신 씬 파일 하나다 ([content/scenes.md](../content/scenes.md)). 등록부가 `scenes/*/scene.json`을 찾아 저절로 더한다.
8. 다른 콘텐츠도 쓸 것이 생기면 `lib/`의 모듈로 올린다. 상태 코드와 `*Graphics.ts`·`graphics/`의 그리기를 나눈다.

## 지운 엔진 그리기 경로

어느 콘텐츠도 쓰지 않던 엔진 그리기 경로를 2026-12-10에 지웠다 (결정 R3). 지금 엔진은 `RenderLayer`·하늘 상자·후처리만 그린다.

| 지운 것 | 있던 곳 (그때 `runtime/`은 `engine/`) |
|---|---|
| 툰 그리기 목록 (`FrameData.items`·`DrawItem`·`Material`·`SurfacePattern`, 메시 풀, 기본 메시) | `engine/frame.ts`, `engine/render/renderer.ts` |
| 툰·메시 정점 셰이더, 프레임 uniform(그림자·달빛·밤·오클루전·하프톤) | `engine/render/shaders/toon.frag`·`mesh.vert`, `toonShader.ts`, `engine/shader.ts`, `uniforms.ts` |
| 엔진 그림자 패스 (광원 정사영, 2048 깊이 맵) | `engine/render/renderer.ts` |
| 빌보드와 아틀라스 | `engine/render/billboard*.ts`, `shaders/billboard.*` |
| CPU 스키닝 | `engine/skinning.ts` |
| 캔버스 구멍과 YouTube 영상 화면 (`#video-layer`) | `engine/render/videoScreenLayer.ts` |
| 정점 속성 추상화 (`GeometryData`·`VertexLayout`) | `engine/vertex.ts`, `meshData.ts`, `render/geometry.ts` (`mergeParts`만 `lib/tv/tvGraphics.ts`로) |
| `Graphics`의 `defineMesh`·`defineSkinnedMesh`·`defineShader`·`setBillboardImages`·`loadBillboardImage`·`addVideoScreen`·`moveVideoScreen` | `engine/render/graphics.ts` |
| `Environment`의 `moonColor`·`nightAmbient`·`shadowRadius`·`shadowCenter`·`worldCenter` | `engine/frame.ts` |
| 캐릭터·텔레비전·말풍선 그리기 | `content/common/` |

- **되살리기:** 지우기 직전 커밋 `7cad6c5` (예: `git show 7cad6c5:src/engine/render/renderer.ts`). 엔진에 되돌리지 말고 그 코드로 `RenderLayer`를 내놓는 그래픽 모듈을 만든다. 툰 셰이더의 조명 모델은 [rendering.md](rendering.md) "지운 툰 셰이더"에 있다.
- 캐릭터 모델 리소스(`character`, `assets/manifest.json`)는 불러오는 코드가 없다. 몸·걸음 코드와 테스트는 남는다.

**지운 미니 게임 계층:** 엔진을 거치지 않던 미니 게임 계층(`src/games/`, `GameDefinition`, `lib/gameShell/`, `?game=`, `#play`)도 2026-12-10에 지웠다. 게임이 있던 때는 `492373c`, 빈 계층은 `748ba60`. 새 놀이는 이 실행 틀 위 콘텐츠로 더한다.

## 함정·한계

- `App.load`로 콘텐츠를 바꿔도 렌더러 옵션(`antialias` 등)은 처음 콘텐츠의 것이다. 페이지 하나에 콘텐츠 하나라 실제로는 개발 중 다시 올릴 때만 겪는다.
- 실행 틀의 구독이 먼저라 `input.clear()`는 모듈의 상태 처리보다 앞선다. 모듈이 `playing`을 받을 때는 입력이 이미 비어 있다.
- `render` 경로만 `autoClear`를 끈다. `draw` 경로는 three.js 기본값으로 그린다.

## 결정

계획서 원문(평가 근거, 단계별 초안): `git show 1964139:docs/plans/contentRuntime.md`.

| 번호 | 결정 (날짜) |
|---|---|
| R1 | 콘텐츠 폴더는 `content/<id>` 하나. 메인 페이지도 `src/content/home/` (2026-12-10) |
| R2 | 주소는 `?content=<id>` 하나. 옛 `?scene=`은 받아서 새 주소로, `?game=`은 지운다: 밖에 걸린 링크 보호 (2026-12-10) |
| R3 | 툰 그리기 목록과 그것만 쓰는 엔진 그리기 경로는 지운다. 필요해지면 처음 필요한 콘텐츠가 그래픽 모듈로 만든다. `render`는 카메라·빛만 돌려주고, `render`가 없는 콘텐츠는 실행 틀의 렌더러로 직접 그린다(`draw`) (2026-12-10) |
| R4 | 시작·멈춤 화면은 실행 틀이 아니라 콘텐츠가 고르는 모듈이다. 실행 틀은 상태만 갖는다 (씬 넷은 `ui/playScreen.ts`, 메인 페이지는 화면 없음) (2026-12-10) |
| R5 | 메인 페이지는 진입 콘텐츠 `home`이다 (2026-12-10) |
| R7 | 메인 페이지의 숨긴 보기(코믹 프레임·카드 목록)는 옮기지 않고 지운다. 다시 쓰려면 링크 지도 모듈 위에 새로 ([content/removed.md](../content/removed.md)) (2026-12-10) |

## 남은 일

- **실제 GPU·기기 확인:** 씬 넷(Sponza 모델 포함)은 실행 틀 개편 뒤 클라우드 헤드리스 브라우저로만 봤다. 실제 GPU에서 한 번 보고, 포인터 잠금 조작감도 본다.
- **새 놀이:** 누르기·칸 꺾기 같은 놀이는 콘텐츠 하나로 더하고 필요한 조작 모듈을 그때 만든다 (칸 꺾기는 `492373c`의 뱀·2048 참고).
