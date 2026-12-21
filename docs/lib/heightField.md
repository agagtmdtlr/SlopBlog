# 구 표면 높이 마당 (lib/heightField)

작은 행성처럼 구 모양 땅의 높낮이를 담고, 붓으로 고치고, 파일에 적고, three.js 메시로 굽는 공용 모듈이다. 씬과 따로 두어 다른 구 땅도 같은 붓·파일·편집기 지형 탭을 쓴다 (2026-12-21 사용자 요청: 행성 표면 높낮이를 고치는 편집 환경, 코어는 씬 독립).

- **기준:** main `0760f28` (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조"(가져오기 규칙), "리소스"
- **쓰는 곳:** [content/planet.md](../content/planet.md), 편집기 지형 탭 [tools/editor/sculpt.md](../tools/editor/sculpt.md)

## 파일

| 자리 (`src/lib/heightField/`) | 하는 일 |
|---|---|
| `cubeSphere.ts` | 정육면체 구 격자 `SphereGrid`(`sphereGrid(해상도)`로 나눠 씀): 정점 방향, 겹친 모서리 정점의 대표(`canon`), 이웃, 삼각형. 면 좌표 ↔ 방향 |
| `sphereHeightField.ts` | `SphereHeightField`(정점마다 높이, `heightAt`, `copyFrom`), 광선 닿기 `rayHitSurface`, 법선 `surfaceNormal`, 메시 자리·법선 `surfaceMesh`, 둘레 방향 `directionAround` |
| `brush.ts` | 붓 한 획 `BrushStroke`(올리기·내리기·평탄화·부드럽게·울퉁불퉁), 되돌리기 묶음 `HeightEdit` |
| `noise.ts` | 씨앗 있는 3D 그래디언트 노이즈 `gradientNoise`, 여러 겹 `fbm`, 능선 `ridged` |
| `generate.ts` | 무작위 자연 지형 `generateTerrain`, 다듬기 `smoothHeights`, 통째 바꾸기 `replaceTerrain` |
| `terrainFile.ts` | 저장 꼴 `TerrainFile`: 형식 2 `packTerrain`·`unpackTerrain`(비동기), 형식 1 `encodeTerrain`·`decodeTerrain`, base64 |
| `equirect.ts` | 높이를 위도·경도 격자로 펼치기 `equirectHeights`, 방향 → 좌표 `equirectUv` |
| `graphics/sphereTerrain.ts` | `SphereTerrainGeometry`: 높이를 three.js `BufferGeometry`로 굽고 `update()`로 다시 굽는다 |
| `graphics/heightTexture.ts` | `HeightTexture`: 셰이더가 읽는 높이 그림, 좌표 노드 `equirectUvNode` |
| `terrainData.ts` | gpu 길판: 메시 `SphereTerrainMesh`(`lib/geometry`), 높이 그림 `HeightData`(`r16float` 값 그림) (아래 "두 그리기 길") |

`graphics/` 밖은 GPU·DOM을 쓰지 않는다 (`layers.test.ts`). 테스트는 `heightField.test.ts`(`shared`).

## 격자

- 면 여섯(`px nx py ny pz nz`)마다 (해상도 + 1)² 정점. 면 좌표 s·t(-1~1)는 같은 각 간격(`tan(s·π/4)`)이라 면 가운데와 모서리의 칸 크기가 비슷하다.
- 면 경계의 정점은 이웃 면에도 있다. 값(높이·법선)은 대표 정점(`canon[i] === i`)이 갖고 `syncDuplicates`가 나머지에 옮긴다. 그래서 면 경계에 틈이나 이음매가 없다. 대표 정점 수는 6r² + 2.
- 이웃(`neighbors`)은 대표 번호로 모은 위아래·좌우다. 모서리 정점은 양쪽 면의 이웃을 다 가진다.
- 해상도 64면 정점 25,350개, 삼각형 49,152개. 128이면 정점 99,846개, 삼각형 196,608개 (그리기 1번).

## 높이

- 바탕 반지름에서 오르내린 월드 단위 값. 높이 한계 `relief`(±) 밖으로 가지 않는다.
- `heightAt(방향)`은 그 면의 네 정점 사이를 잇는다. 해상도가 다른 마당끼리는 `copyFrom`이 방향마다 옮겨 읽는다 (해상도 올리기).
- `rayHitSurface`는 높이 한계를 두른 구 안을 칸 크기의 반쯤씩 걷고 마지막 칸을 반씩 좁힌다. 편집기 붓이 닿는 점이다 (three.js 광선 없이).

## 붓

| 종류 | 하는 일 |
|---|---|
| `raise`·`lower` | 세기 1에서 1초에 높이 한계의 0.9배를 민다 (가운데) |
| `flatten` | 획을 시작한 곳의 높이로 다가간다 |
| `smooth` | 이웃 평균으로 다가간다 (평균을 다 구한 뒤 넣어 차례에 따라 달라지지 않는다) |
| `roughen` | 붓 크기에 맞춘 노이즈(`fbm`, 붓 반지름의 0.3배 결)만큼 오르내린다. 세기 1에서 1초에 높이 한계의 0.35배 (2026-12-21 사용자 요청: 울퉁불퉁 붓) |

- 붓 반지름은 구 가운데에서 본 각(rad)이다. 무게는 단단함 `hardness`까지 1이고 그 밖에서 가장자리 0으로 준다 (`brushWeight`).
- `BrushStroke.apply`는 누른 동안 프레임마다 부른다(`seconds`). 처음 바뀐 정점의 앞 값을 모아 `finish()`가 `HeightEdit`(되돌리기·다시 하기)로 돌려준다.
- 대표 정점만 고치고 `sync`한다.

## 무작위 지형

`generateTerrain(마당, { seed, seaLevel, … })`이 씨앗 하나로 땅 전체를 채운다 (2026-12-21 사용자 요청: "지형을 자연스러운걸로 너가 랜덤으로 뽑아볼래"). 같은 씨앗·해상도·코드면 늘 같은 땅이다.

- 해안선은 휘어진 대륙 노이즈(`fbm` 4겹, 자리를 다른 노이즈로 휜다)만 정한다. 바다가 `seaFraction`(기본 0.55)만큼 되게 해안선 값을 고른다.
- 땅은 해안에서 멀수록 오르고(`landHeight` 0.07), 언덕 노이즈는 땅·바닥 높이에만 얹어 작은 섬이 흩어지지 않는다 (코지한 큰 덩어리). 산맥은 능선 노이즈로 안쪽 땅에만 솟는다(`mountainHeight` 0.1). 바다는 `oceanDepth` 0.07까지.
- 해안 바로 위아래로 0.004 띄워 바다와 땅이 같은 높이에서 깜빡이지 않는다. 끝으로 이웃 평균으로 3번 다듬는다.
- 편집기에서는 `replaceTerrain`으로 감싸 한 번의 되돌리기로 돌아간다. 해상도 128에서 0.3초쯤 걸린다.
- 노이즈·생성 코드를 바꾸면 같은 씨앗이 다른 땅을 만든다. 저장은 씨앗이 아니라 높이라 이미 저장한 땅은 바뀌지 않는다.

## 저장 파일

```json
{ "format": 2, "resolution": 128, "relief": 0.25, "steps": 2047, "faces": { "px": "<base64>", "nx": "…", "py": "…", "ny": "…", "pz": "…", "nz": "…" } }
```

- **형식 2** (쓰는 꼴, 2026-12-21 사용자 요청: 저장 파일이 너무 크다): 높이 / `relief`를 `steps`(2047) 눈금 정수로 적는다. 한 눈금이 0.00012로 화면 한 화소의 수십분의 일이고 128칸 기울기로 0.3°보다 작다. 정수를 이웃으로 짐작한 값(왼쪽 + 위 - 왼쪽 위)과의 차이로 바꾸고, 아래 바이트를 다 적은 뒤 위 바이트를 적어 deflate(`CompressionStream('deflate-raw')`)로 누르고 base64로 적는다. 읽고 쓰기가 비동기라 콘텐츠는 모듈을 불러올 때 한 번 푼다 (`objects/terrain.ts`의 최상위 `await`).
- 크기: 무작위 지형 128칸이 약 100KB (형식 1이면 약 270KB). 붓으로만 고친 매끈한 땅은 훨씬 작고, 평평한 구는 1KB도 안 된다. 노이즈가 촘촘할수록 커진다.
- **형식 1** (읽기만): 정수 ±32767을 그대로(작은 쪽 먼저) base64로. 해상도 64면 약 68KB. 저장하면 형식 2로 바뀐다.
- 콘텐츠 폴더의 `terrain.json`이고 튜닝·배치 파일처럼 편집기 값 파일이다: 저장 경로(`tools/tuning/save.mjs`의 `TERRAIN_FILE`, `formatTerrain`이 꼴과 길이를 본다. 형식 2는 `zlib.inflateRawSync`로 풀어 길이를 잰다), **main에 반영**(`publish.mjs`), 값 단위 병합(`.gitattributes`의 `editor-values`). 병합은 면 단위라 같은 면을 양쪽에서 고쳤을 때만 고르게 한다.
- 그림·모델 같은 리소스가 아니라 편집기가 쓰는 값이라 git에 둔다 (2026-12-21 사용자 결정: 칠할 때마다 R2에 확정하지 않고 편집기 반영을 쓴다).
- 읽기는 꼴이 틀리면 `problem`을 돌려준다. 콘텐츠는 매끈한 구로 열고 테스트가 빈 문제이기를 본다.

## 메시

- `SphereTerrainGeometry`는 정점 자리·법선을 CPU에서 굽는다. 실행 중 매 프레임 하는 일은 없고, 높이를 고친 뒤 `update()`가 전부 다시 굽는다 (편집기에서만. Node에서 잰 값: 해상도 64에서 2ms쯤, 128에서 9ms쯤에 GPU 올리기 2.4MB가 더해진다).
- 법선은 둘레 삼각형 넓이 무게로 모으고 겹친 정점은 양쪽 면을 다 모은다 (`surfaceMesh`).

## 높이 그림

셰이더가 표면 자리의 방향으로 땅 높이를 읽어야 할 때(행성 바다의 얕은 곳·해안 거품) 쓴다 (2026-12-21).

- `HeightTexture`는 1024 × 512 등장방형, Half-float 한 채널이다. Half-float라 어느 GPU에서나 선형으로 걸러 읽는다 (Float32 걸러 읽기는 GPU 기능 선택). 높이 0.1 둘레에서 0.00006 단위로 담긴다.
- 칸 (i, j) 가운데: 경도 `(i + 0.5) / 가로 · 2π - π`, 위도 `((j + 0.5) / 세로 - 0.5) · π`, j = 0이 남극(텍스처 v = 0). 방향 `[cos위도·cos경도, sin위도, cos위도·sin경도]`. 셰이더 `equirectUvNode`(`atan(z, x)`, `asin(y)`)와 CPU `equirectUv`가 같은 식이다. 가로는 반복으로 이어 읽는다.
- 한 번 굽는 데 70ms쯤 (Node). 칠하는 동안은 콘텐츠가 간격을 두고 다시 굽는다 (행성은 0.3초).

## 두 그리기 길

gpu 길(WebGPU 포팅 단계 6)은 three 없는 짝을 쓴다 (`terrainData.ts`). 굽는 식은 같은 함수(`surfaceMesh`·`equirectHeights`)라 값이 같다.

- `SphereTerrainMesh(field, radius)`: `lib/geometry`의 `Geometry`에 자리·법선·색인을 굽는다. `update(radius?)`가 다시 굽고 버전을 올린다.
- `HeightData(field)`: `HEIGHT_DATA_SIZE`(1024 × 512) 반정밀도 값 그림(`DataTexture`, [texture.md](texture.md) "값 그림"). `toHalf`가 three `DataUtils.toHalfFloat`과 같은 비트라 두 길의 높이 그림이 같다.
- 시험: `heightField.test.ts` "두 그리기 길"이 두 길의 자리·법선·색인·높이 그림을 견준다.

## 함정·한계

- 높이는 구 가운데에서 바깥 방향으로만 오르내린다. 동굴·처마는 만들 수 없다.
- 해상도를 두 배로 올리면 정점이 4배라 파일도 그만큼 는다. 더 세밀한 결은 셰이더 노이즈로 더한다.
- 법선·자리를 늘 전부 굽는다. 128칸에서 칠하는 동안 프레임이 무거우면 바뀐 둘레만 굽도록 고친다.

## 남은 일

- 표면 오브젝트 배치(`lib/sceneObjects`의 `sphereSpace`)가 이 높이를 따르게 한다 (3단계).
