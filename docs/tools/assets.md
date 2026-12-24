# 리소스 저장소

<!-- 색인: 리소스 저장소 | R2, `assets/manifest.json`, `assets:*`, 로컬 시험 자리, `assetUrl`, 결정 S·E -->

리소스(그림, 모델, 영상, 소리, 원본)를 Cloudflare R2에 두고 목록만 git에 두는 구조와, 고치고 확정하는 도구를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "리소스"

명령 짧은 안내는 [assets/README.md](../../assets/README.md), Cloudflare 설정과 운영 절차(키 파일, 토큰, 도메인, 비용, 문제 해결)는 [r2.md](r2.md)에 있다.

## 한눈에

리소스는 R2에 내용 해시 이름(`<SHA-256>.<확장자>`)으로 있고, git에는 이름 → 해시 이름 목록 `assets/manifest.json`만 있다. 배포본은 목록을 번들에 넣어 R2 공개 주소에서 받는다. 고치는 동안에는 올리지 않고 로컬 시험 자리의 파일을 개발 서버로 보고, 확정할 때 한 번 올린다.

git 밖에 두는 까닭: git은 고칠 때마다 이전 판을 모두 기록에 남겨 큰 파일이 저장소를 계속 무겁게 한다. 해시 이름은 내용이 바뀌면 이름도 바뀌어 한 번 올린 파일이 다시 바뀌지 않으므로, 브라우저가 오래 캐시해도 안전하다.

```
고치기:      Blender·편집기·assets:build ──▶ .assets/local/[@<브랜치>/]<이름>.<확장자>   (올리지 않음)
확정:        assets:promote <이름> ──▶ 캐시 .assets/<해시>.<확장자> ──▶ R2 (키)
                                  └─▶ assets/manifest.json (커밋)
새 리소스:   assets:draft <이름> <파일> ──▶ 브랜치 자리 + 목록에 { draft, kind, ext }
바로 올리기: assets:add <이름> <파일> [--source] ──▶ 캐시 + R2 + 목록

assetUrl('<이름>') ─ 배포본 ─▶ baseUrl + <해시 이름>   (초안이면 오류)
                   └ 개발 ───▶ /__assets/<이름>.<확장자>   (아래 "개발 서버")
```

## 파일

| 자리 | 하는 일 |
|---|---|
| `assets/manifest.json` | `version`, `baseUrl`(공개 버킷 주소, `/`로 끝남), `assets`(`file`, `bytes`, `kind`. 초안은 `draft`, `kind`, `ext`), `sources`(`file`, `bytes`, `name`). 이름 순 |
| `src/lib/assets/assetUrl.ts` | `assetUrl(id)`(이름 타입 검사), `findAssetUrl`·`assetEntryOf`(글로 받은 이름), `usedAssetIds()`(개발에서 부른 이름) |
| `src/lib/assets/devBadge.ts` | 개발 화면 왼쪽 아래 "로컬 리소스 N" (병합된 파일은 뺀다). `main.ts`가 개발에서만 부른다 |
| `src/editor/assetsSection.ts` | 편집기 "리소스" 칸: 이 화면이 부른 리소스, 바꾸기(고르기·끌어 놓기), 되돌리기, 확정(`main`에서는 끔) ([editor.md](editor.md)) |
| `tools/assets/paths.mjs` | 저장소·브랜치·`.assets` 위치. `assetBranch`(`GAMEBLOG_BRANCH` → 체크아웃 브랜치), `assertWorkBranch`, `assetHome`(`GAMEBLOG_ASSET_HOME` → 원래 폴더) |
| `tools/assets/manifest.mjs` | 목록 형식 검사, `ID_PATTERN`, 해시 이름, `FILE_TYPES`(확장자 → 종류·Content-Type), 초안, `formatManifest` |
| `tools/assets/local.mjs` | 로컬 시험 자리 읽고 쓰기, 상태 `localState` |
| `tools/assets/cli.mjs` | `assets:*` 명령. `branchAssetsPending`·`pruneBranchAssets`를 작업 흐름 도구에 내준다 |
| `tools/assets/vitePlugin.mjs` | 개발 서버 `/__assets/` (`vite.config.ts`의 `assetStore()`) |
| `tools/assets/builders.mjs` | 스크립트로 만드는 리소스 `BUILDERS` |
| `tools/assets/r2.mjs` | 키 파일 찾기·검사, S3 호환 API(`aws4fetch`) |
| `tools/assets/gc.mjs`, `mergeManifest.mjs` | 정리 후보 고르기, 목록 병합 드라이버 |
| `tools/git/setup.mjs` | 병합 드라이버·훅 폴더 등록 (`npm install`·`npm ci`의 `prepare`) |
| `tools/assets/repo.test.mjs` | 테스트 프로젝트 `repo`(`test:only`도 늘 돈다): git에 리소스 확장자 파일 없음, 남은 초안 없음, `index.html`의 `preconnect`가 `baseUrl` 출처 |
| `tools/assets/*.test.mjs` | 목록, 로컬 자리, 개발 서버(실제 http), CLI(임시 git 저장소, 가짜 R2), gc, 병합 드라이버(실제 `git merge`), 키 파일(`secrets.test.mjs`) |

