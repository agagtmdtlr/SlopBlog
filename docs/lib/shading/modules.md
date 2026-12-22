# 붓결 그림과 조각 짜 맞추기 (lib/shading)

코드로 그리는 붓결 그림과, 새 셰이더를 공용 조각으로 짜 맞추는 법을 다룬다. 허브는 [shading.md](../shading.md), 조각 목록은 [wgsl.md](wgsl.md) "조각".

- **기준:** main (2026-12-22, WebGPU 포팅 단계 8e)
- **규칙:** [rules.md](../../rules.md)의 "공용 셰이더"

## 조립 모듈

공용 조각은 WGSL로 `lib/shading/wgsl/`에 있다 (`hash`·`noise`·`color`·`tone`·`fog`·`toon`·`pbr`·`surface`·`wear`·`voronoi`, [wgsl.md](wgsl.md) "조각"). 재질 템플릿과 후처리 셰이더가 `#import hash, noise`처럼 부르고, render 층의 조각 모음이 펼친다 ([../render.md](../render.md) "셰이더 조립").

예전 TSL 조립 모듈(`lib/shading/node/`: `hash`·`noise`·`voronoi`·`color`·`fogFrame`·`math`·`toon`·`pbr`·`surface`)은 WGSL 조각과 이름·식이 같았고, WebGPU 포팅 단계 8e에 지웠다.

## 붓결 그림

`lib/shading/brushStrokeMap.ts`(픽셀, GPU·DOM 없음). 그림 파일 없이 코드로 그리는 이어 붙는 512² 그림이다 (2026-12-21 작은 행성 붓 조각). 쓰는 쪽이 scene 그림으로 올린다.

- 휜 붓자국 약 40개를 겹친다. 붓자국 하나는 폭만큼의 털 줄이고, 털마다 진하기·시작·끝이 달라 끝이 들쭉날쭉하고, 털을 따라 1D 노이즈로 군데군데 끊겨 마른 붓처럼 보인다. 겹칠수록 짙어진다.
- 붓자국은 대체로 가로로 흐른다 (±35°). 쓰는 셰이더가 붓 방향에 가로를 맞춘다.
- 값 0.22(종이에 묽게 남은 물감) ~ 1(짙은 곳). R이 붓결 값, G·B는 물감 두께의 가로·세로 기울기(128이 평평, 붓결 노멀)이고, 반복·밉맵·선형 값으로 읽는다. 기울기는 털 다발 굵기로 고른 두께에서 뽑는다 (털 한 올로 뽑으면 점 잡티가 된다). `brushStroke.test.ts`가 가장자리가 이어지는지 본다.

## 짜 맞추는 법

- **sRGB로 섞는 재질:** 선형 색 → `toDisplay` → sRGB에서 안개(`applyFog`)·툰을 섞기 → `outputFromSrgb` (결정 W2).
- **PBR:** 선형으로 계산하고 프레임 톤 매핑(`toneMap`) 뒤 `outputFromLinear`. 공용 재질 타입 `pbr`을 먼저 쓰고, 겉에 막만 더하면 `pbrCoatMaterial`(막·꼭짓점 막, [wgsl.md](wgsl.md) "콘텐츠 막"), 그래도 안 되면 콘텐츠 셰이더에서 `pbrDirect`·`pbrAmbient`를 짜 맞춘다 (구체 들판).
- **난수:** 정수 번호(인스턴스·칸)면 `pcg2d`·`pcg3d`, 자리면 `sinHash2`·`hash3`, 매끈한 무늬면 `valueNoise*`·`fbm*`. 같은 식을 셰이더 파일에 다시 쓰지 않는다.

## 새 조각 더하기

1. 두 곳 넘게 같은 식이 보이면 맞는 조각에 더한다. 조각이 없으면 `wgsl/<이름>.wgsl`을 만들어 등록하고 [wgsl.md](wgsl.md) 표에 한 줄 더한다.
2. 옮길 때는 식을 바꾸지 않는다. 바꿔야 하면 화면이 달라지는 변경으로 따로 한다.

## 남은 일

- CPU 쪽 해시·값 노이즈(`cameraShake.ts`, `look/worldMapPoster.ts`, `deskPaint.ts`)는 식이 서로 달라 하나로 모으면 그림이 바뀐다. 모으려면 화면이 바뀌는 변경으로 한다.
