# 문서 색인

작업할 기능의 행을 찾아 그 문서와 [rules.md](rules.md)의 해당 절만 읽는다. 행은 `npm run doc -- --find <말>`로 찾으면 이 파일을 다 읽지 않아도 된다. 큰 문서는 필요한 절만 읽는다. 처음이면 [overview.md](overview.md)부터.

아래 "전체"부터 "콘텐츠"까지의 표는 각 문서의 색인 줄에서 자동으로 만든다. 여기서 고치지 않는다 ("문서 관리").

## 전체

| 문서 | 내용 |
|---|---|
| [overview.md](overview.md) | 컨셉, 기술, 명령, 폴더 지도, 테스트 프로젝트, 공용 한계 |
| [rules.md](rules.md) | 지켜야 할 규칙: 컨셉, 구조, 플레이 기록, WebGPU, 공용 셰이더, 캐릭터, 리소스, 병렬 작업, 문서, 완료 조건 |
| [plans/assetGuard.md](plans/assetGuard.md) | 진행 중 계획: 리소스 git 유입 막기 (결정 G1~G5 대기) |
| [plans/progressiveLoad.md](plans/progressiveLoad.md) | 진행 중 계획: 메인 페이지 점진 공개로 휴대폰 로딩 5초 ((b) 1단/2단 구현됨, 나머지 결정 대기) |
| [plans/webgpuPort.md](plans/webgpuPort.md) | 끝난 계획: 순수 WebGPU 포팅의 네 층 구조, 결정 N1~N10, 단계별 결과 |
| [plans/staticBatch.md](plans/staticBatch.md) | 진행 중 계획: 정적 묶음 그리기 (측정·묶음 끝남, 재질 나눠 쓰기와 다른 콘텐츠 남음) |
| [plans/materialStyles.md](plans/materialStyles.md) | 진행 중 계획: 9가지 스타일 재질(반투명·네온·CRT·툰 등) 구현 방안, 레이어 분해, 용어집 (결정 X1~X4 정해짐, 첫 판은 재질 격자) |

## 개발 흐름

| 기능 | 키워드 | 문서 |
|---|---|---|
| 개발·편집·배포 환경 | 포트 25173·25174·25180·4173, `npm run edit` 메뉴, PR 보기 `npm run demo`, 빌드 보기 `npm run view`, 원래 폴더와 워크트리, 배포 사이트 | [dev/environments.md](dev/environments.md) |
| 로컬 작업 흐름 | `task:*`, `task:pr`·`pr.yml`, 스킬 `/land`, 충돌 순위(`report`), 미리 보기 자리, 훅 | [dev/workflow.md](dev/workflow.md) |
| 클라우드 세션 | `CLAUDE_CODE_REMOTE`, `claude/` 브랜치, PR 검사·자동 병합(`pr.yml`), 스킬 `/pr` | [dev/cloud.md](dev/cloud.md) |
| 읽기 도구와 스킬 | `npm run doc`(절만 읽기)·`map`(코드 지도)·`version:next`, 스킬 `new-content`·`perf`·`tuning-page` | [dev/reading.md](dev/reading.md) |
| 사진 도구 (브라우저 없이 화면 찍기) | `npm run shot`·`shot:setup`, `tools/gpu/shot/`, 클라우드에서 화면 보기, 카메라·오브젝트 다가가기, Dawn·Skia, `.assets/shot/` | [dev/shot.md](dev/shot.md) |

## 엔진과 공용 모듈