## 로컬 시험 자리

원래 저장소 폴더(예: `D:\AgentD\GameBlog\.assets`) 하나를 모든 워크트리가 함께 쓴다 (E1). 도구가 `git rev-parse --git-common-dir`로 찾는다. git이 무시한다.

| 자리 | 담는 것 |
|---|---|
| `.assets/<해시>.<확장자>` | 받았거나 올린 파일의 캐시. 받을 때 해시를 확인한다 |
| `.assets/local/<이름>.<확장자>` | 공용 자리. 사람이 내보내는 곳 |
| `.assets/local/@<브랜치>/<이름>.<확장자>` | 브랜치 자리. 작업 브랜치의 명령·개발 서버·편집기가 쓴다 ([workflow.md](../dev/workflow.md) M12) |
| `.assets/sources/<이름>/<원래 이름>` | `assets:pull -- --source`로 꺼낸 원본 |
| `.assets/build/@<브랜치>/<이름>/` | 빌더 중간 파일 |

- 경로가 리소스 이름이다 (`preview/meadow.jpg` → `preview/meadow`). 이름 하나에 파일 하나(확장자가 둘이면 오류). 확장자는 목록과 달라도 되지만 종류(`texture`, `model`, `video`, `audio`, `font`)는 같아야 한다.
- 찾는 차례: 브랜치 자리 → 공용 자리 → 캐시 → R2. `main` 서버는 공용 자리만 본다.
- 공용 자리 파일을 확정하면 그 브랜치 자리로 옮긴다.
- 임시 파일(`.tmp`)에 쓴 뒤 이름을 바꿔 반쯤 쓴 파일을 내주지 않는다.

**로컬 상태** (`assets:status`)

| 상태 | 뜻 |
|---|---|
| `unlisted` | 목록에 없다. `assets:draft`로 넣는다 |
| `draft` | 목록에 초안으로 있다 |
| `changed` | 목록과 내용이 다르다 |
| `promoted` | 이 브랜치 목록과 같다. `merged`면 `main` 목록과도 같아 지워도 된다 |

상태는 자리(`[브랜치]`·`[공용]`), 로컬 파일 없는 초안, 다른 브랜치 자리의 파일 수, 리소스 이름 꼴이 아닌 파일도 보여 준다. 작업 흐름 도구와 이렇게 이어진다 ([workflow.md](../dev/workflow.md)):

- `task:check`는 이 브랜치 자리에 `promoted`가 아닌 파일이 있으면 멈춘다. 사용자에게 확정할지 묻고, 남기기로 하면 `--allow-local`.
- `task:pr`(병합 뒤 정리)·`task:drop`은 브랜치 자리에서 `main`에 병합된 파일만 지운다. 공용 자리는 `assets:status -- --prune`이 지운다 (E3).

## assets:* 명령

