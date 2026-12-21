# 지오메트리 (lib/geometry)

꼭짓점 속성·색인·재질 칸을 가진 순수 데이터 `Geometry`와, three.js와 같은 꼴을 내는 빌더·곡선·합치기·광선 닿기·종류 등록부. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md)의 단계 2이고, 네 층 중 scene 층이다.

- **기준:** main `3ee2aaa` + 단계 2 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "three.js"(포팅 공존 기간의 예외)

## 한눈에

- `Geometry`는 GPU 핸들을 갖지 않는다. 바꾸면 `version`이 오르고, render 층이 그 수를 보고 재질 타입이 읽는 속성만 끼운 흐름(`vertexStreams`)으로 GPU 짝을 만들거나 다시 올린다 ([render.md](render.md) "GPU 짝").
- 빌더는 같은 값이면 three.js의 같은 이름 지오메트리와 꼭짓점·색인·재질 칸이 같다 (시험 `geometry.test.ts`가 three판과 견준다, Float32 반올림만 다르다). 그래서 콘텐츠를 옮길 때 모양은 그대로다.
- 확장은 등록으로 한다: 새 종류는 `registerGeometryKind`, 새 속성은 이름 하나(표준 의미 밖은 콘텐츠가 정한 이름).
- DOM과 three.js를 쓰지 않는다 (`graphics/three.ts`만 three를 가져온다). gpu 층도 가져오지 않는다: 둘이 만나는 꼴(`VertexStream`)은 모양으로만 맞춘다 (`src/layers.test.ts`).
- 식은 three.js r187에서 옮겼다 (결정 N5). 사용 허가는 `src/lib/geometry/THIRD_PARTY.md`.

## 파일

| 자리 | 하는 일 |
|---|---|
| `attribute.ts` | `GeometryAttribute`(배열·칸 수·정규화·`stride`·`offset`·`version`), 형식 이름 `AttributeFormat`, 표준 의미 `GeometrySemantic` |
| `geometry.ts` | `Geometry`, `makeIndex`, 꼭짓점 흐름 `VertexStream` |
| `writer.ts` | `GeometryWriter`: 빌더가 꼭짓점·삼각형·재질 칸을 쌓는 곳 |
| `builders/primitives.ts` | 상자·판·원판·고리·구·원기둥·원뿔·도넛·매듭·캡슐·돌림 모양 |
| `builders/polyhedron.ts` | 다면체와 정사·정팔·정이십·정십이면체 |
| `builders/roundedBox.ts`·`tube.ts`·`shape.ts` | 둥근 상자, 관, 판 모양·돌출 |
| `curves/` | 곡선 바탕(`Curve`·`Curve2`·`Curve3`), 곡선 종류, `CurvePath`·`Path`·`Shape`, `shapeUtils.ts`, `earcut.ts`(mapbox/earcut, ISC) |
| `merge.ts` | `mergeGeometries`, `mergeVertices` |
| `raycast.ts` | `intersectGeometry`: 광선과 가장 가까운 닿음, `attributeAt`: 닿은 곳의 꼭짓점 값 |
| `registry.ts` | 종류 등록부, `buildGeometry`, `geometryKey`, `GeometryCache` |
| `graphics/three.ts` | three `BufferGeometry` ↔ `Geometry` |
| `geometry.test.ts` | three판과 견주기, 합치기, 고치는 도우미, 경계, 흐름, 광선, 등록부 |

## 데이터 구조

