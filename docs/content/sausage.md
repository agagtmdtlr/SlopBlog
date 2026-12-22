# 소시지 (`?content=sausage`)

<!-- 색인: 소시지 | `content/sausage/`, `?content=sausage`, 캐릭터 돌려 보기·찌르기·몸짓·표정, Blender 원본 -->

접시 위 게이밍 의자에 앉은 소시지 캐릭터를 돌려 보고, 찌르고, 몸짓과 표정을 시키는 공간. 캐릭터는 사용자의 캐릭터 시트로 만든 Blender 모델이다.

- **기준:** main `09fa6fe` + gpu 길 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "공용 셰이더", "리소스"

## 놀이

- 왼쪽 단추로 끌면 돌려 보고 바퀴로 다가간다. 포인터를 잠그지 않는다 (`PointerControls`, `OrbitCamera`).
- 몸통을 누르면 눌린 쪽으로 밀렸다가 말랑하게 돌아오며 웃는다.
- **1~5:** 인사, 춤(다시 누르면 멈춤), 점프(Space도), 깜짝, 부끄. **A·I·U·E·O:** 누르는 동안 그 입 모양.
- 몸짓은 모두 앉아서 한다. 춤출 때는 의자 윗부분이 함께 돌고, 점프는 좌판에서 뛰어올랐다 다시 앉는다. 좌판에 닿은 몸통 바닥은 늘어나거나 눌려도 제자리다 (`SEAT_CONTACT`).
- 가만히 두면 숨 쉬고 가끔 눈을 깜빡인다. 시작 화면 동안과 멈춘 동안에는 움직이지 않는다.

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/sausage/`) |
|---|---|
| 색, 하이라이트, 외곽선 굵기, 의자 색, 접시, 배경, 빛, 시야각 | `tuning.json` (편집기 페이지 "캐릭터", "의자", "접시", "배경과 카메라") |
| 몸짓의 각·박자, 점프 높이, 말랑한 정도, 깜빡임, 누르기 판정, 앉은 자리(`SEAT`)와 다리 각(`SIT`) | `actor.ts` |
| 키, 카메라 시작 자리, 시작 화면 글 | `index.ts` |
| 접시 모양·외곽선 굵기·하이라이트 자리 | `look.ts` |
| 재질 잇기, 뼈·표정 옮기기 | `graphics/gpu/sausageGpuScene.ts` |
| 껍질 셰이더 (그늘 색, 화면을 따라다니는 하이라이트) | `graphics/gpu/sausageTypes.ts` (WGSL `sausage.casing`) |

## 그리기 길

순수 WebGPU 길(`SausageGpuScene`)로 그린다. 그림 코드는 `preload`로 받는다. WebGPU 포팅 단계 6([plans/webgpuPort.md](../plans/webgpuPort.md))에서 옮겼고, three 길은 단계 8b에서 지웠다 ([plans/webgpuPort/finishPort.md](../plans/webgpuPort/finishPort.md)).

- 두 모델을 `fetch`해 three 없는 glTF 읽기([lib/gltf.md](../lib/gltf.md))로 짓는다. 캐릭터는 `SkinnedMesh`와 셰이프 키(`MorphTargets`, [lib/scene.md](../lib/scene.md) "뼈와 셰이프 키"), 외곽선 껍데기는 같은 지오메트리·뼈대의 `SkinnedMesh`다.
- 뼈 자세는 뼈 부모 축으로 돌린 뒤 기본 자세를 얹어 노드 사원수에 넣는다. 셰이프 키는 무게가 바뀐 프레임에 CPU로 쓴다.
- 껍질의 하이라이트를 둘 높이는 키를 넣기 전 높이라 몸 지오메트리 `uv1.x`에 둔다 (`keepRestHeight`).
- 외곽선 굵기는 프레임마다 `inkPixels`(캔버스 높이)로 정해 외곽선 재질 `thickness`에 쓴다.
- 확인: `npm run test:gpu`(`tools/gpu/content.gpucheck.ts`)의 `sausage`(시작 자리)·`sausage-pose`(손 흔들며 입 벌림)·`sausage-close`(얼굴 가까이)가 gpu 길을 그려 three 길을 지우기 전에 잰 기준값(`tools/gpu/content.reference.json`)과 견준다. 모델은 `SAUSAGE_MODEL`·`SAUSAGE_CHAIR`(기본 /tmp/assets)에 받아 둔 때만 견준다. 옮길 때 결과는 [plans/webgpuPort/contentPort.md](../plans/webgpuPort/contentPort.md).
- 튜닝 색은 프레임마다 읽는다.

## 모델 고치기

원본은 `.blend`(비공개 리소스 `sausage-blend`)이고 사이트가 쓰는 것은 굳힌 `sausage/model`(glb)이다. glb만 손으로 고치지 않는다.

1. 작업 브랜치에서 Blender 5.2로 원본을 고치고 `npm run assets:add -- sausage-blend <파일.blend> --source`로 올린다.
2. `npm run assets:pull -- --source`로 원본을 꺼내고 `npm run assets:build -- sausage/model`로 굳힌다 (`tools/blender/exportSausage.py`).
3. 화면에서 보고 `npm run assets:promote -- sausage/model`, 보이는 모습이 바뀌었으면 미리 보기도 다시 찍는다.

내보내기는 서브디비전·달라붙기를 표정마다 굳혀 메시 다섯(`SausageBody`, `SausageLimbs`, `SausageDecals`, `SausageEyes`, `SausageMouth`)으로 합친다. 새 오브젝트는 스크립트의 `GROUPS`에, 새 재질은 `graphics/gpu/sausageGpuScene.ts`의 `adopt` 속 `paints`에 더한다 (모르는 재질이면 오류 안내가 뜬다).

### 휘기

몸통은 `Hips`·`Spine`·`Chest`·`Head`·`Crown` 다섯 뼈이고, 무게는 이웃한 두 뼈의 가운데 사이에서 높이만으로 곧게 나눈다. 그래서 `Spine`부터 `Crown`까지 넷에 같은 각을 주면 마디 없이 고르게 휜다. 얼굴·띠도 같은 식이라 몸과 함께 휜다.

- Blender: 포즈 모드에서 몸통을 두른 고리(`Bend` 뼈)를 돌린다. X는 앞뒤(+가 앞), Z는 옆, Y는 비틀기이고 값은 몸통 전체가 휘는 각이다. 뼈마다 준 자세에 더해진다.
- 사이트: `Bend`의 제약은 glb로 나가지 않는다. `actor.ts`가 네 뼈(`CURL`)에 각을 나눠 준다.

### 의자 모델

게이밍 의자(`sausage/chair`)는 `tools/blender/gamingChair.py`가 시트 치수로 만든다. 고치면 `npm run assets:build -- sausage/chair`로 굳혀 보고 확정한다.

- 메시는 셋이다: 받침(`Chair_Base_Mesh`), 도는 윗부분(`Chair_Top_Mesh`), 끈·박음질(`Chair_Trim_Mesh`, 얇아서 외곽선을 두르지 않는다). 재질은 `graphics/gpu/sausageGpuScene.ts`의 `adoptChair`가 이름으로 잇는다.
- `Chair_Swivel`을 돌리면 받침 위가 돈다. 좌판 높이나 `Seat_Anchor`를 바꾸면 `actor.ts`의 `SEAT`도 고친다.

## 함정

- 몸짓의 각은 뼈의 축이 아니라 캐릭터 축(+X 왼쪽, +Y 위, +Z 앞) 기준이다. 장면(`SausageGpuScene`)이 뼈의 기본 자세를 얹어 바꾼다.
- 몸짓은 목표 자세이고 지금 자세가 따라간다. 빠른 떨림은 따라가는 빠르기(`actor.ts`의 `step`)에 묻힌다.
- 빛은 카메라와 함께 돈다. 시트처럼 어느 쪽에서 봐도 오른쪽 아래에 그늘이 진다.
- 외곽선은 공용 `outline`의 `recede`를 켠다. 끄면 코와 겨드랑이에 잉크 조각이 비친다.
- 공용 툰 대신 껍질 재질 `sausage.casing`을 쓰는 까닭: 시트의 그늘 색이 바탕색 × 밝기가 아니고 하이라이트가 있다.

## 미리 보기 구도

의자에 앉아 인사 중, 웃는 눈, `yaw` -0.35, `pitch` 0.13, 거리 5.2, 편집기를 연 채 "미리 보기 자리에".
