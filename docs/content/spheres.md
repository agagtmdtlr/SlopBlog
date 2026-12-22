# 구체 들판과 홀로그램 들판

수십만 개의 구와 도형 사이를 날아다니는 씬 `spheres`(`src/content/spheres/`, `?content=spheres`)와, 같은 배치를 무지개빛 크롬으로 그리는 파생 씬 `holo`(`spheres/holo/`, `?content=holo`)를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "컨셉"(디버그 패널 예외), "three.js", "공용 셰이더"

## 놀이

- 개체 30만 개가 한 변 1400 정육면체에 놓인다. 75%는 성운처럼 뭉친 무리 90개(무리마다 팔레트 색 하나), 나머지는 흩어진 흰 것. 작은 것이 더 많다.
- 절반은 도형(정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭)이고 제 축으로 천천히 돈다. 개체마다 재질이 하나 붙는다: 툰, 유광·무광 플라스틱, 솔질한 금속, 크롬, 금, 나무, 돌, 도자기 흙.
- 중력·충돌 없이 난다: 마우스 보기, W·S 바라보는 쪽 앞뒤, A·D 옆, E·Q 곧장 위·아래, Shift 빠르게 (공용 `lib/camera/flyCamera.ts`의 `FLY`). 공간 바깥 +Z에서 가운데를 보고 시작한다.
- 포인터를 대면 그 둘레 개체가 벌어지고, 움직이면 물살처럼 딸려 흐르다 제자리로 돌아온다 (2026-12-22 사용자 요청, 아래 "포인터 반응").
- 클릭하면 포인터가 가리키는 자리에서 새 개체 3천 개가 사방으로 터져 나와 멈춘 뒤 들판에 남는다 (2026-12-22 사용자 요청, 아래 "클릭 폭발").
- 시야 밖 개체는 격자 칸 단위로 걸러 그리지 않는다 ([culling.md](../lib/culling.md)).
- 디버그 보기: 따로 패널을 띄우지 않고 공용 디버그 패널([profiler/debugPanel.md](../lib/profiler/debugPanel.md))에 `CULL` 줄(컬링 켬·끔과 시간, 전체·층·모양별 그린 수 / 전체 수, 칸 안·걸침·밖)을 적고 `scene` 줄에 `culling` 단추를 올린다. `C` 키로도 컬링을 켜고 끈다. 패널이 기본이라 배포 사이트에도 뜬다. 숨기기는 패널의 접기(`F3`는 없앴다, 2026-12-21).

## 고칠 곳

| 자리 | 하는 일 |
|---|---|
| `tuning.ts`, `tuning.json` | `environment`(빛, 안개, 시야 끝·시야각), `sphere`(툰 단계, 가장자리 빛, 무늬 크기), `materials`(재질 비중), `field`(수, 씨앗, 공간, 무리, 반지름, 도형 몫, 색, 컬링 칸), `wake`(포인터 반응의 폭·벌어짐·흐름·시간), `burst`(클릭 폭발의 수·거리·시간·터지는 자리·남겨 두는 수). `materials`·`field`는 바꾸면 다시 뿌린다(`spinMax`만 바로 보인다) |
| `index.ts`, `field.ts` | 씬 정의·조명 / 튜닝 → 배치 값(`fieldSpec`), 구·도형 나누기(`splitField`). 홀로그램 들판과 함께 쓴다 |
| `objects/sphereField.ts` | 모양 목록 `SHAPE_KINDS`(0이 구), 뿌리기 `buildSphereField`(같은 값이면 같은 배치) |
| `objects/wake.ts`, `shaders/wake.ts` | 포인터 반응: 포인터 방향과 물살 토막 `PointerWake` / 개체를 옮기는 정점 셰이더 (WGSL판은 `fieldTypes.ts`의 `fieldWake`) |
| `objects/burst.ts`, `objects/aim.ts`, `aimDot.ts` | 클릭 폭발로 생긴 개체 `BurstPool` / 누른 자리의 방향과 처음 닿는 개체 / 잠긴 포인터의 조준점 |
| `objects/materials.ts` | `FIELD_MATERIALS`(공용 프리셋, 무리 색 몫 `tint`, 바래 보이는 프리셋의 `base`). 배치와 다른 난수 줄이라 비중을 바꿔도 자리·모양은 그대로다 |
| `shaders/material.ts`, `graphics/fieldMaterial.ts` | 구·도형이 함께 쓰는 음영(툰 또는 공용 PBR + 절차 무늬, TSL). 층은 음영 갈래 `FieldLook`(`shade`가 노드를 돌려준다)을 받는다. `shaders/fieldFrame.ts`는 두 층이 함께 쓰는 카메라 자리·거리 안개·톤 매핑 |
| `graphics/sphereLayer.ts`, `shaders/sphere.ts` | 임포스터 구: 카메라를 보는 사각형에 픽셀마다 광선-구 교차로 면·법선·깊이(`depthNode`) |
| `graphics/shapeLayer.ts`, `shaders/shape.ts` | 도형: `BASE_GEOMETRY`(감싸는 구 반지름 1)를 모양마다 인스턴싱. 한 격자로 컬링하고 모양별 버퍼에 나눠 모은다 |
| `graphics/cullView.ts`, `debugPanel.ts` | 두 층이 함께 쓰는 컬링 행렬·통계, 폭발 개체 고르기 `BurstCull` / 공용 패널에 올리는 줄·단추(`SpheresDebug`) |
| `graphics/gpu/spheresGpuScene.ts`, `graphics/gpu/fieldTypes.ts` | gpu 길(`?engine=gpu`): 컬링해 모은 구·도형 인스턴스 / 구·도형 재질 WGSL과 개체별 재질·안개 (아래 "두 그리기 길") |

