# 리소스 git 유입 막기 계획

<!-- 색인: 진행 중 계획: 리소스 git 유입 막기 (결정 G1~G5 대기) -->

리소스 파일(그림, 모델, 영상, 소리, 글꼴, 원본, 큰 데이터)이 앞으로도 git에 들어가지 않도록 검사를 한곳에 모으고 커밋 전·테스트·CI에서 같이 쓰는 계획이다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "리소스"
- **상태:** 계획. 결정 G1~G5를 사용자에게 받아야 시작한다. 단계 2는 끝났다.
- **브랜치(제안):** `feature/asset-guard`

리소스를 R2에 두는 구조([tools/assets.md](../tools/assets.md))는 그대로 둔다.

## 요청 (2026-12-01)

1. 리소스(앞으로 더할 것 포함)가 git에 들어가지 않도록 조치되어 있는지 검토한다.
2. 구조를 바꿔야 하면 계획을 세운다.

## 지금 상태

| 장치 | 언제 | 막는 것 |
|---|---|---|
| `.gitignore` | `git add` | `.assets/`(캐시, 로컬 시험 자리, 빌드 중간 파일), `*.local`(키 경로 파일), `.env`, `.env.*`. 리소스 확장자는 막지 않는다 |
| `.githooks/` (`core.hooksPath`, `prepare`가 등록) | 커밋·푸시 | `main` 참조 보호(`reference-transaction`, `pre-push`)뿐. 리소스는 보지 않는다 |
| `repo` 테스트 (`tools/assets/repo.test.mjs`) | `npm test`, 모든 `test:only` | `git ls-files`에서 `FILE_TYPES` 확장자(gltf 빼고)와 blend, fbx, obj, psd, tga, tif, tiff. 남은 초안 |
| `task:check`, `task:pr -- --test` (세션) | 로컬 흐름: 브랜치를 푸시하기 전 | 위 `repo` 테스트를 돌린다 |
| CI `pr.yml`, `deploy.yml` | 클라우드 PR 브랜치 푸시 뒤, `main` 푸시 뒤 | `npm test`(위 `repo` 포함). `assets:check`는 초안만 본다 |

git에 든 파일은 코드·셰이더·문서·JSON·스크립트뿐이고, 가장 큰 파일은 `package-lock.json`(약 52KB), 가장 큰 코드는 `src/editor/panel.ts`(약 46KB)다. 코드 안 base64 data URL은 없다. R2로 옮기기 전 리소스는 이력에 남아 있다 (계획을 세울 때 잰 값 약 7MB).

### 빈틈

1. **커밋 전 검사가 없다.** 훅 폴더는 있지만 리소스 훅은 없다. 로컬 흐름도 `task:pr`은 테스트를 CI에 맡겨(`--test`가 없으면) 브랜치를 푸시한 뒤에야 걸린다. `task:check`를 먼저 치면 푸시 전에 막지만, 작업 브랜치 커밋에는 이미 들어가 있다. 클라우드 흐름은 `claude/` 브랜치를 푸시한 뒤 CI가 돌아, 걸려도 파일이 GitHub(PR 기록)에 올라가 있다 ([dev/cloud.md](../dev/cloud.md)). → 일부 남음
2. ~~게임·콘텐츠 하나만 바꾼 작업은 저장소 검사를 안 돈다.~~ → 해결: `repo` 프로젝트를 `test:only`가 늘 돌린다 (`tools/test/only.mjs`).
3. **확장자 목록이 닫혀 있다.** 글꼴(ttf, otf, woff, woff2), bmp, ico, mov, m4a, flac, aac, zip, pdf, ktx, basis, dds, usdz, dae, stl, ply, abc와 목록에 없는 새 형식은 통과한다. → 남음
4. **크기와 내용을 보지 않는다.** 큰 JSON·데이터 파일, 코드 안 base64 data URL은 이력을 무겁게 하지만 통과한다. → 남음
5. **`.gitignore`가 리소스 확장자를 무시하지 않는다.** `git add <폴더>`가 그 안의 그림을 함께 넣는다. → 남음

검사는 지금 테스트 안에만 있어 훅이나 CI 단계에서 따로 부를 수 없다. 그래서 검사를 모듈 하나로 빼는 것이 핵심이다.

## 구조

```
tools/assets/guard.mjs         검사 하나: 경로·크기·내용 → 위반 목록 (명령으로도 실행)
   ├─ .githooks/pre-commit     커밋 전: 스테이징한 내용 (node tools/assets/guard.mjs --staged)
   ├─ tools/assets/guard.test.mjs   repo 프로젝트: git의 모든 파일 (repo.test.mjs의 확장자 검사를 옮긴다)
   └─ pr.yml, deploy.yml       CI: npm ci 바로 뒤 (node tools/assets/guard.mjs --tracked)
.gitignore                     리소스 확장자 무시 (G3)
```

### 검사 기준 (`guard.mjs`)