| 기능 | 키워드 | 문서 |
|---|---|---|
| 실행 틀과 콘텐츠 | `runtime/`·`content/`, `ContentDefinition`, 놀이 상태, `?content=`, 새 콘텐츠, 결정 R | [engine/architecture.md](engine/architecture.md) |
| 입력과 조작 | 키보드·마우스(PC 전용), `WalkFlyControls`, 일시 정지 화면 | [engine/input.md](engine/input.md) |
| 렌더링 (WebGPU) | `runtime/render/`, `Graphics`·`GpuGraphics`·`NoGraphics`, 층과 맡는 일, 장치 얻기·WebGPU 없을 때, WGSL 규약, 색공간, 브라우저 확인 | [engine/rendering.md](engine/rendering.md) |
| gpu 층 | `lib/gpu/`, `GpuContext`·`PipelineCache`·`VertexLayout`·`UniformLayout`·정렬 키·`GpuFrame`, 번들 표 `tools/gpu` | [lib/gpu.md](lib/gpu.md) |
| render 층 | `lib/render/`, `RenderContext`·`MaterialType`·`#import` 조립·`RenderGraph`·`RenderFeature`·`ShadowFeature`, 장치 손실 | [lib/render.md](lib/render.md) |
| render 층 그리는 순서 값·뒷배경 읽기·환경 큐브 맵 | `renderOrder`, `readsScene`·`sceneColorAt`, `EnvironmentCubeFeature`·`TextureRef`·큐브 자리 | [lib/render/sceneReads.md](lib/render/sceneReads.md) |
| render 층 정적 묶음 | `lib/render/batching/`, `StaticBatches`, `addScene`의 `batch`, `MaterialType.batch`, `?batch=off` | [lib/render/batching.md](lib/render/batching.md) |
| render 층 후처리·실제 GPU 확인 | `lib/render/post/`, `ScreenPassChain`·`PostProgram`·`PostRunner`, `setScreenPasses`, Dawn `npm run test:gpu` | [lib/render/post.md](lib/render/post.md) |
| scene 층 | `lib/scene/`, `Node`·`Scene`·`Mesh`·`InstanceSet`·`Material`·`Camera`·`SceneLights`, `version`·`userData` | [lib/scene.md](lib/scene.md) |
| 지오메트리 | `lib/geometry/`, `Geometry`·`vertexStreams`, 빌더 18종, 곡선·`Shape`, `mergeGeometries`, 종류 등록부 | [lib/geometry.md](lib/geometry.md) |
| 수학 | `lib/math/`, `Vec3`·`Quat`·`Mat4` 튜플, `Matrix4`·`Euler`·`Color`·`Box3`·`Ray`·`Frustum`, 깊이 범위 | [lib/math.md](lib/math.md) |
| 그림 텍스처 | `lib/texture/`, `ImageTexture`·`CanvasTexture`, 설정 pixelated·mipmaps·repeat, gpu 올리기 `GpuImageTexture` | [lib/texture.md](lib/texture.md) |
| glTF 읽기 | `lib/gltf/`, GLB → scene 노드·지오메트리, 재질 값·그림 바이트, `writeGlb`·`withoutTextures` | [lib/gltf.md](lib/gltf.md) |
| 공용 셰이더 | `lib/shading/`, 툰·외곽선·PBR 옵션·기본값, 톤 매핑, 표면 무늬, 재질 프리셋, 해진 느낌 `wear`, 붓결 그림 | [lib/shading.md](lib/shading.md) |
| 공용 셰이더 WGSL판 | `lib/shading/wgsl/`, `installShading`, 조각 `*.wgsl`, 재질 타입 `toon`·`outline`·`pbr`, GPU 없는 WGSL 검사 | [lib/shading/wgsl.md](lib/shading/wgsl.md) |
| 장면 광원 묶음 | `SceneLights`(`lib/scene/lights.ts`), `RenderContext.lights`, `ROOM_BOOST`, 해·방 빛·판 광원 한곳에 | [lib/sceneLights.md](lib/sceneLights.md) |
| 스크린 스페이스 후처리 | `lib/shading/post/`, 모듈 `post/gpu/`, `post.chain`, 순서 규칙, SSAO·DOF·빛줄기·블룸·HDR 카메라, 결정 P | [lib/screenPass.md](lib/screenPass.md) |
| 시야 절두체 컬링 | `lib/culling/`, `Frustum`, `ChunkGrid` | [lib/culling.md](lib/culling.md) |
| 물리 엔진 Rapier | `lib/rapier/`, `@dimforge/rapier3d`(WASM), `PhysicsWorld`, 고정 간격·보간, `ctx.own`으로 풀기 | [lib/rapier.md](lib/rapier.md) |
| 천 시뮬레이션 | `lib/cloth/`, 성긴 격자 위치 기반 동역학, 메시 천 묶기, 바람 `gust`·`flutter`, 메인 커튼·Sponza 천 | [lib/cloth.md](lib/cloth.md) |
| 프로파일러 | `lib/profiler/`, FPS 표시, 디버그 패널(기본 켬, `?profile=0`), 씬 단추 `debugControls`, 사이트 버전, CPU·GPU 시간, 그리기 호출 | [lib/profiler.md](lib/profiler.md) |
| 로딩·초기화 계측 | `lib/profiler/loadTrace.ts`, 단계별 시간·힙·자원, `?profile`의 LOAD 줄, 트레이스 `load` 줄 | [lib/loadTrace.md](lib/loadTrace.md) |
| 코드로 만드는 리소스 캐시 | `lib/resourceCache/`, IndexedDB, `?cache=`, 그림 코드 해시 키, 안 쓴 항목 지우기·24MB 상한, `resourceKey` | [lib/resourceCache.md](lib/resourceCache.md) |
| 공용 소품 | `lib/props/`, 집·등대·나무·바위, `propParts`, `treeShapes`, 바꿀 색 `accent`, 칸 단위 | [lib/props.md](lib/props.md) |
| 오브젝트 배치 데이터 | `lib/sceneObjects/`, `layout.json`, 종류·놓이는 곳, `spawnLayout` | [lib/sceneObjects.md](lib/sceneObjects.md) |
| 구 표면 높이 마당 | `lib/heightField/`, 정육면체 구 격자, 붓(올리기·내리기·평탄화·부드럽게), `terrain.json`, 광선 닿기 | [lib/heightField.md](lib/heightField.md) |
| 3D 벡터 필드 | `lib/vectorField/`, `VectorField` 격자·삼선형 보간, 회오리·고리·컬 노이즈·끌개 | [lib/vectorField.md](lib/vectorField.md) |
| 벡터 필드 파티클 | `lib/particles/`, `FieldParticles`(컴퓨트), 빛줄기 재질 `particle-streak`, CPU판 `stepParticles` | [lib/particles.md](lib/particles.md) |
| 플레이어 캐릭터 | `lib/character/`, 구체 몸·다리, Blender 모델, 걷기, IK | [lib/character.md](lib/character.md) |
| 오림 글자 | `lib/ransomText/`, 종이를 오려 붙인 제목 글자 | [lib/ransomText.md](lib/ransomText.md) |
| 게임기 모델 | `lib/handheld/`, 치수·버튼 구멍·부품, 재질 약속 `HandheldSceneSkin` | [lib/handheld.md](lib/handheld.md) |
| 제목 카드 | `lib/titleCard/`, 스크린 패스 `titleCard`, 장면 위 큰 제목·손글씨 부제, 글꼴 리소스 | [lib/titleCard.md](lib/titleCard.md) |
| 플레이 기록과 저장소 | `lib/save/`, `lib/storage/`, IndexedDB, 이름 공간 | [lib/save.md](lib/save.md) |
| 사이트 버전 | `lib/profiler/version.ts`, `tools/version/`, 날짜 버전명(`2026.12.14-3`), `version.json`과 견주기, 새 배포 알림, `version:next` | [lib/profiler/version.md](lib/profiler/version.md) |
| render 층 그림자·보기 | `lib/render/drawView.ts`, `DrawView`·`addView`(깊이만 그리는 보기), `features/shadowFeature.ts`, `ShadowFeature`, 캐시 `redraw` | [lib/render/shadows.md](lib/render/shadows.md) |

