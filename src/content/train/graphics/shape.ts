/** 두 길(three `TrainLayer`, gpu `TrainGpuScene`)이 함께 쓰는 지형 판 크기와 툰 값. three.js를 가져오지 않는다 */

/** 지형 판의 한 변, 가운데의 Z, 한 변의 칸 수 */
export const GROUND_SIZE = 1200;
export const GROUND_CENTER_Z = -400;
export const GROUND_SEGMENTS = 240;

/** 차체 툰 음영 */
export const TRAIN_TOON = { shadeEdges: [0.6, 0.3], shadeLevels: [1, 0.74, 0.52], rim: 0 } as const;
/** 풀밭 툰 음영. 먼 언덕의 완만한 비탈이 단계로 갈리도록 경계를 평지의 N·L 가까이에 둔다 */
export const TERRAIN_TOON = { shadeEdges: [0.725, 0.64], shadeLevels: [1, 0.92, 0.85], rim: 0 } as const;
