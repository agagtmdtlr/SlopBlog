/**
 * 메인 페이지 그림 코드가 함께 쓰는 캔버스 도우미 (three 없음). 소품 파일마다 되풀이하던 캔버스 만들기·글꼴 묶음·움직임 줄이기 설정을 한곳에 모았다.
 * three 길과 gpu 길이 같은 그림을 그리도록 그림 코드는 여기와 `lib/math`·`lib/texture`의 three 없는 도우미만 쓴다.
 */

/** 크기를 정한 빈 `<canvas>`. 높이를 비우면 정사각이다 */
export function newCanvas(width: number, height: number = width): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** 소품 그림이 쓰는 글꼴 묶음 (같은 글꼴을 파일마다 따로 적던 것) */
export const FONT_STACKS = {
  /** 달력·키보드 글자 */
  helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  /** 굵은 스티커 제목 */
  heavy: '"Arial Black", "Arial Bold", "Helvetica Neue", Arial, sans-serif',
  round: '"Trebuchet MS", Verdana, sans-serif',
  mono: '"Courier New", Courier, monospace',
  serif: 'Georgia, "Times New Roman", Times, serif',
  /** 손글씨 (스티커·메모지) */
  hand: '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive',
  /** 마커 손글씨 (카세트 라벨·세계 지도) */
  marker: '"Segoe Print", "Bradley Hand", "Marker Felt", "Comic Sans MS", cursive',
} as const;

/** 브라우저가 움직임 줄이기를 바라는지 (`prefers-reduced-motion`) */
export const prefersReducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