## 개발 도구

| 기능 | 키워드 | 문서 |
|---|---|---|
| 편집기와 튜닝 | `src/editor/`, `lib/tuning/`, `lib/editable/`, `tuning.json`, `&edit`, 오브젝트 모드, 지형 도구, 렌더 모드, main에 반영, 결정 C·D | [tools/editor.md](tools/editor.md) |
| 배포 룩 패널 | `lib/lookPanel/`, 룩 목록 `look`(`lib/tuning/look.ts`), 디버그 패널 `look` 단추·`?look`, 값 복사·붙여넣기 | [tools/lookPanel.md](tools/lookPanel.md) |
| 추상화 보기 | 편집기의 그래픽스·추상화 전환, `src/layout/`, 등록부 `objects.ts`, 카메라 개체, 결정 L | [tools/abstractView.md](tools/abstractView.md) |
| 리소스 저장소 | R2, `assets/manifest.json`, `assets:*`, 로컬 시험 자리, `assetUrl`, 결정 S·E | [tools/assets.md](tools/assets.md) |
| R2 운영 | Cloudflare 설정, 키 파일, 새 PC에서 시작, 토큰, 비용 | [tools/r2.md](tools/r2.md) |

## 콘텐츠

| 기능 | 키워드 | 문서 |
|---|---|---|
| 메인 페이지 | `content/home/`, `contents.json`, 미리 보기, 게임기·CRT·책상 소품, 콘텐츠 틀, 링크 지도, 배경 음악 | [content/home.md](content/home.md) |
| 바람 부는 초원 | `content/meadow/`, 잔디·바람, 비·번개, 하늘 텔레비전(`lib/tv`), 거인, 캠코더 화면 | [content/meadow.md](content/meadow.md) |
| 구체 들판 | `content/spheres/`, 인스턴싱, 임포스터 구, 디버그 패널 | [content/spheres.md](content/spheres.md) |
| 홀로그래피 천 | `content/holo/`, `?content=holo`, 구기기·펴기, 천 시뮬레이션 `CrumpleCloth`, `holo.cloth` | [content/holo.md](content/holo.md) |
| Sponza | `content/sponza/`, 빌더 `tools/sponza/`, PBR, 자유 카메라, HDR 카메라(자동 노출·AgX), `?post=off` | [content/sponza.md](content/sponza.md) |
| 상자 쌓기 | `content/box-stack/`, `?content=box-stack`, Rapier 시험, 공 던지기·다시 쌓기, 인스턴싱 | [content/boxStack.md](content/boxStack.md) |
| 소시지 | `content/sausage/`, `?content=sausage`, 캐릭터 돌려 보기·찌르기·몸짓·표정, Blender 원본 | [content/sausage.md](content/sausage.md) |
| 재질 격자 | `content/materials/`, `?content=materials`, 반투명·네온·CRT·툰 재질 아홉 가지 3×3, 뒷배경 흐림, 프레넬 림, 둘레 빛 | [content/materials.md](content/materials.md) |
| 이끼 낀 게임기 | `content/overgrown/`, `?content=overgrown`, 풀밭 섬, 돌·통나무·덩굴·버섯, 이끼·바람, 액정 화분 놀이 | [content/overgrown.md](content/overgrown.md) |
| 작은 행성 | `content/planet/`, `?content=planet`, 구 행성 디오라마, 지형 도구 붓, 높이 띠 색, 바다, 배, 도는 해, 누르면 서는 집, 단계 계획 | [content/planet.md](content/planet.md) |
| 벡터 필드 파티클 씬 | `content/flow-field/`, `?content=flow-field`, 흐름 모양 넷 바꾸기, 필드 화살표 | [content/flowField.md](content/flowField.md) |
| 버섯 숲 건반 | `content/keyboard/`, `?content=keyboard`, 버섯 10개 건반, 날아와 맞는 공, 면 색·외곽선, Web Audio FM | [content/keyboard.md](content/keyboard.md) |
| 편집기에서 만든 씬 | `content/scenes/`, `lib/sceneFile/`, `scene.json`, ＋ 새 씬, 오브젝트 추가·지우기, 3D 자세 `pose`, 속성·재질, 공용 소품, 모델 파일, 지금 시점을 카메라로 | [content/scenes.md](content/scenes.md) |
| 지운 콘텐츠의 기록 | 행성 산책·색칠 놀이·2048·뱀·타워 뱀·룰렛 체스, 구도 연습 씬(기차·거인의 손), 되살리기 | [content/removed.md](content/removed.md) |
| 왼쪽 모니터 화면 | `handheld/graphics/lofiLoop.ts`, 로파이 반복 그림, 화면 속 포인터와 머그 끌기 `createLofiPlay`, 책상 마우스 맞추기 | [content/home/lofiScreen.md](content/home/lofiScreen.md) |
| 메인 페이지 방 장면 | `handheld/look/deskRoom.ts`, 누르기 입력, 4:3 틀, 창·노을빛·그림자, 제목 카드, 스크린 패스, 카메라·둘러보기, 바닥 재질 | [content/home/room.md](content/home/room.md) |
| 작은 행성 위의 것 | `content/planet/`, 손으로 놓는 소품 `layout.json`, 저절로 자라는 숲 `forest.ts`, 누르면 서는 집 `village.ts`, 떠도는 배 `boats.ts` | [content/planet/objects.md](content/planet/objects.md) |

