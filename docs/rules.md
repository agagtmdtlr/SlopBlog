# 규칙

<!-- 색인: 지켜야 할 규칙: 컨셉, 구조, 플레이 기록, WebGPU, 공용 셰이더, 캐릭터, 리소스, 병렬 작업, 문서, 완료 조건 -->

사용자가 정했거나 확인한 규칙과, 코드·테스트가 강제하는 규칙을 한 장에 모은다. 구조와 절차 같은 사실은 [README.md](README.md) 색인의 기능 문서에 있다.

- **기준:** main `e391414` (2026-12-11)
- **관리:** 사용자가 새 규칙을 정하면 맞는 절에 날짜와 함께 한 줄로 더한다. 규칙을 바꾸면 옛 문장을 지우고 지금 내용만 둔다.

## 컨셉

- 그래픽스 작업을 글이 아니라 직접 플레이하는 공간으로 보여 준다. 글 게시물, 읽기 오버레이, 글 목록을 만들지 않는다.
- 화면의 글자는 시작·일시 정지 안내 정도로 둔다. 예외는 셋이다.
  - **설정 버튼과 편집기:** 셰이더 페이지가 있는 콘텐츠 위쪽의 톱니 버튼과 그 패널. 개발 서버에서만 보이고 배포 빌드에는 편집기가 들지 않는다 (2026-12-04 사용자 결정, [tools/editor.md](tools/editor.md)).
  - **프레임 표시:** 메인 페이지와 모든 콘텐츠의 왼쪽 위 구석에 FPS·평균 프레임 시간을 작게 띄운다. 배포 사이트에도 뜬다. 그 밑에 CPU·GPU 시간, 메모리, 그리기 호출에 실제로 보낸 정점·폴리곤 수(인스턴싱은 인스턴스 수를 곱해서) 줄과 씬 단추를 모은 디버그 패널이 모든 화면에 기본으로 붙는다. 접을 수 있고 `?profile=0`이면 첫 줄만 남는다 (2026-12-21 사용자 요청: 프로파일을 기본으로, 모든 씬에 디버그 패널, [lib/profiler/debugPanel.md](lib/profiler/debugPanel.md)). 모두 공용 측정 모듈 `lib/profiler/` 하나로 잰다 (2026-12-06, 2026-12-11 사용자 요청, [lib/profiler.md](lib/profiler.md)). FPS 줄 끝에는 지금 사이트 버전명(날짜 버전 `2026.12.14-3`: 서울 날짜와 그날 몇 번째 main 반영인지, 더 새 배포가 있으면 그 알림)을 배포 사이트에서도 늘 붙이고, 디버그 패널에는 PR·커밋·시각을 적은 버전 줄이 더 뜬다 (2026-12-14 사용자 요청).
  - **구체 들판 디버그 줄:** 그린 인스턴스 수 / 전체 수를 배포 사이트에서도 보인다. 렌더링 최적화를 보여 주는 씬이라서다 (2026-12-05 사용자 결정, 2026-12-21부터 공용 디버그 패널의 `CULL` 줄, [content/spheres.md](content/spheres.md)).
