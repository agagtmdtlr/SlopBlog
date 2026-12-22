import type { Vec3 } from '../../lib/math/math';

/**
 * 버섯 건반의 배치와 음 (docs/content/keyboard.md). 흰 건반 사이 간격이 길이 1이다. GPU·DOM·오디오에 의존하지 않는다.
 * x는 왼쪽(낮은 음)에서 오른쪽, y는 위(초원 땅이 y = 0), z는 앞(카메라 쪽)이다.
 * 건반 하나하나가 초원에 선 버섯이다 (2026-12-23 사용자 요청 "건반이 아니라 초원이고 각 건반의 요소를 버섯으로").
 * 숲속처럼 불규칙하지만 건반처럼 느껴지게 놓는다 (2026-12-23 사용자 요청 "숲속에 불규칙하지만 건반처럼 느껴지는 배치"):
 * 왼쪽(낮은 음)에서 오른쪽 차례와 앞줄(흰 건반)·뒷줄(검은 건반)은 지키고, 두 줄이 함께 굽이치며, 버섯마다 자리·키·갓 크기·기울기가 조금씩 다르다.
 * 키는 오른쪽으로 갈수록 아주 조금 커진다 (`STEP`, 처음의 계단을 누그러뜨린 것). 흩뜨림은 건반 번호로 정해진 값이라 열 때마다 같다.
 * 검은 건반 버섯은 뒷줄의 작은 버섯이고, 양옆 흰 건반 버섯 중 큰 쪽보다 더 커서 갓이 위로 보인다.
 */

/** 가장 낮은 건반 (MIDI 60 = 가운데 도 C4) */
export const LOWEST_NOTE = 60;
/** 두 옥타브와 위 도까지: C4~C6 */
export const KEY_COUNT = 25;

/** 버섯 모양: 갓 반지름·갓 높이·대 반지름(가운데 값), 줄(z), 흩뜨림 폭 */
export const WHITE = { capRadius: 0.41, capHeight: 0.38, stemRadius: 0.15, z: 0.6, jitterX: 0.05, jitterZ: 0.16, jitterStem: 0.2 } as const;
export const BLACK = { capRadius: 0.3, capHeight: 0.26, stemRadius: 0.1, z: -0.75, jitterX: 0.03, jitterZ: 0.12, jitterStem: 0.08, raise: 0.3 } as const;
/** 갓 반지름이 버섯마다 달라지는 비율 (±) */
const CAP_VARY = 0.07;
/** 가장 낮은 흰 건반 버섯의 대 높이 (가운데 값) */
export const BASE_STEM = 0.62;
/** 흰 건반 하나마다 커지는 대 높이 (아주 조금) */
export const STEP = 0.04;
/** 두 줄이 굽이치는 폭과 촘촘함 */
const WAVE = { depth: 0.45, frequency: 0.55 } as const;
/** 대가 기우는 가장 큰 각 (라디안) */
const MAX_LEAN = 0.09;

/** 옥타브 안 반음 자리 → 검은 건반이면 흰 건반 사이 경계에서 벗어난 양 (실제 건반처럼 조금씩 어긋난다), 흰 건반이면 `null` */
const BLACK_OFFSET: readonly (number | null)[] = [null, -0.1, null, 0.1, null, null, -0.12, null, 0, null, 0.12, null];

export interface KeyInfo {
  readonly index: number;
  readonly note: number;
  readonly black: boolean;
  /** 버섯을 감싸는 상자의 가운데 (건반 고르기) */
  readonly center: Vec3;
  /** 상자 크기 (x 폭, y 높이, z 길이) */
  readonly size: Vec3;
  /** 공이 와서 맞는 갓 꼭대기 */
  readonly hit: Vec3;
  /** 버섯 밑동 (땅 위) */
  readonly foot: Vec3;
  /** 대가 기운 각 (x 축으로 앞뒤, z 축으로 옆, 라디안) */
  readonly lean: readonly [number, number];
  readonly stemHeight: number;
  readonly stemRadius: number;
  readonly capRadius: number;
  readonly capHeight: number;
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
  const stemOf = (w: number) => Math.max(0.35, BASE_STEM + w * STEP + (noise(w, 1) - 0.5) * 2 * WHITE.jitterStem);
  for (let i = 0; i < count; i++) {
    const note = lowest + i;
    const offset = BLACK_OFFSET[note % 12];
    const black = offset !== null;
    const shape = black ? BLACK : WHITE;
    // 검은 건반은 바로 앞 흰 건반과 다음 흰 건반의 경계 (white - 0.5)에서 조금 어긋난다
    const x = (black ? left + white - 0.5 + offset : left + white) + (noise(i, 2) - 0.5) * 2 * shape.jitterX;
    const z = shape.z + Math.sin(x * WAVE.frequency) * WAVE.depth + (noise(i, 3) - 0.5) * 2 * shape.jitterZ;
    const stemHeight = black
      ? Math.max(stemOf(white - 1), stemOf(white)) + BLACK.raise + (noise(i, 4) - 0.5) * 2 * BLACK.jitterStem
      : stemOf(white);
    const r = shape.capRadius * (1 + (noise(i, 5) - 0.5) * 2 * CAP_VARY);
    const lean: [number, number] = [(noise(i, 6) - 0.5) * 2 * MAX_LEAN, (noise(i, 7) - 0.5) * 2 * MAX_LEAN];
    // 기운 대의 꼭대기 (작은 각이라 대 높이에 사인을 곱한 만큼 옆으로 간다)
    const tipX = x - Math.sin(lean[1]) * stemHeight;
    const tipZ = z + Math.sin(lean[0]) * stemHeight;
    const top = stemHeight * Math.cos(lean[0]) * Math.cos(lean[1]) + shape.capHeight;
    const cx = (x + tipX) / 2;
    const cz = (z + tipZ) / 2;
    keys.push({
      index: i, note, black,
      center: [cx, top / 2, cz], size: [r * 2 + Math.abs(tipX - x), top, r * 2 + Math.abs(tipZ - z)],
      hit: [tipX, top, tipZ], foot: [x, 0, z], lean,
      stemHeight, stemRadius: shape.stemRadius, capRadius: r, capHeight: shape.capHeight,
    });
    if (!black) white++;
  }
  return keys;
}

/** 건반 번호와 쓰임마다 정해진 0~1 값 (흩뜨림이 열 때마다 같다) */
function noise(index: number, salt: number): number {
  const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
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
