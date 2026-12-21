# 로딩·초기화 계측 (lib/profiler/loadTrace)

페이지를 열고 첫 화면이 걷힐 때까지의 단계별 시간과 메모리를 재는 `src/lib/profiler/loadTrace.ts`의 구조와 읽는 법. 프레임 단위 계측([profiler.md](../lib/profiler.md))은 첫 프레임 뒤부터라 로딩 병목을 못 본다.

- **기준:** main (2026-12-15), 사용자 요청 "로딩 초기화 병목이 심하니 단계별로 처리되는 시간과 메모리도 측정"
- **규칙:** [rules.md](../rules.md)의 "구조"
- **관련:** 프레임 계측은 [profiler.md](profiler.md), 렌더러 첫 로딩은 [engine/rendering.md](../engine/rendering.md) "렌더러 설정"

## 쓰는 법

- 단계 하나: `loadTrace.time('이름', () => 일)`. 동기·비동기 일 모두 재고, 던져도 단계는 적는다. 길게 이어지는 일은 `const end = loadTrace.begin('이름'); … end()`.
- 시각 표시: `loadTrace.mark('이름')`. 이름이 `ready`면 로딩이 끝난 것으로 보고 힙 표본을 멈춘다. 첫 로딩 막이 걷힐 때 `handheldPage.ts`가 한 번 찍는다.
- 렌더러 값: `createWebGPURenderer`가 `setProbe`로 지오메트리·텍스처·컴파일된 프로그램 수와 three.js가 세는 GPU 메모리(`gpuMB`)를 정하면 단계가 끝날 때마다 함께 적는다. `setInfo('backend', …)`는 트레이스 머리에 WebGPU인지 WebGL2 대체인지 적는다.
- 켜고 끄는 단추는 없다. 비용은 단계마다 `performance.now()`와 힙 읽기 두 번뿐이라 늘 켜 둔다.

## 무엇을 재나

| 이름 | 뜻 |
|---|---|
| `prefetch:*`, `three/webgpu 내려받기` | 메인 페이지 첫 로딩에 병렬로 받는 모듈 (`main.ts`) |
| `boot:modules`, `boot:loadContent`, `boot:App.create` | 실행 틀과 콘텐츠 모듈을 받아 앱을 만들기까지 |
| `renderer:init`, `renderer:chain-import`, `renderer:create` | 장치·컨텍스트 준비와 후처리 체인 |
| `content:create(id)` | 콘텐츠 `create` (메인 페이지는 `showHandheld`까지) |
| `home:view-import`, `home:pbr-import`, `home:pbr-modules` | 게임기 보기·재질 모듈 내려받기와 TSL 모듈 준비 |
| `home:resources` | 저장본 읽기와 워커 그림을 기다린 시간 ([resourceCache.md](resourceCache.md) "워커로 미리 그리기") |
| `paint:worker <id>` | 워커가 그림 하나를 그려 돌려주기까지 |
| `home:create-view` | 3D 방 장면을 짓는 동기 구간 (모델·재질 만들기) |
| `home:compile` | 로딩 막 뒤에서 재질을 미리 컴파일(`warmUp`, 그리는 동안은 그리지 않음, 최대 90초만 기다림). 이 시간만큼 `home:draw-N`이 줄어야 효과가 있다 |
| `cache:hit/miss <id>`, `cache:init` | 코드로 만드는 그림의 저장본 읽기·다시 그리기 ([resourceCache.md](resourceCache.md)) |
| `home:tier2`, `home:tier2-done` | 점진 공개의 2단: 막이 걷히는 동안·뒤에 작은 소품을 하나씩 컴파일해 나타내는 구간과 그 끝 표시 ([plans/progressiveLoad.md](../plans/progressiveLoad.md)). `?progressive=off`면 없다 |
| `home:draw-1`~`3` | 처음 세 번 그리기: 명령을 보내는 JS 시간뿐이다 (WebGPU는 GPU가 뒤에서 돈다) |
| `home:gpu-1`~`3` | 각 그리기를 보낸 뒤 GPU가 다 끝낼 때까지 (`queue.onSubmittedWorkDone`). `draw-N`과 겹쳐 다른 줄에 나온다. 클라우드에서 `draw-1`이 0.5초인데 `gpu-1`은 1.7초였다 |
| `home:view-ready`, `app:start`, `ready` | 표시. `ready`는 로딩 막이 걷힌 때. 층으로 그리는 콘텐츠(`render`)는 첫 프레임을 GPU가 끝낸 때다 (실행 틀이 찍는다, 2026-12-21) |
| `gpu:device`, `gpu:pipeline`, `content:preload(id)` | gpu 길(`?engine=gpu`, [gpu.md](gpu.md)): 어댑터·장치 얻기, 파이프라인 비동기 만들기, 고른 길의 그림 코드 받기. gpu 길의 `ready`는 처음 다 그린 프레임을 GPU가 끝낸 때다 |