- 특정 회사의 이름·상표·로고는 넣지 않는다. 상표 자리에는 이 블로그의 오림 글자 제목을 둔다. 예외는 메인 방 침대 옆 TV 화면의 깃허브 마크 하나로, 이 사이트의 저장소로 가는 링크라서 사용자가 정했다 (2026-12-26 사용자 요청, [content/home/bed.md](content/home/bed.md)).
- 첫 화면은 메인 페이지 하나다. 책상 위 휴대용 게임기(3D 모델, 파츠를 따로 모델링해 합침)와 CRT 모니터에 콘텐츠 미리 보기를 띄우고 버튼으로 넘기거나 연다. 미리 보기는 후처리로 액정 해상도에 맞춰 어두운 픽셀과 빈 픽셀로만 그린다 (2026-11-29~12-10 사용자 요청). 책상 소품(탁상 시계, 물컵, 볼 마우스 등)은 화면 크기·방향과 상관없이 한 자리에 고정하며, 가장자리에 걸리거나 안 보여도 된다 (2026-12-06). 세부는 [content/home.md](content/home.md)와 [content/home/desk.md](content/home/desk.md).
- 메인 페이지의 콘텐츠 순서는 최신화한 때(`contents.json`의 `updated`) 순이다. 최신화는 보이는 모습이나 놀이가 바뀐 것이고, 화면이 그대로인 내부 정리는 넣지 않는다 (2026-11-29 사용자 요청).
- 미리 보기와 카드에는 제목 글을 쓰지 않고 그림으로만 보여 준다. 오림 글자(`lib/ransomText/`)는 영어만 지원한다 (2026-11-24 사용자 결정).
- 지금 콘텐츠는 바람 부는 초원, 구체 들판, 홀로그래피 천(`?content=holo`, 2026-12-22 구체 들판에서 떼어 냄), Sponza, 상자 쌓기(`?content=box-stack`, Rapier 시험, 메인 페이지에는 아직 없다), 소시지(`?content=sausage`, 캐릭터 보기)이다. 각 콘텐츠의 놀이와 사용자가 정한 모습은 그 콘텐츠 문서에 있다. 숨겨 두었던 행성 산책과 미니 게임 다섯은 2026-12-09에, 구도 연습용 씬 초원의 기차·거인의 손은 2026-12-22에 코드째 지웠다 (사용자 요청, [content/removed.md](content/removed.md)).
- 렌더링은 WebGPU를 직접 불러 한다 (아래 "WebGPU"). 그래픽 라이브러리를 포함해 런타임 라이브러리는 더하지 않는다 (three.js는 WebGPU 포팅 단계 8에 지웠다. 편집기 패널 UI lil-gui는 개발 서버에서만 쓰는 개발 의존성이다, WebGPU 포팅 결정 N9). 예외는 물리 엔진 Rapier(`@dimforge/rapier3d`, WASM) 하나로, `lib/rapier/`에서만 가져오고 쓰는 콘텐츠만 내려받는다 (2026-12-14 사용자 결정, [lib/rapier.md](lib/rapier.md)).

## 구조

코드는 실행 틀(코어 엔진) `src/runtime/`, 콘텐츠 `src/content/`, 공용 모듈 `src/lib/`, 개발 전용 `src/editor/`·`src/layout/`으로 나눈다 (2026-11-24 사용자 결정, 2026-12-10 실행 구조 개편). 구조는 [engine/architecture.md](engine/architecture.md)에 있다. 아래 가져오기 규칙은 `src/layers.test.ts`가 검사한다.

