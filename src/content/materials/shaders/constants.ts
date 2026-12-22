// gpu 길 재질(`graphics/gpu/`)이 읽는 재질 값 (three 없음)

/** Cathode 화소 한 칸의 크기 (CSS 픽셀). 화면 배율을 곱해 실제 픽셀로 쓴다 */
export const CATHODE_PIXEL = 4;
/** 계단 윤곽을 담으려고 몸보다 크게 그리는 겉면 배율 */
export const CATHODE_SHELL = 1.15;

/**
 * Brushed Titanium 값: 바탕색(선형), 거칠기, 결 세기(0 고르게 ~ 1 결 방향으로만 매끈), 빛 색, 환경 반사 세기,
 * 환경 반사를 결 방향으로 끄는 정도, 결 줄 수(몸 위아래 한 바퀴에 몇 줄)와 줄 밝기 흔들림
 */
export const TITANIUM = {
  baseColor: [0.62, 0.63, 0.66],
  roughness: 0.3,
  grain: 0.8,
  lightColor: [2.2, 2.2, 2.2],
  envIntensity: 1,
  envStretch: 0.65,
  lines: 260,
  lineContrast: 0.12,
} as const;
