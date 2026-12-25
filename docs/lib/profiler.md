# 프로파일러 (lib/profiler)

<!-- 색인: 프로파일러 | `lib/profiler/`, FPS 표시, 디버그 패널(기본 켬, `?profile=0`), 씬 단추 `debugControls`, 사이트 버전, CPU·GPU 시간, 그리기 호출 -->

모든 화면 왼쪽 위의 프레임 수·사이트 버전 표시와, 같은 공용 모듈이 재는 CPU 시간·GPU 시간·메모리·그리기 호출과 그 정점·폴리곤 수를 다룬다. 인스턴싱 호출은 인스턴스 수를 곱해 센다 (2026-12-11 사용자 요청). 측정은 이 모듈 하나가 하고 다른 곳은 그 값을 읽는다.

- **기준:** main `1cb2a73` (2026-12-21), 디버그 패널 기본 켬·실행 틀 구간. 묶음 배치와 장치 지표는 main `1c03fe6` (2026-12-22)
- **규칙:** [rules.md](../rules.md)의 "컨셉"(화면 글의 예외), "구조"
- **디버그 패널:** 기본으로 켜진 자세한 표시, 접기·끄기, 씬 단추(`debugControls`), 비용은 [profiler/debugPanel.md](profiler/debugPanel.md)
- **WebGL 측정:** WebGL 렌더러일 때만 붙는 GPU 어림값·그리기 세기는 [profiler/webgl.md](profiler/webgl.md)
- **구조가 바뀌어도 맞게 재기:** 지표가 기대는 길목과 그것을 지키는 테스트는 [profiler/coverage.md](profiler/coverage.md)
- **병목 찾기:** 이 값으로 느린 까닭을 찾아 고치는 절차와 2026-12-14 메인 페이지 모바일 사례는 [profiler/bottlenecks.md](profiler/bottlenecks.md)

## 쓰는 법

- **보는 사람:** 모든 화면에 기본으로 프레임 수 밑에 디버그 패널(그래프, 측정 묶음, 씬 단추, 버전 줄)이 뜬다 (2026-12-21 사용자 요청). `▾ fold`로 접고, `?profile=0`으로 끄고(기억함), `?profile`로 다시 켠다 ([profiler/debugPanel.md](profiler/debugPanel.md)).
- **콘텐츠·디버그 보기:** 따로 재지 말고 `latestFrameStats()`(프레임 수)나 `latestProfile()`(`ProfileStats`)를 읽는다. 0.25초(`FRAME_WINDOW_SECONDS`)마다 바뀐다. GPU·메모리·그리기 호출·CPU 부담까지 필요하면 `profiler.enable()`을 한 번 부른다 (켜면 끄지 않는다). 패널에 줄·단추를 올리려면 `profiler.note`·`debugControls`를 쓴다 (예: 구체 들판 `debugPanel.ts`).
- **실행 틀:** `runtime/app.ts`가 렌더러를 만든 뒤 `profiler.attach(webgl)`(렌더러 없는 콘텐츠는 `null`)을 부르고, 프레임마다 `beginFrame` → (콘텐츠 갱신) → `beginGpu` → (그리기) → `endGpu` → `endFrame`을 부른다. 콘텐츠가 예외를 던져도 `finally`로 닫는다. 콘텐츠는 이것을 부르지 않는다.
- **표시:** `main.ts`가 `main()` 맨 앞에서 `showFrameCounter()`를 불러 메인 페이지·씬 모두에 붙인다.
- **구간:** 콘텐츠는 한 프레임 일을 `profiler.time(이름, 일)`로 나눠 잴 수 있다 (아래 "구간 시간").
- **콘텐츠 줄:** 콘텐츠는 `profiler.note(이름, 내용)`으로 제 이름의 묶음을 올릴 수 있다(`null`이면 지운다, `\n`이면 첫 줄이 제목 옆 요약, 나머지가 본문). 값이 바뀔 때만 부른다.

첫 줄은 `60 FPS  16.7 ms  2026.12.14-3`이고, 디버그 패널이 켜져 있으면(기본) 그 밑에 그래프와 접을 수 있는 묶음 `CPU`·`GPU`·`HITCH`·`DRAW`·`MEM`, 콘텐츠가 적은 묶음(`CULL`, `BATCH`), `LOAD`가 차례로 뜬다. 모습과 배치는 [profiler/debugPanel.md](profiler/debugPanel.md) "묶음"에 있다. `n/a`는 이 브라우저·기기에서 잴 수 없음, `--`는 아직 결과 없음, GPU `lost`는 장치를 잃은 동안이다. GPU가 `est 4.2-7.9 ms`처럼 나오면 측정 확장이 없는 브라우저에서 어림한 범위다 ([profiler/webgl.md](profiler/webgl.md) "GPU 어림값").