## 결정 번호

코드 주석이 번호로 가리키는 결정의 자리: C·D(편집기) [tools/editor.md](tools/editor.md), E·S(리소스) [tools/assets.md](tools/assets.md), L(배치·추상화 보기) [tools/abstractView.md](tools/abstractView.md), M(작업 흐름) [dev/workflow.md](dev/workflow.md)·[dev/cloud.md](dev/cloud.md), P(후처리) [lib/screenPass.md](lib/screenPass.md), R(실행 구조) [engine/architecture.md](engine/architecture.md), G(계획) [plans/assetGuard.md](plans/assetGuard.md), X(스타일 재질) [plans/materialStyles.md](plans/materialStyles.md), W(WebGPU) [engine/rendering.md](engine/rendering.md), N(WebGPU 포팅) [plans/webgpuPort.md](plans/webgpuPort.md). [plans/progressiveLoad.md](plans/progressiveLoad.md)의 P1~P7은 후처리 P와 다른 계획 결정이다. 지운 타워 뱀의 D1~D8은 [content/removed.md](content/removed.md)에 있다.

## 문서 관리

- **한 기능 한 문서:** `<영역>/<기능>.md`. 크면(24KB 넘으면) `<영역>/<기능>/<주제>.md`로 나누고 허브 문서에서 링크한다. 넘은 문서는 `npm run doc:size`가 알리기만 하고 PR을 막지 않는다. 기능 PR에서 줄이려 애쓰지 말고, 나누기는 따로 PR로 한다 (2026-12-23 사용자 결정).
- **머리:** 제목 아래 색인 줄, 한 줄 설명, 기준 커밋, 규칙 절 링크.
- **담는 것:** 지금 코드의 구조·규약·절차·함정·한계·결정·남은 일. 바꿔 온 과정, 브라우저 확인 기록, 수치를 맞춘 과정은 git 기록에 맡긴다. 공용 모듈은 자세히, 콘텐츠는 짧게(놀이, 고칠 곳, 함정) 쓴다 (2026-12-04 사용자 결정).
- **규칙:** 사용자가 정했거나 확인한 규칙은 [rules.md](rules.md)에만 둔다. 계획은 `plans/`에 두고, 끝나면 남길 결정만 기능 문서로 옮기고 지운다.
- **색인:** 행은 각 문서의 제목 바로 아래 색인 줄에 적는다: `<!-- 색인: 기능 이름 | 키워드 -->` (계획·개요·규칙은 `<!-- 색인: 내용 -->`). 키워드는 코드 자리와 대표 이름만 120자 안으로 적는다. 표는 PR을 병합할 때 CI가 `npm run doc:index`로 만들어 넣으니, 새 기능도 기능 문서만 더하면 된다. 여러 PR이 이 파일을 함께 고쳐 한도와 충돌로 멈추던 것을 없애려고 바꿨다 (2026-12-23 사용자 결정).
- **코드가 기준:** 코드와 문서가 다르면 코드가 맞고, 같은 변경에서 문서를 고친다. 코드 주석은 `docs/<경로>.md "절 이름"`이나 결정 번호로 문서를 가리킨다.
- **검사:** `tools/test/docsIndex.test.mjs`(테스트 프로젝트 `repo`)가 키워드 길이, 모든 문서가 색인이나 허브에 걸렸는지, 모든 상대 링크, 스킬이 문서에 걸렸는지, `문서.md "절 이름"` 참조의 절이 있는지 본다.
