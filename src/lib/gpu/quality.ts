/**
 * 그래픽 품질 등급 (docs/lib/gpu.md "품질 등급"): PC는 `high`, 휴대폰·태블릿 같은 터치 기기는 `low`(간소화판).
 * 주소 `?quality=low|high`가 있으면 그것을 따른다 (PC에서 간소화판을 보거나 폰에서 전체판을 볼 때).
 * 한 번 정하면 페이지가 끝날 때까지 같다.
 */
export type GraphicsQuality = 'high' | 'low';

/** 기기와 주소로 품질을 고른다 (순수 함수, 시험용으로 입력을 받는다) */
export function pickQuality(input: { search: string; coarsePointer: boolean; userAgent: string }): GraphicsQuality {
  const forced = new URLSearchParams(input.search).get('quality');
  if (forced === 'low' || forced === 'high') return forced;
  return input.coarsePointer || /Android|iPhone|iPad|iPod|Mobile/i.test(input.userAgent) ? 'low' : 'high';
}

let cached: GraphicsQuality | null = null;

/** 이 페이지의 품질 등급 */
export function graphicsQuality(): GraphicsQuality {
  if (cached) return cached;
  if (typeof window === 'undefined') return (cached = 'high');
  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  return (cached = pickQuality({ search: location.search, coarsePointer, userAgent: navigator.userAgent }));
}

/** 간소화판인가 */
export function isLowQuality(): boolean {
  return graphicsQuality() === 'low';
}

/** 등급별 값: 기기 픽셀 비율 상한, 해 그림자 깊이 그림 한 변 배율, 장면 내부 해상도 상한 */
export const QUALITY_SETTINGS = {
  high: { maxPixelRatio: 2, shadowScale: 1, renderScale: 1 },
  low: { maxPixelRatio: 1, shadowScale: 0.5, renderScale: 0.75 },
} as const;

export function qualitySettings(): (typeof QUALITY_SETTINGS)[GraphicsQuality] {
  return QUALITY_SETTINGS[graphicsQuality()];
}
