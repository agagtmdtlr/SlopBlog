# 사진 도구: 브라우저 없이 화면 찍기

<!-- 색인: 사진 도구 (브라우저 없이 화면 찍기) | `npm run shot`·`shot:setup`, `tools/gpu/shot/`, 클라우드에서 화면 보기, 카메라·오브젝트 다가가기, Dawn·Skia, `.assets/shot/` -->

브라우저도 그래픽카드도 없는 곳(클라우드 세션)에서 콘텐츠를 그림 파일로 찍어 눈으로 확인하는 개발 도구. 사이트 번들에는 들지 않는다.

- **기준:** main `e0dbd6a` + 첫 판 (2026-12-25 사용자 요청: "클라우드 세션에서는 브라우저 없이도 렌더 결과를 그려서 확인할수 있도록 해줘")
- **규칙:** [rules.md](../rules.md) "완료 조건", 클라우드 절차는 [cloud.md](cloud.md)

## 쓰는 법

```bash
npm run shot:setup                     # 세션마다 한 번 (아래 "준비")
npm run shot                           # 메인 방 → .shots/home.png (20~30초)
npm run shot -- planet                 # 다른 콘텐츠
npm run shot -- --monitor box-stack    # 메인 방 모니터에 띄울 콘텐츠 고르기
npm run shot -- --focus robot --set titleCard.opacity=0   # 오브젝트 하나에 다가가기, 제목 끄기
npm run shot -- --phone                # 휴대폰 세로 창 (--phone-wide는 가로)
npm run shot -- --help                 # 옵션 전부
```

- 그림은 `.shots/`(git이 무시)에 쓴다. 찍은 뒤 그림을 열어 본다 (Claude는 Read 도구).
- 끝나면 쓴 카메라를 `--camera … --look … --fov …` 꼴로 알려 준다. 그 값을 조금씩 바꿔 옆에서 보거나 다가간다. 오브젝트 이름은 `--objects`, 이름은 편집기와 같다.
- 카메라를 옮기면 콘텐츠가 들고 있는 카메라(`OrbitCamera`·`FlyCamera`)도 그 자리로 옮긴다. 행성의 초점처럼 카메라에서 셈하는 것이 따라온다. `--fov`는 마지막 시점에만 걸리므로, 초점까지 맞추려면 튜닝 값을 바꾼다 (행성: `--set camera.fovDegrees=20`). 메인 방·초원처럼 다른 카메라를 쓰는 콘텐츠는 시점만 바뀐다.
- `다시 만든 리소스`, `그림에서 빠진 리소스`, `콘솔 오류·경고` 줄을 꼭 읽는다. WGSL 컴파일·검증 오류는 콘솔 줄에 나온다.
- 앞뒤 비교는 같은 옵션으로 두 번 찍는다. 시각·난수를 정해 두어 같은 코드면 거의 같은 그림이 나온다 (메인 방 두 장의 차이는 픽셀 0.003%, 최대 7/255).
- 배포본 룩만 바꿔 볼 때는 `--set 페이지.이름=값`으로 튜닝 값을 갈아 끼운다. 파일은 바뀌지 않는다.

## 준비

`npm run shot:setup` (`tools/gpu/shot/setup.mjs`). 여러 번 돌려도 된 것은 건너뛴다. 저장소 의존성(`package.json`)에는 아무것도 더하지 않는다.

| 까는 것 | 왜 |
|---|---|
| npm `webgpu` | WebGPU 구현 Dawn의 Node 바인딩. 크롬이 쓰는 것과 같다 |
| npm `@napi-rs/canvas` | 2D 캔버스 Skia. 크롬이 쓰는 것과 같다. 소품 그림·제목·액정을 진짜로 그린다 |
| npm `@fontsource-variable/fraunces`, `@fontsource/caveat` | 제목 카드 글꼴의 원본 (OFL). 리소스 저장소에 닿지 않을 때만 쓴다 |
| apt `mesa-vulkan-drivers` | 소프트웨어 Vulkan(lavapipe). 그래픽카드가 있으면 없어도 된다 |
| apt `fonts-liberation`, `fonts-inter`, `fonts-comic-neue` | 소품 글자의 대신할 글꼴 (`fonts.mjs`) |
| pip `bpy`, `fonttools`, `brotli`, `numpy`, `pillow` (`.assets/shot/venv`) | 리소스를 다시 만들 때만. `bpy`는 창 없는 Blender로 Python 3.13이 있어야 한다 |

처음에는 3~4분 걸린다 (새로 받은 폴더에서 204초). 거의 이불·가디건의 천 시뮬레이션이라 `npm run shot:setup -- --quick`이면 이 둘을 빼고 1분 안쪽이다. `npm ci`·`npm install`을 다시 치면 npm 패키지가 지워지니 준비를 다시 돌린다.

## 리소스

모델·사진은 R2에 있다 ([../tools/assets.md](../tools/assets.md)). `assets.mjs`가 로컬 시험 자리 → 캐시 → R2 차례로 찾고, R2에 닿지 않으면 `.assets/shot/`의 대신할 파일을 쓴다.

