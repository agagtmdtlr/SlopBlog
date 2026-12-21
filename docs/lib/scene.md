# scene 층 (`lib/scene/`)

무엇을 그릴지 담는 데이터: 노드 트리, 메시, 인스턴스 묶음, 재질 값, 카메라, 빛 묶음. GPU·DOM·three.js를 모른다. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 3판이고, 모양([geometry.md](geometry.md))·수학([math.md](math.md))·그림([texture.md](texture.md))과 함께 scene 층이다. 그리는 쪽은 [render.md](render.md).

- **기준:** main `4ac0294` + 단계 4 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조" (계층 규칙 `src/layers.test.ts`: scene 층은 gpu·render 층을 가져오지 않는다)

## 한눈에

- 객체는 GPU 핸들을 갖지 않고 `version`만 올린다. render 층이 그 수를 보고 GPU 짝을 만들거나 다시 올린다 (계획 "핵심 객체" 원칙 첫째).
- 결정 N4: 가벼운 `Node` 트리 + render 층의 평평한 그리기 목록. three `Object3D`처럼 무엇이든 담지 않고 그릴 것만 담는다.
- 편집기·고르기가 붙일 값은 모든 노드의 `userData`에 둔다 (three `Object3D.userData` 자리, 계획 "위험과 확인 방법").

## 객체

| 객체 | 맡는 일 |
|---|---|
| `Node` | 자리·회전(사원수)·크기, 자식, `visible`, `name`, `userData`. `setPosition`·`setQuaternion`·`setScale`로 바꾼다 (같은 값이면 더럽히지 않는다). `setLocalMatrix(열 우선 16개)`는 지역 행렬을 통째로 정한다 (`null`이면 자리·회전·크기로 돌아간다, three `matrixAutoUpdate = false`). `renderOrder`(정수, 기본 0)는 같은 통 안에서 작은 값을 먼저 그린다 ([render/sceneReads.md](render/sceneReads.md) "그리는 순서 값"). `add`는 다른 부모에서 옮기고 고리를 막는다 |
| `Scene` | 장면 뿌리. `RenderContext.addScene`으로 더한 차례대로 같은 메인 패스에 그린다 |
| `Mesh` | 지오메트리 하나 + 재질 하나. `frustumCulled`(기본 켬), 그림자 표시(`castShadow`·`receiveShadow`, 기본 끔, render.md "그림자"). `instanceCount`(기본 1, 0이면 안 그림)는 인스턴스 버퍼 없이 그만큼 그린다: 셰이더가 `v.instanceIndex`로 갈라 해시로 자리를 짓는다 (초원 잔디·비) |
| `intersectMeshes` | 광선이 닿은 가장 가까운 메시 (장면 누르기). 보이는지는 보지 않아 그리지 않는 고르기 판도 고른다 (`pick.ts`, [geometry.md](geometry.md)의 `intersectGeometry`) |
| `SkinnedMesh`·`Skeleton` | 뼈로 움직이는 메시 (아래 "뼈와 셰이프 키") |
| `InstanceSet` | 같은 모양 여러 번. 속성은 의미 목록(`instanceMatrix` 16·`instanceColor` 3·자유 값 `instanceData` 4·`instanceData1` 4·`instanceTag` 2)으로 정하고 `Float32Array` 하나에 칸마다 끼운다. 자유 값은 재질 템플릿이 뜻을 정한다 (구체 들판: 자리·자세·묶은 색과 재질 번호, f32라 2^24까지 정수가 정확하다). 많은 인스턴스는 `data`에 `index * stride + offsetOf(의미)`로 바로 쓰고 `markChanged()`. `setCount`(모자라면 두 배로, 앞 값 지킴)·`setMatrix`·`setColor`·`setData`가 `version`을 올린다. `bounds`(노드 좌표 구)가 있으면 통째로 고른다. 그림자 표시는 `Mesh`와 같다 |
| `Material` | 타입 이름(render 층에 등록한 `MaterialType`) + 값 + 텍스처(그림 `ImageTexture` 또는 텍스처 이름표 `TextureRef`) + 변형. 값이 바뀌면 `version`, 텍스처·변형이 바뀌면 `layoutVersion` |
| `SceneLights` | 빛 묶음 (아래 "빛 묶음") |
| `Camera` | 자리·바라보는 점·위쪽·시야·near·far. `setFromView(CameraView)`로 실행 틀의 값을 받고 `update(aspect)`가 뷰·투영(깊이 0~1)·투영×뷰를 만든다 |

## 텍스처 이름표

`TextureRef(label, dimension)`(`textureRef.ts`, `'2d'` 또는 `'cube'`): GPU에서 만들어지는 텍스처(구운 환경 큐브 맵 따위)를 scene 데이터에서 가리키는 이름표. 재질에 `setTexture(자리, ref)`로 걸면 render 층이 `RenderContext.textures`(이름표 → GPU 텍스처)에서 찾아 묶는다. 아직 없으면 검은 텍스처(큐브 자리는 검은 큐브)로 대신하고, 자리와 이름표의 차원이 다르면 알린다. 만드는 쪽은 기능이다 ([render/sceneReads.md](render/sceneReads.md) "환경 큐브 맵").

## 빛 묶음

`SceneLights`(`lights.ts`, 계획 "핵심 객체"의 `SceneLights`): 한 장면의 빛을 한곳에 모은 데이터. 콘텐츠가 `RenderContext.lights`에 두면 render 층이 프레임 uniform에 쓰고 모든 재질이 같이 읽는다 (render.md "빛 묶음").

