# 디버그 패널 (lib/profiler)

모든 화면 왼쪽 위 프레임 표시 밑에 기본으로 붙는 공용 디버그 패널: 측정 묶음, 프레임 간격 그래프, 씬마다 다른 단추를 한곳에 모은다. 측정 값의 뜻은 허브 문서 [profiler.md](../profiler.md)에 있다.

- **기준:** main `1c03fe6` (2026-12-22)
- **규칙:** [rules.md](../../rules.md)의 "컨셉"(화면 글의 예외), "구조"

## 디버그 패널

2026-12-21 사용자 요청("프로파일을 디폴트로 넣고, 모든 씬에 개선된 디버그 패널"): 전에는 `?profile`을 붙여야 자세한 줄이 뜨고, 씬 단추는 구체 들판만 따로 패널을 띄웠다. 이제 패널 하나가 기본으로 모든 씬(메인 페이지, 콘텐츠 틀 안 콘텐츠, `?content=` 직접 연 콘텐츠)에 붙는다.

```
60 FPS  16.7 ms  2026.12.22-49         ← 첫 줄 (늘 보인다)
[▾ fold] [save trace]                  ← 단추 줄
▁▂▁▁▇▁▁                                ← 프레임 간격 그래프
▾ CPU            3.2 ms  max 6.1       ← 묶음 제목과 요약, 밑에 예산 막대
  busy   19%     device  fair          ← 칸
  upd             1.1    2.0           ← 시간 줄: 이름, 평균, 최대, 바탕 막대는 몫
  [prep           0.2    0.4]          ← 구간 줄 (누르면 끄고 켠다)
▾ GPU            5.1 ms  max 7.0
  canvas 2560x1600   pixels 4.1M
  upload 1.8 KB      upload max 4.0 MB
  late shaders 0
  scene           4.0    5.2           ← 렌더 패스별 GPU 시간
▾ HITCH   2 in 10s  1% low 31 FPS
▸ DRAW          85 calls  1.2M tri     ← 접힌 묶음도 요약은 보인다
▸ MEM          JS 48 MB  GPU 134.0 MB
▾ CULL     culling ON  0.12 ms  [C]    ← 콘텐츠가 note로 적은 묶음
▸ LOAD                 ready 2.10s
scene [culling]                        ← 씬 값 끄고 켜기 (바로)
url   [post] [cloth] [cache]           ← 주소 쿼리 값 (누르면 바꿔 다시 불러온다)
VER  2026.12.22-49  #312  …  latest
```

## 묶음

2026-12-22 사용자 요청으로 한 덩어리 글을 묶음으로 나눴다. 전에는 줄 길이가 값마다 바뀌어 패널 폭이 흔들리고(구체 들판 413px), 모든 줄이 같은 무게라 필요한 값을 찾기 어려웠다.

- **폭·높이:** 폭 270px로 고정하고, 화면보다 길면 패널 안에서 굴린다 (묶음 제목이나 구간 줄 위에서 휠·끌기).
- **접기:** 제목 줄을 누르면 그 묶음만 접고 편다. `localStorage` `gameblog.profile.groups`가 기억한다. 처음에는 `DRAW`·`MEM`·`LOAD`가 접혀 있고, 폭 600px보다 좁은 화면(휴대폰)은 측정 묶음을 모두 접어 시작한다. 콘텐츠가 적은 묶음은 어디서나 펼쳐 시작한다.
- **색:** 상태에만 쓴다. 시간은 16.7 ms 안이면 흰색, 33.3 ms 안이면 노랑, 넘으면 빨강이다 (`timeLevel`). 튄 프레임이나 늦은 셰이더가 있으면 노랑이다.
- **막대:** 제목 밑 막대는 30fps 한 프레임(33.3 ms)에서 쓴 몫이고 가운데 금이 60fps다. 시간 줄의 바탕 막대는 그 묶음 평균에서 차지한 몫이다. 구간은 `upd`·`send` 안에 들어 있어 줄을 다 더하면 전체를 넘는다.
- **설명 풍선:** 묶음 제목, 칸, 줄에 마우스를 올리면 우리말 설명이 뜬다. 휴대폰은 누르면 뜨고 6초 뒤나 다른 곳을 누르면 닫힌다 (제목과 구간 줄은 접기·끄기도 함께 한다). 아래 "설명 풍선".
- **코드:** 내용은 순수 함수 `panelGroups`(`panelModel.ts`), DOM은 `panelView.ts`가 맡고 달라진 글만 고친다.