- **네트워크가 막힌 클라우드:** 세션의 네트워크 설정이 `assets/manifest.json`의 `baseUrl` 주소를 허용하지 않으면 받을 수 없다 (2026-12-25 확인: 403). 환경의 네트워크 설정에서 그 주소를 허용하면 사이트와 같은 파일로 그린다. 우회해서 받지 않는다.
- **다시 만드는 것:** 만드는 법이 저장소에 있는 것(`tools/assets/builders.mjs`)은 준비 명령이 같은 스크립트로 만든다: CRT 모니터, 이불, 가디건, 커튼 무늬, 소시지 의자, 캐릭터. 커튼 무늬는 배포한 파일과 바이트까지 같다. 모델은 같은 스크립트의 결과지만 Blender 판이 달라 바이트는 다르다. 제목 글꼴은 같은 글꼴을 [../lib/titleCard.md](../lib/titleCard.md)의 축 값으로 굳힌다.
- **못 만드는 것:** 디스크·케이스·잡지 사진(코드로 그린 대체 그림이 보인다), 이어폰, 사진 미리 보기(`preview/*`, 모니터가 꺼져 보인다), 소시지, Sponza. 뒤의 둘은 콘텐츠를 찍을 수 없다.
- `.assets/shot/`은 시험 자리(`local/`)가 아니라서 `assets:status`·확정에 나오지 않는다.

## 구조

콘텐츠마다 장면을 따로 짓지 않는다. 사이트의 실행 틀 `App`(`src/runtime/app.ts`)을 흉내 낸 브라우저 위에서 고치지 않은 채 돌린다. 그래서 카메라·후처리·놀이 상태가 사이트와 같은 길을 지난다.

| 파일 (`tools/gpu/`) | 하는 일 |
|---|---|
| `shot.mjs` | 명령. 프록시·시각대를 정해 node를 다시 띄우고, Vite로 `shot/run.ts`를 부른다 |
| `shot/args.mjs` | 옵션 읽기, 결과 글 |
| `shot/run.ts` | 페이지를 열고, 다 불러올 때까지 작은 그림으로 돌린 뒤 고른 때의 마지막 프레임을 제 크기로 찍는다. 카메라 갈아 끼우기 |
| `shot/camera.ts` | 콘텐츠가 들고 있는 카메라를 고른 자리로 옮기기 |
| `shot/dom.ts` | 문서·창·이미지·글꼴 흉내. 2D 캔버스는 Skia |
| `shot/webgpu.ts` | Dawn에 없는 둘: 캔버스 컨텍스트, `copyExternalImageToTexture` |
| `shot/clock.ts` | 손으로 미는 시계와 씨앗이 정해진 난수 |
| `shot/assets.mjs`, `shot/fonts.mjs` | 리소스 찾기, 글꼴 이름 달기 |
| `shot/setup.mjs`, `shot/bpyBlender.py` | 준비, `bpy`로 Blender 스크립트 돌리기 |

새 DOM 기능을 쓰는 코드를 더해 `… is not a function` 따위로 멈추면 `dom.ts`에 그 기능을 더한다. 시험은 `shot/*.test.mjs`(GPU 없이, `npm test`)와 `shot.gpucheck.ts`(실제로 한 장, `npm run test:gpu`).

## 사이트와 견준 것

2026-12-25에 사용자가 보낸 배포 사이트 화면 조각(디버그 패널 옆으로 보이는 커튼 86 × 140 픽셀)과 같은 창 크기로 찍은 그림을 견줬다. 무늬·주름·천 가장자리·주사선이 같은 자리에 있고 밝기 상관이 0.95다. 색은 모니터 화면 빛을 크게 탄다: 조각의 평균색(80, 33, 16)은 모니터를 끈 그림(76, 28, 13)과 상자 쌓기를 띄운 그림(103, 52, 18) 사이다. 그때 모니터에 뜬 미리 보기를 받을 수 없어 색까지 똑같은지는 못 봤다. 화면 전체를 찍은 실제 그림과는 아직 견주지 못했다.

## 다른 점

- **HTML로 덮는 것은 안 나온다:** 시작 카드, 디버그 패널, 말풍선, 저작권 단추. 캔버스 그림만 찍는다.
- **글꼴:** 소품의 작은 글자(메모지, 달력, 키보드)는 PC에 깔린 글꼴로 그리므로 획이 조금 다르다.
- **움직임·속도·소리·영상은 못 본다.** 한 순간의 그림이고, 소프트웨어라 걸린 시간은 성능과 상관없다.
- **실제 기기의 차이는 못 본다:** 휴대폰 창은 크기와 픽셀 비율만 흉내 낸다. 그래픽카드 드라이버 문제, 장치 손실, 메모리도 마찬가지다.
- 그래서 이 그림은 "배치·모양·색·오류"를 보는 데 쓰고, 움직임·속도·실제 기기는 사용자가 브라우저에서 확인한다.
