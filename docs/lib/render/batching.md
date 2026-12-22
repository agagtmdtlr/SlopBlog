# 정적 묶음 그리기 (`lib/render/batching/`)

<!-- 색인: render 층 정적 묶음 | `lib/render/batching/`, `StaticBatches`, `addScene`의 `batch`, `MaterialType.batch`, `?batch=off` -->

오래 멈춘 메시 중 같은 재질·그림자 표시·그리는 순서인 것을 월드 좌표로 이은 메시 하나로 그려 그리기 호출을 줄인다 (2026-12-23 사용자 요청: "정적 묶음 그리기도 진행해줘"). three 길의 정적 묶음(단계 8e에 지움)을 gpu 길에 다시 만든 것이다. 계획과 단계는 [plans/staticBatch.md](../../plans/staticBatch.md).

- **기준:** main `dc6608b` (2026-12-23)
- **규칙:** [rules.md](../../rules.md)의 "WebGPU", "구조"
- **함께 볼 문서:** [render.md](../render.md)("그리기 목록"), [profiler.md](../profiler.md)(DRAW·BATCH)

## 쓰는 법

- 콘텐츠는 `render.addScene(scene, { batch: true })`로 장면을 묶음 대상으로 더한다. 메인 방(`homeGpuScene.ts`)이 쓴다.
- `render.batching.enabled = false`면 바로 모두 풀고 판단도 쉰다. 메인 방은 주소 `?batch=off`(`0`·`false`)로 꺼 두고, 디버그 패널 단추 `batch`로 바로 끄고 켠다.
- `render.batching.stats`: 묶음 수, 묶인 메시 수, 묶음 꼭짓점·삼각형·바이트. `covers(node)`는 그 메시가 묶였나.
- 재질 타입은 `MaterialType.batch`로 묶어도 되는지 밝힌다. 공용 `pbr`·`unlit`은 켰고, 콘텐츠 막을 단 PBR(`pbrCoatMaterial`)과 콘텐츠만의 타입은 끔이다.

## 층

scene 트리는 건드리지 않는다. 구성원은 트리에 그대로 있어 누르기·편집기 고르기(`intersectMeshes`)와 편집기 옮기기가 지금처럼 메시 하나하나를 본다.

| 자리 | 하는 일 |
|---|---|
| `batching/batchPlanner.ts` | `BatchPlanner`: 멈춤 판단 (GPU를 모른다, three 길 것을 되살림) |
| `batching/staticBatches.ts` | `StaticBatches`: 후보 고르기·열쇠, 묶음 메시 짓기·버리기, `bakeMember` |
| `renderContext.ts` | `batching`(장치를 바꿔도 남는다), `addScene`의 `batch`, 바꿔 그리기 중에는 넘기지 않음 |
| `sceneRenderer.ts` | `batch` 구간에서 `update`, 그리기 목록에서 구성원을 건너뛰고 묶음 메시를 넣음 |

묶음 메시는 트리 밖의 scene `Mesh`(단위 월드 행렬)다. 그래서 GPU 짝(꼭짓점·색인 버퍼)은 다른 메시와 같은 길로 생기고, 장치를 잃었다 얻어도 다시 올라간다. 쓰지 않게 된 구성원 버퍼와 버린 묶음 버퍼는 `GeometryBuffers.sweep`이 놓는다.

## 묶는 판단

- 후보: 묶을 장면의 보이는 `Mesh` 중 뼈 메시가 아니고 `instanceCount`가 1이며 삼각형 목록이고, 재질 타입이 `batch`이고 통이 불투명이나 잘라내기(`cutout`)인 것. 반투명·덧그리기는 뺀다 (뒤→앞 차례가 깨진다).
- 열쇠: 재질 객체와 그 `layoutVersion`, 그림자 던지기·받기, 절두체 컬링, `renderOrder`, 속성 구성(이름·배열 종류·칸 수). 값이 같아도 재질 객체가 다르면 따로 묶는다 (바인드 그룹을 같이 써야 한 그리기다).
- 멈춤: 월드 행렬·지오메트리 `version`·열쇠가 30프레임 그대로면 멈춘 것, 같은 열쇠가 둘 이상이고 그 구성이 다시 30프레임 그대로면 묶는다. 구성원이 움직이거나 바뀌거나 빠지면 그 묶음을 바로 푼다. 한 프레임에 새로 묶는 수는 4까지다.
- 재질 값만 바뀌면(편집기 색 고치기, 튜닝) 묶음은 그대로다. 묶음이 원래 재질의 바인드 그룹을 그대로 쓴다. 변형(그림·무늬 켜기)이 바뀌면 다시 묶는다.