## 설명 풍선

지표 이름이 약어라 처음 보면 뜻을 알기 어려워 더했다 (2026-12-22 사용자 요청).

- **공용 지표:** `panelHelp.ts`에 적는다. 새 칸이나 줄을 더하면 설명도 더한다 (`panelModel.test.ts`가 빠진 것을 잡는다).
- **콘텐츠가 만든 이름:** 구간·GPU 패스·`note` 묶음은 그 콘텐츠가 `profiler.describe(이름, 설명)`으로 적는다. 없으면 일반 설명이 뜬다.
- **자리:** 패널 오른쪽에 두고, 좁은 화면은 그 줄 아래나 위에 둔다 (`panelTip.ts`의 `tipPosition`). 설명이 있는 칸은 누르기를 받으므로 그 밑의 씬으로 누르기가 넘어가지 않는다.

## 켜기·단추

- **기본:** 켬, 펼침. 자세히 재기(`profiler.enable()`)도 함께 켜진다.
- **접기:** `▾ fold`를 누르면 첫 줄과 `▸ debug` 단추만 남는다. 이 브라우저가 `localStorage` `gameblog.profile.collapsed`로 기억하고 콘텐츠 틀(iframe)도 같은 값을 읽는다. 접은 동안은 측정 묶음·그래프·단추를 고치지 않는다.
- **끄기:** 주소에 `?profile=0`(또는 `off`)을 붙이면 첫 줄만 남고 자세히 재기도 하지 않는다 (WebGPU 타임스탬프 쿼리도 만들지 않음). `localStorage` `gameblog.profile`에 `'0'`으로 기억하므로 쿼리를 지워도 꺼진 채다. `?profile`(또는 `=1`)로 다시 켜고 그 기억을 지운다. 옛 값 `'1'`은 켬으로 읽는다.
- **단추 줄:** 단추가 없는 줄은 숨는다. 설명이 없는 글과 빈 곳은 누르기를 막지 않는다(`pointer-events: none`). 손가락 기기에서는 제목과 구간 줄이 더 높다.
- **구간 줄:** `profiler.time`으로 잰 구간마다 `CPU` 묶음에 하나 ([profiler.md](../profiler.md) "구간 시간"). 실행 틀이 `prep`·`scene`·`post`를 모든 `content.render` 콘텐츠에서 재고, 메인 페이지는 제 구간을 잰다.
- **`scene` 줄:** 콘텐츠가 `debugControls.toggle(이름, 읽기, 쓰기)`로 올린 값. 다시 불러오지 않고 바로 바뀐다. 지금은 구체 들판 `culling`(`C` 키와 같다).
- **`url` 줄:** 그 페이지가 읽은 주소 쿼리 값. 누르면 그 쿼리만 바꾼 주소로 다시 불러온다(다른 쿼리·해시는 그대로, `flagHref`). 콘텐츠 틀 안이면 틀만 다시 불러온다. 지금 단추:

| 단추 | 끈 쿼리 | 어디서 | 문서 |
|---|---|---|---|
| `post` | `?post=off` | 메인 페이지 후처리(제목 카드만 남김), Sponza 후처리 | [content/home.md](../../content/home.md), [content/sponza.md](../../content/sponza.md) |
| `retro` | `?retro=off` | 메인 페이지 레트로 모듈 | [content/home.md](../../content/home.md) |
| `batch` | `?batch=off` | 메인 페이지 멈춘 메시 묶기 | [batching.md](../batching.md) |
| `progressive` | `?progressive=off` | 메인 페이지 점진 공개 | [plans/progressiveLoad.md](../../plans/progressiveLoad.md) |
| `cloth` | `?cloth=off` | Sponza 천 | [content/sponza.md](../../content/sponza.md) |
| `cache` | `?cache=off` (켤 때 `?cache=on`) | 코드로 만드는 리소스 캐시를 여는 콘텐츠 | [resourceCache.md](../resourceCache.md) |
| `uber` | (켤 때 `?uber=1`) | PBR 우버 셰이더 | [shading.md](../shading.md) |

## 단추 더하기

