# 지운 콘텐츠의 기록

<!-- 색인: 지운 콘텐츠의 기록 | 행성 산책·색칠 놀이·2048·뱀·타워 뱀·룰렛 체스, 구도 연습 씬(기차·거인의 손), 되살리기 -->

코드째 지운 콘텐츠 여섯, 구도 연습용 씬 둘, 메인 페이지의 옛 보기 둘이 무엇이었는지, 되살리려면 어느 커밋의 어디를 보면 되는지 남긴다.

- **기준:** main `1df321d` (2026-12-22)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "구조"

## 되살리기

| 무엇 | 지우기 직전 커밋 |
|---|---|
| 콘텐츠 여섯, 그 분석 문서(`docs/analysis/<이름>.md`), 스티커 도구 `tools/sticker/` | `492373c` |
| 행성 산책이 쓰던 엔진 그리기 경로(`src/engine/render/`: 툰 셰이더, 그림자 패스, 빌보드, CPU 스키닝, 영상 화면) | `7cad6c5` |
| 구도 연습용 씬 둘 `src/content/train/`·`src/content/giant-hand/`, 문서 `docs/content/train.md`·`giantHand.md` | `1df321d` |
| 메인 페이지의 코믹 프레임·카드 목록 보기(`src/home/`, 설명은 그 커밋 `docs/analysis/home.md` "숨긴 보기") | `4212ab2` |

```bash
git show 492373c:docs/analysis/chess.md      # 옛 분석 문서 읽기
git checkout 492373c -- src/games/chess      # 코드 꺼내기
```

- **미니 게임:** 게임 계층(`src/games/game.ts`·`index.ts`, `lib/gameShell/`, `main.ts`의 `?game=` 갈래, `index.html`의 `#play`, `style.css`의 `is-game` 절)은 걷었으므로 꺼내지 않는다. 게임을 `content/<id>/`의 `ContentDefinition`으로 옮겨 실행 틀에 올린다 ([architecture.md](../engine/architecture.md)): rAF 고리 → `update`/`fixedStep`(느린 박자는 `Ticker`), 놀이 상태 → `ctx.session`, 키·포인터 → `ctx.input`이나 조작 모듈, 렌더러 → `ctx.graphics` 층이나 `draw`, "메인으로" → 시작·멈춤 화면 모듈.
- **행성 산책:** 엔진 그리기 경로를 `7cad6c5`에서 꺼내 콘텐츠의 재질 타입·scene 데이터로 다시 만들어야 한다 (`RenderLayer`는 WebGPU 포팅 단계 8e에 지웠다).
- **함께 되돌릴 것:** 등록부 `CONTENT_LOADERS`, `contents.json` 항목, `style.css`의 그 절, `assets/manifest.json`의 미리 보기 항목.
- **리소스:** 옛 미리 보기·스티커 파일은 기준 커밋의 목록이 가리키므로 `assets:gc`가 지우지 않는다 (전체 기록이 있는 클론에서 돌릴 때). 받을 수 없으면 다시 찍는다 ([home.md](home.md) "미리 보기 최신화").

## 한눈에

| 콘텐츠 | 옛 주소 | 코드 (`492373c`) |
|---|---|---|
| 행성 산책 | `?scene=planet` | `src/content/planet/`, `src/content/common/cameraRig.ts` |
| 색칠 놀이 | `?game=coloring` | `src/games/coloring/` |
| 2048 | `?game=2048` | `src/games/game2048/` |
| 뱀 | `?game=snake` | `src/games/snake/`, `src/lib/gridSnake/` |
| 룰렛 체스 | `?game=chess` | `src/games/chess/` |
| 타워 뱀 | `?game=tower-snake` | `src/games/towerSnake/` |

옛 분석 문서는 `docs/analysis/`의 `planet`, `coloring`, `game2048`, `snake`, `chess`, `towerSnake`. 함께 지운 것: 스티커 리소스 `astronaut-sticker`·원본 `astronaut-source`, 미리 보기 `preview/planet`·`coloring`·`2048`·`snake`·`chess`·`tower-snake` 항목. 지금은 `?game=`이 메인 페이지로, `?scene=planet`은 같은 id의 새 콘텐츠 작은 행성([planet.md](planet.md), 2026-12-21)으로 열린다. 남은 공용 모듈은 캐릭터(`lib/character/`)와 기록장(`lib/save/`).

## 무엇이었나

