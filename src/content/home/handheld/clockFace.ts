/**
 * 책상 위 디지털 탁상 시계의 표시 내용 (2026-12-02 사용자 요청). 보는 사람의 기기 시각을 24시간 `HH:MM`으로 보이고,
 * 가운데 콜론은 1초마다 깜빡인다 (0.5초 켜짐, 0.5초 꺼짐).
 *
 * three.js와 DOM에 의존하지 않는다. 그리기는 `look/clock.ts`가 한다.
 */

/** 7세그먼트 이름: 위(a), 오른쪽 위(b), 오른쪽 아래(c), 아래(d), 왼쪽 아래(e), 왼쪽 위(f), 가운데(g) */
export type Segment = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';

export const SEGMENTS: readonly Segment[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

/** 숫자마다 켜지는 세그먼트 */
const DIGIT_SEGMENTS: readonly string[] = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];

/** 숫자 하나(0~9)에 켜지는 세그먼트 */
export function digitSegments(digit: number): ReadonlySet<Segment> {
  return new Set([...(DIGIT_SEGMENTS[digit] ?? '')] as Segment[]);
}

export interface ClockReading {
  /** 네 자리 숫자: 시 두 자리, 분 두 자리 */
  readonly digits: readonly [number, number, number, number];
  /** 콜론이 켜졌는지 */
  readonly colon: boolean;
}

/**
 * 이 시각에 시계가 보일 내용. `blink`가 거짓이면(움직임 줄이기) 콜론은 늘 켜져 있다.
 */
export function clockReading(time: Date, blink = true): ClockReading {
  const hours = time.getHours();
  const minutes = time.getMinutes();
  return {
    digits: [Math.floor(hours / 10), hours % 10, Math.floor(minutes / 10), minutes % 10],
    colon: !blink || time.getMilliseconds() < 500,
  };
}

/** 표시 내용이 같은지 (같으면 다시 그리지 않는다) */
export function sameReading(a: ClockReading | null, b: ClockReading): boolean {
  return !!a && a.colon === b.colon && a.digits.every((d, i) => d === b.digits[i]);
}

/** 다음에 표시가 바뀔 수 있는 때까지 남은 밀리초 (다음 0.5초 경계) */
export function msUntilNextTick(time: Date): number {
  return 500 - (time.getMilliseconds() % 500);
}
