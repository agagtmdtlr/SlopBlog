# 바람 부는 초원

비 오는 흐린 날 언덕진 분지를 1인칭 캠코더 화면으로 걷는 씬 `meadow`(`src/content/meadow/`, `?content=meadow`)와, 하늘 텔레비전의 모양 모듈 `lib/tv`를 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "구조", "three.js"

## 놀이

- 땅 위 1.7 눈높이의 1인칭으로 걷는다 (모델 없음, 몸은 공용 `Player`·`PLAYER_RADIUS`, [character.md](../lib/character.md)). 조작·시작 화면은 공용이다 ([input.md](../engine/input.md)).
- 빽빽한 잔디가 바람 물결에 눕고 발치에서 갈라진다. 땅은 바다처럼 너울지고 플레이어도 너울을 탄다. 분지 밖(수평 150)으로는 못 나간다.
- 하늘에 검은 텔레비전이 마그리트 「골콩드」처럼 떠 있고, 비가 비스듬히 내리며, 번개가 초원을 비춘다. 안개 속 원경에 거인 7명이 서 있거나 걷는다.
- 화면은 녹화 중인 옛 캠코더다: HUD와 렌즈 왜곡 → 젖은 렌즈 → 필름 룩.

## 고칠 곳

보이는 값은 거의 모두 튜닝이다: `?content=meadow&edit`에서 바꿔 `tuning.json`에 저장한다 ([editor.md](../tools/editor.md)). 페이지는 `environment`(바람, 빛, 하늘·땅 색, 안개), `ground`, `grass`, `skyTv`·`skyTvGlow`·`skyTvString`, `giant`, `lightning`, `rain`, `camcorder`, `post`와 패스 셋. 모양·배치 상수는 아래다 (`src/content/meadow/` 기준).

| 자리 | 하는 일 · 상수 |
|---|---|
| `index.ts`, `graphics/meadowLayers.ts` | 두 길 고르기, 프레임 값 `meadowFrameInput`, 스크린 패스, 걷기 / three 길 층 등록(땅 → 거인 → 텔레비전 → 잔디 → 번개 → 비 → 캠코더 HUD). 하늘은 배경색뿐 |
| `world.ts` | `MeadowWorld`: 플레이어 물리, 바람, 분지 막기, 너울 시각, 번개, 거인, 텔레비전 스폰, 번개를 섞은 조명(`MEADOW_ENVIRONMENT`) |
| `objects/meadowTerrain.ts` | `MEADOW`: 언덕(`waves`), 너울(`swells`), 분지 가장자리(`rim`), 갈 수 있는 반지름(`bound`) |
| `shaders/terrain.ts` | `MeadowTerrain`: `MEADOW`로 TSL 높이·너울·점 함수를 만든다 (CPU와 같은 식). 너울 시각·세기는 uniform |
| `graphics/groundLayer.ts`, `grassLayer.ts`, `shaders/ground.ts`, `grass.ts` | 땅 격자 / 잔디 격자 `GRASS_RINGS` / 잎 휘기·돌풍·꽃·색칠 |
| `objects/skyTvs.ts`, `shaders/skyTv.ts` | `SKY_TVS`(칸, 층, 확률, 크기, 스폰 반경, 시드) / 광택·화면 무늬·방송 빛 |
| `shaders/frame.ts`, `toon.ts` | 층들이 함께 쓰는 카메라·빛·안개 uniform(`MeadowFrame`: 공용 `DistanceFogFrame`에 빛을 더함, 흐린 날 툰 음영 `toonLit`)과 툰 단계 |
| `shaders/giant.ts`, `rain.ts`, `lightning.ts`, `camcorder.ts` | 거인 / 비 / 번개 줄기·구름 번쩍임 / 캠코더 HUD |
| `objects/lightning.ts`, `giants.ts`, `rain.ts`, `wind.ts`, `camcorder.ts` | `LIGHTNING`(거리, 구름 높이, 모양), `GIANTS`(수, 고리, 비키는 거리, 걸음), `RAIN`, `WIND`, HUD 도형 |
| `firstPersonCamera.ts` | `FIRST_PERSON`: 눈 높이, 시야각, 감도 |
| `meadow.test.ts` | 땅·월드·바람·텔레비전·번개·거인 |

