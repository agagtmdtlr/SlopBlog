import type { Vec3 } from '../../lib/math/math';

/**
 * 건반 배치와 음 (docs/content/keyboard.md). 흰 건반 폭이 길이 1이다. GPU·DOM·오디오에 의존하지 않는다.
 * x는 왼쪽(낮은 음)에서 오른쪽, y는 위, z는 앞(연주자 쪽)이다.
 * 건반은 계단처럼 쌓인다 (2026-12-23 사용자 요청): 흰 건반은 바닥(`FLOOR_Y`)에서 솟은 기둥이고, 오른쪽(높은 음)으로 한 칸마다 `STEP`씩 높아진다.
 * 맨 왼쪽 흰 건반 윗면이 y = 0이다. 검은 건반은 양옆 흰 건반 사이에 걸쳐, 높은 쪽 윗면보다 솟는다.
 */

/** 가장 낮은 건반 (MIDI 60 = 가운데 도 C4) */
export const LOWEST_NOTE = 60;
/** 두 옥타브와 위 도까지: C4~C6 */
export const KEY_COUNT = 25;

export const WHITE = { width: 0.94, length: 6 } as const;
export const BLACK = { width: 0.56, length: 3.9, raise: 0.4 } as const;
/** 계단 한 칸의 높이 (흰 건반 하나마다) */
export const STEP = 0.32;
/** 건반 기둥의 바닥 높이 */
export const FLOOR_Y = -0.9;
/** 흰 건반에서 공이 맞는 곳 (검은 건반이 덮지 않는 앞쪽) */
const WHITE_HIT_Z = 1.6;
/** 건반 뒤끝 (눌릴 때 이 선을 축으로 기운다) */
export const KEY_BACK_Z = -WHITE.length / 2;

/** 옥타브 안 반음 자리 → 검은 건반이면 흰 건반 사이 경계에서 벗어난 양 (실제 건반처럼 조금씩 어긋난다), 흰 건반이면 `null` */
const BLACK_OFFSET: readonly (number | null)[] = [null, -0.1, null, 0.1, null, null, -0.12, null, 0, null, 0.12, null];

export interface KeyInfo {
  readonly index: number;
  readonly note: number;
  readonly black: boolean;
  /** 건반 상자의 가운데 (눌리지 않은 때) */
  readonly center: Vec3;
  /** 상자 크기 (x 폭, y 높이, z 길이) */
  readonly size: Vec3;
  /** 공이 와서 맞는 윗면의 자리 */
  readonly hit: Vec3;
}

/** 음 번호 → 진동수 (A4 = 440Hz, 평균율) */
export const noteFrequency = (note: number): number => 440 * 2 ** ((note - 69) / 12);

export const isBlack = (note: number): boolean => BLACK_OFFSET[((note % 12) + 12) % 12] !== null;

/** 건반 전체 (낮은 음부터) */
export function keyLayout(lowest = LOWEST_NOTE, count = KEY_COUNT): KeyInfo[] {
  const whites = Array.from({ length: count }, (_, i) => lowest + i).filter((n) => !isBlack(n)).length;
  const left = -(whites - 1) / 2;
  const keys: KeyInfo[] = [];
  let white = 0;
  for (let i = 0; i < count; i++) {
    const note = lowest + i;
    const offset = BLACK_OFFSET[note % 12];
    if (offset === null) {
      const top = white * STEP;
      const x = left + white;
      keys.push({
        index: i, note, black: false,
        center: [x, (top + FLOOR_Y) / 2, 0], size: [WHITE.width, top - FLOOR_Y, WHITE.length], hit: [x, top, WHITE_HIT_Z],
      });
      white++;
    } else {
      // 바로 앞 흰 건반과 다음 흰 건반의 경계 (white - 0.5). 낮은 쪽 윗면 조금 아래에서 높은 쪽 윗면 위로 솟는다
      const x = left + white - 0.5 + offset;
      const top = white * STEP + BLACK.raise;
      const bottom = (white - 1) * STEP - 0.05;
      const z = KEY_BACK_Z + BLACK.length / 2;
      keys.push({
        index: i, note, black: true,
        center: [x, (top + bottom) / 2, z], size: [BLACK.width, top - bottom, BLACK.length], hit: [x, top, z],
      });
    }
  }
  return keys;
}

/** 건반 줄의 폭 (흰 건반 수) */
export const keyboardWidth = (keys: readonly KeyInfo[]): number => keys.filter((k) => !k.black).length;

/**
 * 컴퓨터 키 → 건반 번호. 아래 줄(Z~M, 검은 건반 S·D·G·H·J)이 낮은 옥타브, 위 줄(Q~I, 숫자 2·3·5·6·7)이 높은 옥타브다.
 * 키 코드(`KeyboardEvent.code`)라 자판 배열(한글·영문)과 상관없이 같은 자리다.
 */
export const KEY_CODES: Readonly<Record<string, number>> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24,
};

/**
 * 시선(`origin`에서 `dir` 쪽)이 처음 닿는 건반. 눌리지 않은 상자로 잰다. 검은 건반은 흰 건반보다 솟아 있어 위에서 보면 먼저 닿는다.
 * 없으면 `null`.
 */
export function keyAtRay(keys: readonly KeyInfo[], origin: Vec3, dir: Vec3): number | null {
  let best: number | null = null;
  let bestT = Infinity;
  for (const key of keys) {
    const t = rayBox(origin, dir, key.center, key.size);
    if (t !== null && t < bestT) {
      bestT = t;
      best = key.index;
    }
  }
  return best;
}

/** 축에 나란한 상자와 시선이 처음 만나는 거리. 만나지 않으면 `null` */
function rayBox(origin: Vec3, dir: Vec3, center: Vec3, size: Vec3): number | null {
  let near = -Infinity;
  let far = Infinity;
  for (let a = 0; a < 3; a++) {
    const lo = center[a] - size[a] / 2;
    const hi = center[a] + size[a] / 2;
    if (Math.abs(dir[a]) < 1e-12) {
      if (origin[a] < lo || origin[a] > hi) return null;
      continue;
    }
    let t0 = (lo - origin[a]) / dir[a];
    let t1 = (hi - origin[a]) / dir[a];
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return null;
  }
  return far < 0 ? null : Math.max(near, 0);
}