목록은 [assets/README.md](../../assets/README.md). 동작에서 알아 둘 것:

- `draft`, `promote`, `add`는 작업 브랜치에서만 된다 (`main`·`HEAD` 거절). 원래 폴더의 목록이 커밋 안 된 채 바뀌면 다른 세션의 병합이 멈춘다.
- 키가 드는 것: `promote`, `add`, `push`, `pull --source`, `gc`. `status`, `draft`, `build`, `pull`, `check`는 키 없이 된다.
- `draft`는 파일을 브랜치 자리에 넣고, 목록에 없을 때만 초안 항목을 만든다 (E2). `promote --all`은 `changed`·`draft` 전부.
- 올리기: 같은 해시 이름이 버킷에 있으면 건너뛴다. 공개 리소스는 `Cache-Control: public, max-age=31536000, immutable`, 원본(`--source`, 확장자 무관)은 `Content-Disposition: attachment`(원래 이름)를 붙인다.
- `push`는 캐시에는 있는데 버킷에 없는 파일을 올린다. `pull`은 공개 주소에서 받는다.
- `check`: 남은 초안, 각 파일의 존재·크기·`Content-Type`·배포 출처의 CORS 허용·`immutable` (E8).
- 실행 리소스 확장자(`FILE_TYPES`): png, jpg, jpeg, webp, avif, gif, svg, ktx2, hdr, exr / glb, gltf, bin / mp4, webm / mp3, ogg, wav / woff2.

**빌더** (`BUILDERS`: `inputs`, `sources`, `ext`, `command`). 결과는 브랜치 자리에 쓴다.

| 이름 | 만드는 것 |
|---|---|
| `character` | Blender `tools/blender/build_character.py` |
| `handheld/crt-monitor` | Blender `tools/blender/crtMonitor.py` ([home.md](../content/home.md)) |
| `handheld/chair-cardigan` | Blender `tools/blender/chairCardigan.py`, 천 시뮬레이션 ([chair.md](../content/home/chair.md) "가디건") |
| `handheld/bed-bedding` | Blender `tools/blender/bedBedding.py`, 천 시뮬레이션 ([bed.md](../content/home/bed.md) "이불과 베개") |
| `handheld/curtain-print` | Python `tools/textures/curtainPrint.py` ([curtain.md](../content/home/curtain.md)) |
| `sponza/model` | Python `tools/sponza/pack_sponza.py`, 원본 `sponza-source`를 먼저 `assets:pull -- --source` ([sponza.md](../content/sponza.md)) |
| `sausage/model` | Blender `tools/blender/exportSausage.py`, 원본 `sausage-blend`를 먼저 `assets:pull -- --source` ([sausage.md](../content/sausage.md)) |

Blender는 `BLENDER` → `C:/Program Files/Blender Foundation`의 가장 새 버전 → PATH, Python은 `PYTHON` → `python`. 새 빌더는 `BUILDERS`에 더하고 결과를 `--out` 경로에 쓰게 한다.

## 개발 서버

`assetStore()` 플러그인. 배포본에는 들어가지 않는다.

| 요청 | 하는 일 |
|---|---|
| `GET /__assets/<이름>.<확장자>` | 로컬 자리(`no-store`, `X-Asset-Source: local-branch`·`local`) → 캐시, 없으면 R2 공개 주소에서 받아 해시 확인 뒤 캐시에 넣고 내준다(`no-cache`, `cache`) (E6). 종류가 목록과 다르면 409, 로컬 파일 없는 초안은 404 |
| `GET /__assets/_status` | 로컬 상태와 지금 브랜치 |
| `PUT /__assets/_local/<이름>.<확장자>` | 편집기가 바꾼 파일을 이 서버의 자리에 쓴다 (목록에 있는 이름, 같은 종류, 200MB까지) |
| `DELETE /__assets/_local/<이름>` | 로컬 파일을 지워 목록 버전으로 돌아간다 |
| `POST /__assets/_promote/<이름>` | 확정 (E4) |

