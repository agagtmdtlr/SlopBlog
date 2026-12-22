# glTF 읽기 (lib/gltf)

<!-- 색인: glTF 읽기 | `lib/gltf/`, GLB → scene 노드·지오메트리, 재질 값·그림 바이트, `writeGlb`·`withoutTextures` -->

glTF 2.0 바이너리(GLB)를 three.js의 `GLTFLoader` 없이 scene 데이터(`lib/scene` 노드, `lib/geometry` 지오메트리)로 짓는 모듈. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md) 단계 6에서 Sponza([content/sponza.md](../content/sponza.md))의 gpu 길을 옮기며 만들었다.

- **기준:** main `09fa6fe` + 소시지 옮기기 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조"(DOM과 GPU를 쓰지 않는다), "리소스"

## 한눈에

| 함수 | 하는 일 |
|---|---|
| `parseGlb(buffer)` | GLB 머리·덩어리를 읽어 `{ json, bin }`. 판 2만, 꼭 필요한 확장(`extensionsRequired`)이 있으면 예외 |
| `readAccessor(doc, i)` | 접근자 하나를 제 배열로 (끼워 넣은 버퍼 보폭을 풀고, 정규화한 정수는 실수로, 성긴 접근자는 바탕에 덮어 쓴다) |
| `readMaterials(doc)` | 금속성·거칠기 재질 값 (`GLTFLoader`와 같은 기본: 흰색, 금속성 1, 거칠기 1, `MASK`면 자르기 0.5), 그림 번호와 읽는 방법(반복·가장 가까운 픽셀·밉맵) |
| `imageBytes(doc, i)` | 그림 하나의 바이트와 종류 (GLB 안 버퍼 보기만) |
| `buildGltfScene(doc, material)` | 기본 장면의 노드 나무를 짓는다. 메시 노드는 프리미티브마다 `Mesh`를 자식으로 단다 (스킨이 있으면 `SkinnedMesh`, 묶음 행렬은 `GLTFLoader`처럼 단위). 모프 타깃은 `MorphTargets`(이름은 `extras.targetNames`, 처음 무게는 `weights`). 재질은 콘텐츠가 glTF 재질 번호로 짓는다 |
| `gltfTextures(doc, materials, decode, options)` | 재질이 쓰는 그림을 모두 풀어 `ImageTexture`로 (같은 그림은 한 번, 고른 자리 `slots`만). 그림 번호 → 텍스처 |
| `writeGlb(json, bin)`, `withoutTextures(doc)` | 쓰기: GLB 바이트를 짓는다, 그림을 모두 뺀 GLB (확인 도구) |

- 그림 풀기는 넘겨받는 함수(`ImageDecoder`)다. 브라우저 기본 `decodeImage`(`createImageBitmap`, 없는 곳에서는 `null`)는 `GLTFLoader`의 `ImageBitmapLoader`처럼 알파를 미리 곱하지 않고 색 공간을 바꾸지 않는다. 텍스처는 `colorSpace: 'linear'`, `flipY: false`다 (공용 PBR이 바탕 그림을 셰이더에서 선형으로 푼다). Sponza와 씬 실행기가 쓴다.
- 같은 접근자를 쓰는 프리미티브는 배열을 나눠 쓴다. 고쳐 쓸 메시(천)는 제 배열로 떼어 낸다.
- 지오메트리는 한 흐름에 같은 배열 종류만 끼우므로 뼈 번호(`JOINTS_0`)도 실수로 둔다 (셰이더가 정수로 바꾼다).
- 시험(`gltf.test.ts`)은 작은 GLB를 이 모듈로 읽어 three `GLTFLoader`가 낸 값(WebGPU 포팅 단계 8e부터는 지우기 전 기록값)과 견준다: 메시 수·월드 행렬·꼭짓점·색인·재질 값, 뼈 둘·셰이프 키(성긴 접근자)인 모델을 같은 자세로 두고 옮긴 월드 꼭짓점(three `SkinnedMesh`).

## 쓰기

- `writeGlb`는 JSON 덩어리를 빈칸으로, 바이너리를 0으로 4바이트에 맞춘다.
- `withoutTextures`는 재질의 그림 번호와 `textures`·`images`·`samplers`를 지운다 (바이너리는 그대로). Node 확인 도구(`tools/gpu/content.gpucheck.ts`)가 그림을 풀 수 없어 두 길을 그림 없이 견줄 때 쓴다.

## 한계

- 읽지 않는 것: Draco·meshopt 압축, 애니메이션·카메라·빛, 확장, 바깥 주소(uri) 버퍼·그림, 두 번째 uv. 삼각형이 아닌 프리미티브는 건너뛰고 `skipped`에 적는다.
- 접선(TANGENT)은 읽지 않는다: 공용 PBR이 화면 미분으로 접선 틀을 만든다 (`GLTFLoader`도 접선을 만들지 않는다).