- **속성 지도:** `attributes`는 이름 → `GeometryAttribute`다. 표준 의미 여덟(`position normal uv tangent color uv1 skinIndex skinWeight`)은 셰이더 자리가 정해져 있다 ([gpu.md](gpu.md) "꼭짓점 레이아웃"). three와 같은 이름이라 짝 맞추기가 이름을 바꾸지 않는다. 콘텐츠만의 속성(`aSeed` 같은 이름)도 같은 지도에 담고, 그 셰이더 자리는 재질 템플릿이 정한다 (단계 4, 그런 속성을 쓰는 콘텐츠를 옮길 때). 인스턴스 속성은 지오메트리가 아니라 인스턴스 묶음(`InstanceSet`, [scene.md](scene.md))이 갖는다.
- **속성:** 보통 제 배열을 혼자 쓴다. 끼워 넣은 배열에서 왔으면 `stride`·`offset`이 수 단위로 자리를 가리킨다 (`interleaved`, 풀려면 `compact()`). 형식 이름(`float32x3`, `unorm8x4`…)은 배열 종류 × 칸 수 × 정규화로 정해진다. WebGPU에 없는 조합(8·16비트 칸 1·3)은 만들 때 막는다.
- **색인:** `Uint16Array`, 65,535 넘게 가리키면 `Uint32Array` (`makeIndex`, `indexFormat`). 없으면 삼각형마다 꼭짓점 셋.
- **재질 칸:** `groups`의 `{ start, count, material }`은 색인(없으면 꼭짓점) 범위와 재질 번호다. 상자는 면 여섯, 원기둥은 옆·위·아래, 돌출은 뚜껑·옆.
- **경계:** `boundingBox`(`Box3`)·`boundingSphere`(`Sphere`)는 처음 물을 때 계산해 `version`이 바뀔 때까지 둔다. 구는 상자 가운데에서 가장 먼 점까지다 (three와 같다).
- **version:** 속성·색인을 바꾸거나 고치는 도우미를 부르면 오른다. 배열을 손으로 고쳤으면 `markChanged()`를 부른다 (속성 하나만 다시 올릴 때는 그 속성의 `markChanged()`도).
- **고치는 도우미:** `translate`·`scale`·`rotateX/Y/Z`·`applyMatrix4`(법선은 역전치로, 탄젠트는 방향으로)·`center`·`flipWinding`·`computeVertexNormals`·`normalizeNormals`·`toNonIndexed`·`clone`. three와 같이 뒤집는 행렬이 감김을 뒤집지는 않는다.

**꼭짓점 흐름.** `vertexStreams([['position', 'normal'], ['color']])`는 칸마다 그 이름들을 끼워 넣은 버퍼 하나(`data`)와 꼴(`attributes`의 의미·형식·바이트 위치, `stride`)을 낸다. 꼴은 gpu 층 `VertexBufferDesc`와 같아 `new VertexLayout(streams)`에 그대로 넣는다. 한 흐름에는 같은 배열 종류만 끼우고, 한 칸은 4바이트 배수로 채운다. 이름을 빼면 모든 속성을 한 흐름에 넣는다.

## 빌더

값은 객체 하나로 받고 빠진 값은 three의 기본값이다 (`new BoxGeometry(2, 1, 1)` → `boxGeometry({ width: 2 })`). 모두 Y가 위, 앞면은 바깥에서 보아 반시계(`cullMode: 'back'`), 법선·UV를 갖는다.

| 빌더 | three판 | 색인 | 재질 칸 |
|---|---|---|---|
| `boxGeometry` | `BoxGeometry` | 있음 | 면 여섯 (+x −x +y −y +z −z) |
| `planeGeometry` | `PlaneGeometry` (XY 평면, 바닥은 `.rotateX(-Math.PI / 2)`) | 있음 | |
| `circleGeometry`·`ringGeometry` | `CircleGeometry`·`RingGeometry` | 있음 | |
| `sphereGeometry` | `SphereGeometry` | 있음 | |
| `cylinderGeometry`·`coneGeometry` | `CylinderGeometry`·`ConeGeometry` | 있음 | 옆 0, 위 1, 아래 2 |
| `torusGeometry`·`torusKnotGeometry` | `TorusGeometry`·`TorusKnotGeometry` | 있음 | |
| `capsuleGeometry`·`latheGeometry` | `CapsuleGeometry`·`LatheGeometry` (점은 `[x, y]`) | 있음 | |
| `tetrahedron`·`octahedron`·`icosahedron`·`dodecahedronGeometry`, `polyhedronGeometry` | 같은 이름 | 없음 | |
| `roundedBoxGeometry` | 예제 `RoundedBoxGeometry` | 없음 | 면 여섯 |
| `tubeGeometry(curve, …)` | `TubeGeometry` | 있음 | |
| `edgesGeometry(geometry, 꺾임 각)` | `EdgesGeometry` (`line-list` 선분, 법선·UV 없음) | 없음 | |
| `shapeGeometry(shapes)` | `ShapeGeometry` (모양이 여럿이면 모양마다 칸) | 있음 | |
| `extrudeGeometry(shapes, …)` | `ExtrudeGeometry` (모서리 깎기, 길 따라 돌출 `extrudePath`) | 없음 | 뚜껑 0, 옆 1 |

## 곡선