- 같은 출처라 CORS가 필요 없고, 같은 망 휴대폰(`--host`)에서도 보이며, 한 번 받으면 인터넷 없이 돈다.
- 쓰는 요청은 로컬 페이지 요청만 받는다 (`tools/tuning/save.mjs`의 `isLocalRequest`).
- 서버의 브랜치는 `assetBranch()`: 미리 보기 자리 실행기가 넘기는 `GAMEBLOG_BRANCH`, 없으면 체크아웃 브랜치.
- 로컬 시험 자리가 바뀌면 페이지를 다시 불러온다. `.tmp`, 폴더 생김·지움, 다른 브랜치 자리, 편집기가 쓴 지 2초 안의 파일은 무시한다.

## 병합 드라이버

두 브랜치가 `assets/manifest.json`을 고치면 `mergeManifest.mjs`가 `version`, `baseUrl`, 리소스 이름마다 3방향으로 합친다 (E7).

- 한쪽만 바꾼 이름은 그쪽을, 양쪽이 같게 바꾼 이름은 그대로 쓴다.
- 같은 이름을 서로 다르게 바꾸면 이쪽 값을 써 두고 충돌로 멈춘다. 쓸 쪽을 고르고(필요하면 다시 `assets:promote`) `git add`한다. 두 파일 모두 버킷에 남는다.
- 등록: `.gitattributes`의 `merge=asset-manifest`와 `tools/git/setup.mjs`. `.git/config`에 있어 워크트리도 함께 쓴다. 빠졌으면 `node tools/git/setup.mjs`.

## 정리

`assets:gc`만 버킷 파일을 지운다 (E5).

1. `git fetch origin` (실패하면 이 PC가 아는 브랜치만).
2. 목록을 바꾼 모든 커밋(`git log --all --reflog`)과 모든 워크트리의 목록이 가리키는 파일을 모은다.
3. 두 버킷에서 그 밖의 파일 중 `--days`(기본 30)일 지난 것을 고른다. 키 파일에 원본 버킷이 없으면 원본은 건너뛴다.
4. `--yes`가 없으면 보여 주기만 한다.

## 응답 헤더

R2 공개 주소의 응답. `assets:check`가 확인한다.

| 헤더 | 값 |
|---|---|
| `Access-Control-Allow-Origin` | 요청 출처가 버킷 CORS 정책([r2.md](r2.md))에 있으면 그 출처 |
| `Cache-Control` | `public, max-age=31536000, immutable` (올릴 때 붙임) |
| `Content-Type` | 확장자별 (`FILE_TYPES`) |

## 리소스 목록

| 이름 | 쓰는 곳 (`src/content/`) | 만드는 법 |
|---|---|---|
| `character` (glb) | 없음 | 빌더 |
| `handheld/crt-monitor`, `handheld/earphones` (glb) | `home/handheld/graphics/gpu/homeModels.ts` (값 `look/monitor.ts`, `look/earphones.ts`) | 빌더, 직접 |
| `handheld/chair-cardigan` (glb) | `home/handheld/graphics/gpu/homeModels.ts` (값 `look/chair.ts`) | 빌더 |
| `handheld/bed-bedding` (glb) | `home/handheld/graphics/gpu/homeModels.ts` (값 `look/beddingModel.ts`, `look/bed.ts`) | 빌더 |
| `handheld/curtain-print` (jpg) | `home/handheld/look/curtain.ts` | 빌더 |
| `handheld/magazine-cover`, `case-*`, `disc-*` (jpg) | `home/handheld/look/magazine.ts`, `look/discs.ts` (캔버스에 그려 `crossOrigin`) | 직접 |
| `preview/<콘텐츠>` (jpg) | `home/contents.json`의 `preview` → `home/previewMedia.ts` | 편집기 미리 보기 찍기 ([home.md](../content/home.md)) |
| `fonts/fraunces-soft-black`, `fonts/caveat-semibold` (woff2) | `home/titleCardStyle.ts` (`FontFace`, 장면 제목과 로딩 화면, [titleCard.md](../lib/titleCard.md)) | 직접 (OFL 글꼴을 fontTools로 굳히고 줄임. `fonts/ultra-regular`는 2026-12-13에 쓰던 제목 글꼴로 지금은 쓰지 않는다) |
| `sponza/model` (glb) | `sponza/index.ts`가 받아 `sponza/graphics/gpu/sponzaGpuScene.ts`에 넘긴다 | 빌더 |
| 원본 `sponza-source` (zip) | `sponza/model` 빌더 입력 | 직접 |
| `sausage/model` (glb), 원본 `sausage-blend` (blend) | `sausage/index.ts`가 받아 `sausage/graphics/gpu/sausageGpuScene.ts`에 넘긴다, 빌더 입력 | 빌더, 직접 |

