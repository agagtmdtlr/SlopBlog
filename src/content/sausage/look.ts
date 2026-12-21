/**
 * 두 그리기 길(three 길 `SausageLayer`, gpu 길 `SausageGpuScene`)이 같이 쓰는 모양 값 (docs/content/sausage.md). three.js를 쓰지 않는다.
 */

/** 접시의 단면 (반지름, 높이). 캐릭터가 서는 면이 높이 0이다 */
export const PLATE_PROFILE: readonly (readonly [number, number])[] = [[0, 0], [0.62, 0], [0.7, 0.012], [0.92, 0.075], [0.95, 0.072], [0.95, 0.055], [0.72, -0.03], [0.55, -0.05], [0, -0.05]];
/** 접시 테 (반지름 안, 밖)와 그 높이: 기울어진 가장자리에 얹는다 */
export const RIM_PROFILE: readonly (readonly [number, number])[] = [[0.83, 0.053], [0.885, 0.0685]];
export const TABLE_Y = -0.05;
/** 외곽선 껍데기를 뒤로 물리는 거리 (미터): 겨드랑이처럼 접힌 곳에서 잉크가 비치지 않을 만큼 */
export const INK_RECEDE = 0.012;
/** 바퀴 외곽선이 접시에 묻히지 않게 의자를 띄우는 높이 */
export const FLOOR_GAP = 0.008;
/** 얇은 끈과 박음질: 외곽선을 두르면 이중선이 된다 (`tools/blender/gamingChair.py`) */
export const CHAIR_TRIM = 'Chair_Trim_Mesh';
/** 의자에서 도는 부분 (받침은 가만히 있다) */
export const CHAIR_SWIVEL = 'Chair_Swivel';

/** 하이라이트가 붙는 방향 (화면 기준: 왼쪽 위 앞). 캐릭터 시트의 세 방향 모두 왼쪽 위에 있다 */
export const HIGHLIGHT_DIRECTION = [-0.379, 0.558, 0.738] as const;
/** 하이라이트는 머리에만 둔다 (기본 자세의 높이, 미터). 배나 다리의 둥근 곳에는 생기지 않는다 */
export const HIGHLIGHT_ABOVE = 1.044;

/** 외곽선 굵기 (타깃 픽셀): 캐릭터가 선 거리의 미터로 맞춘다. 다가가면 선도 굵어져 시트의 비율이 그대로다 */
export function inkPixels(widthMeters: number, height: number, view: { position: readonly number[]; target: readonly number[]; fovY: number }): number {
  const { position, target, fovY } = view;
  const distance = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
  return (widthMeters * height) / (2 * Math.tan(fovY / 2) * distance);
}