## 무엇을 재나, 얼마나 믿을 수 있나

브라우저는 기기의 CPU 사용률·GPU 사용률·GPU 메모리를 웹 페이지에 주지 않는다. 그래서 "이 페이지가 한 일에 걸린 시간"과 브라우저가 주는 값만 잰다.

| 줄 | 값 | 어떻게 | 정확도 | 되는 브라우저 |
|---|---|---|---|---|
| 첫 줄 | FPS, 평균 프레임 시간 | 공용 rAF 고리의 시각 간격 (`FrameMeter`) | 정확 (화면 갱신 빠르기 그대로) | 모두 |
| CPU | 실행 틀 한 프레임의 평균·최대 ms | `performance.now()`로 `beginFrame`~`endFrame` (콘텐츠 갱신 + 그리기 명령 만들기) | 정확. 다만 우리 고리만이다: 레이아웃·합성, 이벤트 처리, 가비지 수집은 빠진다. 시각은 보통 0.1 ms 안팎으로 거칠다 | 모두 |
| CPU `wait`·`upd`·`send`·`gl` | CPU 시간 중 GPU를 기다린 몫(`wait`)과 그 밖의 갱신(`upd`)·그리기 명령 보내기(`send`)·WebGL 호출 안 시간 모두(`gl`) 평균 ms | 모든 WebGL 호출을 감싸 0.5 ms 넘게 걸린 호출을 대기로 센다 (`GlWaitMeter`, 아래 "CPU 나누기") | 추정. 짧은 대기 여럿은 놓친다 | WebGL 렌더러가 있는 콘텐츠 |
| CPU `%` | 간격 동안 그 일이 메인 스레드를 차지한 몫 | CPU ms 합 ÷ 간격 길이 | 추정. 기기 CPU 사용률이 아니다 | 모두 |
| CPU 단계 | `nominal`·`fair`·`serious`·`critical` | Compute Pressure API (`PressureObserver`, 1초마다) | 기기 전체의 거친 단계 | Chromium 데스크톱(125 이후)만. 없으면 `n/a` |
| GPU | 한 프레임 그리기 명령을 GPU가 처리한 평균·최대 ms | WebGL2 `EXT_disjoint_timer_query_webgl2` (`beginGpu`~`endGpu`). 결과는 몇 프레임 늦게 온다 | 가장 믿을 만하다. 그리기 사이 메인 스레드를 기다린 틈이 들 수 있고 브라우저가 정밀도를 낮출 수 있다. 끊김(disjoint) 결과는 버린다 | Chromium 데스크톱 대개. Firefox·Safari·많은 모바일은 확장이 없어 아래 어림으로 넘어간다 |
| GPU 패스 표 | 렌더 패스 이름마다의 평균·최대 ms | 같은 타임스탬프를 패스마다 나눈다 (`GpuTimestamps`). 이름은 `beginRenderPass`의 `label`, 같은 이름은 더한다. 평균은 간격 동안 잰 모든 프레임으로 나눈다(안 돈 프레임은 0) | GPU 줄과 같다. 128패스를 넘으면 `untimed`가 0이 아니다. 가끔만 도는 패스는 `rare`에 더한다 | gpu 층 콘텐츠에 `timestamp-query`가 있을 때만 |
| GPU `canvas`·`pixels` | 그리는 캔버스 버퍼의 크기와 픽셀 수 | 캔버스 `width`·`height` | 정확. 중간 렌더 타깃의 크기는 아니다 | 모두 |
| GPU `upload`·`upload max` | 한 프레임에 GPU로 올린 바이트의 평균·최대 | 장치 대기열의 `writeBuffer`·`writeTexture`·`copyExternalImageToTexture`를 감싼다 (`DeviceMeter`, 아래 "GPU로 보낸 것") | 버퍼·바이트 텍스처는 정확, 그림은 rgba8로 어림 | WebGPU 장치 (WebGL2 대체는 칸이 빠진다) |
| GPU `late shaders` | 로딩이 끝난 뒤 만들기 시작한 파이프라인 수, 마지막 이름(`last`) | 장치의 파이프라인 만들기 함수를 감싼다 | 수는 정확. 걸린 시간은 재지 않는다 | 위와 같다. 로딩 끝 표시 전에는 `--` |
| HITCH `1% low` | 최근 10초에서 가장 느린 1% 프레임(적어도 하나) 평균 간격의 FPS | `FrameTrace.report` | 정확. 100프레임이 안 되면 가장 느린 한 프레임이다 | 모두 |
| GPU `est` | 확장이 없을 때 GPU 시간의 아래-위 어림 (ms) | 1초에 한 프레임, 그리기 앞뒤로 GPU를 비우고 시각을 잰다 (`GpuSampler`, [profiler/webgl.md](profiler/webgl.md) "GPU 어림값") | 추정. 범위 안 어디인지는 모른다. 재는 프레임이 조금 늦는다 | WebGL 렌더러가 있는 콘텐츠 모두 (확장이 없을 때만) |
| MEM `JS` | 자바스크립트 힙 쓰는 양 / 상한 (MB) | 비표준 `performance.memory` | 추정. 거칠게 묶고 늦게 바뀐다. GPU 메모리가 아니다 | Chromium만 |
| MEM `geometry`·`textures` | GPU에 올린 지오메트리·텍스처 수 | gpu 층 메모리 표 (WebGL 렌더러면 `renderer.info.memory`) | 정확한 개수. gpu 층은 바이트 합도 더한다 | 모든 콘텐츠 |
| DRAW `calls` | 한 프레임 그리기 호출 수, 그중 인스턴싱 호출과 그 인스턴스 수 | WebGL 그리기 함수를 감싸 센다 (`DrawCounter`, [profiler/webgl.md](profiler/webgl.md) "그리기 세기") | 정확 | WebGL2 렌더러가 있는 콘텐츠 |
| DRAW 패스별 | 렌더 패스 이름(`label`)마다 한 줄, 한 프레임 평균 호출·삼각형 수 (처음 연 차례). 그림자 지도처럼 가끔 다시 그리는 패스는 평균이 작고(`0.3`), 다시 그리지 않는 동안은 흐린 0이다. 한 번만 나온 패스는 `rare`에 더한다 | gpu 층 `GpuDrawStats.byPass` (`GpuFrame.beginRenderPass`가 패스를 열 때 이름을 바꾼다) | 정확 | WebGPU 장치 |
| DRAW `scene items`·`culled`·`waiting` | render 층이 메인 카메라 그리기 목록에 넣은 수, 화면 밖이라 고른 노드 수, 파이프라인이 준비되지 않아 건너뛴 수 (목록을 모르면 `--`) | 실행 틀이 `RenderContext.render`가 돌려준 `RenderStats`를 `profiler.recordScene`으로 넣는다 | 정확. 그림자 같은 다른 보기는 빠진다 | WebGPU 콘텐츠 |
| BATCH | 정적 묶음 수, 묶인 메시 수, 줄인 그리기 수, 묶음 꼭짓점·삼각형·바이트. 꺼 두면 `off` | 실행 틀이 `RenderContext.batching.stats`를 `profiler.note`로 적는다 ([render/batching.md](render/batching.md) "지표") | 정확 | 정적 묶음 장면이 있는 WebGPU 콘텐츠 |
| DRAW `vertices`·`triangles` | 한 프레임에 보낸 정점·삼각형(·선·점) 수 | 같은 자리에서 호출의 정점 수와 모드로 세고 인스턴스 수를 곱한다 | 보낸 수로는 정확. GPU가 화면 밖·뒷면을 버리기 전이고, 정점은 인덱스 수라 같은 정점을 다시 쓰면 실제로 셰이딩한 정점은 더 적을 수 있다 | WebGL2 렌더러가 있는 콘텐츠 |

