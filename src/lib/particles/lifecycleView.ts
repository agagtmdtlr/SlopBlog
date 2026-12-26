import { PARTICLE_STRIDE } from './simulation';

/** 칸 하나의 상태 */
export type LifecycleState = 'unborn' | 'outside' | 'dying' | 'alive';

/** 이 나이 비율을 넘으면 곧 죽을 칸으로 센다 */
export const DYING_FRACTION = 0.9;

export interface LifecycleCounts {
  readonly alive: number;
  readonly dying: number;
  readonly outside: number;
  readonly unborn: number;
}

/**
 * 파티클 상태 버퍼의 칸 `i`가 어떤 상태인지 (docs/lib/particles.md "생명주기 디버그 뷰").
 * 시뮬레이션은 죽는 칸을 같은 걸음에 바로 다시 태우므로 "비활성"은 길게 남지 않는다. 그래서 둘로 쪼갠다:
 * `unborn`(수명 0: 아직 한 번도 태어나지 않음), `outside`(필드 상자 밖: 다음 걸음에 다시 남), `dying`(나이가 수명의 90% 넘음), 나머지는 `alive`.
 */
export function lifecycleOf(state: Float32Array, i: number, min: readonly number[], max: readonly number[]): LifecycleState {
  const o = i * PARTICLE_STRIDE;
  const life = state[o + 7];
  if (!(life > 0)) return 'unborn';
  for (let k = 0; k < 3; k++) if (state[o + k] < min[k] || state[o + k] > max[k] || Number.isNaN(state[o + k])) return 'outside';
  return state[o + 3] / life >= DYING_FRACTION ? 'dying' : 'alive';
}

/**
 * 상태 버퍼를 RGBA 그림 자료(칸 하나가 픽셀 하나, 줄 단위로 칸 0부터)로 칠한다. 격자 너비는 그리는 쪽이 정한다.
 * 살아 있는 칸은 초록(나이가 들수록 어두워진다), 곧 죽을 칸은 노랑, 상자 밖·태어나기 전은 빨강. 남는 칸은 투명하다.
 */
export function paintLifecycle(
  state: Float32Array,
  count: number,
  min: readonly number[],
  max: readonly number[],
  out: Uint8ClampedArray,
): LifecycleCounts {
  const counts = { alive: 0, dying: 0, outside: 0, unborn: 0 };
  out.fill(0);
  for (let i = 0; i < count; i++) {
    const kind = lifecycleOf(state, i, min, max);
    counts[kind]++;
    const o = i * 4;
    if (kind === 'alive') {
      const young = 1 - state[i * PARTICLE_STRIDE + 3] / state[i * PARTICLE_STRIDE + 7];
      out[o + 1] = Math.round(110 + 145 * Math.min(1, young));
      out[o] = 20;
    } else if (kind === 'dying') {
      out[o] = 255;
      out[o + 1] = 210;
    } else {
      out[o] = 235;
      out[o + 1] = kind === 'unborn' ? 20 : 50;
      out[o + 2] = kind === 'unborn' ? 20 : 50;
    }
    out[o + 3] = 255;
  }
  return counts;
}