## 노드 빌드 시간 (JS 변환 대 GPU 대기)

`home:compile`은 JS(TSL → WGSL 변환, `NodeBuilder.build`)와 GPU 쪽 파이프라인 컴파일을 기다린 시간이 섞여 있다. 어느 쪽이 큰지 가르려고 `createWebGPURenderer`가 `renderer.debug.onNodeBuilderCreated`에 `nodeBuilderTracer`(`lib/profiler/nodeBuildTrace.ts`)를 건다.

- 빌더마다 `build`·`buildAsync`를 감싸 단계(`setup`·`analyze`·`generate`·`other`)별 JS 시간을 `loadTrace.tally`로 더한다. `buildAsync`가 메인 스레드에 양보하는 동안(`compileAsync`가 쓴다)은 세지 않는다.
- LOAD 줄: `node-build  N번 합 Xms`와 `node-build:setup|analyze|generate|other  합 Xms` (단계 합 = 전체). 트레이스: 머리 근처 `tally` 표시와, `node-build (JS)` 줄에 쉬지 않고 돈 구간마다 조각(최대 800개).
- 읽는 법: `home:compile`의 길이에서 `node-build` 합을 빼면 대략 GPU·파이프라인 대기다 (컴파일 중 다른 JS가 끼면 조금 어긋난다). 트레이스에서는 `node-build (JS)` 조각 사이 빈틈이 GPU 대기다. 클라우드(SwiftShader) 한 쌍: 105번에 합 약 0.9~1.0초(setup 0.4~0.57, analyze 0.1~0.15, generate 0.3), `home:compile` 4.4~4.6초 중 메인 스레드는 거의 놀았다. 폰 값은 아직 없다.
- 이 기록은 빌드 결과를 바꾸지 않는다 (값 읽기와 호출 감싸기뿐).

## 읽는 곳

- **`?profile`의 LOAD 줄:** 머리에 `ready` 시각과 렌더러 경로(`WebGPU` 또는 `WebGL2 대체`, 휴대폰은 콘솔을 보기 어려워 화면에 둔다), 가장 오래 걸린 단계 12개를 시작 순서로 `시작→끝 (ms) heap ±MB`, 마지막 표시 때의 받은 바이트(`PerformanceResourceTiming`)·힙·지오메트리·텍스처 수.
- **`save trace` 파일:** 프레임 줄(`tid` 1)과 같은 시계로 `load N` 줄(단계, 겹치면 다른 줄), `network (resources)` 줄(자원마다 시작·길이·전송 KB), 표시(점), `jsHeapMB` 값 선(0.5초마다, 최대 90초). Perfetto에서 열어 프레임 정지가 어느 단계와 겹치는지 본다. 머리 `metadata.backend`가 렌더러 백엔드다.
- 힙은 Chromium의 `performance.memory`라 거칠다 ([profiler.md](profiler.md) "무엇을 재나"). 휴대폰(Android 10 Chrome)은 값이 거의 안 바뀌어 믿기 어렵다 (2026-12-15 트레이스는 내내 9.54MB). 그래서 단계마다 three.js가 센 GPU 메모리·프로그램·지오메트리·텍스처 수를 함께 본다.

## LCP와 ready

LCP는 로딩 화면의 `loading…` 글, `ready`는 막이 다 걷혀 3D 장면이 보이는 때다. LCP가 좋아도 `ready`가 빨라진 것은 아니니 둘을 함께 적는다. 사용자 PC(WebGPU, Chrome, 1280 × 800, 로컬 프로덕션 빌드, 새 프로필)에서 세 번씩 잰 값 (2026-12-15):

| | LCP (고치기 전 → 뒤) | 막이 걷힌 때 (고치기 전 / 뒤, 차이 없음) |
|---|---|---|
| 첫 방문 | 7.07~7.82초 → 0.70~0.80초 | 7.12~7.86초 / 7.07~7.88초 |
| 재방문 (캐시 맞음) | 4.01~4.68초 → 0.13~0.20초 | 4.05~4.74초 / 4.19~4.26초 |

