/**
 * 공용 툰의 기본값 (gpu 길 재질 타입 `lib/shading/wgsl/materials.ts`의 `TOON_MATERIAL`이 읽는다).
 * 기본 음영: N·L이 0.35 넘으면 밝음, -0.15 넘으면 중간, 아니면 어두움
 */
export const TOON_DEFAULTS = {
  shadeEdges: [0.35, -0.15] as const,
  shadeLevels: [1, 0.86, 0.72] as const,
  rim: 0.35,
  paper: [1, 1, 1] as const,
};
