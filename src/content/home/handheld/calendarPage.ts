/**
 * 책상 위 스탠드 종이 달력의 한 장 내용 (2026-12-11 사용자 요청). 보는 사람의 기기 날짜로 이번 달 한 장을 보이고 오늘에 체크 표시를 긋는다.
 * 주는 일요일부터 시작한다.
 *
 * three.js와 DOM에 의존하지 않는다. 그리기는 `look/calendar.ts`가 한다.
 */

/** 달 이름 (영문 대문자) */
export const MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
] as const;

export interface CalendarSheet {
  readonly year: number;
  /** 1~12 */
  readonly month: number;
  /** 오늘 날짜 (1~31) */
  readonly today: number;
  /** 주마다 일~토 일곱 칸. 이번 달이 아닌 칸은 `null` (4~6주) */
  readonly weeks: readonly (readonly (number | null)[])[];
}

/** 이 날의 달력 한 장 */
export function calendarSheet(date: Date): CalendarSheet {
  const year = date.getFullYear();
  const month = date.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const weeks: (number | null)[][] = [];
  for (let start = -first; start < days; start += 7) {
    weeks.push(Array.from({ length: 7 }, (_, i) => (start + i >= 0 && start + i < days ? start + i + 1 : null)));
  }
  return { year, month: month + 1, today: date.getDate(), weeks };
}

/** 같은 장인지 (같으면 다시 그리지 않는다) */
export function sameSheet(a: CalendarSheet | null, b: CalendarSheet): boolean {
  return !!a && a.year === b.year && a.month === b.month && a.today === b.today;
}