정밀한 메모리 API(`performance.measureUserAgentSpecificMemory`)는 교차 출처 격리(COOP·COEP 헤더)가 필요한데 GitHub Pages는 그 헤더를 붙일 수 없어 쓰지 않는다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `meter.ts` | `FrameMeter`: 프레임 시각으로 0.25초마다 FPS·평균·최대를 낸다. 1초보다 긴 틈(탭을 가렸다 돌아옴)은 버린다. `formatFrameStats` |
| `profiler.ts` | `Profiler`: 실행 틀이 넣는 시간과 렌더러 세기를 모아 `collect(frame)`로 `ProfileStats`를 낸다. 시계·CPU 부담·힙 읽기를 생성자로 받는다(테스트가 가짜를 넣음). `ProfiledRenderer`는 gpu 층(`GpuLayerProfiledRenderer`, [gpu.md](gpu.md) "재기")과 WebGL 렌더러(지금 붙이는 곳은 없다)에서 쓰는 것만 적은 모습이다 (gpu 층을 가져오지 않는다). |
| `deviceMeter.ts` | `DeviceMeter`: WebGPU 장치 함수를 감싸 올린 바이트와 파이프라인 만들기를 센다 |
| `panelModel.ts`, `panelView.ts`, `panelLayout.ts`, `panelHelp.ts`, `panelTip.ts` | `ProfileStats`를 패널 묶음(`PanelGroup`)으로 바꾸는 순수 함수 `panelGroups`와 그것을 그리는 DOM, 줄 자리 지키기, 설명 글과 풍선 |
| `gpuSampler.ts` | `GpuSampler`: 확장이 없을 때 1초(`SAMPLE_INTERVAL_MS`)에 한 프레임 GPU를 비워 아래·위 어림(`GpuSample`)을 낸다. 마지막 표본 넷의 평균. 기다린 시간은 `takeStall()`로 꺼내 CPU 시간에서 뺀다 |
| `gpuTimer.ts` | `GpuTimer`: 시간 쿼리를 프레임마다 열고 닫는다. 기다리는 쿼리는 넷까지. 상태 `measuring`·`unsupported`·`lost`(되찾으면 확장을 다시 켬) |
| `drawCounter.ts` | `DrawCounter`: 컨텍스트의 그리기 함수와 `WEBGL_multi_draw`를 감싸 프레임마다 호출·인스턴스·정점·도형을 센다 (`DrawTotals`). `primitivesOf` |
| `glWait.ts` | `GlWaitMeter`: 컨텍스트와 그 프로토타입의 WebGL 함수를 모두 감싸 문턱(`WAIT_THRESHOLD_MS` 0.5 ms)을 넘은 호출 시간(`waitMs`)과 모든 호출 시간(`glMs`)을 더한다. `suspend`로 일부러 기다리는 측정은 뺀다 |
| `frameTrace.ts`, `frameGraph.ts` | 최근 프레임 고리 버퍼·튄 프레임·트레이스, 실시간 그래프 (위 "튄 프레임") |
| `workWindow.ts`, `memory.ts`, `pressure.ts` | 작업 ms 평균·최대·합, `performance.memory` 읽기, `PressureObserver` 보기 |
| `version.ts` | 사이트 버전 읽기·줄 만들기·배포된 `version.json`과 견주기 (위 "버전") |
| `frameCounter.ts` | 페이지의 공용 `profiler`, `showFrameCounter`(`.frame-counter` 표시와 디버그 패널, 한 번만 붙음, 버전 줄과 콘솔 한 줄), `detailFlag`, `latestFrameStats`, `latestProfile` |
| `debugControls.ts` | 패널의 씬 단추 목록 `debugControls`(바로 단추 `toggle`, 주소 단추 `flag`), `flagHref` ([profiler/debugPanel.md](profiler/debugPanel.md)) |
| `src/style.css` `.frame-counter` | 왼쪽 위(안전 영역 안), `z-index` 최상(로딩 화면·편집기 위), `pointer-events: none`, `white-space: pre` |

