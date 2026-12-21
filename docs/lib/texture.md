# 그림 텍스처 (lib/texture)

캔버스·이미지 하나와 읽는 방법(색 공간·되풀이·필터·밉맵)을 담은 순수 데이터 `ImageTexture`와, 코드로 그리는 `CanvasTexture`. 포팅 계획 [plans/webgpuPort.md](../plans/webgpuPort.md) 단계 2의 "캔버스 텍스처"이고 scene 층이다.

- **기준:** main `3ee2aaa` + 단계 2 (2026-12-21)
- **규칙:** [rules.md](../rules.md)의 "구조", "리소스"(그림은 되도록 캔버스로 그린다)

## 한눈에

- GPU 핸들은 없다. 그림을 다시 그리면 `needsUpdate()`(또는 `CanvasTexture.redraw`)로 `version`을 올리고, 올리는 쪽이 그 수를 보고 다시 올린다.
- gpu 길은 gpu 층 `GpuImageTexture`가 올린다 ([gpu.md](gpu.md) "그림 텍스처"). gpu 층은 이 폴더를 가져오지 않고, `ImageTexture`가 gpu 층의 `GpuImageSource` 꼴을 그대로 갖는다.
- three 길은 `graphics/three.ts`의 `toThreeTexture`·`syncThreeTexture`가 옮긴다 (공존 기간).
- 설정 낱말은 메인 페이지 소품의 `canvasTexture` 설정과 같다 (`content/home/handheld/graphics/canvasTexture.ts`). 그래서 소품을 옮길 때 설정을 그대로 넘긴다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `texture.ts` | `ImageTexture`, 설정 `TextureOptions`, 읽는 방법 `TextureSampling` |
| `canvas.ts` | `CanvasTexture(width, height, draw, options)`, `createCanvas` (문서가 없으면 `OffscreenCanvas`) |
| `dataTexture.ts` | 값 그림 `DataTexture`, 반정밀도 바꾸기 `toHalf` (아래 "값 그림") |
| `graphics/three.ts` | three 텍스처로 옮기기 |
| `texture.test.ts` | 설정 → 읽는 방법, gpu 올리기(가짜 장치), three 짝 |

## 설정

| 설정 | 기본 | 뜻 |
|---|---|---|
| `colorSpace` | `srgb` | 색 그림. 거칠기·금속성·가림처럼 값을 담은 그림은 `linear` (GPU 형식 `rgba8unorm`, sRGB는 `rgba8unorm-srgb`) |
| `mipmaps` | 켬 | 끄면 밉 없이 선형으로만 읽는다 (자주 다시 그리는 그림) |
| `pixelated` | 끔 | 가장 가까운 픽셀로 읽고 밉이 없다 (팔레트 그림, 도트 화면) |
| `repeat` | 끔 | uv 0~1 밖에서 되풀이 |
| `anisotropy` | 1 | 비스듬히 볼 때 또렷하게. 밉이 있는 선형 그림에서만 쓴다 (WebGPU 규칙) |
| `flipY` | 켬 | 올릴 때 위아래를 뒤집는다 (three와 같다). 빌더의 UV는 위가 v = 1이고 WebGPU 텍스처는 그림 윗줄이 v = 0이라, 뒤집어야 그림이 바로 선다. three에서 `flipY = false`로 쓰던 그림(화면 그림 등)은 그 값을 그대로 넘긴다 |

`sampling`은 gpu 층 `SamplerDesc`와 같은 꼴(`wrap`·`filter`·`mipmapFilter`·`maxAnisotropy`)이라 샘플러 캐시에 그대로 넣는다.

## three와 짝

공존 기간에만 쓴다 (단계 8에서 지운다). `toThreeTexture(texture)`가 설정을 three 텍스처 값(색 공간·되풀이·필터·밉·뒤집기·이방성)으로 옮기고, `syncThreeTexture(threeTexture, texture)`가 다시 그린 것(`version`이 바뀐 것)만 `needsUpdate`로 알린다.

- `linkThreeTexture(texture)`: 한 그림에 three 텍스처 하나를 짝짓는다 (같은 그림은 늘 같은 three 텍스처). 그림의 `onUpdate`에 걸어 `needsUpdate()`·`setImage`를 바로 따라간다. 메인 페이지 소품 재질 값 묶음이 쓴다 ([../plans/webgpuPort/homePort.md](../plans/webgpuPort/homePort.md) "재질 묶음").
- `toThreeDataTexture(data)`·`linkThreeDataTexture(data)`: 값 그림 → three `DataTexture` (위아래 그대로, 선형 거르기, 밉·되풀이·이방성·색 공간은 값 그림 설정).
- `ImageTexture.onUpdate(함수)`는 다시 그릴 때 부를 함수를 단다 (떼는 함수를 돌려준다). gpu 길은 `version`을 견주므로 쓰지 않는다.

## 값 그림

`DataTexture(data, width, height, format, { mipmaps, label, repeat, anisotropy, colorSpace })`는 코드로 채운 배열 한 장이다 (그림 파일·캔버스 없이, 워커·Node에서도 만든다). 색 공간이 없는 값이라 셰이더가 그대로 읽는다.

- 형식: `r16float`(높이 그림, `Uint16Array` 반정밀도 비트), `r32float`(`Float32Array`), `rgba8unorm`(붓결 그림, `Uint8Array`). 배열 길이가 크기와 다르면 만들 때 막는다.
- 반정밀도는 `toHalf(수)`로 바꾼다. three `DataUtils.toHalfFloat`과 같은 비트다 (가수를 잘라 버린다, 두 길의 높이가 같다).
- 밉은 `rgba8unorm`만, 2 × 2 평균이다 (gpu 층 `GpuDataTexture`, [gpu.md](gpu.md) "그림 텍스처"). 거르기·되풀이는 재질 타입의 텍스처 자리가 정한다.
- 배열을 고치면 `needsUpdate()`로 `version`을 올린다. 재질에는 `ImageTexture`처럼 `setTexture`로 꽂는다.
- `repeat`·`anisotropy`·`colorSpace`(`rgba8unorm`만 `srgb`, 기본 `linear`)는 three 길 짝이 읽는다 (메인 페이지 니트 노멀 맵·마우스 손때). gpu 길은 아직 재질 타입의 텍스처 자리 설정을 쓴다.

## 함정·한계

- 압축 텍스처는 아직 없다. 부동소수 그림은 값 그림(`r16float`·`r32float`)만 된다.
- 밉은 gpu 층이 CPU에서 캔버스로 줄여 만든다. 아주 큰 그림을 자주 다시 그리면 비싸니 `mipmaps: false`.