렌즈 왜곡·젖은 렌즈·필름 룩은 공용 스크린 패스다 ([screenPass.md](../lib/screenPass.md)). 젖은 렌즈의 맺힌 방울은 Élie Michel의 Shadertoy "Rain drops on screen"(`ldSBWW`, CC BY 3.0)을 옮겼다.

## 요소

- **땅:** 반지름 4000 구의 꼭대기(중심 `(0, -4000, 0)`)라 행성과 같은 땅 물리를 쓴다. 높이 = 사인 언덕 6개 + 분지 가장자리(95~175) + 흐르는 너울 셋. 땅이 움직이므로 카메라를 따라가는 땅 격자 층이 그린다.
- **너울:** 땅과 잔디 뿌리는 같은 식과 같은 시각(`uSwellTime`)으로 움직이고, 플레이어는 `MeadowGround`로 탄다. 텔레비전·번개·거인은 너울 없는 높이를 기준으로 한다.
- **잔디:** 버퍼 없이 격자 셋을 인스턴스로 그리고, 정점 셰이더가 `instanceIndex` → 월드 칸 → 해시로 잎을 만든다. 격자를 칸 단위로 옮겨 잎이 제자리에 있다. 먼 잎은 땅 색으로 녹는다.
- **안개:** `Environment.fog`(near·far)로 화면 출력값을 배경색에 섞는다 (`MeadowFrame.fogRange`).
- **하늘 텔레비전:** 하늘을 수평 칸 × 층 셋으로 나눠 플레이어 둘레 칸에만 칸 해시로 스폰하고 멀어지면 없앤다 (같은 칸은 늘 같은 텔레비전). 스폰 반경이 안개 끝보다 멀어 생기고 사라지는 것이 안 보인다.
- **번개:** 번쩍이는 동안 `MeadowWorld.environment`가 직사광·앰비언트·하늘색을 밝히고 빛 방향을 번개 쪽으로 기울인다.
- **거인:** 캡슐 마디 인스턴스. 안개를 일부만 받아 실루엣으로 남고, 플레이어가 가까우면 비켜 간다.
- **비:** 카메라 둘레 상자 안에 해시로 그린다. 바람이 바뀌어도 튀지 않게 밀린 거리를 쌓는다.
- **캠코더 HUD:** 렌더 타깃 없이 화면을 덮는 삼각형 하나(`overlay` 층, 스크린 패스 뒤). 녹화 시간은 씬 시간이라 멈추면 멈춘다. 렌즈 왜곡으로 가운데가 약 10% 확대된다.

## 텔레비전 모양 (`lib/tv`)

| 자리 | 하는 일 |
|---|---|
| `tvShape.ts` | 한 변 1인 상자 안의 아날로그 텔레비전 값: 다리, 나무 몸통·뚜껑, 둥근 모서리 화면과 은색 테, 손잡이 달린 조작판, 가로 살 스피커, 색 (three.js 없음, 테스트 있음) |
| `tvGraphics.ts` | `createTvPartGeometries({ legs })`: 색마다 합친 지오메트리(나무, 은색, 검은 판, 화면 유리) |
| `tvParts.ts` | `createTvParts({ legs })`: 같은 부품의 three 없는 판 (`lib/geometry`, gpu 길). 시험이 three판과 꼭짓점·법선을 견준다 |

초원(`graphics/skyTvLayer.ts`)이 `legs: false`로 다리 뺀 몸통만 쓴다. 쓰는 곳은 초원뿐이다.

## 두 그리기 길

WebGPU 포팅 단계 6([plans/webgpuPort.md](../plans/webgpuPort.md)). 기본은 순수 WebGPU 길(`graphics/gpu/meadowGpuScene.ts`), `?engine=three`면 three 길(`graphics/meadowLayers.ts`의 층 모음)이다. `preload`가 고른 길의 그림 코드만 받는다. 편집기(튜닝 편집)는 three 길뿐이고, gpu 길도 튜닝 값을 프레임마다 읽는다.

