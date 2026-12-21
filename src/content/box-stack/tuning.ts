import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * 상자 쌓기 씬의 튜닝 값 (docs/content/boxStack.md). 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다.
 * 쌓는 모양을 바꾸면 R로 다시 쌓을 때 들어간다. 물리 수치(질량, 마찰, 던지는 빠르기)는 놀이 규칙이라 `world.ts`에 둔다.
 * GPU와 DOM에 의존하지 않는다.
 */
export const BOX_STACK_TUNING = defineTuning(
  'box-stack',
  'src/content/box-stack/tuning.json',
  {
    stack: {
      label: '쌓기',
      params: {
        boxSize: { type: 'number', default: 1, min: 0.3, max: 3, step: 0.05, label: '상자 한 변' },
        pyramidLevels: { type: 'number', default: 6, min: 1, max: 12, step: 1, label: '피라미드 층 수' },
        towerHeight: { type: 'number', default: 10, min: 0, max: 30, step: 1, label: '탑 높이(상자 수)' },
        towerOffset: { type: 'number', default: 6, min: 2, max: 20, step: 0.5, label: '탑이 가운데서 떨어진 거리' },
      },
    },
    look: {
      label: '색',
      params: {
        boxA: { type: 'color', default: [0.93, 0.62, 0.36], space: 'srgb', label: '상자 색 1' },
        boxB: { type: 'color', default: [0.86, 0.45, 0.38], space: 'srgb', label: '상자 색 2' },
        boxC: { type: 'color', default: [0.95, 0.8, 0.5], space: 'srgb', label: '상자 색 3' },
        ball: { type: 'color', default: [0.3, 0.42, 0.62], space: 'srgb', label: '공 색' },
        ground: { type: 'color', default: [0.62, 0.78, 0.5], space: 'srgb', label: '바닥 색' },
      },
    },
    environment: {
      label: '하늘과 빛',
      params: {
        sky: { type: 'color', default: [0.66, 0.82, 0.9], space: 'srgb', label: '하늘 색' },
        sunDirection: { type: 'vec3', default: [0.45, 0.8, 0.4], min: -1, max: 1, label: '해 방향' },
        fovDegrees: { type: 'number', default: 60, min: 30, max: 100, step: 1, label: '세로 시야각(도)' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 상자 쌓기 색과 해
    look: [
      { ref: 'environment.sunDirection', group: '빛', label: '해 방향' },
      { ref: 'environment.sky', group: '색', label: '하늘 색' },
      { ref: 'look.ground', group: '색', label: '바닥 색' },
      { ref: 'look.boxA', group: '색', label: '상자 색 1' },
      { ref: 'look.boxB', group: '색', label: '상자 색 2' },
      { ref: 'look.boxC', group: '색', label: '상자 색 3' },
      { ref: 'look.ball', group: '색', label: '공 색' },
    ],
  },
);

export const TUNED = BOX_STACK_TUNING.values;
