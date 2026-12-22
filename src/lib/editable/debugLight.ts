import type { Vec3 } from './pick';

/**
 * 편집기 광원 렌더 모드의 광원 표시 (docs/tools/editor/renderModes.md). 두 길이 함께 쓴다:
 * three 길 `graphics/debugView.ts`, gpu 길 `gpu/renderModes.ts`.
 */

/** 광원 표시 하나 (월드). 공 하나와, 방향이 있으면 빛이 나가는 쪽으로 선 하나 */
export interface DebugLight {
  readonly position: Vec3;
  /** 빛이 나가는 방향 (단위 벡터). 없으면 공만 */
  readonly direction?: Vec3;
  /** 빛 색 (선형, 세기 포함). 표시는 가장 큰 성분을 1로 맞춘 색이다 */
  readonly color: Vec3;
  /** 공 반지름 (월드) */
  readonly radius: number;
  /** 선 길이 (월드). 없으면 반지름의 8배 */
  readonly length?: number;
}

/** 표시 색: 가장 큰 성분을 1로 맞춘다 (세기가 커도 색이 보이게) */
export function debugLightColor(color: Vec3): Vec3 {
  const peak = Math.max(color[0], color[1], color[2]);
  return peak > 0 ? [color[0] / peak, color[1] / peak, color[2] / peak] : [0.3, 0.3, 0.3];
}
