import { type Spring, stepSpring } from './cameraShake';

/**
 * 의자 돌리기 (2026-12-14 사용자 요청: 마우스를 드래그해서 의자를 일정 범위 돌릴 수 있게). three.js·DOM 없이 각(라디안)만 낸다.
 * 좌판 위(좌판·등받이·가디건)가 기둥 축으로 돌고 다섯 발 받침은 그대로다. 모양은 `look/chair.ts`, 누르기 연결은 `graphics/gpu/homeTouch.ts`.
 * docs/content/home/chair.md "돌리기"
 */
export const CHAIR_SWIVEL = {
  /** 처음 자리(배치 파일의 돌림)에서 양쪽으로 돌 수 있는 각 (±40°). 이 안에서는 등받이·가디건이 책상·창 벽에 닿지 않는다 */
  range: (40 * Math.PI) / 180,
  /** 끈 자리를 따라가는 용수철 (Hz, 감쇠비). 감쇠가 1보다 조금 작아 놓으면 살짝 출렁이며 멈춘다 */
  frequency: 5,
  damping: 0.8,
  /** 잡은 곳이 화면에서 거의 안 움직이는 쪽(기둥 가까이, 시선과 나란한 쪽)을 잡아도 너무 빨리 돌지 않게 하는 라디안당 최소 픽셀 */
  minPixelsPerRadian: 140,
  /** 목표와 이만큼(rad) 안이고 이보다 느리면(rad/s) 다 따라온 것으로 보고 멈춘다 (그리기를 쉬게) */
  settle: 0.0005,
} as const;

/** 돌림을 범위 안으로 */
export function clampSwivel(angle: number): number {
  return Math.max(-CHAIR_SWIVEL.range, Math.min(CHAIR_SWIVEL.range, angle));
}

/**
 * 끈 거리로 정한 목표 각. `startAngle`은 누를 때의 목표, `dx`는 그때부터 가로로 끈 거리(px),
 * `pixelsPerRadian`은 잡은 곳이 +1 라디안 돌 때 화면에서 가로로 움직이는 거리(px, 부호 있음)라 잡은 곳이 손가락을 따라간다.
 */
export function dragSwivel(startAngle: number, dx: number, pixelsPerRadian: number): number {
  const sign = pixelsPerRadian < 0 ? -1 : 1;
  const scale = Math.max(Math.abs(pixelsPerRadian), CHAIR_SWIVEL.minPixelsPerRadian);
  return clampSwivel(startAngle + dx / (sign * scale));
}

/** 의자 돌림 상태: 지금 각·빠르기(`x`·`v`)와 목표 */
export interface Swivel extends Spring {
  goal: number;
}

export const createSwivel = (): Swivel => ({ x: 0, v: 0, goal: 0 });

/** `dt`초 목표를 따라간다. 아직 움직이면 true (다 따라왔으면 목표에 맞춰 멈춘다) */
export function stepSwivel(swivel: Swivel, dt: number): boolean {
  if (Math.abs(swivel.x - swivel.goal) < CHAIR_SWIVEL.settle && Math.abs(swivel.v) < CHAIR_SWIVEL.settle) {
    const moved = swivel.x !== swivel.goal || swivel.v !== 0;
    swivel.x = swivel.goal;
    swivel.v = 0;
    return moved;
  }
  stepSpring(swivel, swivel.goal, dt, CHAIR_SWIVEL.frequency, CHAIR_SWIVEL.damping);
  return true;
}