## 새 값을 더하는 절차

1. 브라우저 API를 읽는 작은 함수는 `lib/profiler/<값>.ts`에 두고, 전역을 인자로 받아(`scope`, `source`) 테스트가 있는 경우와 없는 경우를 넣게 한다.
2. `ProfileStats`에 필드를 더하고 `Profiler.collect`에서 채운다. 잴 수 없으면 `null`.
3. 보일 값이면 `panelGroups`(`panelModel.ts`)의 맞는 묶음에 칸(`cells`)이나 시간 줄(`rows`)로 더하고 위 "무엇을 재나, 얼마나 믿을 수 있나" 표에 정확도와 되는 브라우저를 적는다.

## GPU로 보낸 것

씬을 고치지 않고 모든 WebGPU 콘텐츠에서 재는 공용 지표다 (2026-12-22 사용자 결정: 렌더 해상도, 패스별 GPU 시간, 업로드량, 플레이 중 셰이더 만들기, 1% 최저 FPS). `Profiler.attach`가 gpu 층의 `GPUDevice` 함수를 감싸 한곳에서 센다.

- **업로드가 크면:** 매 프레임 텍스처나 큰 버퍼를 다시 올린다 ([profiler/bottlenecks.md](profiler/bottlenecks.md) "숨은 비용"). 평균은 작은데 `max`만 크면 가끔 다시 올리는 것이다.
- **`late shaders`가 오르면:** 로딩 때 미리 만들지 않은 재질 변형이 플레이 중 처음 보인 것이다. 로딩 끝은 `loadTrace`의 `ready`다. 장치를 다시 얻으면 새로 센다.
- **패스 이름:** 새 렌더 패스를 열 때 `label`을 준다. 없으면 `pass 2`처럼 차례로 나온다.
- **한계:** `mappedAtCreation`으로 채운 버퍼와 GPU 안에서의 복사는 업로드에 들지 않는다. 자세히 재기를 켜기 전(`attach` 전)의 일도 세지 않는다.

