# scene 층 (`lib/scene/`)

무엇을 그릴지 담는 데이터: 노드 트리, 메시, 인스턴스 묶음, 재질 값, 카메라. GPU·DOM·three.js를 모른다. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 3판이고, 모양([geometry.md](geometry.md))·수학([math.md](math.md))·그림([texture.md](texture.md))과 함께 scene 층이다. 그리는 쪽은 [render.md](render.md).

- **기준:** main `20c31c3` + 단계 3 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조" (계층 규칙 `src/layers.test.ts`: scene 층은 gpu·render 층을 가져오지 않는다)

## 한눈에

- 객체는 GPU 핸들을 갖지 않고 `version`만 올린다. render 층이 그 수를 보고 GPU 짝을 만들거나 다시 올린다 (계획 "핵심 객체" 원칙 첫째).
- 결정 N4: 가벼운 `Node` 트리 + render 층의 평평한 그리기 목록. three `Object3D`처럼 무엇이든 담지 않고 그릴 것만 담는다.
- 편집기·고르기가 붙일 값은 모든 노드의 `userData`에 둔다 (three `Object3D.userData` 자리, 계획 "위험과 확인 방법").

## 객체

| 객체 | 맡는 일 |
|---|---|
| `Node` | 자리·회전(사원수)·크기, 자식, `visible`, `name`, `userData`. `setPosition`·`setQuaternion`·`setScale`로 바꾼다 (같은 값이면 더럽히지 않는다). `add`는 다른 부모에서 옮기고 고리를 막는다 |
| `Scene` | 장면 뿌리. `RenderContext.addScene`으로 더한 차례대로 같은 메인 패스에 그린다 |
| `Mesh` | 지오메트리 하나 + 재질 하나. `frustumCulled`(기본 켬), 그림자 표시(`castShadow`·`receiveShadow`, 단계 4) |
| `InstanceSet` | 같은 모양 여러 번. 속성은 의미 목록(`instanceMatrix` 16·`instanceColor` 3·`instanceData` 4)으로 정하고 `Float32Array` 하나에 칸마다 끼운다. `setCount`(모자라면 두 배로, 앞 값 지킴)·`setMatrix`·`setColor`·`setData`가 `version`을 올린다. `bounds`(노드 좌표 구)가 있으면 통째로 고른다 |
| `Material` | 타입 이름(render 층에 등록한 `MaterialType`) + 값 + 텍스처 + 변형. 값이 바뀌면 `version`, 텍스처·변형이 바뀌면 `layoutVersion` |
| `Camera` | 자리·바라보는 점·위쪽·시야·near·far. `setFromView(CameraView)`로 실행 틀의 값을 받고 `update(aspect)`가 뷰·투영(깊이 0~1)·투영×뷰를 만든다 |

## 월드 행렬

- 지역 행렬은 바뀐 노드만 다시 짜고, `updateWorld()`(render 층이 장면 뿌리에서 프레임마다 부른다)가 더러운 노드와 그 아래만 월드를 다시 계산한다. 바뀔 때마다 `worldVersion`이 오른다.
- 월드는 두 벌이다: `worldMatrix`(Float64 `Matrix4`, 자식 곱하기·역행렬)와 `world`(Float32 16개, GPU에 올릴 꼴).
- 계획은 월드 행렬을 `Float32Array` 풀 하나에 모으기로 했지만, 객체 uniform을 동적 오프셋 칸으로 고르게 되어(render.md "그리기 목록") 노드마다 제 배열을 갖는다. 그리는 노드만 프레임마다 칸에 옮긴다.

## 함정

- `position`·`quaternion`·`scale`은 읽기 전용 꼴이다. 배열을 바로 고치면 더러움 표시가 없어 월드가 다시 계산되지 않는다. 늘 `set…`을 쓴다.
- `InstanceSet.data`를 바로 고쳤으면 `markChanged()`를 부른다.
- 재질 값 이름은 render 층이 타입 스키마와 견준다 (없는 이름은 그리기를 건너뛰고 알린다). scene 층은 타입을 모른다.
