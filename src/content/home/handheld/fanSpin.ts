/**
 * 책상 밑 선풍기 날개의 빠르기 (docs/content/home/fan.md "켜고 끄기"). three.js를 가져오지 않아 날개(`look/fan.ts`)와
 * 바람 소리(`../fanWind.ts`)가 같은 값을 쓴다: 소리가 날개와 같은 빠르기로 커지고 잦아든다.
 */
export const FAN_SPIN = {
  /** 켜져 있을 때 날개 초당 바퀴 수 (60fps에서 바퀴살 착시가 나지 않게 느리게) */
  turns: 1.5,
  /** 날개 수 (바람 소리가 날개가 지날 때마다 조금 부푼다) */
  blades: 3,
  /** 빠르기가 목표로 다가가는 시간 상수 (초): 켤 때(모터가 끌어올림), 끌 때(헛돌다 멎음) */
  rampUp: 0.45,
  rampDown: 1.1,
} as const;

/** 이만큼(초당 바퀴)보다 느리게 끄는 중이면 멎은 것으로 둔다: 멎으면 각이 바뀌지 않아 그림자 깊이 그림이 정적 그림으로 돌아간다 */
const STOPPED = 0.01;

/**
 * 날개 빠르기(초당 바퀴)를 `dt`초 지난 값으로. 켜면 `FAN_SPIN.turns`로, 끄면 0으로 지수로 다가가고, 끄는 중 `STOPPED`보다 느려지면 0이다.
 */
export function fanSpeedStep(speed: number, on: boolean, dt: number): number {
  const target = on ? FAN_SPIN.turns : 0;
  const next = target + (speed - target) * Math.exp(-dt / (on ? FAN_SPIN.rampUp : FAN_SPIN.rampDown));
  return !on && next < STOPPED ? 0 : next;
}