| 자리 | 하는 일 |
|---|---|
| `graphics/look.ts` | 두 길이 함께 쓰는 값·모양 (three 없음): 땅 격자·잎·빗줄기·번개 마디·줄 띠의 꼭짓점 배열, 잔디 격자 `GRASS_RINGS`, 먼 잎이 녹는 색, 비가 흐른 거리 `RainMotion`, 텔레비전 화면 자리 |
| `graphics/hudAtlas.ts` | 캠코더 HUD 글자 아틀라스 (캔버스 2D, 두 길이 같다) |
| `graphics/gpu/meadowTypes.ts` | 재질 타입 아홉: `meadow.ground`·`grass`·`giant`·`skyTv`·`skyTvGlow`·`skyTvString`·`rain`·`bolt`·`cloudGlow`. 식은 `shaders/*.ts` TSL판과 같고, 땅 높이·너울은 `MEADOW` 값으로 WGSL을 짓는다 |
| `graphics/gpu/meadowGpuScene.ts` | 조각마다 three 층 하나 (`MeadowPart`: 땅·잔디·거인·텔레비전·비·번개). `sync(input, view, drawHeight)`가 프레임 값(`MeadowFrameInput`, 두 길이 같은 `meadowFrameInput`)을 재질·인스턴스로 옮긴다 |
| `graphics/gpu/camcorderHud.ts` | 캠코더 HUD: 후처리 체인 맨 끝의 덧입히기 모듈(`display`). 앞 결과를 읽어 선형으로 덮는다 (three 길은 화면을 덮는 `overlay` 층) |

- 잔디·비는 인스턴스 버퍼 없이 `Mesh.instanceCount`만큼 그리고 셰이더가 `v.instanceIndex`로 칸·줄기를 짓는다. 텔레비전·거인은 `InstanceSet`의 자유 값(`instanceData`·`instanceData1`·`instanceTag`)을 쓴다. 텔레비전 부품 색은 꼭짓점 색 대신 부품 번호(`uv1.x`)로 재질 값에서 고른다.
- 반투명 차례는 `renderOrder`로 three 길 층 차례를 따른다 (빛 번짐 → 줄 → 번개 → 비).
- 확인: `npm run test:gpu`의 `meadow`(위를 본 자리: 텔레비전·줄·번짐·번개·비·거인)·`meadow-grass`(발치)가 번개가 친 프레임을 두 길로 견준다 (후처리·HUD 없이). HUD는 `post.gpucheck`가 검은 화면 위 도형·REC 점을 본다 (글자는 브라우저에서). 결과는 [plans/webgpuPort/contentPort.md](../plans/webgpuPort/contentPort.md).

## 함정

- 큰 구에서 빼기는 float32 자릿수를 잃는다. `meadowPoint`는 `-Rq / (1 + s)`로 풀고 셰이더도 같은 식을 쓴다.
- 색은 셰이더가 톤 매핑·sRGB 안개 섞기까지 해 `srgbToLinear`로 내고(W2), 렌더러는 sRGB 변환만 한다. 비·번개 줄기·화면 번짐·줄·HUD처럼 반투명·가산으로 섞는 층은 선형 프레임 버퍼에서 섞여 GLSL 길보다 조금 밝게(비는 더 또렷하게) 보인다. 튜닝(`rain.opacity` 등)으로 맞춘다.
- WebGPU는 그리기 하나에 꼭짓점 버퍼 8개까지다. 하늘 텔레비전은 인스턴스 속성을 `iParams`(크기, 색 몫, 위상) 하나로 묶었다. 속성을 더하기 전에 수를 센다.
- three.js는 `position` 속성 개수로 정점 수를 정한다. 비·텔레비전 빛 번짐의 사각형 모서리 속성은 `position`이어야 하고, 2성분이라 경계 구를 미리 둔다.

## 한계

- 그림자가 없다 (잔디·땅·텔레비전·거인 모두). 밤·달빛도 계산하지 않는다.
- 텔레비전 수와 잔디 정점 셰이더(그리지 않는 잎도 칸마다 돈다)의 비용은 재지 않았다.
- 머리 흔들기·발소리·천둥소리가 없다.

## 남은 일

- `lib/tv/tvShape.ts` 머리 주석의 배치 파일 `params.size`·`renderer.ts` 이야기는 지운 행성 산책 때의 것이라 고친다.