- `runtime/`은 `content/`를 가져오지 않는다. 특정 콘텐츠의 메시, 그림, 셰이더, 정점 속성, 수치, 게임 규칙을 실행 틀에 넣지 않는다.
- 실행 틀과 콘텐츠는 `runtime/content.ts`의 `ContentDefinition`·`ContentInstance`·`RuntimeContext`로만 만난다. 실행 틀은 고리·시계·놀이 상태·원시 입력·렌더러만 갖고, 조작 방식과 시작·멈춤 화면은 콘텐츠가 고르는 모듈(`runtime/controls/`, `runtime/ui/`)로 둔다 (2026-12-10 결정 R4).
- 실행 틀을 거치지 않는 실행 길을 따로 두지 않는다. 씬이든 게임이든 콘텐츠는 실행 틀 하나 위에서 모듈을 조합해 `content/<id>/`의 `ContentDefinition`으로 만들고 등록부 `content/index.ts`에 더한다 (2026-12-10 사용자 결정).
- 메인 페이지(`content/home/`)는 주소에 `?content=`가 없을 때 여는 진입 콘텐츠 `home`이다. 다른 콘텐츠를 가져오지 않고 id로만 가리킨다 (결정 R5). 메인 페이지에서 연 콘텐츠는 메인 페이지를 메모리에 둔 채 덮는 틀에서 열고, 돌아오면 짧은 노이즈 전환만 보인다 (2026-12-08 사용자 요청, [content/home.md](content/home.md)의 "콘텐츠 틀").
- 콘텐츠끼리는 서로 가져오지 않는다. 여러 콘텐츠가 함께 쓰는 것은 `lib/<기능>/`으로 올린다. 등록부 `content/index.ts`만 모든 콘텐츠를 가져온다.
- `lib/`은 `runtime/`과 `content/`를 가져오지 않는다. 실행 틀의 약속 타입(`runtime/frame.ts`, `runtime/content.ts`)만 `import type`으로 가져올 수 있다. 누구나 `lib/`을 가져올 수 있다.
- 실행 틀의 상태 코드(놀이 상태, 프레임 고리, 조작 읽기, 고정 간격)와 시뮬레이션 모듈(`lib/math`, `lib/physics`, `lib/rapier`, `lib/character`, `lib/camera`, `lib/tv/tvShape.ts`)은 DOM과 GPU를 쓰지 않는다.
- 그리는 코드는 콘텐츠의 `graphics/` 폴더(`graphics/gpu/`)와 `lib/`의 그래픽 모듈에 둔다 (three.js는 단계 8에 지웠고 어디서도 가져오지 않는다). 콘텐츠 안에서 상태(`objects/`)·모양(`shapes/`) 코드는 GPU와 DOM에 의존하지 않는다.
- 렌더러에 게임 상태를 두지 않는다. 프레임마다 카메라·빛(`FrameView`)만 받고, 나머지는 콘텐츠가 더한 scene 데이터(`lib/scene`)를 그린다.
- 편집기(`editor/`, 개발 전용)는 `lib/`와 패널 UI `lil-gui`만 가져오고, `main.ts`와 씬 목록 입구 `editorMain.ts`만 편집기를 가져온다. 편집기의 추상화 보기(`layout/`, 개발 전용)는 `lib/`와 콘텐츠의 등록부 파일(`…/objects.ts`)만 가져오고 `main.ts`만 이것을 가져온다 (결정 L7, [tools/abstractView.md](tools/abstractView.md)).
- 콘텐츠의 보이는 모습을 정하는 값(셰이더 값과 그것을 만드는 색·크기·개수·시야. 게임 규칙 수치는 빼고)은 튜닝(`lib/tuning/`)에 둔다. 종류·범위는 콘텐츠의 `tuning.ts`에 셰이더 페이지별로, 값은 콘텐츠 폴더의 `tuning.json`에 둔다 (2026-12-04 사용자 결정, [tools/editor.md](tools/editor.md)).
- 정적인 오브젝트의 기준 자리·회전·크기는 배치 파일(`layout.json`, `lib/sceneObjects/`)에, 재질 슬롯은 튜닝에 두고 편집기 오브젝트 모드에서 바꾼다. 시뮬레이션이 정하는 자리와 게임 규칙 배치는 넣지 않는다 (결정 C2·C3·C8, [lib/sceneObjects.md](lib/sceneObjects.md)).

## 플레이 기록

- 다시 와도 기록이 남고 판마다 쌓인다. 단순 수치와 복합 데이터를 함께 남긴다 (2026-11-25 사용자 요청).
- 기록은 이 기기의 브라우저(IndexedDB)에만 둔다. 서버, 키, 외부 저장소를 더하지 않는다 (2026-11-25 사용자 결정, Firebase 같은 연동은 보류).
- 기록을 남기는 콘텐츠는 공용 기록장 `lib/save/`로 저장한다 ([lib/save.md](lib/save.md)).

## WebGPU