파일 하나가 아래 중 하나라도 맞으면 위반이다. 메시지는 `npm run assets:draft`·`assets:add`로 R2에 올리라고 함께 알린다.

| 기준 | 내용 | 잡는 것 |
|---|---|---|
| 확장자 | `FILE_TYPES` + 원본·글꼴·압축·문서 형식 (빈틈 3의 확장자) | 알려진 리소스 |
| 내용 | 앞 8KB에 NUL 바이트가 있으면 바이너리 (git의 판단과 같다) | 목록에 없는 바이너리 형식 |
| 크기 | 파일 하나가 한도(G2)를 넘음. `package-lock.json`은 예외 | 큰 데이터·텍스트 |
| 인라인 | 코드·HTML·CSS 안의 한도(G2)를 넘는 `data:…;base64,` | 코드에 박은 그림 |

- 확장자 목록은 `guard.mjs`가 기준이고, 테스트가 `.gitignore` 패턴과 맞는지 본다.
- 꼭 필요한 예외(아주 작은 아이콘 등)는 `guard.mjs`의 예외 목록에 경로와 까닭을 적는다. 예외도 커밋으로 남는다.

### 커밋 전 훅

- `core.hooksPath=.githooks` 등록은 이미 `tools/git/setup.mjs`(`prepare`)가 한다. 상대 경로라 워크트리마다 자기 `.githooks`를 쓰고, `.gitattributes`가 `.githooks/*`를 LF로 둔다. 더할 것은 `.githooks/pre-commit` 파일 하나다.
- 훅은 작업 폴더가 아니라 인덱스(스테이징한 내용)를 검사한다.
- `git commit --no-verify`로 건너뛸 수 있어 테스트와 CI에서 한 번 더 막는다.

## 단계

| 단계 | 내용 | 확인 |
|---|---|---|
| 1 | `tools/assets/guard.mjs` (기준 넷, `--staged`·`--tracked`·경로 인자), `guard.test.mjs` (기준별 사례, 지금 저장소 통과). `repo.test.mjs`의 확장자 검사를 옮긴다 | `repo` |
| 2 | ~~`repo` 프로젝트를 `test:only`가 늘 돌리게~~ (끝남) | - |
| 3 | `.githooks/pre-commit`. 임시 저장소에서 png·글꼴·큰 JSON 커밋은 막히고 보통 커밋은 되는지 (`tools/git/hooks.test.mjs`와 같은 꼴) | `gitflow` |
| 4 | `.gitignore`에 리소스 확장자 (G3) | `guard.test.mjs`가 목록 일치 검사 |
| 5 | `pr.yml`, `deploy.yml`에 검사 단계 | CI 한 번 |
| 6 | 문서: [rules.md](../rules.md) 리소스 절(검사 기준, 예외 넣는 법), [tools/assets.md](../tools/assets.md), [tools/r2.md](../tools/r2.md) 문제 해결, 색인 | - |
| 7 | (G4) GitHub 푸시 규칙 설정 확인 | 수동 |

## 결정 (대기)

| 번호 | 정할 것 | 제안 | 까닭 |
|---|---|---|---|
| G1 | 커밋 전 훅을 둘지 | 둔다 (`.githooks/pre-commit`) | 이력에 들어가기 전에 막는 유일한 단계다. 훅 폴더와 등록이 이미 있어 파일 하나면 되고, 의존성(husky 등)도 필요 없다 |
| G2 | 파일 하나의 크기 한도와 base64 한도 | 파일 256KB, base64 8KB | 가장 큰 텍스트가 약 52KB다. 넘는 텍스트는 대개 데이터라 R2에 둘 감이다. 한도는 상수라 바꾸기 쉽다 |
| G3 | `.gitignore`에 리소스 확장자를 넣을지 | 넣는다 | `git add <폴더>`가 처음부터 건너뛴다. 대신 `git status`에 안 보여 확정을 잊기 쉬운데, 쓰는 코드가 `assetUrl`의 타입 검사나 CI 빌드(없는 파일)에 걸린다 |
| G4 | GitHub 서버 쪽 푸시 규칙(파일 확장자·크기 룰셋) | 쓸 수 있으면 켠다. 사용자가 저장소 설정 → Rules → Rulesets에 "push ruleset"이 보이는지 확인 | 훅을 건너뛰어도 서버가 받지 않는다. 클라우드 흐름의 빈틈 1도 막는다. 요금제·저장소 종류에 따라 없을 수 있다 |
| G5 | 이미 이력에 있는 리소스 | 그대로 둔다 | 이력을 고쳐 쓰면 모든 세션·워크트리가 다시 받아야 한다. 크기가 작다 |

## 범위 밖

- 코드가 리소스를 `?url`·`new URL(…, import.meta.url)`로 부르는 것을 막는 검사. 파일이 git에 없으면 빌드가 실패해 드러나고, 리소스가 git에 들어가지는 않는다.
- 쓰지 않는 R2 파일 정리 (`assets:gc`, [tools/assets.md](../tools/assets.md)).
