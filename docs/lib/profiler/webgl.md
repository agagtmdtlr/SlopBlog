# WebGL 측정 (lib/profiler)

WebGL 렌더러를 붙였을 때만 도는 측정: GPU 어림값(`GpuSampler`)과 그리기 세기(`DrawCounter`). three.js `WebGLRenderer`를 쓰던 때(2026-12-14 전) 만들었다. 지금 실행 틀은 gpu 층만 붙여(WebGPU 포팅 단계 8e에 three.js를 지웠다) 이 둘은 돌지 않고, GPU 시간은 타임스탬프 쿼리, 그리기 세기는 gpu 층이 센 값이다 ([gpu.md](../gpu.md) "재기"). 허브 문서는 [profiler.md](../profiler.md).

- **기준:** main `1cb2a73` (2026-12-21), 허브 문서에서 옮김
- **규칙:** [rules.md](../../rules.md)의 "구조"

## GPU 어림값

모바일 브라우저 대부분과 Safari·Firefox는 `EXT_disjoint_timer_query_webgl2`를 주지 않아, 전에는 GPU 줄이 늘 `n/a`였다 (2026-12-14 사용자 요청으로 어림을 더함). 이제는 확장이 없으면 `GpuSampler`로 어림한다.

- **재는 법:** 1초에 한 프레임만, `beginGpu`에서 GPU를 비운다(`finish` 뒤 화면 버퍼 1픽셀 `readPixels`: 마지막 그림이 앞선 그림을 다 읽어 만드므로 모든 그리기가 끝나야 값이 온다). 시각 `start`를 찍고, 그리기를 다 보낸 `endGpu`에서 시각 `sent`를 찍고 다시 GPU를 비워 `done`을 찍는다.
- **아래(`lowMs` = done − sent):** 명령을 다 보낸 뒤 GPU가 더 일한 시간. GPU가 보내는 동안 먼저 일한 몫이 빠져 실제보다 작을 수 있다. 다만 브라우저가 명령을 GPU 프로세스로 넘기고 받는 왕복 시간이 들어 0이 되지는 않는다.
- **위(`highMs` = done − start):** GPU가 놀던 때부터 다 처리할 때까지. 명령 보내기(CPU) 시간과 왕복이 섞여 실제보다 크다.
- **보이는 값:** 마지막 표본 넷의 평균. 간격(0.25초)마다 비우지 않는다. 표시는 `GPU  est 4.2-7.9 ms`.
- **값을 흐리지 않게:** 재는 프레임에서 GPU를 기다린 시간(앞뒤 두 번)은 CPU 시간에서 뺀다. 그 프레임은 CPU와 GPU가 겹쳐 돌지 못해 1초에 한 번 조금 늦고, FPS 줄에 아주 작게 보일 수 있다. 자세히 재기(디버그 패널, 기본)를 켰을 때만 돈다.
- **한계:** 확장 값과 달리 범위 안 어디인지는 모른다. 타일 방식 모바일 GPU는 그리기를 모았다 늦게 처리하므로 실제는 대개 위쪽에 가깝다. 실기기에서 맞춰 본 적은 없다 (2026-12-14). 모바일 CPU 줄이 GPU를 기다린 시간을 품는 일(브라우저가 명령 버퍼가 찰 때 세움)은 그대로다.
- **상태:** `gpuState`가 `estimating`, 값은 `ProfileStats.gpuEstimate`(그때만, 아니면 `null`). 확장이 있으면 늘 확장을 쓴다. 표본 프레임에 `PIXEL_PACK_BUFFER`가 걸려 있으면 그 프레임은 건너뛴다. 읽는 틀만 잠깐 화면으로 바꿨다 되돌려 three.js가 기억하는 상태는 그대로다.

## 그리기 세기

three.js `renderer.info.render`는 정점을 세지 않고, 삼각형은 `TRIANGLES` 모드만 센다(띠·부채는 빠짐). 여러 개 그리기(`BatchedMesh`의 `WEBGL_multi_draw`)는 호출 하나로 센다. 그래서 `enable()` 뒤에는 `DrawCounter`가 three.js가 쓰는 WebGL 컨텍스트 객체의 그리기 함수를 감싸 그 자리에서 센다 (세고 나서 원래 함수를 그대로 부른다).

| 함수 | 정점 수 | 인스턴스 |
|---|---|---|
| `drawArrays(mode, first, count)` | `count` | 1 |
| `drawElements(mode, count, …)`, `drawRangeElements(mode, start, end, count, …)` | `count` (인덱스 수) | 1 |
| `drawArraysInstanced(…, count, instances)`, `drawElementsInstanced(…, instances)` | `count` × `instances` | `instances` (`InstancedMesh.count`, `InstancedBufferGeometry.instanceCount`) |
| `WEBGL_multi_draw`의 `multiDraw…WEBGL` | 그리기마다 `counts[i]` (× `instanceCounts[i]`) | 인스턴싱 판이면 그리기마다 |

- 도형 수는 모드로 정한다: `TRIANGLES` `count/3`, `TRIANGLE_STRIP`·`TRIANGLE_FAN` `count-2`, `LINES` `count/2`, `LINE_STRIP` `count-1`, `LINE_LOOP` `count`, `POINTS` `count`. 모두 인스턴스 수를 곱한다.
- 호출 수는 API 호출 수다. 여러 개 그리기 확장은 그리기가 여럿이어도 호출 하나로 센다.
- 확장은 three.js가 `getExtension('WEBGL_multi_draw')`로 처음 받을 때 감싼다 (`getExtension`도 감쌌다). 확장을 미리 켜지 않는다.
- 감싸기는 자세히 재기(`profiler.enable()`, 디버그 패널 기본)일 때만 붙는다. `?profile=0`이면 그리기 함수가 그대로다.
- 실행 틀 프레임 밖(`beginFrame` 전) 그리기는 세지 않는다. 편집기 픽셀 고르기([objects.md](../../tools/editor/objects.md) "픽셀 고르기")가 이벤트·편집기 고리에서 그리는 1픽셀 번호 그림도 여기에 들어 값에 섞이지 않는다.