## CPU 나누기

모바일에서 CPU 줄이 큰 까닭이 앞 프레임 GPU 일을 기다려서인지, 자바스크립트 일 자체인지 가르려고 더했다 (2026-12-14 사용자 요청). `CPU` 묶음의 `wait`·`upd`·`send`를 더하면 대개 CPU 평균과 같다.

- **대기(`wait`):** WebGL 호출은 보통 명령을 버퍼에 넣기만 해 몇 마이크로초다. 브라우저의 명령 버퍼가 차거나(GPU 프로세스가 밀림) 결과를 받아야 하는 호출(읽기, 상태·셰이더 묻기, 큰 업로드)이면 앞선 일이 처리될 때까지 멈춘다. `GlWaitMeter`가 모든 WebGL 함수를 감싸 0.5 ms 넘게 걸린 호출을 그 프레임의 대기로 더한다.
- **갱신(`upd`):** `beginFrame`부터 `beginGpu`까지 빼기 그 사이 대기. 콘텐츠의 자바스크립트 일이다.
- **보내기(`send`):** `beginGpu`부터 `endGpu`까지 빼기 그 사이 대기와 GPU 어림 표본이 일부러 기다린 시간. render 층이 그리기 명령을 만드는 일이다.
- **읽는 법:** 처음 몇 초(셰이더 준비·업로드)가 지난 뒤 `wait`가 계속 크면 GPU가 병목이라 GPU 일(해상도, 후처리, 셰이더)을 줄여야 한다. `upd`·`send`가 크면 CPU 일(갱신 코드, 그리기 호출 수)을 줄인다. FPS가 화면 갱신보다 낮은데 셋이 모두 작으면, 브라우저가 GPU가 밀려 다음 프레임을 늦게 주는 것이라 CPU 줄에 드러나지 않는다 (역시 GPU 병목).
- **한계:** 문턱보다 짧은 대기 여럿은 갱신·보내기에 섞인다. 휴대폰 브라우저 시계는 0.1 ms 안팎으로 거칠다. 모든 WebGL 호출마다 시계를 두 번 읽어 자세히 재면 CPU가 조금(호출 수천에 0.1~0.5 ms 어림, 재 보지 않음) 늘어난다.
- **WebGPU:** 지금 실행 틀은 gpu 층 하나라 WebGL 감싸기가 붙지 않는다 (`CpuSplit.metered` 거짓). 대기·`gl`은 잴 수 없어 빼고 `upd`·`send`만 적는다. 대기는 `send`나 다음 프레임에 섞인다.
- **`gl`:** 프레임 동안 WebGL 호출 안에서 보낸 시간을 짧은 호출까지 모두 더한 것(대기 포함). `send`에서 `gl`을 빼면 대략 렌더러 자바스크립트(장면 훑기, 행렬, 재질 고르기)다.
- **외부 도구:** 더 자세히는 USB로 이은 휴대폰을 크롬 원격 디버깅(`chrome://inspect`) 성능 탭, Perfetto, Android GPU Inspector·Snapdragon Profiler·Arm Performance Studio로 본다 (아직 안 씀).

## 구간 시간