- **주소 값:** 값을 읽는 곳에서 `debugControls.flag({ param, on })`을 한 번 부른다. `on`은 이 페이지에서 지금 켜졌는지. 끈 쿼리 값이 `off`가 아니면 `offValue`, 켤 때 쿼리를 붙여야 하면 `onValue`(기본 `null`: 지움)를 준다. 같은 쿼리를 여러 곳이 알려도 단추는 하나다. 읽기 함수(`batchRequested(search)` 따위)는 테스트가 주소 글로 부르므로 그 안이 아니라 부르는 자리에서 알린다.
- **바로 값:** `ctx.own(debugControls.toggle(이름, 읽기, 쓰기))`. 콘텐츠가 닫히면 내려간다.
- **묶음 글:** `profiler.note(이름, 글)`. 이름은 짧게(`CULL`, `BATCH`), 글의 첫 줄은 제목 옆 요약이고 `\n` 뒤는 본문이다. 본문 한 줄은 39자 안으로 둔다(넘으면 줄이 바뀐다). 바뀔 때만, 자주 바뀌면 0.25초(`FRAME_WINDOW_SECONDS`)마다 부르고, `profiler.enabled`가 거짓이면 부르지 않아도 된다. 닫힐 때 `null`로 지운다.
- 씬 전용 패널을 따로 띄우지 않는다. 모두 이 패널에 올린다.

## 비용

모든 방문자에게 기본으로 켜지므로 휴대폰(목표 30fps)에서 프레임마다 드는 일을 작게 둔다.

- **프레임마다:** 구간마다 시계 두 번(`performance.now`), 최근 프레임 고리 버퍼에 수 몇 개(새 객체 없음), WebGPU 렌더러 `info.reset`과 그리기 세기 읽기, 실행 틀 구간 셋의 함수 셋.
- **0.25초마다:** 펼친 묶음에서 값이 달라진 글과 막대만 고친다. 접은 묶음은 요약만 고친다. 단추 줄은 목록이나 값이 바뀔 때만 다시 만든다.
- **1초마다:** 튄 프레임 보고(`HITCH` 줄, 최근 10초 프레임 분포, `HITCH_REPORT_MS`). 전에는 0.25초마다 구간 수만큼 다 정렬했다. 이제 간격은 한 번만 정렬하고, 일·구간의 중앙값은 튄 프레임이 있을 때만 다 정렬하지 않고 고른다(`selectNth`).
- **잰 값 (2026-12-21, 클라우드 PC의 Node, 브라우저·휴대폰 아님):** 구간 13개, 60fps 시계를 흉내 낸 3만 프레임에서 프레임마다 일 약 1 µs, 모으기를 프레임에 나누면 1.5 µs(튄 프레임 없음)~3.9 µs(2초에 한 번 튐), 1초마다 새로 내는 보고 하나가 상위 1%에서 0.2~0.35 ms. 휴대폰 CPU는 몇 배 느리다고 어림한다. DOM 글 바꾸기·그래프·합성 비용은 재지 못했다.
- **그래프:** 0.1초(`GRAPH_REFRESH_MS`)마다 막대 260개를 캔버스 2D에 그린다 (전에는 매 프레임). 접으면 그리지 않는다.
- **GPU 시간:** WebGPU 렌더러는 만들 때 `trackTimestamp`를 켜 패스마다 타임스탬프 쿼리를 쓰고, 프레임마다 결과를 비동기로 푼다(하나가 풀리는 동안은 미룬다). 장치가 `timestamp-query`를 주지 않으면(많은 휴대폰) 켜지지 않아 비용도 없다. `?profile=0`이면 만들지 않는다.
- **WebGL 감싸기:** `GlWaitMeter`·`DrawCounter`·`GpuSampler`(1초에 한 번 GPU를 비움)는 three.js `WebGLRenderer`일 때만 붙는다. 지금 실행 틀은 `WebGPURenderer` 하나라(WebGL2 대체 백엔드 포함) 붙지 않는다. 그래서 `CPU` 묶음에 `wait`가 없고 구간 줄에도 `gl`·`wait`가 없다.
- **장치 감싸기:** `DeviceMeter`는 버퍼·텍스처를 올릴 때마다 함수 하나와 덧셈을 더한다. 패스별 시간은 이미 읽던 타임스탬프를 나누는 것이라 쿼리가 늘지 않는다.
- **확인:** 실기기에서 켠 것과 `?profile=0`을 견줘 본 적은 없다 (2026-12-21). 휴대폰에서 둘의 FPS·`upd`·`send`를 견주면 패널 몫이 보인다.
