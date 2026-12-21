import type { MaterialStyleId } from '../styles';

// 칸 장식 값 (three 없이 두 그리기 길이 같이 쓴다, docs/content/materials.md)

export type Rgb = readonly [number, number, number];

/** 몸을 감싸는 둘레 빛 껍데기: 색, 세기 (몸 크기의 1.22배) */
export const SHELLS: Partial<Record<MaterialStyleId, readonly [Rgb, number]>> = {
  frosted: [[0.25, 0.55, 1], 0.6],
  quicksand: [[1, 0.65, 0.1], 0.75],
  cathode: [[0.4, 1, 0.2], 0.35],
  aurora: [[0.5, 0.4, 1], 0.5],
  sunset: [[1, 0.85, 0.2], 0.8],
  jelly: [[0.8, 0.4, 1], 0.3],
};

/** 눈 색 (sRGB) */
export const EYES: Record<MaterialStyleId, Rgb> = {
  frosted: [0.85, 0.95, 1],
  quicksand: [1, 0.95, 0.85],
  cathode: [0.75, 1, 0.6],
  titanium: [0.9, 0.9, 0.92],
  clay: [0.62, 0.62, 0.64],
  aurora: [0.45, 0.65, 1],
  sunset: [1, 1, 0.92],
  jelly: [1, 1, 1],
  toon: [0.45, 0.2, 0.85],
};

/** 둘레 빛 껍데기 배율 (몸 크기 대비) */
export const SHELL_SCALE = 1.22;
