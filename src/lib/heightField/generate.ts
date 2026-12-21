import { HeightEdit } from './brush';
import { fbm, gradientNoise, ridged } from './noise';
import type { SphereHeightField } from './sphereHeightField';

/**
 * 무작위 자연 지형 (docs/lib/heightField.md "무작위 지형", 2026-12-21 사용자 요청 "지형을 자연스러운걸로 너가 랜덤으로 뽑아볼래").
 * 씨앗 하나로 대륙(휘어진 여러 겹 노이즈)이 해안선을 정하고, 바다가 `seaFraction`만큼 되게 해안선 높이를 맞춘다.
 * 언덕 노이즈는 땅 높이에만 얹어 작은 섬이 흩어지지 않게 하고(코지한 큰 덩어리), 산맥(능선 노이즈)은 안쪽 땅에만 솟는다.
 * 끝으로 이웃 평균으로 몇 번 다듬어 깎인 땅처럼 부드럽게 한다. 같은 씨앗·해상도면 늘 같은 지형이다. GPU·DOM에 의존하지 않는다.
 */
export interface TerrainRecipe {
  readonly seed: number;
  /** 해수면 높이 (월드 단위, 콘텐츠의 바다 높이) */
  readonly seaLevel: number;
  /** 바다가 덮는 몫 0~1. 기본 0.55 (대륙 둘셋) */
  readonly seaFraction?: number;
  /** 들판이 오르는 가장 높은 높이 (해수면 위, 월드 단위). 기본 0.07 */
  readonly landHeight?: number;
  /** 산맥이 더하는 가장 높은 높이. 기본 0.1 */
  readonly mountainHeight?: number;
  /** 가장 깊은 바다 (해수면 아래). 기본 0.07 */
  readonly oceanDepth?: number;
  /** 이웃 평균으로 다듬는 횟수. 기본 3 */
  readonly smoothing?: number;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 해안선 바로 위아래로 띄우는 높이: 해수면과 땅이 같은 높이에서 깜빡이지 않게 */
const SHORE_LIFT = 0.004;

/** 언덕이 땅·바닥 높이에 얹는 몫 (해안선은 바꾸지 않는다) */
const HILL_SHARE = 0.35;

/** 높이 마당을 무작위 지형으로 채운다 (대표 정점을 채우고 겹친 정점에 옮긴다) */
export function generateTerrain(field: SphereHeightField, recipe: TerrainRecipe): void {
  const { seed, seaLevel } = recipe;
  const seaFraction = recipe.seaFraction ?? 0.55;
  const landHeight = recipe.landHeight ?? 0.07;
  const mountainHeight = recipe.mountainHeight ?? 0.1;
  const oceanDepth = recipe.oceanDepth ?? 0.07;
  const { grid, heights, relief } = field;
  const d = grid.directions;
  const warp = [gradientNoise(seed * 7 + 1), gradientNoise(seed * 7 + 2), gradientNoise(seed * 7 + 3)];
  const continent = gradientNoise(seed * 7 + 4);
  const hills = gradientNoise(seed * 7 + 5);
  const range = gradientNoise(seed * 7 + 6);
  const uniques = grid.uniques;
  const raw = new Float32Array(uniques.length);
  const bumps = new Float32Array(uniques.length);
  const peaks = new Float32Array(uniques.length);
  uniques.forEach((k, n) => {
    const x = d[k * 3];
    const y = d[k * 3 + 1];
    const z = d[k * 3 + 2];
    // 해안선이 둥글지 않게 자리를 노이즈로 휜다
    const wx = x + 0.35 * fbm(warp[0], x * 1.6, y * 1.6, z * 1.6, 3);
    const wy = y + 0.35 * fbm(warp[1], x * 1.6, y * 1.6, z * 1.6, 3);
    const wz = z + 0.35 * fbm(warp[2], x * 1.6, y * 1.6, z * 1.6, 3);
    raw[n] = fbm(continent, wx * 1.3, wy * 1.3, wz * 1.3, 4);
    bumps[n] = fbm(hills, x * 5, y * 5, z * 5, 3);
    peaks[n] = ridged(range, wx * 2.4, wy * 2.4, wz * 2.4, 5);
  });
  const sorted = Float32Array.from(raw).sort();
  const shore = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * seaFraction))];
  const top = sorted[sorted.length - 1];
  const bottom = sorted[0];
  uniques.forEach((k, n) => {
    const v = raw[n];
    let h: number;
    if (v > shore) {
      const t = (v - shore) / Math.max(1e-6, top - shore);
      // 바닷가에서 멀수록 높아지고, 안쪽 땅에만 산맥이 솟는다
      h =
        SHORE_LIFT +
        landHeight * Math.pow(t, 1.3) +
        HILL_SHARE * landHeight * bumps[n] * smoothstep(0, 0.2, t) +
        mountainHeight * peaks[n] * peaks[n] * smoothstep(0.15, 0.55, t);
    } else {
      const t = (shore - v) / Math.max(1e-6, shore - bottom);
      h = -SHORE_LIFT - oceanDepth * Math.pow(t, 0.7) + HILL_SHARE * oceanDepth * bumps[n] * smoothstep(0, 0.3, t);
    }
    heights[k] = Math.min(relief, Math.max(-relief, seaLevel + h));
  });
  field.sync();
  smoothHeights(field, recipe.smoothing ?? 3);
}

/** 모든 대표 정점을 이웃 평균 쪽으로 반씩 `passes`번 다듬는다 */
export function smoothHeights(field: SphereHeightField, passes: number): void {
  const { grid, heights } = field;
  const next = new Float32Array(heights.length);
  for (let p = 0; p < passes; p++) {
    for (const k of grid.uniques) {
      const from = grid.neighborStart[k];
      const to = grid.neighborStart[k + 1];
      let sum = 0;
      for (let n = from; n < to; n++) sum += heights[grid.neighbors[n]];
      next[k] = to > from ? (heights[k] + sum / (to - from)) / 2 : heights[k];
    }
    for (const k of grid.uniques) heights[k] = next[k];
    field.sync();
  }
}

/** 높이를 통째로 바꾸고 되돌리기 묶음을 돌려준다 (`fill`이 마당을 채운다) */
export function replaceTerrain(field: SphereHeightField, fill: (field: SphereHeightField) => void): HeightEdit {
  const indices = field.grid.uniques;
  const before = Float32Array.from(indices, (k) => field.heights[k]);
  fill(field);
  const after = Float32Array.from(indices, (k) => field.heights[k]);
  return new HeightEdit(field, Int32Array.from(indices), before, after);
}