`send`가 큰 까닭을 찾으려고 더했다 (2026-12-14 사용자 요청: 쪼개서 호출 시간을 보여 주고, 주소를 바꾸지 않고 프로파일러에서 끄고 켜기). 콘텐츠와 실행 틀이 `profiler.time('cloth', () => …)`로 감싼 구간마다 `CPU` 묶음에 한 줄을 적는다: 구간 시간(평균·최대), 그 안 WebGL 호출 시간(`gl`), 그중 GPU 대기(`wait`). 그 프레임에 돌지 않은 구간은 0으로 센다. 구간 안의 구간은 바깥 것만 센다.

- **끄고 켜기:** 디버그 패널의 구간 줄(테두리가 있는 줄)이 곧 단추다. 누르면 그 구간 일을 건너뛰고(줄이 붉어지고 취소선) 다시 누르면 돌린다. 끄면 그 그림이 앞 장에 멈추고(`scene`·`post`를 끄면 화면 전체), FPS·`wait`·`GPU`가 얼마나 주는지로 그 구간의 몫을 본다. 다시 불러오면 모두 켜진다.
- **실행 틀 구간:** 모든 콘텐츠에서 render 층이 `prep`(기능 준비)·`scene`(장면 그리기)을 잰다 ([gpu.md](gpu.md) "재기"). 둘 다 `send`에 든다. three 렌더러의 `prep`·`scene`·`post` 구간(`runtime/render/renderer.ts`)은 단계 8e에 지웠다.
- **메인 페이지 구간:** three 길의 `anim`·`branch`·`cloth`·`drape`·`winlight`·`batch`·`lofi`·`monitor`·`shadow`·`mask`·`post` 구간은 단계 8d에 지웠다. gpu 장면은 실행 틀 구간만 잰다.
- **한계:** `gl`은 짧은 호출을 거친 시계로 더해 호출이 적은 구간에서는 0이나 한 눈금으로 튄다. `wait`는 앞 구간이 쌓은 GPU 일을 뒤 구간이 대신 기다린 것일 수 있다. 실기기에서 맞춰 본 적은 없다 (2026-12-14).

## 튄 프레임

평균·최대는 가끔 튀는 일을 묻어 더했다 (2026-12-14 사용자 요청). 최근 1024프레임의 간격·일·구간 시간을 새 객체 없이 남긴다.

- **그래프:** 단추 줄 밑 그래프의 막대 하나가 한 프레임 간격(꼭대기 67 ms), 가로줄은 16.7·33.3 ms. 빨강은 튄 프레임, 노랑은 30fps 못 맞춤 (`frameGraph.ts`, 사용자 요청).
- **`HITCH` 묶음:** 1초마다 새로 낸다 (`HITCH_REPORT_MS`). 요약은 최근 10초의 튄 프레임 수와 1% 최저 FPS, 본문은 프레임 간격 p50·p95·p99·최대, 30fps(33 ms)를 넘은 몫(시계가 떨리는 0.5 ms는 봐준다, `FRAME_SLACK_MS`). 다음 줄은 첫째 원인별 횟수와 평균 초과, 그다음은 마지막 튄 프레임의 원인 셋.
- **튄 프레임:** 간격(이 프레임 시작부터 다음 시작까지)이 중앙값의 1.5배 이상이고 8 ms 넘게 긴 프레임. 원인은 중앙값보다 1 ms 넘게 길었던 구간, `js`(구간 밖 일), `probe`(GPU 어림 표본이 일부러 기다림, 약 1초에 한 번이라 프로파일러 자신의 튐), `outside`(일은 평소인데 간격만 김: GC·브라우저·GPU·화면 갱신 놓침).
- **`save trace` 단추:** 남은 프레임을 크롬 트레이스 JSON으로 내려받는다. ui.perfetto.dev에서 열면 프레임·구간이 시간선, 튄 프레임이 `hitch` 표시다. 튄 직후에 누른다.

## 버전

지금 보는 사이트가 어느 배포인지, 그보다 새 배포가 나왔는지 보인다 (2026-12-14 사용자 요청). `?profile=0`이어도 첫 줄 끝에 버전명이 늘 붙고, 디버그 패널(기본)에는 PR·커밋·시각까지 적은 `VER` 줄이 더 뜬다.