- 해: `setSun(방향, 색)` (방향은 표면에서 빛 쪽, 길이 상관없음, 색은 선형 RGB), 그림자 둘레 `setShadow({ center, radius, bias?, normalBias? })`.
- 앰비언트: `setAmbient(하늘, 땅, 위쪽?)`. 방 빛 세기 `setRoom(n)` (환경 큐브 맵을 옮기는 단계 6에서 쓴다).
- 판 광원: `setPanels([{ position, normal, color }], 크기)`, 최대 `MAX_PANEL_LIGHTS`(3, three 길 `PBR_SCREEN_LIGHTS`). 넘으면 예외.
- `SceneLights.fromEnvironment(environment)`: 실행 틀의 `Environment`에서 해·하늘·땅을 옮겨 담는다. 묶음이 없으면 render 층이 이것으로 채운다.
- 값이 바뀔 때만 `version`이 오른다. three 길의 `lib/shading/sceneLights.ts`(텍스처·공유 uniform이 three 객체)는 단계 8까지 그대로다.

## 뼈와 셰이프 키

소시지([content/sausage.md](../content/sausage.md))를 옮기며 더했다 (포팅 단계 6). three `SkinnedMesh`(붙어 묶음)·모프와 같은 식이다.

- `Skeleton(bones, inverseBind)`: 뼈는 장면 나무 안의 보통 노드라 콘텐츠가 회전을 고치면 그대로 따라간다. `inverseBind`는 뼈마다 묶을 때의 역행렬 (glTF `inverseBindMatrices`).
- `SkinnedMesh(geometry, material, skeleton)`: 지오메트리에 `skinIndex`(뼈 번호 넷, 실수로 둔다)·`skinWeight`(무게 넷)가 있어야 한다. 꼭짓점 월드 자리 = Σ 무게 × (뼈 월드 × 역행렬 × `bindMatrix`) × 자리 (메시의 월드 행렬은 자리에 들지 않는다). 법선은 three처럼 메시 월드 행렬의 법선 행렬로도 한 번 더 옮긴다 (늘인 몸에서 음영이 같다). 묶을 때 자세의 경계가 맞지 않으니 `frustumCulled`는 끈다. 같은 뼈대·지오메트리로 메시를 여럿 둘 수 있다 (외곽선 껍데기).
- render 층은 그리는 프레임마다 뼈 행렬을 `writeBoneMatrices`로 받아 그룹 3 자리 1(저장 버퍼)에 모으고, 객체 칸 `flags.y`에 그 메시의 첫 뼈 번호를 적는다. 같은 뼈대·묶음 행렬의 메시는 한 번만 쓴다. 조립한 `modelMatrix(v)`가 스킨 행렬이 되어 공용 툰·외곽선·PBR이 그대로 뼈를 따른다 ([render.md](render.md) "셰이더 조립").
- 셰이프 키(`lib/geometry`의 `MorphTargets`): 바탕 자리·법선에 키마다 무게 × 차이를 더해 지오메트리에 쓴다 (상대 모프). 무게가 바뀐 때만 CPU에서 다시 쓰고 `markChanged`로 올린다. 같은 지오메트리를 쓰는 메시는 함께 바뀐다. `restPosition`은 키를 넣기 전 자리다.

## 월드 행렬

- 지역 행렬은 바뀐 노드만 다시 짜고, `updateWorld()`(render 층이 장면 뿌리에서 프레임마다 부른다)가 더러운 노드와 그 아래만 월드를 다시 계산한다. 바뀔 때마다 `worldVersion`이 오른다.
- 월드는 두 벌이다: `worldMatrix`(Float64 `Matrix4`, 자식 곱하기·역행렬)와 `world`(Float32 16개, GPU에 올릴 꼴).
- 계획은 월드 행렬을 `Float32Array` 풀 하나에 모으기로 했지만, 객체 uniform을 동적 오프셋 칸으로 고르게 되어(render.md "그리기 목록") 노드마다 제 배열을 갖는다. 그리는 노드만 프레임마다 칸에 옮긴다.

## three와 짝

공존 기간(단계 8까지) 콘텐츠가 모양을 scene 데이터로 한 번만 짓고 three 길에서도 그리게 하는 거울이 `lib/scene/graphics/three.ts`의 `ThreeMirror`다 (결정 N5). `object(node)`가 노드 트리를 three 객체 트리로 짓고, `sync()`가 바뀐 것(`localVersion`·`visible`·지오메트리 `version`)만 옮기고, `syncNode(node)`는 그 노드 하나만 옮긴다 (그리기 직전에 자세를 고치는 소품). 거울 밖 three 객체가 같은 재질을 쓰면 `materialOf`로 받는다. 지오메트리는 `toThreeGeometry`로 바꿔 한 짝을 함께 쓰고, 재질은 콘텐츠가 넘긴 함수가 바꾼다 (같은 scene 재질은 한 번만 묻는다). 이름·보임·그리는 차례·`userData`·그림자 표시·컬링도 옮긴다. 쓰는 곳: 메인 페이지 소품([../plans/webgpuPort/homePort.md](../plans/webgpuPort/homePort.md) "소품 모양").

`Node`의 `localVersion`은 지역 꼴(`set…`)이 바뀔 때마다 오르고, `setRotation(x, y, z)`는 오일러 각(XYZ)으로 회전을 넣는다.

## 함정

- `position`·`quaternion`·`scale`은 읽기 전용 꼴이다. 배열을 바로 고치면 더러움 표시가 없어 월드가 다시 계산되지 않는다. 늘 `set…`을 쓴다.
- `InstanceSet.data`를 바로 고쳤으면 `markChanged()`를 부른다.
- 재질 값 이름은 render 층이 타입 스키마와 견준다 (없는 이름은 그리기를 건너뛰고 알린다). scene 층은 타입을 모른다.