- **행성 산책:** 작은 행성을 캐릭터로 걷는 엔진의 첫 씬. 파스텔 물결 땅과 둥근 지형물, 표면 객체(텔레비전·로켓, 배치 파일로 구 표면을 따라 옮김), 모난 NPC와 말풍선 인사, 문어 외계인, 궤도 기차와 연기, 얼굴 달린 해의 낮과 밤, 바위 위성, 우주인 스티커, 인공위성과 신호 물결, 비눗방울 띠, 별 스카이박스.
- **색칠 놀이:** 해 질 녘 집과 방을 자유 시점으로 돌며 물체를 누르면 무작위 색이 채워지고 다 칠하면 클리어. 색은 판마다 무작위, 단위는 메시 조각(54개), 다시 칠할 수 없음. 문을 칠하면 열리고, 다 칠한 물체는 기능이 켜진다(해는 그림자, 조명은 빛, 사람은 눈과 목소리). 미니 게임 계층이 이 게임으로 생겼다.
- **2048:** 4 × 4 DOM 게임. 화면 글은 숫자와 끝날 때의 오림 글자(`2048!`, `GAME OVER`)뿐이고 버튼·점수 표는 그림. 판 기록을 기록장에 남겼다.
- **뱀:** 15 × 15 3D 판. 벽·제 몸에 부딪히면 끝. 먹을 때마다 빨라진다(초당 6.5칸에서 0.15칸씩, 최대 13칸). 방향을 두 번까지 미리 받는다. 몸 움직임은 `lib/gridSnake/`.
- **룰렛 체스:** 백·흑은 번갈아 두고, 수마다 룰렛이 반반으로 다음 수를 둘 사람(나·컴퓨터)을 정한다. 체크메이트하는 수를 둔 사람이 이긴다. 방금 떠나온 칸으로 바로 돌아갈 수 없고 무르기는 없다. 컴퓨터는 웹 워커의 알파-베타 탐색.
- **타워 뱀:** 몸 마디마다 타워를 싣고 29 × 29 판에서 몰려오는 적을 자동 공격하며 오래 버틴다. 타워 넷(화살·대포·얼음·번개), 적 넷, 세지는 무리, 미니맵.

**타워 뱀 결정** (코드 주석의 "타워 뱀 D"):

| 번호 | 결정 (2026-11-28) |
|---|---|
| D1 | 큰 판 + 머리를 따라가는 카메라 |
| D2 | 피해는 꼬리 끝 마디를 잃음. D2-2: 적이 몸 마디에 닿으면 피해 없음 |
| D3 | 울타리에 닿으면 마디를 잃고 오른쪽으로 꺾음 |
| D4 | 타워 마디 40개 한계 (가득 차면 꼬리 끝 타워를 바꿈) |
| D5 | 같은 타워 합치기는 만들지 않음 |
| D6 | 목표는 오래 버티기뿐 |
| D7 | 성장은 타워 상자뿐 |
| D8 | 이름과 id `tower-snake` |

## 구도 연습용 씬

2026-12-22에 지웠다 (사용자 요청). 참고 그림의 구도를 상자와 지형으로 잡아 보던 고정 카메라 씬이고, 메인 페이지 목록에는 올린 적이 없다. 지금 그 주소는 모르는 id라 초원으로 열린다.

- **초원의 기차** (`?content=train`): 언덕에 멈춘 상자 기차를 내려다본다. 배치 값은 `tuning.json`.
- **거인의 손** (`?content=giant-hand`): 원화 픽셀 좌표와 깊이로 큐브를 놓아 연못을 받쳐 든 손과 소녀를 잡는다. 이 방법은 옛 문서 "구도를 맞추는 방법"에 있다.
- **되살리기:** 폴더와 문서를 꺼내고 등록부 `src/content/index.ts`, `tools/gpu/content.gpucheck.ts`·`bundleSize.mjs`의 항목, 문서 색인을 되돌리면 된다. 지울 때는 두 길(three·gpu) 그림 코드가 다 있었지만, three.js를 지운 단계 8e 뒤로는 gpu 길(`graphics/gpu/`)만 살린다.

## 지운 메인 페이지 보기

메인 페이지를 콘텐츠로 옮기며 지웠다 (결정 R7, [architecture.md](../engine/architecture.md)).

- **코믹 프레임** (`comicPage.ts`, `comicLayout.ts`, `comicContents.ts`): 100 × 150 좌표의 볼록 다각형 컷 여덟에 최근 콘텐츠부터 채우고 위에 오림 글자 제목 띠.
- **카드 목록** (`cardListPage.ts`, `cardArc.ts`): 원 위 호에 타로 카드 꼴로 늘어놓고 가운데가 포커스, 휠·끌기·키로 넘김.
- 함께 지운 것: 보기 바꾸기(`homePage.ts`의 `VIEW_ORDER`, 저장소 키 `gameblog.homeView`), 두 보기의 CSS·테스트, `previewMedia.ts`의 `previewElement`.
- **되살리기:** 옛 코드를 붙이지 말고 링크 지도(`lib/linkMap`, [home.md](home.md) "링크 지도") 위에 새 보기로 만들어 `src/content/home/index.ts`가 골라 띄운다.