- **함정:** `loading…`(`style.css`의 `.home-boot-label`)에 opacity 0에서 시작하는 애니메이션을 걸지 않는다. Chrome은 그렇게 나타난 글을 세지 않다가 막을 걷느라 다시 그릴 때에야 세어, 글이 1초 안에 보였는데도 LCP가 7~11초로 나왔다. 제목·하늘·3D는 캔버스라 LCP 후보가 아니고, 제목의 페이드는 그대로 둔다.

`ready`를 줄인 기록 (같은 PC·조건, 세 번씩, 2026-12-15. 그림을 워커로 + 아래 함정 고치기):

| | `ready` 전 → 뒤 | `home:create-view` | `home:compile` |
|---|---|---|---|
| 첫 방문 | 7.14~7.47초 → 5.81~6.06초 | 2.34~2.45 → 1.01~1.07초 | 2.09~2.25 → 1.99~2.19초 |
| 재방문 | 4.09~4.28초 → 3.73~4.01초 | 0.82~0.91 → 0.79~0.88초 | 1.16~1.18 → 0.99~1.04초 |

- **함정: 미리 컴파일은 실제 장면 타깃을 걸고 한다.** 파이프라인은 타깃의 색 형식·깊이 형식·샘플 수마다 따로다. 타깃 없이 `compileAsync`를 부르면 화면용 파이프라인이 만들어지고, 첫 그리기가 장면용(`rgba16float`, 4샘플, `depth32float`)을 동기로 다시 만든다. `handheldView`의 `compile`이 `screenPasses.sceneTarget()`을 걸고, three.js가 나중에도 읽으므로 끝날 때까지 걸어 둔다 (파이프라인 95 → 65개).
- **함정: 로컬 빌드는 4173 포트에서만 잰다.** R2가 그 밖의 포트(4174 등)를 CORS로 막아 모델·사진이 빠진 채 돌고, 재방문 LCP와 `ready`도 달라진다. 두 빌드는 같은 포트에 번갈아 띄워 견준다.
- 시도했지만 넣지 않은 것은 [plans/progressiveLoad.md](../plans/progressiveLoad.md) "시도했지만 넣지 않은 것".

고치기 전 배포 사이트 `?profile` 한 번씩으로 본 `ready` 안쪽: 첫 방문 7.40초 = 모듈·렌더러 1.13 + `home:create-view` 2.43(그림 다시 그리기 약 1.5 포함) + `home:compile` 2.23 + 첫 그리기와 GPU 0.75 + 막 걷기 0.86. 재방문 4.73초 = 0.52 + 1.17 + 1.42 + 0.81 + 0.81.

## 한계

- `MAX_STAGES`(200)를 넘는 단계는 조용히 버려진다. 지금은 약 50개다 (그림 캐시 `cache:*`가 반). 캐시 항목이 늘면 이 한도를 먼저 본다.
- `?profile`의 LOAD 줄은 오래 걸린 단계 12개만 보인다. 작은 단계(`home:draw-2`·`home:gpu-2` 등)는 트레이스 파일에서 본다.
- `@ready` 줄의 `net`은 `transferSize` 합이라 교차 출처 자원이 `Timing-Allow-Origin` 없이 오면 0으로 센다 (지금 메인 페이지는 같은 출처뿐).
- 로딩 기록은 페이지 안 프레임 계측과 별개라 편집기·콘텐츠 틀(iframe) 안에서는 그 문서의 것을 본다.
- 파이프라인 컴파일이 GPU 프로세스에서 비동기로 돌면 `home:draw-N`에는 안 들어가고 `home:gpu-N`과 뒤 프레임 정지로 나타난다. 그 정지는 프레임 줄의 `hitch`로 겹쳐 본다.

## 알려진 병목 (2026-12-15 휴대폰 트레이스)

- 첫 장면 그리기(`home:draw-1`)가 약 31초였다: 노드 재질(TSL) 변환·컴파일을 재질마다 하며(노드 빌더 약 243번, 프로그램 89개), 휴대폰 CPU에서 건당 약 0.13초다. `compileAsync`는 총 시간을 못 줄인다 (그리는 동안 같이 돌면 효과 없음, 따로 돌려도 총합은 같다).
- 소품 전체 PBR 재질에 표면 무늬 코드(`switchableSurface`)를 넣던 것을 슬롯이 있는 소품(`pbrSlotted`)에만 넣어 컴파일 시간이 클라우드 기준 약 28% 줄었다. 더 줄이려면 구조가 같은 재질이 노드 빌더 결과를 나눠 쓰게 하거나(재질마다 색을 uniform으로) 재질 수를 줄인다.
