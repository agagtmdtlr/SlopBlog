# TSL 조립 모듈 (lib/shading/node)

여러 셰이더가 함께 쓰는 작은 TSL 조각(해시, 노이즈, 색, 안개 마감, 회전, 계단)을 모은 `src/lib/shading/node/`의 모듈과, 새 셰이더를 이 조각으로 짜 맞추는 법을 다룬다. 허브는 [shading.md](../shading.md).

- **기준:** main `5f38520` (2026-12-16)
- **규칙:** [rules.md](../../rules.md)의 "공용 셰이더"

## 조립 모듈

창구는 `lib/shading/node.ts`다. 콘텐츠 셰이더는 여기서 가져오고, `lib/shading/` 안(스타일·후처리)은 `node/<모듈>.ts`를 바로 가져온다.

| 모듈 | 내보내는 것 | 쓰는 곳 |
|---|---|---|
| `node/hash.ts` | `pcg`(uint), `hash`(칸·시드 → 0~1), `pcg2d`, `pcg3d`, `sinHash`(실수 하나), `sinHash2`(2D), `hash3`(3D 곱 해시) | 후처리 잡음(`filmLook`·`retro`), 잔디 칸 난수, 빗줄기 자리, 하늘 텔레비전 방송·잡음 |
| `node/noise.ts` | `valueNoise2`·`fbm2`(2D, `sinHash2` 격자), `valueNoise3`·`fbm3`(3D, `hash3` 격자, 0~1로 나눈다) | 커피 김, 표면 무늬 |
| `node/voronoi.ts` | `voronoi3(자리, 흐름, 늘이기, 흩기)`: 3D 보로노이 첫째·둘째 점과 거리 차이(`gap`). 흐름 방향으로 칸을 늘인다. 돌려줄 값이 여럿이라 JS 함수 | 작은 행성 붓 조각 |
| `node/color.ts` | `srgbToLinear`·`linearToSrgb`·`acesFilm`·`agxFilm`, `luminance`(Rec.709), `adjustSaturation`, `toDisplay`(선형 → ACES → sRGB), `emitSrgb`(sRGB 값을 렌더러에 줄 선형 vec4로) | 모든 스타일, 초원·구체 들판·메인 페이지 셰이더, 제목 카드 |
| `node/fogFrame.ts` | `distanceFog(범위, 거리)`, `DistanceFogFrame`(카메라 자리·안개 uniform, `update`·`fog`·`display`·`emit`·`finish`) | 초원 `MeadowFrame`(빛 uniform을 더해 물려받는다), 구체 들판 `FieldFrame` |
| `node/math.ts` | `rotateByQuat`(사원수 회전), `aaStep`(`fwidth`로 부드럽게 끊은 계단) | 하늘 텔레비전·도형 인스턴스 회전, 초원 툰 단계·하이라이트 |
| `node/toon.ts`, `node/pbr.ts`, `node/surface.ts` | 스타일 음영 함수 ([shading.md](../shading.md) "TSL 구현") | 스타일, 구체 들판 |

같은 입력이면 옮기기 전과 같은 값을 낸다. 2026-12-16 정리 때 바뀐 재질을 GPU 없이 WGSL로 지어 비교했다: 식은 그대로이고 함수 이름, `× 1.0` 제거, 펼침 ↔ 함수 호출만 달라졌다. 셰이더 프로그램 수는 그대로다.

## 붓결 그림

`lib/shading/brushStroke.ts`(텍스처)와 `brushStrokeMap.ts`(픽셀, three.js·DOM 없음). 그림 파일 없이 코드로 그리는 이어 붙는 512² 그림이다 (2026-12-21 작은 행성 붓 조각).

