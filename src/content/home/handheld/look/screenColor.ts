/** 모니터 화면 그림의 평균색 셈 (three 없음, 두 길의 화면 빛이 함께 쓴다) */

/** 화면 그림의 평균색을 잴 때 줄여 그리는 크기 (픽셀). 한 점으로 줄이면 가운데 몇 픽셀만 읽혀 평균이 아니다 */
export const SCREEN_SAMPLE = { width: 32, height: 24 } as const;

/** sRGB 바이트(0~255) → 선형 값 */
const SRGB_TO_LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * 줄여 그린 화면 그림(RGBA 바이트, `getImageData().data`)의 평균색 (선형 RGB). 빛은 선형으로 더해지므로 픽셀마다 선형으로 풀어 평균한다.
 * 픽셀이 없으면 검정이다.
 */
export function averageLinearColor(rgba: ArrayLike<number>): [number, number, number] {
  const pixels = Math.floor(rgba.length / 4);
  if (!pixels) return [0, 0, 0];
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    r += SRGB_TO_LINEAR[rgba[i]];
    g += SRGB_TO_LINEAR[rgba[i + 1]];
    b += SRGB_TO_LINEAR[rgba[i + 2]];
  }
  return [r / pixels, g / pixels, b / pixels];
}
