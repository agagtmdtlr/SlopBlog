import type { Vec3 } from '../../lib/math/math';

/**
 * 버섯 건반의 배치와 음 (docs/content/keyboard.md). GPU·DOM·오디오에 의존하지 않는다.
 * x는 왼쪽(낮은 음)에서 오른쪽, y는 위(땅이 y = 0), z는 앞(카메라 쪽)이다.
 * 건반 하나하나가 숲속 땅에 선 버섯이다 (2026-12-23 사용자 요청 "건반이 아니라 초원이고 각 건반의 요소를 버섯으로").
 * 버섯은 10개다 (같은 날 "버섯은 10개정도로 줄여주고 한화면에 다 담기게"). 음은 도·레·미·솔·라 두 옥타브(오음 음계)라
 * 아무렇게나 눌러도 어울린다.
 * 숲속처럼 불규칙하지만 건반처럼 느껴지게 놓는다 (같은 날 "숲속에 불규칙하지만 건반처럼 느껴지는 배치"):
 * 왼쪽에서 오른쪽 차례는 지키고, 앞뒤로 굽이치며, 버섯마다 자리·키·갓 크기·기울기가 조금씩 다르다.
 * 흩뜨림은 건반 번호로 정해진 값이라 열 때마다 같다.
 */

/** 음: 도·레·미·솔·라 두 옥타브 (MIDI, C4 = 60) */
export const NOTES: readonly number[] = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
export const KEY_COUNT = NOTES.length;
/** 가장 낮은 음 */
export const LOWEST_NOTE = NOTES[0];

/** 버섯 사이 가로 간격 */
export const SPACING = 1.12;
/** 버섯 모양 (가운데 값): 갓 반지름·갓 높이(반지름에 대한 비)·대 반지름 */
export const MUSHROOM = { capRadius: 0.45, capRatio: 0.72, stemRadius: 0.19 } as const;
/** 버섯마다 흩뜨리는 폭 */
const JITTER = { x: 0.05, z: 0.25, stem: 0.22, cap: 0.05 } as const;
/** 가장 낮은 버섯의 대 높이 (가운데 값) */
export const BASE_STEM = 0.6;
/** 버섯 하나마다 커지는 대 높이 (아주 조금) */
export const STEP = 0.04;
/** 앞뒤로 굽이치는 폭과 촘촘함 */
const WAVE = { depth: 0.75, frequency: 1.3 } as const;
/** 대가 기우는 가장 큰 각 (라디안) */
const MAX_LEAN = 0.08;