- `Curve`는 `getPoint(t)`만 구현하면 길이(`getLength`, 200칸으로 잰다)·고른 간격 점(`getSpacedPoints`)·접선·`getPointAt(u)`(길이 비율)을 바탕이 맡는다. `Curve3`은 관·길 돌출이 쓰는 비틀림 적은 틀 `computeFrenetFrames`를 낸다.
- 종류: 2차원 `LineCurve`·`QuadraticBezierCurve`·`CubicBezierCurve`·`EllipseCurve`·`SplineCurve`, 3차원 `LineCurve3`·`QuadraticBezierCurve3`·`CubicBezierCurve3`·`CatmullRomCurve3`(기본 구심 `centripetal`, `chordal`·`catmullrom`도).
- `Path`·`Shape`는 캔버스 2D와 같은 낱말(`moveTo`·`lineTo`·`quadraticCurveTo`·`bezierCurveTo`·`arc`·`absarc`·`ellipse`·`absellipse`·`splineThru`·`closePath`)로 그린다. `Shape.holes`에 구멍 `Path`를 넣는다. 점을 낼 때 직선은 끝점만, 타원은 두 배로 나눈다.
- 삼각형 나누기는 `triangulateShape`(earcut). 판·돌출은 바깥 윤곽을 반시계로, 구멍을 시계로 맞춘다.

## 합치기·광선

- `mergeGeometries(list, useGroups)`: 같은 속성 이름을 가진 것끼리 하나로 (그리기 호출을 줄인다). 색인이 있는 것과 없는 것을 섞거나 이름·형식이 다르면 three처럼 `null`을 주지 않고 오류를 낸다. `useGroups`면 원래 지오메트리마다 재질 칸 하나.
- `mergeVertices(geometry, tolerance)`: 모든 속성이 오차 안에서 같은 꼭짓점을 묶고 색인을 다시 만든다.
- `intersectGeometry(ray, geometry, world?)`: 경계 구·상자로 먼저 거르고 삼각형을 하나씩 본다. 거리·닿은 점은 세계 좌표다. 고르기·편집기 집기에 쓴다 (광선은 [math.md](math.md)). 닿음에는 그 삼각형 세 꼭짓점의 무게(`barycentric`)가 있어 `attributeAt(geometry, hit, 'uv')`로 닿은 곳의 uv 따위를 읽는다. 여러 메시 중 가장 가까운 것은 `lib/scene`의 `intersectMeshes(ray, meshes)`가 고른다.

## 종류 등록

`registry.ts`는 이름과 값 표로 지오메트리를 만들게 한다. 씬 파일·편집기·배치 데이터가 코드 없이 모양을 고른다.

- 데이터: `GeometryDesc = { kind, options? }`. `buildGeometry(desc)`가 빠진 값을 기본값으로 채우고 모르는 값은 버린다.
- 값 표(`params`)의 꼴은 `number`·`integer`·`angle`·`boolean`·`points2`이고, 편집기가 입력 칸을 만들 수 있다.
- `GeometryCache`는 같은 모양(`geometryKey`: 기본값을 채운 값의 글)이면 한 벌만 만들어 나눠 쓴다. 나눠 쓴 지오메트리는 고치지 않는다.
- 기본 종류: `box roundedBox plane circle ring sphere cylinder cone capsule torus torusKnot lathe tetrahedron octahedron icosahedron dodecahedron`. 곡선·모양을 받는 관·판 모양·돌출은 코드로 만든다.
- 새 종류: `registerGeometryKind({ name, title, params, build })`. 이미 있는 이름이면 오류.

## three와 짝

공존 기간에만 쓴다 (단계 8에서 지운다). `graphics/` 폴더라 three를 가져올 수 있다.

- `fromThreeGeometry(bufferGeometry)`: three로 만든 모양(옮기지 않은 빌더, GLTF 메시)을 gpu 길로. 배열은 복사하지 않고 함께 쓴다. 끼워 넣은 속성은 `stride`·`offset`으로 옮긴다.
- `toThreeGeometry(geometry)`: 우리 빌더로 만든 모양을 three 길에서. 콘텐츠를 옮기기 전에 빌더부터 바꿀 수 있다.

## 함정·한계

- 셰이더 자리가 정해진 것은 표준 의미뿐이다. 콘텐츠만의 속성을 gpu 길로 그리려면 재질 템플릿이 자리를 정해야 한다 (단계 4). 지금 `VertexLayout`은 표준 의미만 받는다.
- 다면체·둥근 상자·돌출은 색인이 없다 (three와 같다). 그리기 호출 수는 같지만 꼭짓점이 많다. 필요하면 `mergeVertices`.
- `extrudePath`로 돌출하면 모서리 깎기는 꺼진다 (three와 같다).
- `CurvePath.getPoint`는 t가 1을 조금 넘으면 three처럼 `null` 대신 끝점을 준다.
- 모프 타깃은 없다 (쓰는 콘텐츠가 없다).