## 함정·한계

- git 유입 검사는 `repo` 테스트뿐이고 확장자 목록이 닫혀 있다. 커밋 전 검사는 없다 ([plans/assetGuard.md](../plans/assetGuard.md)).
- 확정·업로드는 키가 있는 사용자 PC에서만 된다. 클라우드 세션은 리소스를 확정하지 못한다 ([cloud.md](../dev/cloud.md)).
- 리소스만 바꾼 커밋도 배포해야 페이지가 새 파일을 가리킨다 (목록이 번들에 들어간다).
- 워크트리에 `.assets`를 정션·링크로 걸지 않는다. `git worktree remove`가 링크를 따라가 지운다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| S1 | 공개 주소는 버킷의 `r2.dev`로 시작한다. 옮길 때는 `baseUrl`과 `index.html`의 `preconnect`만 바꾸고 r2.dev는 켜 둔다 (2026-11-29) |
| S2 | 원본은 공개하지 않는 버킷 `gameblog-sources`에 `--source`로 올린다 (2026-11-29) |
| S3 | 리소스는 미리 보기까지 모두 R2에 둔다. `src/`에 바이너리를 두지 않는다 (2026-11-29) |
| S4 | 업로드는 사용자 PC에서만, 키는 저장소 밖 키 파일에만 둔다. CI는 키 없이 목록만으로 빌드한다 (2026-11-29, 키 자리 2026-12-01) |
| S5 | 어느 커밋이든 목록이 가리킨 파일은 지우지 않는다. 지우기는 E5로만 (2026-11-29, 2026-12-01 바꿈) |
| E1 | 로컬 시험 자리·캐시는 원래 폴더의 `.assets/` 하나를 모든 워크트리가 함께 쓰고, 세션이 쓰는 파일은 브랜치 자리 `@<브랜치>/` (M12) (2026-12-01) |
| E2 | 새 리소스는 목록의 `draft` 항목으로 먼저 쓰고, `repo` 테스트·`assets:check`가 남은 초안을 막는다 (2026-12-01) |
| E3 | 확정한 로컬 파일은 병합 뒤 `main` 목록과 같은 것만 지운다 (2026-12-01) |
| E4 | 편집기 "확정" 버튼은 개발 서버가 바로 올린다 (로컬 요청만) (2026-12-01) |
| E5 | 버킷 파일 지우기는 `assets:gc`로만: 어느 커밋·워크트리도 가리키지 않고 30일 지난 것, 보여 준 뒤 `--yes` (2026-12-01) |
| E6 | 개발 서버는 R2 리소스를 받아 같은 출처로 내준다 (휴대폰 확인, 오프라인) (2026-12-01) |
| E7 | `manifest.json`은 이름별 병합 드라이버로 합친다 (`prepare`가 등록) (2026-12-01) |
| E8 | CI(`deploy.yml`, `pr.yml`)는 테스트·빌드 전에 `assets:check`를 돌린다 (2026-12-01) |

## 남은 일

- 리소스 git 유입 막기: [plans/assetGuard.md](../plans/assetGuard.md) (G1~G5 대기).
- 공개 주소를 도메인으로 옮기기: 방문자가 늘거나 큰 리소스를 더할 때 ([r2.md](r2.md)).
