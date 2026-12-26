# 사이트 버전 (lib/profiler)

<!-- 색인: 사이트 버전 | `lib/profiler/version.ts`, `tools/version/`, 날짜 버전명(`2026.12.14-3`), `version.json`과 견주기, 새 배포 알림, `version:next` -->

화면 왼쪽 위 프레임 표시에 붙는 사이트 버전명과, 배포된 버전과 견줘 새 배포를 알리는 길을 다룬다. 허브 문서는 [profiler.md](../profiler.md).

## 버전

지금 보는 사이트가 어느 배포인지, 그보다 새 배포가 나왔는지 보인다 (2026-12-14 사용자 요청). `?profile=0`이어도 첫 줄 끝에 버전명이 늘 붙고, 디버그 패널(기본)에는 PR·커밋·시각까지 적은 `VER` 줄이 더 뜬다.

- **버전명:** 날짜 버전 `2026.12.14-3`이다 (2026-12-14 사용자 결정). 앞은 커밋한 날(서울 시각, `Asia/Seoul`), 뒤는 그날 main에 PR이든 편집기 "main에 반영"이든 들어간 몇 번째 커밋인지다(첫 부모 커밋을 센다). 날짜가 같으면 뒤 숫자가 클수록 새 배포다. 배포가 이어 돌면 앞 배포가 취소되므로 숫자가 건너뛸 수 있다. `#101`은 그 빌드에 들어간 가장 최근 PR(병합 커밋 본문의 `PR #N`), 다음은 커밋, 시각은 그 커밋 시각을 보는 브라우저의 시간대로 적는다. 속으로는 main 커밋 수 `build`도 두어 배포끼리 앞뒤를 견준다 (버전명이 없으면 `v465`처럼 이것을 이름으로 쓴다). "내 PR이 들어갔나"는 `#` 번호로, "최신인가"는 줄 끝으로 본다.
- **만드는 곳:** vite 플러그인 `tools/version/version.mjs`(`buildVersion`)가 빌드·개발 서버를 띄울 때 git HEAD를 읽어 `import.meta.env.VITE_GAMEBLOG_VERSION`(JSON 글)으로 넣고, 빌드는 `dist/version.json`도 낸다. 순번과 번호는 기록을 다 받아야 셀 수 있어 `deploy.yml`의 checkout은 `fetch-depth: 0`이다. 얕은 clone이면 그날 순번을 셀 수 없을 때 날짜만(`2026.12.14`) 쓴다. 테스트(vitest)에서는 넣지 않는다 (`currentVersion()`이 null, 줄은 `VER  --`).
- **배포와 견주기:** 배포 페이지는 (디버그 패널과 상관없이) `version.json`을 `cache: 'no-store'`와 시각 쿼리로 처음 한 번, 그 뒤 1분마다 받는다. 더 새 배포가 있으면 첫 줄 끝이 `2026.12.14-3  new 2026.12.14-4: reload`가 된다. `VER` 줄 끝은 커밋이 같으면 `latest`, 더 새 배포면 같은 알림, 받지 못하면 아무것도 붙이지 않고, 받는 동안은 `..`이다. 개발 서버는 `dev`를 붙이고 견주지 않는다. GitHub Pages가 페이지를 10분쯤 캐시해서 배포 직후에도 옛 페이지가 열릴 수 있는데, 그때 이 줄이 `reload`를 알린다.
- **콘솔:** 페이지를 열면 콘솔에도 `GameBlog 2026.12.14-3  #101  a0e8a26  14:21`을 한 번 적는다.
- **코드:** `version.ts`(`parseVersion`, `formatVersionTag`(첫 줄), `formatVersionLine`(`VER` 줄), `compareVersion`, `fetchDeployedVersion`), 표시는 `frameCounter.ts`.
