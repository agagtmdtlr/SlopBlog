import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * 버섯 초원 건반 콘텐츠의 튜닝 값 (docs/content/keyboard.md). 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다.
 * 버섯 배치(음 수, 크기, 계단 높이)와 공이 나는 시간·중력은 놀이 규칙이라 `keys.ts`·`balls.ts`에 둔다. GPU와 DOM에 의존하지 않는다.
 */
export const KEYBOARD_TUNING = defineTuning(
  'keyboard',
  'src/content/keyboard/tuning.json',
  {
    look: {
      label: '버섯과 숲',
      params: {
        capWhite: { type: 'color', default: [0.88, 0.3, 0.24], space: 'srgb', label: '앞줄 버섯 갓' },
        capBlack: { type: 'color', default: [0.55, 0.36, 0.7], space: 'srgb', label: '뒷줄 버섯 갓' },
        stem: { type: 'color', default: [0.97, 0.93, 0.84], space: 'srgb', label: '버섯 대' },
        gill: { type: 'color', default: [0.86, 0.78, 0.66], space: 'srgb', label: '갓 아래' },
        ground: { type: 'color', default: [0.45, 0.68, 0.33], space: 'srgb', label: '초원 땅' },
        grass: { type: 'color', default: [0.36, 0.6, 0.27], space: 'srgb', label: '풀' },
        leaves: { type: 'color', default: [0.2, 0.45, 0.28], space: 'srgb', label: '나뭇잎' },
        trunk: { type: 'color', default: [0.45, 0.32, 0.22], space: 'srgb', label: '나무줄기' },
        pressedMix: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: '맞은 갓이 공 색으로 물드는 세기' },
        squash: { type: 'number', default: 0.25, min: 0, max: 0.8, step: 0.01, label: '맞을 때 눌리는 정도' },
      },
    },
    ball: {
      label: '공',
      params: {
        color: { type: 'color', default: [1, 0.85, 0.5], space: 'srgb', label: '공 색' },
        rainbow: { type: 'number', default: 0.8, min: 0, max: 1, step: 0.01, label: '음높이 무지개 세기' },
        radius: { type: 'number', default: 0.32, min: 0.1, max: 1, step: 0.01, label: '공 반지름' },
      },
    },
    sound: {
      label: '소리',
      params: {
        volume: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: '음량' },
        brightness: { type: 'number', default: 1.6, min: 0, max: 6, step: 0.05, label: '밝기(FM 깊이)' },
        decaySeconds: { type: 'number', default: 1.8, min: 0.2, max: 6, step: 0.05, label: '울림 길이(초)' },
        releaseSeconds: { type: 'number', default: 0.35, min: 0.02, max: 2, step: 0.01, label: '뗀 뒤 길이(초)' },
      },
    },
    environment: {
      label: '하늘과 빛',
      params: {
        background: { type: 'color', default: [0.62, 0.8, 0.92], space: 'srgb', label: '하늘 색' },
        lightDirection: { type: 'vec3', default: [-0.4, 0.85, 0.5], min: -1, max: 1, label: '해 방향' },
        fovDegrees: { type: 'number', default: 40, min: 20, max: 80, step: 1, label: '세로 시야각(도)' },
        pitchDegrees: { type: 'number', default: 30, min: 10, max: 85, step: 1, label: '내려다보는 각(도)' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md)
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '해 방향' },
      { ref: 'environment.background', group: '색', label: '하늘 색' },
      { ref: 'look.ground', group: '색', label: '초원 땅' },
      { ref: 'look.capWhite', group: '색', label: '앞줄 버섯 갓' },
      { ref: 'look.capBlack', group: '색', label: '뒷줄 버섯 갓' },
      { ref: 'look.stem', group: '색', label: '버섯 대' },
      { ref: 'ball.color', group: '색', label: '공 색' },
    ],
  },
);

export const TUNED = KEYBOARD_TUNING.values;
