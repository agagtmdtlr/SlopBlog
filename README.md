# SlopBlog

<!-- README에는 씬·콘텐츠의 모습이나 놀이 묘사를 넣지 않는다. 구조·실행 방법 같은 기술 사실만 둔다 (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

WebGPU로 3D를 그리는 TypeScript 정적 웹 앱입니다. 메인 페이지에서 3D 씬을 고르면 그 코드만 불러와 브라우저에서 실행합니다.

**배포 주소:** <https://agagtmdtlr.github.io/SlopBlog/>

- 메인 페이지의 콘텐츠 목록은 `src/content/home/contents.json`이며, 마지막으로 최신화한 때(`updated`)가 최근인 항목이 앞에 놓입니다. `hidden: true`인 항목은 메인 페이지에 나오지 않지만 주소로는 열립니다.
- 콘텐츠 조작은 PC 브라우저의 키보드와 마우스 전용입니다. 메인 페이지는 휴대폰에서 터치로도 쓸 수 있고 모바일 30fps를 목표로 잽니다.
- 놀이 기록(점수와 진행 상태)은 브라우저 IndexedDB에 저장합니다 (`src/lib/save/`). 서버 저장은 없습니다.
- WebGPU를 지원하는 브라우저(Chrome·Edge 최신판, Safari 26 이상 등)가 필요합니다. WebGPU가 없으면 안내만 띄우고, 메인 페이지만 그래픽 없이 열립니다.

## 기술 구성

| 항목 | 내용 |
|---|---|
| 렌더링 | WebGPU를 직접 부릅니다 (그래픽 라이브러리 없음). gpu 층(`lib/gpu`)·render 층(`lib/render`)·scene 데이터로 나뉘고, 셰이더는 WGSL로 씁니다 |
| 물리 | 강체 물리 엔진 [Rapier](https://rapier.rs/) (`@dimforge/rapier3d`, WASM). 쓰는 콘텐츠만 내려받습니다 |
| 언어와 도구 | TypeScript, Vite, Vitest |
| 리소스 | Cloudflare R2 (아래 "리소스: Cloudflare R2" 참고) |
| 배포 | `main`에 반영되면 GitHub Actions가 리소스 검사(`assets:check`), 테스트, 빌드를 거쳐 GitHub Pages에 올립니다 |

런타임 의존성은 `@dimforge/rapier3d` 하나입니다.

### 그래픽스

```mermaid
flowchart LR
    R["render 층 lib/render<br/>재질 타입 · 그리기 목록 · 렌더 그래프<br/>(gpu 층 lib/gpu → WebGPU)"] --> layers
    subgraph layers["콘텐츠 scene 데이터: WGSL 재질 타입"]
        direction TB
        toon["툰 · 외곽선<br/>sRGB 계산"]
        shadow["빛 쪽 깊이 그림<br/>(그림자)"] --> pbr["PBR<br/>선형 → ACES · AgX"]
    end
    layers --> main["메인 타깃<br/>4× MSAA · 내부 해상도"]
    main --> post["후처리 체인<br/>SSAO · DoF · 빛줄기 · 블룸 · 렌즈<br/>레트로 · 필름 룩 · 제목 카드"]
    post --> out["화면<br/>sRGB · 픽셀 비율 ≤ 2"]
    layers -.->|후처리 없으면| out
    prof["디버그 패널 (기본)<br/>CPU · GPU · 메모리 · 구간"] -.-> out
```

장치·자원·파이프라인은 gpu 층이, 재질·그리는 차례·렌더 타깃·후처리는 render 층이, 장면은 콘텐츠의 scene 데이터가 맡습니다. 층마다 맡는 일은 [rendering](docs/engine/rendering.md) "층과 맡는 일"에 있습니다.

자세히: [rendering](docs/engine/rendering.md) · [shading](docs/lib/shading.md) · [screenPass](docs/lib/screenPass.md) · [profiler](docs/lib/profiler.md)

| 주소 옵션 | 하는 일 |
|---|---|
| `?content=<id>` | 콘텐츠 바로 열기 |
| `?profile=0` / `?profile` | 디버그 패널(기본 켬) 끄기 / 다시 켜기 |
| `?look` | 배포본에서 룩 값 패널 열기 |
| `?retro=off` | 메인 페이지 레트로 후처리 빼기 |
| `?post=off` | 메인 페이지(제목 카드는 남김)와 일부 콘텐츠의 후처리 빼기 |
| `?batch=off` | 메인 페이지 정적 묶음 그리기 끄기 |
| `?quality=low` / `high` | 간소화판(터치 기기 기본) / 전체판(PC 기본)으로 그리기 |
| `?cache=off` / `clear` / `on` | 리소스 캐시 끄기 / 비우기 / 개발 서버에서 켜기 |

## 콘텐츠 구조

콘텐츠는 모두 엔진(`runtime/`) 위에서 도는 **씬**이고, 폴더 하나에 서로 모른 채 들어 있습니다. 계층과 절차는 [docs/engine/architecture.md](docs/engine/architecture.md)에 있습니다.

```mermaid
flowchart LR
    list["src/content/home/contents.json<br/>콘텐츠 목록"] --> home["메인 페이지<br/>content/home/"]
    home -- "콘텐츠 고르기" --> main["main.ts<br/>주소 읽기"]
    main -- "?content=id" --> scenes["content/index.ts<br/>CONTENT_LOADERS"]
    scenes --> scene["content/&lt;씬&gt;/<br/>ContentDefinition"]
    scene -- "장면·후처리<br/>등록" --> engine["runtime/<br/>씬 실행 틀 + 렌더러"]
    lib["lib/<br/>모듈: 카메라, 캐릭터, 충돌,<br/>공용 셰이더, 기록 저장, 튜닝"] -.-> scene
    lib -.-> engine
```

- **필요할 때만 불러오기:** 연 콘텐츠의 코드만 받습니다.
- **폴더끼리 독립:** 콘텐츠끼리, 엔진과 콘텐츠가 서로 가져오지 않고 공용은 `lib/`에 둡니다 (`src/layers.test.ts`가 검사).
- **브라우저 없이 테스트:** 월드 상태는 GPU·DOM에 기대지 않고, `navigator.gpu`는 gpu 층(`lib/gpu/`)만 만집니다.

| 폴더 | 담는 것 |
|---|---|
| `src/runtime/` | 실행 틀: 고리·시계·렌더러·입력, 조작과 시작 화면 모듈 |
| `src/content/home/` | 메인 페이지와 콘텐츠 목록(`contents.json`) |
| `src/content/<씬>/` | 씬 하나: 월드, 장면 짓기·WGSL 재질 타입(`graphics/gpu/`) |
| `src/lib/` | 공용 모듈: 카메라, 물리, 셰이더 엔진·후처리(`shading/`), 프로파일러 등 |
| `src/editor/`, `src/layout/` | 개발 전용 편집기 (배포본에 없음) |
| `tools/` | 명령 도구: 편집기 실행, 작업 흐름, 리소스, 테스트 |
| `docs/` | 기능별 규칙과 구조 |

새 씬은 [docs/engine/architecture.md](docs/engine/architecture.md) "새 콘텐츠 추가 절차", 셰이더는 [docs/lib/shading.md](docs/lib/shading.md)를 따릅니다.

## 리소스: Cloudflare R2

그림·모델·영상 같은 큰 파일은 git에 넣지 않고 Cloudflare R2에 둡니다. git에는 이름과 파일을 잇는 목록 `assets/manifest.json`만 있습니다. R2의 파일 이름은 내용 해시(SHA-256)라 한 번 올린 파일은 바뀌지 않고, 코드는 `assetUrl('character')`처럼 이름으로만 부릅니다.

```mermaid
flowchart LR
    edit["1. 고치기<br/>.assets/local/ (로컬 PC)"] --> promote["2. 확정<br/>assets:promote"]
    promote --> r2[("R2 업로드")]
    promote --> manifest["manifest.json 커밋"]
    manifest --> deploy["3. 배포<br/>목록 보고 R2에서 받기"]
    r2 --> deploy
```

| 단계 | 어디서 | 하는 일 |
|---|---|---|
| 고치기 | 로컬 PC | 바꾼 파일을 로컬 시험 자리에 두고 개발 서버로 봅니다. R2에는 올리지 않습니다 |
| 확정 | R2 키가 있는 저장소 주인 PC의 로컬 세션 | `npm run assets:promote -- <이름>`으로 올리고 목록 변경을 커밋합니다 |
| 검사·배포 | 클라우드 세션, CI | 키 없이 목록만 보고 검사·빌드합니다. 확정 안 한 파일이 있으면 멈춥니다 |

자세히: [assets/README.md](assets/README.md) (명령) · [docs/tools/assets.md](docs/tools/assets.md) (구조·로컬 시험 자리·검사) · [docs/tools/r2.md](docs/tools/r2.md) (키·운영)

## 로컬 편집 환경

개발 서버에만 붙는 편집기로 화면을 보며 값을 고칩니다. 배포본에는 들어가지 않습니다.

| 고치는 것 | 여는 법 | 저장 |
|---|---|---|
| 셰이더·후처리·재질 값 | `npm run edit [콘텐츠]` | 저장 단추 → `tuning.json` |
| 오브젝트 자리·메인 카메라 | 같은 편집기의 오브젝트 창 | 저장 단추 → `layout.json` |
| 지형 | `npm run sculpt` | 저장 단추 → `terrain.json` |

편집기 없이 배포본과 같은 빌드로 볼 때는 다음을 씁니다.

| 보는 것 | 여는 법 |
|---|---|
| 지금 폴더 (반영 전 편집기 값 포함) | `npm run view` |
| 열린 PR | `npm run demo -- <PR 번호>` |

| 바꾸는 범위 | 서버 | main에 넣는 법 |
|---|---|---|
| 값 파일만 | 원래 폴더(`main`) | 편집기 바닥의 **main에 반영** 단추 |
| 코드도 함께 | 작업 워크트리 (`--topic <주제>`) | PR (`npm run task:pr`) |

자세히: [docs/dev/environments.md](docs/dev/environments.md) (포트, 바로가기 `npm run launch:shortcut`, 빌드 보기, PR 보기) · [docs/tools/editor.md](docs/tools/editor.md) (쓰는 법, main에 반영) · [docs/tools/abstractView.md](docs/tools/abstractView.md) (그래픽스·추상화 보기)

## 에이전트 병렬 작업과 병합

여러 에이전트 세션이 동시에 일합니다. 어느 세션도 `main`에 직접 push하지 않고(훅이 막습니다) 작업 브랜치를 PR로 보냅니다. PR 워크플로가 PR을 최신 `main`과 합친 꼴로 검사해 하나씩 병합하므로, 사람이 순서를 정하지 않습니다.

```mermaid
flowchart LR
    local["로컬 세션<br/>워크트리"] -- "task:pr" --> pr
    cloud["클라우드 세션<br/>claude/ 브랜치"] -- "push, PR" --> pr
    pr["PR 워크플로 pr.yml<br/>최신 main과 합치기 → 검사 → push"] -- "충돌·실패" --> back["세션이 task:sync로 풀고 다시"]
    pr -- "통과" --> main["main"]
    editor["편집기<br/>main에 반영 (값 파일만)"] --> main
    main --> deploy["배포<br/>GitHub Pages"]
```

| 세션 | 브랜치와 자리 | 반영 | 절차 |
|---|---|---|---|
| 로컬 (저장소 주인 PC) | `worktree-…`·`feature/…`·`fix/…`·`docs/…`, 워크트리 `.claude/worktrees/<이름>` | `npm run task:pr` | [workflow.md](docs/dev/workflow.md) · [workflow/pr.md](docs/dev/workflow/pr.md) |
| 클라우드 (Claude Code 웹) | `claude/<주제>` | push 뒤 PR. 초안이 아니면 통과 뒤 저절로 병합 | [cloud.md](docs/dev/cloud.md) |

여러 세션이 함께 고치는 핫스팟은 [docs/rules.md](docs/rules.md) "병렬 작업", 충돌을 푸는 병합 드라이버는 [docs/dev/workflow/internals.md](docs/dev/workflow/internals.md) "핫스팟과 병합 드라이버"에 있습니다. 전체 흐름은 [CLAUDE.md](CLAUDE.md)를 봅니다.

## 시작하기

Node.js 24(배포 워크플로와 같은 버전)에서 확인했습니다.

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 의존성 설치 |
| `npm run dev` | 개발 서버 실행 |
| `npm test` | 단위 테스트 전부 (Vitest) |
| `npm run build` | 타입 검사 후 `dist/`에 빌드 |

주소에 아무것도 붙이지 않으면 메인 페이지가 열립니다. 콘텐츠를 바로 열려면 주소 뒤에 `?content=<id>`를 붙입니다. 폴더별 테스트, 리소스 같은 다른 명령은 [docs/overview.md](docs/overview.md)에 있습니다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/overview.md](docs/overview.md) | 컨셉, 기술, 명령어, 폴더 지도, 테스트 프로젝트 |
| [docs/README.md](docs/README.md) | 문서 색인: 규칙(`rules.md`), 개발 흐름(`dev/`), 엔진(`engine/`), 공용 모듈(`lib/`), 도구(`tools/`), 콘텐츠(`content/`) |
| [CLAUDE.md](CLAUDE.md) | 작업 전 문서 확인 절차, 작업 흐름, 콘텐츠·리소스 규칙 |

기능을 고치기 전에 `docs/README.md`에서 그 기능의 규칙과 분석 문서를 먼저 확인해 주세요.