- **버전명:** 날짜 버전 `2026.12.14-3`이다 (2026-12-14 사용자 결정). 앞은 커밋한 날(서울 시각, `Asia/Seoul`), 뒤는 그날 main에 PR이든 편집기 "main에 반영"이든 들어간 몇 번째 커밋인지다(첫 부모 커밋을 센다). 날짜가 같으면 뒤 숫자가 클수록 새 배포다. 배포가 이어 돌면 앞 배포가 취소되므로 숫자가 건너뛸 수 있다. `#101`은 그 빌드에 들어간 가장 최근 PR(병합 커밋 본문의 `PR #N`), 다음은 커밋, 시각은 그 커밋 시각을 보는 브라우저의 시간대로 적는다. 속으로는 main 커밋 수 `build`도 두어 배포끼리 앞뒤를 견준다 (버전명이 없으면 `v465`처럼 이것을 이름으로 쓴다). "내 PR이 들어갔나"는 `#` 번호로, "최신인가"는 줄 끝으로 본다.
- **만드는 곳:** vite 플러그인 `tools/version/version.mjs`(`buildVersion`)가 빌드·개발 서버를 띄울 때 git HEAD를 읽어 `import.meta.env.VITE_GAMEBLOG_VERSION`(JSON 글)으로 넣고, 빌드는 `dist/version.json`도 낸다. 순번과 번호는 기록을 다 받아야 셀 수 있어 `deploy.yml`의 checkout은 `fetch-depth: 0`이다. 얕은 clone이면 그날 순번을 셀 수 없을 때 날짜만(`2026.12.14`) 쓴다. 테스트(vitest)에서는 넣지 않는다 (`currentVersion()`이 null, 줄은 `VER  --`).
- **배포와 견주기:** 배포 페이지는 (디버그 패널과 상관없이) `version.json`을 `cache: 'no-store'`와 시각 쿼리로 처음 한 번, 그 뒤 1분마다 받는다. 더 새 배포가 있으면 첫 줄 끝이 `2026.12.14-3  new 2026.12.14-4: reload`가 된다. `VER` 줄 끝은 커밋이 같으면 `latest`, 더 새 배포면 같은 알림, 받지 못하면 아무것도 붙이지 않고, 받는 동안은 `..`이다. 개발 서버는 `dev`를 붙이고 견주지 않는다. GitHub Pages가 페이지를 10분쯤 캐시해서 배포 직후에도 옛 페이지가 열릴 수 있는데, 그때 이 줄이 `reload`를 알린다.
- **콘솔:** 페이지를 열면 콘솔에도 `GameBlog 2026.12.14-3  #101  a0e8a26  14:21`을 한 번 적는다.
- **코드:** `version.ts`(`parseVersion`, `formatVersionTag`(첫 줄), `formatVersionLine`(`VER` 줄), `compareVersion`, `fetchDeployedVersion`), 표시는 `frameCounter.ts`.

## 함정·한계

- 프레임 수는 콘텐츠 그리기 고리와 따로 rAF를 돌려 화면 갱신 빠르기를 잰다 (콘텐츠가 그리기를 건너뛰어도 그대로). CPU·GPU 시간은 실행 틀 프레임에서 잰다.
- 페이지마다 프로파일러가 하나다. 메인 페이지가 연 콘텐츠는 콘텐츠 틀 안에서 `main.ts`가 다시 돌아 제 표시를 갖고, 그동안 메인 페이지 표시는 숨는다 (`.has-content-frame`).
- 기본 표시(한 줄, 버전 포함)는 콘텐츠의 왼쪽 위 버튼과 겹치지 않는다. 자세한 표시는 그 버튼과 디버그 패널을 덮지만 누르기는 막지 않는다.
- 그리기 세기는 실행 틀 프레임 처음에 지우고 끝에 모은다 (여러 번 그려도 전체). WebGL은 `renderer.info`를 건드리지 않는다. gpu 층은 `resetFrameStats`로 지우고 `frameTotals`를 읽으며, `MEM`에 바이트 합(`gpu`)을 더한다.
- GPU 시간 쿼리(TIME_ELAPSED)는 한 번에 하나만 열 수 있다. 콘텐츠나 다른 모듈이 같은 쿼리를 쓰면 안 된다. 필요하면 이 모듈의 `GpuTimer`를 같이 쓰도록 키운다.
- DOM 요소라 캔버스 `toDataURL`로 찍는 미리 보기 그림([content/home.md](../content/home.md) "미리 보기 최신화")에는 들지 않는다.
- 작업 브랜치 개발 서버에서는 기억 열쇠에 브랜치 이름 공간이 붙는다 ([save.md](save.md) "저장소 이름 공간").