export interface KeyInfo {
  readonly index: number;
  readonly note: number;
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

/** 건반 번호와 쓰임마다 정해진 0~1 값 (흩뜨림이 열 때마다 같다) */
function noise(index: number, salt: number): number {
  const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

const spread = (index: number, salt: number, width: number) => (noise(index, salt) - 0.5) * 2 * width;

/**
 * 버섯을 놓는 꼴. 가로 화면은 한 줄(`row`), 세로 화면은 화면을 크게 채우는 여러 줄(`field`, 2026-12-23 사용자 요청
 * "세로모드로 … 큼지막하게 화면을 채고 있으면 좋아")이다.
 */
export type Arrangement = 'row' | 'field';
export const arrangementFor = (aspect: number): Arrangement => (aspect < 1 ? 'field' : 'row');

/**
 * 세로 화면의 여러 줄: 뒤(화면 위)에서 앞으로 다섯 줄, 줄마다 둘. 줄마다 좌우로 번갈아 비켜(`stagger`) 지그재그로 내려온다.
 * 세로로 긴 화면을 채우려고 줄 사이(`rowGap`)를 넓게 두고, 버섯이 한 줄일 때보다 크다.
 */
const FIELD = {
  perRow: 2,
  rowGap: 2.6,
  spacing: 1.9,
  stagger: 0.35,
  capRadius: 0.7,
  stemRadius: 0.27,
  baseStem: 0.65,
  jitter: { x: 0.12, z: 0.2, stem: 0.2, cap: 0.06 },
} as const;

/** 한 버섯의 꼴: 밑동 자리·대 높이·갓 반지름·대 반지름에서 기울기와 고르기 상자를 셈한다 */
function mushroom(index: number, note: number, x: number, z: number, stemHeight: number, r: number, stemRadius: number): KeyInfo {
  const capHeight = r * MUSHROOM.capRatio;
  const lean: [number, number] = [spread(index, 6, MAX_LEAN), spread(index, 7, MAX_LEAN)];
  // 기운 대의 꼭대기 (작은 각이라 대 높이에 사인을 곱한 만큼 옆으로 간다)
  const tipX = x - Math.sin(lean[1]) * stemHeight;
  const tipZ = z + Math.sin(lean[0]) * stemHeight;
  const top = stemHeight * Math.cos(lean[0]) * Math.cos(lean[1]) + capHeight;
  return {
    index, note,
    center: [(x + tipX) / 2, top / 2, (z + tipZ) / 2], size: [r * 2 + Math.abs(tipX - x), top, r * 2 + Math.abs(tipZ - z)],
    hit: [tipX, top, tipZ], foot: [x, 0, z], lean,
    stemHeight, stemRadius, capRadius: r, capHeight,
  };
}

/**
 * 버섯 전체 (낮은 음부터). 한 줄이면 왼쪽에서 오른쪽, 여러 줄이면 뒤 왼쪽에서 읽는 차례(줄마다 왼쪽에서 오른쪽, 줄은 뒤에서 앞)로 음이 높아진다.
 * 여러 줄은 줄마다 둘씩 지그재그로 놓는다.
 */
export function keyLayout(arrangement: Arrangement = 'row', notes: readonly number[] = NOTES): KeyInfo[] {
  if (arrangement === 'field') {
    const f = FIELD;
    const rows = Math.ceil(notes.length / f.perRow);
    return notes.map((note, i) => {
      const row = Math.floor(i / f.perRow);
      const column = i % f.perRow;
      const x = (column - (f.perRow - 1) / 2) * f.spacing + (row % 2 ? -f.stagger : f.stagger) + spread(i, 2, f.jitter.x);
      const z = (row - (rows - 1) / 2) * f.rowGap + spread(i, 3, f.jitter.z);
      const stemHeight = Math.max(0.35, f.baseStem + i * STEP + spread(i, 1, f.jitter.stem));
      return mushroom(i, note, x, z, stemHeight, f.capRadius + spread(i, 5, f.jitter.cap), f.stemRadius);
    });
  }
  const left = -((notes.length - 1) * SPACING) / 2;
  return notes.map((note, i) => {
    const x = left + i * SPACING + spread(i, 2, JITTER.x);
    const z = Math.sin(i * WAVE.frequency) * WAVE.depth * 0.5 + spread(i, 3, JITTER.z);
    const stemHeight = Math.max(0.3, BASE_STEM + i * STEP + spread(i, 1, JITTER.stem));
    return mushroom(i, note, x, z, stemHeight, MUSHROOM.capRadius + spread(i, 5, JITTER.cap), MUSHROOM.stemRadius);
  });
}

/** 버섯들이 차지하는 가로 폭 (갓 끝까지) */
export const keyboardWidth = (keys: readonly KeyInfo[]): number =>
  Math.max(...keys.map((k) => k.hit[0] + k.capRadius)) - Math.min(...keys.map((k) => k.hit[0] - k.capRadius));

/**
 * 컴퓨터 키 → 버섯 번호 (낮은 음부터). 가운데 줄 A S D F G H J K L ;, 숫자 1~0도 같은 차례다.
 * 키 코드(`KeyboardEvent.code`)라 자판 배열(한글·영문)과 상관없이 같은 자리다.
 */
export const KEY_CODES: Readonly<Record<string, number>> = {
  KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4, KeyH: 5, KeyJ: 6, KeyK: 7, KeyL: 8, Semicolon: 9,
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9,
};

/**
 * 시선(`origin`에서 `dir` 쪽)이 처음 닿는 버섯. 눌리지 않은 버섯 상자로 잰다.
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