- 렌더링은 WebGPU를 직접 부른다. three.js(2026-11-15 결정)는 WebGPU 포팅(2026-12-21 사용자 결정 N1~N10, [plans/webgpuPort.md](plans/webgpuPort.md))의 단계 8에 의존성째 지웠다 (2026-12-22). 새 코드는 three.js를 가져오지 않는다. 구조는 [engine/rendering.md](engine/rendering.md).
- 층은 셋이다: gpu 층 `lib/gpu/`(장치·자원·파이프라인, [lib/gpu.md](lib/gpu.md)), render 층 `lib/render/`(재질 타입·셰이더 조립·그리는 차례·기능·후처리, [lib/render.md](lib/render.md)), scene 데이터(`lib/scene` 등). `navigator.gpu`는 `lib/gpu/`만 만진다. scene 데이터와 gpu 층은 서로 모르고 render 층만 둘을 잇는다 (`src/layers.test.ts`).
- 엔진에 셰이더나 메시 그리기 경로를 두지 않는다. 콘텐츠는 `graphics.renderContext`에 재질 타입을 등록하고 scene 데이터를 더한 뒤 `render(alpha)`에서 카메라·빛을 돌려준다. 정점 속성 이름을 렌더러에 박아 넣지 않는다 (2026-11-24 사용자 결정. 엔진 툰 셰이더·그림자 패스·CPU 스키닝은 2026-12-10에 지웠다, [engine/architecture.md](engine/architecture.md)의 "지운 엔진 그리기 경로").
- 셰이더는 WGSL로 쓴다. 공용 조각·재질 타입은 `lib/shading/wgsl/`(`installShading`, `#import`)에 있고, 콘텐츠만의 재질 타입은 그 콘텐츠의 `graphics/gpu/`에 `<콘텐츠>.<이름>`으로 둔다.
- sRGB 변환은 출력에서 한 번 한다. 빛을 선형으로 계산하는 셰이더(PBR)는 프레임 톤 매핑(`toneMap`)으로, sRGB로 계산하는 셰이더(툰·외곽선)는 그대로 render 층 출력 변환(`outputFromLinear`·`outputFromSrgb`)으로 낸다 (W2).
- 그림자는 render 층 기능이 빛 쪽 깊이를 직접 그리고 비교 샘플로 읽는다 (W4, [lib/render/shadows.md](lib/render/shadows.md) "그림자").
- WebGPU가 없는 브라우저에서는 안내만 띄우고 콘텐츠를 열지 않는다. 메인 페이지만 그래픽 없이 연다 (N2, 2026-12-22 사용자 "진행").
- 셰이더·재질 타입·후처리를 고치면 `npm run test:gpu`(Dawn)로 실제 컴파일과 기록값 픽셀 비교를 돌린다 ([lib/render/post.md](lib/render/post.md) "확인").

## 공용 셰이더

구조는 [lib/shading.md](lib/shading.md), 후처리는 [lib/screenPass.md](lib/screenPass.md)에 있다.

