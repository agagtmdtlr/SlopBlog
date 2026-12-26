# render 층 그림자와 보기

<!-- 색인: render 층 그림자·보기 | `lib/render/drawView.ts`, `DrawView`·`addView`(깊이만 그리는 보기), `features/shadowFeature.ts`, `ShadowFeature`, 캐시 `redraw` -->

메인 카메라 말고 따로 그리는 보기(`DrawView`)와, 그것으로 해 그림자를 그리는 기능(`ShadowFeature`)을 다룬다. [render.md](../render.md)에서 나눈 문서.

- **규칙:** [rules.md](../../rules.md)의 "WebGPU"

## 보기

메인 카메라 말고 따로 그리는 보기 (`DrawView`). 기능이 `prepare`에서 `addView({ name, flavor: 'depth', view, projection, position, near, far, depthFormat, depthBias?, slopeBias?, cull?, only? })`로 부탁하면, render 층이 메인 그리기 목록과 같은 훑기에서 그 보기의 절두체로 고르고 제 그리기 목록에 넣는다. 보기마다 제 프레임 묶음(투영·뷰·자리만 다르다)을 갖고, 객체 칸은 메인과 나눠 쓴다 (한 노드는 한 프레임에 칸 하나). 한 프레임 부탁하지 않은 보기는 놓는다.

- 깊이 보기(`flavor: 'depth'`)는 그림자를 드리우는 노드(`castShadow`)와 재질(`MaterialState.castShadow`)만 넣는다. `only`(노드 모음)를 주면 그 노드만 넣는다 (그림자를 드리우지 않아도. 메인 페이지 제목 가림처럼 고른 메시의 깊이). 파이프라인은 같은 템플릿을 `DEPTH_PASS = true`로 조립해 조각 단계 없이(`fragmentEntry: null`) 그 보기의 깊이 형식·치우침으로 따로 만든다 (변형 키에 맛과 깊이 형식이 든다). 재질 타입의 `depthFragment: { entry, when }`이 있으면 변형 `when`을 켠 재질만 그 조각 함수(`discard`만 한다)를 단다 (공용 PBR의 `fsDepth`: 알파로 자르는 잎·천이 깊이에도 구멍을 낸다). 보기의 `cull`을 주면 재질의 면 고르기 대신 쓴다 (`none`: 한쪽 면 벽도 깊이에는 양면으로, Sponza).
- 패스는 `frame.drawer.drawView(pass, view)`로 그린다: 보기의 프레임 묶음과 그림자 없는 패스 묶음을 꽂는다.
- 새 종류(반사 카메라, 고르기 번호 그림)는 맛을 더해 같은 길로 그린다.

## 그림자

`ShadowFeature`(`features/shadowFeature.ts`, 계획 W4 "직접 깊이"): 해 그림자 둘레(`SceneLights.setShadow({ center, radius })`, 없으면 기능의 `area`)를 덮는 정사영으로 깊이 그림(`depth32float`, 기본 2048)을 그린다.

1. `prepare`: 해 쪽으로 지름만큼 물러난 자리에서 둘레를 보는 뷰·정사영, 빛 행렬과 `shadowParams`(켬, 깊이 치우침, 법선 치우침, 칸 크기)를 기능의 uniform 버퍼에 쓰고 깊이 보기를 부탁한다.
2. `beforeScene`: 깊이 그림을 그래프에 들여와(`importTexture`) `DepthViewPass`로 그리고, 메인 패스가 읽는다고 밝혀(`scenePass.read`) 차례를 맞추고, 패스 묶음에 넘긴다 (`passInputs.useShadow`).
3. 메인 패스: 그룹 1에 그 버퍼·그림·비교 샘플러를 꽂는다. 기능이 없거나 둘레가 없으면 render 층의 그림자 없는 묶음(켬 0, 1×1 깊이)을 꽂는다. 재질은 `receivedShadow(world, normal)`로 3×3 비교 샘플을 읽는다.

- 노드 표시: `Mesh`·`InstanceSet`의 `castShadow`(깊이 그림에 그린다)·`receiveShadow`(객체 칸 `flags.x`). 둘 다 기본 거짓이다.
- 깊이 그림은 기능이 지키는 텍스처라 장치를 잃으면 `detach` → `attach`로 새로 만든다.
- 둘레 값: `distance`를 주면 그 거리에 카메라를 두고 앞뒤를 둘레 반지름만큼 자른다 (작은 행성). `softness`는 3×3 비교 간격(칸 수)이다. `range: [near, far]`는 앞뒤 자르는 거리를, `fromOrigin`은 원점에서 해 쪽으로 물러난 카메라 자리를 따로 준다 (이끼 낀 게임기). `direction`은 그림자만 쓰는 해 방향이다 (작은 행성의 도는 해).
- 그림자 캐시 (`redraw: 'changed'`, 단계 6 작은 행성): 빛 행렬이 그대로이고 `invalidate()`가 없으면 깊이 그림을 다시 그리지 않고 지난 그림을 읽는다. 드리우는 것이 움직이거나 바뀌면 쓰는 곳이 `invalidate()`를 부른다. 파이프라인이 덜 준비돼 빠진 그리기가 있으면(`DrawView.pending`) 다음 프레임에 다시 그리고, 그 수를 `pending()`으로 `RenderStats.pending`에 더한다 (첫 프레임 판정·확인 도구가 다 그린 그림을 기다린다).
- 기능의 `cull` 옵션은 깊이 보기의 면 고르기다 (Sponza는 `none`).
- 하늘 가림(방향 여럿의 깊이 그림으로 둘레 빛 줄이기)은 [render/sceneReads.md](sceneReads.md) "하늘 가림", 판 광원 그림자(판마다 원근 깊이 그림)는 같은 문서 "판 광원 그림자".
- 아직 없는 것: 화면 빛(판 광원) 그림자, 그림자 둘레를 칸에 맞춰 떨림 줄이기. 메인 페이지를 옮길 때(단계 6) 더한다.
