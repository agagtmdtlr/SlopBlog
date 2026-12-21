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
| `brush.ts` | 붓 한 획 `BrushStroke`(올리기·내리기·평탄화·부드럽게), 되돌리기 묶음 `HeightEdit` |
| `terrainFile.ts` | 저장 꼴 `TerrainFile`, `encodeTerrain`·`decodeTerrain`, base64 |
| `graphics/sphereTerrain.ts` | `SphereTerrainGeometry`: 높이를 three.js `BufferGeometry`로 굽고 `update()`로 다시 굽는다 |

`graphics/` 밖은 GPU·DOM을 쓰지 않는다 (`layers.test.ts`). 테스트는 `heightField.test.ts`(`shared`).

## 격자

- 면 여섯(`px nx py ny pz nz`)마다 (해상도 + 1)² 정점. 면 좌표 s·t(-1~1)는 같은 각 간격(`tan(s·π/4)`)이라 면 가운데와 모서리의 칸 크기가 비슷하다.
- 면 경계의 정점은 이웃 면에도 있다. 값(높이·법선)은 대표 정점(`canon[i] === i`)이 갖고 `syncDuplicates`가 나머지에 옮긴다. 그래서 면 경계에 틈이나 이음매가 없다. 대표 정점 수는 6r² + 2.
- 이웃(`neighbors`)은 대표 번호로 모은 위아래·좌우다. 모서리 정점은 양쪽 면의 이웃을 다 가진다.
- 해상도 64면 정점 25,350개, 삼각형 49,152개 (그리기 1번).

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

- 붓 반지름은 구 가운데에서 본 각(rad)이다. 무게는 단단함 `hardness`까지 1이고 그 밖에서 가장자리 0으로 준다 (`brushWeight`).
- `BrushStroke.apply`는 누른 동안 프레임마다 부른다(`seconds`). 처음 바뀐 정점의 앞 값을 모아 `finish()`가 `HeightEdit`(되돌리기·다시 하기)로 돌려준다.
- 대표 정점만 고치고 `sync`한다.

## 저장 파일

```json
{ "format": 1, "resolution": 64, "relief": 0.25, "faces": { "px": "<base64>", "nx": "…", "py": "…", "ny": "…", "pz": "…", "nz": "…" } }
```

- 면마다 (해상도 + 1)² 정점의 높이 / `relief`를 16비트 정수(±32767, 작은 쪽 먼저)로 담아 base64 한 줄로 적는다. 해상도 64면 약 68KB.
- 콘텐츠 폴더의 `terrain.json`이고 튜닝·배치 파일처럼 편집기 값 파일이다: 저장 경로(`tools/tuning/save.mjs`의 `TERRAIN_FILE`, `formatTerrain`이 꼴과 길이를 본다), **main에 반영**(`publish.mjs`), 값 단위 병합(`.gitattributes`의 `editor-values`). 병합은 면 단위라 같은 면을 양쪽에서 고쳤을 때만 고르게 한다.
- 그림·모델 같은 리소스가 아니라 편집기가 쓰는 값이라 git에 둔다 (2026-12-21 사용자 결정: 칠할 때마다 R2에 확정하지 않고 편집기 반영을 쓴다).
- 읽기는 꼴이 틀리면 `problem`을 돌려준다. 콘텐츠는 매끈한 구로 열고 테스트가 빈 문제이기를 본다.

## 메시

- `SphereTerrainGeometry`는 정점 자리·법선을 CPU에서 굽는다. 실행 중 매 프레임 하는 일은 없고, 높이를 고친 뒤 `update()`가 전부 다시 굽는다 (해상도 64에서 1~2ms, 편집기에서만).
- 법선은 둘레 삼각형 넓이 무게로 모으고 겹친 정점은 양쪽 면을 다 모은다 (`surfaceMesh`).

## 함정·한계

- 높이는 구 가운데에서 바깥 방향으로만 오르내린다. 동굴·처마는 만들 수 없다.
- 해상도를 올리면 파일이 4배씩 커진다 (128이면 약 270KB). 더 세밀한 결은 셰이더 노이즈로 더한다.
- 법선·자리를 늘 전부 굽는다. 해상도를 크게 올리면 바뀐 둘레만 굽도록 고친다.

## 남은 일

- 붓 더하기: 노이즈 땅, 잔디테일 붓 (2단계).
- 표면 오브젝트 배치(`lib/sceneObjects`의 `sphereSpace`)가 이 높이를 따르게 한다 (3단계).
