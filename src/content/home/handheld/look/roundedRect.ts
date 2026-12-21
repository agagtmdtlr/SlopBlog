/** 둥근 네모 윤곽을 그릴 길 (three `Shape`·`Path`와 `lib/geometry`의 `Shape`·`Path`가 모두 맞는다) */
export interface PathTracer {
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): unknown;
}

/**
 * 가운데가 원점인 둥근 네모 (위에서 본 모양, 모서리는 2차 곡선). 게임패드·멀티탭 판이 함께 쓴다 (three 없음).
 * 모서리 반지름 `r`은 너비·깊이의 반보다 작아야 한다.
 */
export function traceRoundedRect(target: PathTracer, width: number, depth: number, r: number): void {
  const x = -width / 2;
  const y = -depth / 2;
  target.moveTo(x + r, y);
  target.lineTo(x + width - r, y);
  target.quadraticCurveTo(x + width, y, x + width, y + r);
  target.lineTo(x + width, y + depth - r);
  target.quadraticCurveTo(x + width, y + depth, x + width - r, y + depth);
  target.lineTo(x + r, y + depth);
  target.quadraticCurveTo(x, y + depth, x, y + depth - r);
  target.lineTo(x, y + r);
  target.quadraticCurveTo(x, y, x + r, y);
}