- 툰, 외곽선, PBR처럼 여러 곳에 쓸 수 있는 셰이더는 콘텐츠마다 만들지 않고 공용 셰이더 엔진 `lib/shading/`에 두고 먼저 쓴다. 공용에 없는 새 스타일이 필요할 때만 `lib/shading/styles/<이름>/`에 더한다 (2026-11-29 사용자 요청). uniform 옵션으로 맞출 수 있으면 셰이더를 새로 쓰지 않는다.
- 한 곳에만 맞는 효과(잔디, 비 같은)는 그 콘텐츠의 `graphics/gpu/` 재질 타입에 둔다. 이때도 공용 조각에 있는 계산(색 변환, 툰 단계)은 `lib/shading/wgsl`에서 `#import`해 쓰고 다시 정의하지 않는다. 공용 셰이더를 다른 폴더로 복사하지 않는다.
- 스타일마다 색공간을 밝힌다: 툰·외곽선은 sRGB로 계산하고, PBR은 선형 RGB로 계산해 셰이더에서 톤 매핑한다.
- 콘텐츠 셰이더의 보이는 값(색, 세기, 거리, 크기)은 셰이더 상수나 층의 상수로 두지 않고 튜닝 페이지로 밝혀 uniform으로 넘긴다. 콘텐츠는 `render`에서 매 프레임 재질 값으로 옮기고, 지오메트리에 구운 값은 바뀔 때만 다시 만들며, 그럴 수 없으면 `apply: 'reload'`로 밝힌다.
- 튜닝으로 옮겨도 기본값이 옛 상수와 같으면 화면은 그대로이므로 `updated`와 미리 보기를 고치지 않는다.
- 편집기에서 재질을 바꾸게 하려면 튜닝 `material` 값(프리셋 목록 `materialPresets.ts`, 기본 `original`, `presetLook`)을 쓴다. 같은 스타일 안에서만 바꾼다 (결정 C6). three 길의 재질 슬롯(`pbrLookSlot`)은 단계 8에 지웠고 WebGPU판 슬롯은 아직 없다.
- 빛·하늘·안개 값은 콘텐츠의 튜닝이 넘긴다. 실행 틀은 튜닝을 모른다.
- 화면 전체 후처리는 스크린 패스 모듈(`lib/shading/post/passes/<이름>/`)로 만들어 체인(`graphics.setScreenPasses`, [lib/render/post.md](lib/render/post.md))에 늘어놓는다 (2026-12-02 사용자 요청). 체인 순서와 들어가는 모듈은 콘텐츠 튜닝의 `post.chain`에 두고 편집기에서 바꾼다 (결정 C3).
- 모듈은 성질(`needsDepth`, `warps`, `needsMipmaps`, `needsHdr`)을 정직하게 밝히고, 모듈 목록 `passes/modules.ts`에도 같게 적는다 (테스트). linear 모듈은 선형 RGB로 계산하고 입력은 `PostProgram`의 읽기 함수(`<이름>At`)로 읽는다. 알파는 가운데 픽셀 것을 그대로 낸다.
- 모듈의 보이는 값은 모듈 폴더의 `params.ts`에 두고 쓰는 콘텐츠의 튜닝에 페이지로 넣는다.
- 모듈은 `lib/shading/post/gpu/`에 두고, 모듈이나 체인(`lib/render/post/`)을 고치면 `npm run test:gpu`로 기록값과 픽셀을 견준다 ([lib/render/post.md](lib/render/post.md) "확인").
- 체인 본체(`lib/render/post/`, 순서 규칙 `passPlan.ts`)를 고치면 `npm test` 전부를 돌리고, 체인을 쓰는 콘텐츠(초원, 메인 페이지, 홀로그래피 천)를 브라우저에서 본다. 공용 스타일을 바꾸면 그 스타일을 쓰는 곳을 모두 본다.
- 공용 툰 스타일은 해 그림자를 받지 않는다. 그림자가 필요한 곳은 공용 PBR을 쓴다.

## 캐릭터

구조는 [lib/character.md](lib/character.md)에 있다.