- 휜 붓자국 약 40개를 겹친다. 붓자국 하나는 폭만큼의 털 줄이고, 털마다 진하기·시작·끝이 달라 끝이 들쭉날쭉하고, 털을 따라 1D 노이즈로 군데군데 끊겨 마른 붓처럼 보인다. 겹칠수록 짙어진다.
- 붓자국은 대체로 가로로 흐른다 (±35°). 쓰는 셰이더가 붓 방향에 가로를 맞춘다.
- 값 0.22(종이에 묽게 남은 물감) ~ 1(짙은 곳). RGBA 네 채널이 같고, 반복·밉맵·선형 값(`NoColorSpace`)이다. `brushStroke.test.ts`가 가장자리가 이어지는지 본다.

## 짜 맞추는 법

- **sRGB로 섞는 층:** 선형 색 → `toDisplay` → sRGB에서 안개·툰을 섞기 → `emitSrgb`. 카메라·안개가 필요하면 `DistanceFogFrame`을 갖고(빛이 더 필요하면 물려받아 uniform을 더하고) `finish(색, 거리)` 한 줄로 끝낸다 (결정 W2).
- **PBR:** 선형으로 계산하고 `PBR_TONE`대로 톤 매핑한다. 스타일 재질(`createPbrNodeMaterial`)을 먼저 쓰고, 콘텐츠 셰이더에서는 `pbrDirect`·`pbrAmbient`를 짜 맞춘다 (구체 들판 `material.ts`).
- **난수:** 정수 번호(인스턴스·칸)면 `pcg2d`·`pcg3d`, 자리면 `sinHash2`·`hash3`, 매끈한 무늬면 `valueNoise*`·`fbm*`. 같은 식을 셰이더 파일에 다시 쓰지 않는다.

## 새 조각 더하기

1. 두 곳 넘게 같은 식이 보이면 맞는 모듈에 더하고 `node.ts`에서 내보낸다. 모듈이 없으면 `node/<이름>.ts`를 만들고 이 문서 표에 한 줄 더한다.
2. **여러 번 부르는 `Fn`에는 `setLayout`을 단다** (해시·노이즈). 펼치면 셰이더가 수십 배로 커져 휴대폰 첫 로딩이 느려진다 ([shading.md](../shading.md) "함정·한계"). 이름은 모듈 안에서 겹치지 않게 내보내는 이름과 같게 둔다.
3. **한두 줄 식, 화면 미분(`fwidth`·`dFdx`)을 쓰는 식은 그냥 JS 함수로 둔다** (`luminance`, `aaStep`, `distanceFog`). 부르는 자리에 펼쳐져 옮기기 전과 같은 셰이더가 나온다.
4. 옮길 때는 식을 바꾸지 않는다. 바꿔야 하면 화면이 달라지는 변경으로 따로 한다.

## 남은 일

- 거인(`content/meadow/shaders/giant.ts`)의 두 겹 안개는 `distanceFog`와 모양이 달라 그대로 두었다.
- 캔버스로 그리는 텍스처의 설정(`CanvasTexture` + 색 공간·필터·이방성)이 메인 페이지 소품 약 25곳에 되풀이된다. 셰이더가 아니라 이 모듈 밖이고, 책상 장면 파일을 많이 건드려 따로 한다.
- CPU 쪽 해시·값 노이즈(`cameraShake.ts`, `deskWorldMap.ts`, `deskPaint.ts`)는 식이 서로 달라 하나로 모으면 그림이 바뀐다. 모으려면 화면이 바뀌는 변경으로 한다.

## 재질에 끼우는 노드

`createPbrNodeMaterial`의 두 옵션이다. 쓰는 곳은 [content/overgrown.md](../../content/overgrown.md).

- **`coat: (surface) => void`:** 이끼·녹물처럼 겉에 덧입힌 막. 표면 무늬 다음, 빛 계산 앞에서 `base`·`roughness`·`metallic`을 `assign`으로 고친다. 자리와 법선은 월드 좌표다. 같은 함수 객체끼리만 셰이더를 나눠 쓰므로 재질마다 새로 만들지 않는다.
- **`position: Node<'vec3'>`:** 바람처럼 정점을 옮긴다. 인스턴스 행렬을 곱한 뒤의 물체 좌표다. 콘텐츠가 따로 그리는 그림자 깊이 그림에는 들어가지 않는다.
