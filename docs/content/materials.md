# 재질 격자 (`?content=materials`)

한 캐릭터 모양(구·둥근 큐브 몸 + 눈 둘)에 입힌 스타일 재질 아홉 가지를 3 × 3으로 나란히 보는 고정 카메라 씬이다 (2026-12-16 사용자 요청). 카메라 조작은 없고, 젤리만 눌러 볼 수 있다. 검토와 용어집은 [plans/materialStyles.md](../plans/materialStyles.md).

- **기준:** main `8eeaa6d` 이후 (2026-12-16)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더", "three.js"
- **관련:** [lib/shading.md](../lib/shading.md), [lib/screenPass.md](../lib/screenPass.md) (블룸), gpu 길은 [lib/render/sceneReads.md](../lib/render/sceneReads.md)·[lib/shading/wgsl.md](../lib/shading/wgsl.md)

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/materials/`) |
|---|---|
| 아홉 스타일 목록·격자 자리·카메라 | `styles.ts` (GPU 없음, `materials.test.ts`) |
| 칸 조립(몸·눈·둘레 빛 껍데기·뒤 장식·속 물체), 점토·툰 재질 | `graphics/materialsLayer.ts` |
| 티타늄 결(이방성 금속) | `shaders/metal.ts` (값 `TITANIUM`) |
| 반투명 재질(Frosted, Jelly), 젤리 정점·법선 눌림 | `shaders/glass.ts` |
| 젤리 눌림 스프링·누른 점 찾기 | `jelly.ts` (GPU 없음, `jelly.test.ts`), 포인터·uniform 잇기는 `graphics/materialsLayer.ts` |
| 자체 발광 재질(Quicksand, Aurora, Sunset, Cathode), 눈 | `shaders/emissive.ts` |
| 프레넬 림·둘레 빛 껍데기 | `shaders/common.ts` |
| 이름표(그림·판) | `graphics/labels.ts`, 자리·크기는 `styles.ts`(`labelCenter`, `LABEL_SIZE`) |
| 빛 방향·배경·블룸 | `tuning.ts`·`tuning.json` |
| 두 길이 같이 읽는 값: 껍데기 색·눈 색 / Cathode·티타늄 값 / 이름표 그림 | `graphics/look.ts` / `shaders/constants.ts` / `graphics/labelArt.ts` (three 없음) |
| gpu 길(`?engine=gpu`): 칸 조립·젤리·이름표 / 재질 WGSL | `graphics/gpu/materialsGpuScene.ts` / `graphics/gpu/materialTypes.ts` |

## 두 그리기 길

WebGPU 포팅 단계 6 ([plans/webgpuPort.md](../plans/webgpuPort.md))로 두 길이 있다. 기본은 순수 WebGPU 길(`MaterialsGpuScene`, WGSL), `?engine=three`면 three 길(`MaterialsLayer`, TSL). 콘텐츠는 고른 길의 그림 코드만 `preload`로 받는다. 식은 같고(TSL 한 줄 = WGSL 한 줄), 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다 (시계를 멈추고 이름표는 빼고).

- 재질 타입은 `materials.<이름>`(껍데기·Frosted·Jelly·Quicksand·Aurora·Sunset·Cathode·티타늄·이름표). 젤리 눌림은 정점 단계 변형 `JELLY`(몸·껍데기)와 속 물체 노드의 지역 행렬(`setLocalMatrix`)로 같다. Cathode 겉면 배율은 재질 값 `shellScale`.
- 반투명 몸(Frosted·Jelly)은 재질 상태 `readsScene`으로 뒷배경을 밉으로 흐려 읽는다 (three `viewportMipTexture`). 티타늄 반사는 `enableRoomEnvironment`가 구운 방 환경 큐브 맵을 큐브 자리 `env`로 읽는다.
- 진흙(공용 PBR)의 빛(세기 1.7·하늘·땅)은 three 길에서 재질이 따로 받고, gpu 길은 프레임 빛으로 넘긴다 (`CLAY_LIGHT`, 다른 재질은 빛 방향만 읽는다). 툰 윤곽은 공용 `outline`.
- 블룸은 gpu판 모듈(`standaloneGpuPassFactories`)로 같은 튜닝 값을 읽는다.

## 스타일별 구현

| 스타일 | 몸 | 만든 법 |
|---|---|---|
| Frosted Membrane | 구 | `viewportMipTexture`로 뒤 화면을 밉 5단으로 흐려 읽고 푸른 색을 입힘 + 프레넬 림 + 둘레 빛. 뒤에 색 막대를 세워 흐림이 보이게 한다 |
| Quicksand Glow | 구 | 어두운 남색 몸, 프레넬 가장자리를 `fbm3` 노이즈가 흔드는 노랑~주황으로 채움 + 둘레 빛 |
| Cathode Tube | 큐브 | 몸을 굵은 화소 칸(4 CSS 픽셀)으로 나눠 칸마다 한 색, 윤곽은 계단처럼 깎임. 칸마다 가로 줄·세로 틈, 밝기 깜박임 (아래 "Cathode 계단 윤곽") |
| Brushed Titanium | 구 | 결 방향으로 늘어나는 금속 반사 + 방 환경 맵, 가는 결 줄 (아래 "티타늄 결") |
| Clay Blank | 큐브 | 공용 PBR 거친 점토 무늬(`clay`) |
| Aurora Edge | 구 | 거의 검은 몸, 프레넬 값으로 파랑 → 보라 → 분홍 |
| Sunset Neon | 큐브 | 몸 좌표 y로 위 노랑·아래 주황(휜 경계) + 안쪽 흰 테두리 + 둘레 빛 |
| Jelly Squish | 구 | 반투명 보라 + 덜 흐린 뒷배경 읽기, 속에 노란 물체·눈, 쉴 때 위아래 출렁임 + 누르면 눌렸다 되튐 (아래 "젤리 누르기") |
| Toon Shade | 큐브 | 공용 `toon`(3단 음영) + `outline`(뒤집은 껍데기) |

몸마다 보는 각이 달라 보이도록 천천히 돌고 기울어진다. 눈은 자체 발광 단색 알약이다.

칸마다 몸 위에 "번호 이름" 이름표가 뜬다 (2026-12-17 사용자 선택). 아홉 줄을 세로로 쌓은 캔버스 그림 한 장(기기 글꼴, 리소스 없음)과 판 아홉 장을 합친 메시 하나라 그리기 호출 하나다. 이름표는 칸과 함께 돌지 않고 빛도 받지 않는다. 글자색은 블룸 문턱 바로 아래라 거의 번지지 않는다.

## 젤리 누르기

2026-12-17 사용자 선택. 마우스·터치로 젤리 몸을 누르면 누른 점의 방향(몸 좌표에서 그 점의 바깥 방향)으로 눌렸다가 서너 번 출렁이며 선다.

- **누른 점:** 캔버스 `pointerdown` → 카메라 광선(`pickRay`) → 젤리 칸 가운데 반지름 1 구와 만남(`raySphere`) → 칸의 돌림을 거꾸로 걸어 몸 좌표로. 마우스를 젤리 위에 올리면 손가락 커서가 된다.
- **스프링:** `JellySpring`, 덜 감쇠한 스프링 하나(눌림 양 `amount`, 축 `axis`)를 1/120초 걸음으로 푼다. 출렁이는 중(|눌림| ≥ 0.15)에 또 누르면 축은 그대로 두고 속도만 더한다. 값은 `JELLY_SPRING`, 한도는 `SQUISH_LIMIT`.
- **변형:** 축 방향 1 − s배, 옆 1 + s/2배의 선형 눌림을 쉴 때 출렁임(y 축) 다음에 겹친다. 몸과 둘레 빛 껍데기는 `jellyPosition`(`positionNode`)이 정점을 옮기고 법선은 역전치로 고쳐 `normalLocal`에 넣는다 (가장자리 빛·굴절이 눌린 모양을 따른다). 속 물체·눈은 같은 행렬(`squashMatrix`)을 CPU에서 묶음 하나에 건다. CPU 일은 값 몇 개뿐이다.

## Cathode 계단 윤곽

2026-12-17 사용자 선택. 낮은 해상도 화면처럼, 몸의 윤곽이 화소 칸 단위 계단으로 깎이고 칸 안은 한 색이다.

- **칸:** `CATHODE_PIXEL`(4) × 화면 배율(`screenDPR`, 최대 2) 실제 픽셀. 칸 안 아래 1/4 줄이 어두운 주사선, 왼 1/4 줄이 옅은 틈이다.
- **겉면:** 몸 정점을 `CATHODE_SHELL`(1.15)배 키워 그린다. 칸이 몸 윤곽 밖까지 차려면 몸 밖 여유가 칸 반 대각선보다 넓어야 한다 (`materials.test.ts`가 가로 320 CSS 픽셀 폰으로 확인).
- **칸 가운데 광선:** 조각마다 겉면 위치를 화면 미분(`dFdx`·`dFdy`)으로 칸 가운데까지 옮기고, 눈에서 그 점으로 가는 광선을 둥근 큐브 거리장으로 24번 따라간다. 닿지 않으면 `Discard`. 미분을 화면 좌표의 미분으로 나눠 WebGL(세로 뒤집힘)에서도 방향이 맞는다.
- **색·깊이:** 닿은 점의 법선(거리장 기울기)으로 정면·림을 정하고, 깊이도 그 점으로 쓴다(`depthNode`). 겉면 깊이를 쓰면 몸 앞의 눈이 가려진다.

## 티타늄 결

2026-12-17 사용자 선택. 선반에 돌려 깎은 금속처럼, 몸의 위아래 축을 도는 가는 고리 결이 있고 빛이 결을 가로질러(위아래로) 길게 늘어난다.

- **결 방향:** 몸의 y 축(칸과 함께 돈다)과 법선의 외적이 결 방향 t, 법선과 t의 외적이 가로 방향 b. 극에서는 아무 옆 방향을 쓴다. 정점 일은 없고 모두 조각 셰이더에서 한다.
- **직접광:** 이방성 GGX(Burley). 거칠기를 결 방향은 1 − `grain`, 가로는 1 + `grain`배로 나눠 하이라이트가 b 쪽으로 길어진다.
- **방 반사:** 같은 방 환경 맵을 거칠기에 맞는 밉 단으로 읽되, 법선을 t에 수직인 보는 면 쪽으로 굽혀(Filament의 굽힌 법선) 반사도 b 쪽으로 늘어난다. 환경 맵은 `prepare`가 `setEnvironment`로 넘긴다.
- **결 줄:** 몸 좌표 법선 y를 `lines`(260)줄로 나눠 줄마다 밝기(±`lineContrast`)와 거칠기를 조금 흔든다. 줄이 화소보다 가늘어지면(`fwidth`) 흔들림을 줄여 무늬가 깨지지 않는다.
- **톤:** 공용 PBR처럼 `PBR_TONE`(AgX·ACES)을 거쳐 내보낸다. 공용 PBR 재질이 아니라 그림자·가림 같은 공용 옵션은 받지 않는다.

## 함정·남은 일

- 반투명 몸은 그리기 순서가 정한다: 둘레 빛 껍데기(0) → 불투명 몸(1) → 반투명 몸(2). 껍데기는 뒷면만 그려 몸 안쪽이 불투명이면 깊이로 가려진다.
- `viewportMipTexture`는 몸을 그릴 때 화면을 복사한다. 반투명 몸이 둘이라 괜찮지만 많아지면 비용이다.
- 젤리 누르기는 몸 전체를 한 축으로 누르는 선형 변형이라, 누른 자리만 오목하게 패지는 않는다. 누른 자리는 변형 전 구로 찾는다.
- Cathode는 깊이를 조각에서 써서 이른 깊이 검사가 꺼지고, 칸 가장자리 조각마다 광선 24걸음을 걷는다. 몸 하나라 작지만 큰 몸이 늘면 비용이다. 둥근 큐브(`CUBE_SIZE`, `CUBE_RADIUS`)를 바꾸면 거리장도 같이 따라간다.
- 티타늄 톤 매핑은 공용 PBR 출력부를 따라 쓴 것이라, 공용 톤 매핑이 바뀌면 `shaders/metal.ts`도 같이 고친다.
- 별 모양 몸은 없다. 이름표는 몸 위에 떠 있고, 그림처럼 젤리 몸 속에서 번지지는 않는다. 기기 글꼴이라 기기마다 글자 모양이 조금 다르다.
- 2026-12-21 포팅 중에 three 길 방 환경 맵이 반쯤 검게 구워지던 것을 고쳤다: 실행 틀이 `autoClear`를 끄고 그려 `CubeCamera`가 면 사이 깊이를 지우지 않았다 (캔버스 크기에 따라 여섯 면 중 두세 면이 비었다). 이제 굽는 동안만 켠다 (`createNodeSceneEnvironment`). 티타늄 반사가 고르게 밝아졌다.
- 화면은 클라우드 헤드리스 Chromium(WebGL2 대체)으로 확인했다. 실제 WebGPU 화면은 로컬에서 확인이 필요하다.
- 메인 페이지 목록(`contents.json`)에는 아직 없다.