- 캐릭터는 구체 몸과 두 다리다. 다리는 몸 구의 위쪽에 붙고, 무릎은 몸 꼭대기 높이까지 솟으며, 발은 몸 양옆 바깥에 놓인다. 색은 노랑(sRGB #FCC812)이다 (2026-11-21 사용자 컨셉).
- 다리는 엉덩이에서 발끝까지 하나로 이어진 스킨 메시이고, 관절에서 끊기거나 겹쳐 보이지 않는다. Blender 스크립트 `tools/blender/build_character.py`로 만들고 결과 리소스 `character`는 스크립트로 다시 만든다. glb만 손으로 고치지 않는다.
- 기본 자세와 치수는 스크립트와 `lib/character/walker.ts`의 `LEG_REST`, `LEG`가 같아야 한다. 크기는 `CHARACTER_SCALE` 하나로 바꾸고, 새 거리 값에도 이 배율을 곱한다.
- 움직임은 키프레임(`characterClips.ts`)으로 서기와 걷기를 나누고, 다리 관절은 IK가 풀어 발이 땅에 붙는다. 딛고 있는 발은 미끄러지지 않는다 (`walker.test.ts`).
- 캐릭터 상태 코드는 뼈의 위치와 축만 계산하고 GPU를 쓰지 않는다.

## 리소스

구조는 [tools/assets.md](tools/assets.md), Cloudflare 쪽은 [tools/r2.md](tools/r2.md), 명령은 [assets/README.md](../assets/README.md)에 있다.

- 로직(코드, 셰이더)은 git에, 리소스(그림, 모델, 영상, 소리, 원본)는 Cloudflare R2에 둔다 (2026-11-29 사용자 요청). 리소스 파일을 git에 넣지 않고, 바뀐 `assets/manifest.json`만 커밋한다. `tools/assets/repo.test.mjs`가 막는다.
- 코드는 리소스를 `assetUrl('<이름>')`(글로 받은 이름은 `findAssetUrl`)로 부른다. `?url` 가져오기나 `new URL(…, import.meta.url)`로 번들에 넣지 않는다. 픽셀을 읽는 곳은 `crossOrigin = 'anonymous'`로 불러온다.
- 공개 버킷 `gameblog-assets`에는 공개해도 되는 결과물만, `.blend`·원본 사진 같은 원본은 `--source`로 비공개 버킷 `gameblog-sources`에 올린다.
- **고치는 동안에는 올리지 않는다** (2026-12-01 사용자 결정). 원래 저장소 폴더의 로컬 시험 자리 `.assets/local/<이름>.<확장자>`(사용자 PC에서는 `D:\AgentD\GameBlog\.assets\local\`)에 두거나 편집기 리소스 칸에서 바꿔 보고, 마음에 들면 `npm run assets:promote -- <이름>`으로 확정한다.
- 작업 브랜치의 세션·서버가 쓰는 파일은 브랜치 자리 `.assets/local/@<브랜치>/`에 둔다 (결정 M12). 워크트리에 `.assets`를 링크로 걸지 않는다.
- 확정·초안·`assets:add`는 작업 브랜치에서만 한다 (도구가 `main`에서 거절한다). 새 리소스는 `assets:draft`로 초안을 만들고 병합 전에 확정한다. 남은 초안은 테스트와 CI의 `assets:check`가 막는다.
- 병합 전에 브랜치 자리에 확정 안 한 파일이 남아 `task:check`가 멈추면 사용자에게 확정할지 묻는다.
- 버킷의 파일은 `npm run assets:gc`로만 지운다. 어느 커밋도 가리키지 않고 30일 지난 파일만, 목록을 먼저 보여 준 뒤 `--yes`로 지운다 (2026-12-01 사용자 결정, 결정 S5·E5). 이름은 바꾸지 않는다.
- 리소스는 도구(`assets:add`, `assets:promote`)로만 올린다. 대시보드에서 올리면 `Cache-Control`이 붙지 않고 목록과 어긋난다.
- 자주 바꾸는 값(색·밝기·크기)은 텍스처에 굽지 않고 튜닝이나 셰이더 값으로 둔다. 스크립트로 만드는 리소스는 `tools/assets/builders.mjs`에 등록한다.
- **업로드 키는 저장소 밖에만 둔다** (2026-12-01 사용자 결정). 저장소에는 키 파일 경로를 적은 `r2-keys-path.local`만 두고, 키를 채팅·문서·코드에 쓰지 않으며 이름에 `VITE_`를 붙이지 않는다 (`tools/assets/secrets.test.mjs`). 클라우드 세션에는 키가 없어 리소스 확정은 로컬 세션에서 한다.
- 공개 주소는 r2.dev 개발 주소다 (결정 S1). 도메인으로 옮기면 `baseUrl`과 `index.html`의 `preconnect`를 함께 바꾼다. 버킷 설정(CORS, 공개 주소, 토큰 범위)을 바꾸면 [tools/r2.md](tools/r2.md)의 "Cloudflare 설정"을 고친다.

## 병렬 작업

여러 세션이 동시에 일할 때 (2026-12-13 사용자 결정. 근거: 충돌 기록 `npm run task:report`의 "자주 부딪힌 파일").

- **워크트리는 도구로만 만들고 지운다.** 만들기 `npm run task:start`, 버리기 `npm run task:drop`, 반영 뒤 정리는 반영 명령이 한다. 손으로 하는 `git worktree add`·`move`·`remove`와 `-wt` 폴더를 통째로 지우는 명령은 가드가 막는다 (`tools/git/guardTool.mjs`). 손으로 하면 `node_modules` 연결·작업 목록·리소스 자리가 어긋나고, 지울 때 원래 폴더의 패키지가 지워질 수 있다.
- **핫스팟은 실제 충돌 기록으로 정한다** (`tools/git/hotspots.mjs`). 금지하지 않고 쓰는 법을 정한다. check가 핫스팟을 고친 브랜치와 같은 곳을 고치는 진행 중 작업을 알린다.
  - 문서 색인(`docs/README.md`): 표를 고치지 않는다. 그 기능 문서의 색인 줄(`<!-- 색인: … -->`)을 고치면 병합할 때 CI가 표를 만든다 ([dev/reading.md](dev/reading.md) "색인").
  - 개요·규칙·홈 문서(`docs/overview.md`·`rules.md`, `docs/content/home*`): 줄을 **덧붙이기만** 한다. 같은 자리 덧붙이기끼리는 문서 병합 드라이버가 둘 다 살린다. 있던 줄을 고쳐야 하면 고치되 부딪힐 수 있음을 안다.
  - 콘텐츠 목록 `src/content/home/contents.json`: 자기 콘텐츠 항목만 고친다. 콘텐츠별 병합 드라이버가 합치고 `updated`는 늦은 시각을 쓴다.
  - 휴대 게임기 `src/content/home/handheld/`: 작게 나눠 끝나는 대로 반영한다.
  - 값 파일(`tuning.json`·`layout.json`·`terrain.json`): 사용자가 편집기로 고쳐 바로 반영하는 파일이다. 세션은 새 칸을 더할 때만 고친다.
- **병합은 끝나는 대로 도구에 맡긴다.** 각 세션은 일을 마치면 바로 반영 명령(`/land`)으로 넣고, 사람이 순서를 정해 병합하지 않는다. 하나씩 병합하며 최신 main 위에서 다시 검사하는 것은 도구가 한다. 손 병합(`gh pr merge`)은 가드가 막는다. 앞 작업에 기대는 작업은 앞 것이 반영된 뒤 `task:sync`로 받아 이어 간다. 세션은 rebase·강제 push를 하지 않는다.

## 문서

- `README.md`·`README.en.md`에는 씬·콘텐츠의 모습, 놀이, 메인 페이지가 무엇을 그리는지 같은 묘사를 넣지 않는다. 구조, 실행 방법, 명령, 배포 같은 기술 사실만 둔다. 콘텐츠 묘사는 [content/](content/) 문서에 둔다 (2026-12-09 사용자 요청, 2026-12-12 다시 들어가 있어 지적받음).

## 완료 조건

- 바꾼 곳의 테스트(`npm run test:only <이름>`, 여러 곳이면 `npm test`)와 `npm run build`가 통과한다.
- 렌더링이 바뀌면 브라우저에서 바뀐 장면을 보고, 콘솔 오류(WGSL 컴파일·검증 오류)가 없는지 본다 ([engine/rendering.md](engine/rendering.md)의 "브라우저로 확인하는 방법"). 클라우드 세션은 브라우저 대신 사진 도구 `npm run shot`으로 찍어 보고, PR과 보고에 본 것과 "움직임·속도·실제 기기는 브라우저 확인 필요"를 적는다 ([dev/shot.md](dev/shot.md)).
- 동작이나 구조가 바뀌면 같은 변경에서 해당 문서를 고친다. 폴더 지도·명령·테스트 프로젝트가 바뀌면 [overview.md](overview.md)도 고친다.
- 콘텐츠의 보이는 모습이나 놀이가 바뀌면 같은 변경에서 `contents.json`의 `updated`를 고친다. 보이는 모습이 바뀌면 메인 페이지 미리 보기 그림도 다시 찍어 확정한다 (2026-11-29 사용자 요청, [content/home.md](content/home.md)의 "미리 보기 최신화").
