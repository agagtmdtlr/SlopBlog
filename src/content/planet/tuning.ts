import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/** 작은 행성 씬의 튜닝 값 (docs/content/planet.md). 땅 높이는 `terrain.json`(편집기 지형 탭)에 있다. GPU와 DOM에 의존하지 않는다 */
export const PLANET_TUNING = defineTuning(
  'planet',
  'src/content/planet/tuning.json',
  {
    light: {
      label: '빛과 배경',
      params: {
        sunDirection: { type: 'vec3', default: [0.55, 0.45, 0.7], min: -1, max: 1, label: '해 방향' },
        sunColor: { type: 'color', default: [1, 0.92, 0.8], space: 'linear', label: '해 색' },
        sunStrength: { type: 'number', default: 2.2, min: 0, max: 8, step: 0.05, label: '해 세기' },
        sky: { type: 'color', default: [0.42, 0.5, 0.72], space: 'linear', label: '해 쪽 둘레 빛' },
        ground: { type: 'color', default: [0.05, 0.05, 0.1], space: 'linear', label: '밤 쪽 둘레 빛' },
        ambient: { type: 'number', default: 0.45, min: 0, max: 3, step: 0.05, label: '둘레 빛 세기' },
        background: { type: 'color', default: [0.06, 0.07, 0.12], space: 'srgb', label: '배경 색' },
      },
    },
    terrain: {
      label: '땅 색',
      files: ['shaders/terrainColor.ts'],
      params: {
        sand: { type: 'color', default: [0.78, 0.66, 0.42], space: 'linear', label: '모래', group: '색' },
        grass: { type: 'color', default: [0.2, 0.42, 0.12], space: 'linear', label: '풀', group: '색' },
        forest: { type: 'color', default: [0.08, 0.24, 0.07], space: 'linear', label: '높은 풀', group: '색' },
        rock: { type: 'color', default: [0.36, 0.31, 0.27], space: 'linear', label: '바위', group: '색' },
        snow: { type: 'color', default: [0.92, 0.93, 0.96], space: 'linear', label: '눈', group: '색' },
        beach: { type: 'number', default: 0.012, min: 0, max: 0.1, step: 0.001, label: '모래톱 높이 (해수면 위)', group: '높이 띠' },
        forestLine: { type: 'number', default: 0.07, min: 0, max: 0.25, step: 0.002, label: '높은 풀이 되는 높이', group: '높이 띠' },
        rockLine: { type: 'number', default: 0.13, min: 0, max: 0.25, step: 0.002, label: '바위가 되는 높이', group: '높이 띠' },
        snowLine: { type: 'number', default: 0.19, min: 0, max: 0.3, step: 0.002, label: '눈이 덮는 높이', group: '높이 띠' },
        blend: { type: 'number', default: 0.012, min: 0.001, max: 0.06, step: 0.001, label: '띠 사이 번짐', group: '높이 띠' },
        cliff: { type: 'number', default: 0.82, min: 0, max: 1, step: 0.01, label: '바위가 드러나는 기울기 (1이 평지)', group: '높이 띠' },
        roughness: { type: 'number', default: 0.85, min: 0.04, max: 1, step: 0.01, label: '거칠기' },
      },
    },
    sea: {
      label: '바다',
      params: {
        // 처음 땅(높이 0)과 겹쳐 깜빡이지 않게 조금 아래에 둔다. 땅을 내리면 바다가 드러난다
        level: { type: 'number', default: -0.02, min: -0.25, max: 0.25, step: 0.002, label: '해수면 (바탕 반지름에서)' },
        color: { type: 'color', default: [0.04, 0.18, 0.34], space: 'linear', label: '색' },
        roughness: { type: 'number', default: 0.18, min: 0.04, max: 1, step: 0.01, label: '거칠기' },
        opacity: { type: 'number', default: 0.82, min: 0.1, max: 1, step: 0.01, label: '불투명도', apply: 'rebuild' },
        visible: { type: 'bool', default: true, label: '보이기' },
      },
    },
    camera: {
      label: '구도',
      params: {
        fovDegrees: { type: 'number', default: 30, min: 8, max: 60, step: 0.5, label: '세로 시야각(도)' },
      },
    },
  },
  saved,
);

export const TUNED = PLANET_TUNING.values;