개발 콘솔: `__content.spheres.stats`, `__content.shapes.stats`, `.culling = false`, `__content.camera`.

## 포인터 반응

- **포인터:** 잠겨 있으면 화면 가운데(시점을 돌리는 것이 곧 쓸기다), 아니면 커서 자리다. 그 방향의 광선 둘레가 거리와 상관없이 화면에서 같은 크기로 반응한다.
- **상태:** `PointerWake`가 고정 걸음에서 포인터 방향을 조금 늦게 따라가고(`hover`), 쓸고 간 자리를 토막 16개로 남긴다. 토막은 차올랐다 `seconds`에 걸쳐 잦아든다. 개체마다의 상태는 없다. 일시 정지하면 함께 멈춘다.
- **옮기기:** 정점 셰이더가 개체 가운데를 옮긴다. 벌어짐은 한가운데에서 0이라 포인터가 개체를 지나가도 튀지 않는다. 큰 개체는 덜 움직인다. 두 길의 식(`WakeUniforms.offset`, `fieldWake`)은 함께 고친다.
- **컬링:** CPU 컬링은 옮긴 자리를 모른다. 토막이 살아 있는 동안(`flowing`)만 컬링 시야를 `limit`만큼 넓혀 화면 밖에서 흘러드는 개체를 넣는다. 그동안 `CULL` 줄의 그린 수가 늘어난다. 벌어짐은 포인터 바깥쪽으로만 밀어 넓히지 않아도 된다.
- 클릭 폭발의 자리는 밀리기 전 자리로 고른다 (`nearestHit`). 홀로그램 들판에는 없다 (층에 `PointerWake`를 넘기지 않는다).

## 클릭 폭발

- **터지는 자리:** 포인터가 잠겨 있으면 화면 가운데(흰 점 `AimDot`), 잠기지 않았으면(편집기를 열었거나 잠금이 거부됨) 커서 자리다. 그 방향으로 처음 닿는 개체의 겉면에서 터지고, `aimReach` 안에 개체가 없으면 `aimDistance` 앞 허공에서 터진다.
- **움직임:** `BurstPool`이 CPU에서 자리와 크기를 정한다. 차례로 태어나 크기가 자라며 빠르게 퍼지다 느려져 멈춘다. 시간은 고정 걸음에서 보내고(`step`) 자리는 프레임마다 한 번 쓴다(`update`). 일시 정지하면 함께 멈춘다.
- **그리기:** 폭발 개체는 `ChunkGrid`에 넣지 않고 하나씩 절두체로 골라(`BurstCull`) 격자에서 모은 개체 뒤에 이어 붙인다. 그리기 호출은 늘지 않고 두 길이 같다. `CULL` 줄의 수에도 든다.
- **한계:** 자리 `capacity`개를 미리 잡아 돌려 쓴다. 다 차면 가장 오래된 개체부터 새것으로 바뀐다. 자리마다 모양이 정해져 있어 모양별 버퍼도 미리 잡는다. `field`·`materials`·`capacity`를 바꾸면 폭발로 생긴 것을 비운다.
- 무늬 있는 재질(나무·돌)은 무늬 자리를 월드 자리에서 옮겨 쓰므로 퍼지는 동안 무늬가 흐른다. 멈추면 고정된다.
- 홀로그램 들판에는 없다 (층에 `BurstPool`을 넘기지 않는다).

## 두 그리기 길

WebGPU 포팅 단계 6 ([plans/webgpuPort.md](../plans/webgpuPort.md))로 구체 들판에 두 길이 있다. 기본은 three 길(`SphereLayer`·`ShapeLayer`, TSL), `?engine=gpu`면 순수 WebGPU 길(`SpheresGpuScene`, WGSL). 콘텐츠는 고른 길의 그림 코드만 `preload`로 받고, 조작·카메라·배치·디버그 패널은 두 길이 같다 (콘텐츠의 `FieldView`). 홀로그램 들판은 아직 three 길뿐이다.

