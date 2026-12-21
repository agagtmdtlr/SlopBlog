/**
 * 장면 누르기·끌기 손짓의 문턱 값과 셈 (three 길 `graphics/handheldView.ts`와 gpu 길 `graphics/gpu/homeInput.ts`가 함께 쓴다).
 * three.js·DOM 없이 수만 다룬다. docs/content/home.md "누르기"
 */

/** 이만큼(px) 넘게 좌우로 움직여야 누르기가 아니라 밀기로 본다. */
export const SWIPE_THRESHOLD = 24;
/** 마우스 버튼을 누른 채 이만큼(px) 넘게 움직이면 누른 채로 마우스를 끈다 (클릭 앤 드래그). 몸체를 잡으면 바로 끈다 */
export const MOUSE_DRAG_THRESHOLD = 8;
/** 창을 끌기 시작했다고 보는 거리 (px): 넘으면 말풍선을 숨긴다 */
export const WINDOW_DRAG_START = 6;

/**
 * 창 끌기 (2026-12-14 사용자 요청: 마우스로 끌어 창문을 열고 닫는다): 누른 순간 움직이는 짝이 닫힘·끝까지 열림일 때의 화면 자리(px) `a`·`b`
 * 사이를 미는 방향으로 삼는다. 포인터가 그 방향으로 간 몫만큼 열린 몫이 바뀐다 (카메라가 어디서 보든 손을 따라간다).
 */
export interface WindowDrag {
  readonly open: number;
  readonly ax: number;
  readonly ay: number;
  readonly length2: number;
  moved: boolean;
}

/** 누른 순간의 창 끌기. 화면에서 거의 겹쳐 보이면 가로로 밀어 여닫는다 (틀 너비 절반 = 끝까지) */
export function startWindowDrag(open: number, a: readonly [number, number], b: readonly [number, number], frameWidth: number): WindowDrag {
  let ax = b[0] - a[0];
  let ay = b[1] - a[1];
  if (ax * ax + ay * ay < 400) {
    ax = -frameWidth / 2;
    ay = 0;
  }
  return { open, ax, ay, length2: ax * ax + ay * ay, moved: false };
}

/** 누른 곳에서 (dx, dy)px 끈 뒤의 열린 몫 목표 */
export function windowDragTarget(drag: WindowDrag, dx: number, dy: number): number {
  return drag.open + (dx * drag.ax + dy * drag.ay) / drag.length2;
}