## 잇기와 무늬 좌표

- `bakeMember`: 구성원 지오메트리를 복사해 월드 행렬로 옮기고(위치·법선·탄젠트), 늘 색인을 단다. 거울처럼 뒤집는 행렬도 감김은 그대로다: gpu 길은 따로 그릴 때도 앞면 방향을 바꾸지 않으므로 묶음이 같은 모습이다.
- 공용 PBR의 표면 무늬·해진 느낌은 물체 자체 좌표 × 크기(`object.world` 첫 열 길이)와 자체 법선을 읽는다. 묶음은 이 둘을 꼭짓점 속성 `localPosition`·`localNormal`로 구워 두고, 템플릿은 `vertexLocalPosition(v)`·`vertexLocalNormal(v)`로 읽는다 (속성이 없으면 예전 식). 그래서 묶고 풀 때 무늬가 뛰지 않는다.
- 두 속성은 셰이더 자리 6·7을 뼈 속성(`skinIndex`·`skinWeight`)과 같이 쓴다. 뼈 메시는 묶지 않으므로 겹치지 않고, 겹치면 `VertexLayout`이 오류를 낸다.

## 보기

- 메인 카메라와 그림자처럼 그림자 던지는 것을 그리는 보기는 구성원 대신 묶음을 그린다.
- 노드를 골라 그리는 보기(`DrawViewDesc.only`, 제목 가림)는 구성원을 그대로 그린다.
- 바꿔 그리기(`RenderContext.override`, 편집기 렌더 모드)가 켜진 동안은 묶음을 넘기지 않아 구성원을 따로 그린다. 묶음은 남아 있다가 끄면 다시 쓴다.

## 지표

- 디버그 패널 `BATCH` 묶음: 첫 줄 `묶음 수  mesh 묶인 메시  saved 줄인 그리기`, 펼치면 `verts`·`tri`·`KB` (실행 틀 `runtime/app.ts`가 `profiler.note`로 적는다). 꺼 두면 `off`, 묶을 장면이 없으면 묶음이 없다.
- CPU 구간 `batch`: 판단과 짓기 시간. 구간을 끄면 판단만 쉬고 있던 묶음은 그대로 그린다. 묶음 자체를 끄는 것은 `batch` 단추다.
- DRAW 칸 `scene items`·패스별 호출로 줄어든 것을 본다 ([profiler.md](../profiler.md)).

## 확인

- `batching/batching.test.ts`: 판단, 굽기, 묶기·풀기·끄기, 바꿔 그리기, 그림자 보기, 구운 좌표를 읽는 조립 (가짜 GPU).
- `tools/gpu/batch.gpucheck.ts`: 무늬 PBR 상자(돌림·늘림·거울)와 공을 묶음 끈 채·켠 채 Dawn으로 그려 견준다. 2026-12-23: 그리기 9 → 3, 픽셀 차이 0.
- `tools/gpu/homeBatchCount.gpucheck.ts`: 메인 방 (가짜 GPU, 모델 빼고) 장면 그리기 337 → 159, 28묶음·216메시, 묶음 꼭짓점 139,588개·8.2MB.

## 함정·한계

- 묶음은 메시 하나라 절두체 컬링도 묶음째다. 화면 밖 구성원도 함께 그린다.
- 묶음 지오메트리는 구성원 꼭짓점을 복사하므로 CPU·GPU 메모리가 그만큼 든다 (메인 방 8.2MB). 따로 그리지 않게 된 구성원 GPU 버퍼는 놓는다.
- 처음 묶는 프레임은 조금 길다 (꼭짓점 잇기와 올리기). 키캡 100여 개 묶음은 키를 누르면 풀렸다가 멈춘 뒤 다시 묶인다.
- 메인 방 전용 `home.unlit`(19)·창밖·김은 아직 묶지 않는다.