- 컬링은 두 길이 같은 격자 코드(`lib/culling`)를 CPU에서 돌린다. gpu 길은 칸 순서로 미리 끼워 둔 인스턴스 칸을 보이는 범위만 `InstanceSet.data` 앞쪽에 옮긴다 (구는 범위째, 도형은 모양별로 나눠). render 층이 앞 `count`칸만 올린다.
- 인스턴스 속성은 자유 값으로 넘긴다 ([lib/scene.md](../lib/scene.md) "객체"): 구 `instanceData`(가운데·반지름)·`instanceTag`(묶은 sRGB 색, 재질 번호), 도형 `instanceData`(자리·크기)·`instanceData1`(쿼터니언)·`instanceTag`(묶은 색, 재질 번호 × 256 + 도는 빠르기). 한 칸이 구 24B·도형 40B로 three 길과 같다.
- 재질 표(`materialTable()`)는 WGSL 상수 배열로 들어간다. 빛·하늘·땅·안개·배경은 프레임 uniform, 툰 값·무늬 크기·도는 시각은 재질 값(`sync`가 프레임마다 쓴다).
- 두 길 견주기는 `tools/gpu/content.gpucheck.ts`의 `spheres`(시작 자리)와 `spheres-close`(들판 안쪽).

## 함정

- 구는 사각형이라 정점 셰이더가 원근 윤곽 크기(`r·d/√(d²−r²)`)로 키운다. 카메라가 구 안에 들면 그 구는 그리지 않는다.
- 깊이를 직접 쓰기(`depthNode`) 때문에 이른 깊이 검사가 꺼진다. 가까운 큰 구가 화면을 덮으면 뒤 구들의 조각 셰이더도 돈다.
- 컬링 행렬은 카메라 값과 캔버스 크기(`graphics.canvas`)로 만든다. 렌더러의 비율(`clientWidth / clientHeight`)과 같아야 가장자리 구가 빠지지 않는다.
- 도는 것은 정점 셰이더만 안다. 감싸는 구는 자세와 무관해 컬링은 맞다. 새 모양은 `SHAPE_KINDS`와 `BASE_GEOMETRY`에 함께 넣는다(`position`, `normal` 필요).
- 도형은 보이는 개체마다 모양별 버퍼로 옮기므로 보이는 수가 수만이면 1ms 안팎 든다.
- 시야 끝(`far`)이 컬링 거리다. 안개 끝(`fogFar`)을 그보다 가깝게 둔다.
- 무늬 요철(`surfaceBump`)은 화면 미분을 쓴다. 재질 번호는 `flat` 보간이라 한 개체 안에서 갈래가 갈리지 않는다. 화면 미분은 갈래(`If`) 밖에서 부른다.
- 개체 속성 `aMaterial`은 `Float32`다 (WebGPU에는 1성분 `Uint8` 꼭짓점 형식이 없다). `aColor`는 정규화 `Uint8x4`.
- 렌더러는 [engine/rendering.md](../engine/rendering.md) "렌더러 설정"이다. WebGPU를 못 쓰는 브라우저는 three.js가 WebGL2로 대신 그린다. 색은 셰이더가 톤 매핑(ACES 근사식)·sRGB 안개 섞기까지 해서 `srgbToLinear`로 내고, 렌더러는 sRGB 변환만 한다 (W2).
- **미리 보기:** 가장 빽빽한 무리를 약 85 떨어져 가운데에 두고 찍었다. 무리 하나가 가운데를 채워야 액정 디더링에서 남는다.

## 홀로그램 들판

구체 들판의 배치(튜닝 `field`를 읽는다)·카메라·컬링을 그대로 쓰고, 모든 개체를 녹은 호일 같은 무지개빛 크롬으로 그려 검은 우주에 띄운다. 반짝이는 점마다 `lensFlare`가 별빛 여섯 갈래와 반대쪽 고스트·고리를 붙이고 `bloom`이 번지게 한다 ([screenPass.md](../lib/screenPass.md)). 디버그 패널은 없다. 씬끼리 가져오지 못하는 규칙 때문에 구체 들판 폴더 안에 둔다.

| 자리 | 하는 일 |
|---|---|
| `holo/index.ts` | 씬 정의, 빛·검은 안개(`holoEnvironment`), 스크린 패스(TSL판 `standaloneNodePassFactories`) |
| `holo/graphics/holoLook.ts` | 음영 갈래 `HoloLook`. 물결 시각은 씬 시간 |
| `holo/shaders/holo.ts` | 비틀린 사인 물결 → 구김, 보는 각·물결 높이로 도는 파스텔 색(`holoHue`), 절차 스튜디오 반사(`holoStudio`), 반짝임 |
| `holo/tuning.ts`, `tuning.json` | `environment`, `holo`, `post`(처음 `[lensFlare, bloom]`, 더할 수 있는 것 `lensDistortion`·`filmLook`), 패스 값 |

- 플레어는 8비트 메인 패스에서 문턱으로 밝은 점을 고른다. 반짝임(`specIntensity`)이 흰색으로 포화해야 고른다. `lensFlare.threshold`를 낮추면 반사 띠에도 붙어 화면이 별로 덮이고, `bloom.threshold`를 낮추면 검은 바탕이 뿌옇게 뜬다.
- 멀거나 작은 개체는 물결이 픽셀보다 잘아 깜빡이므로 `fwidth`로 구김과 색을 뺀다. 그래서 먼 개체는 은빛이다.
- **미리 보기:** 가장 빽빽한 무리 가운데 `(-420, -620, -420)`에서 +Z로 60 떨어져 찍었다.
