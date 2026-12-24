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
        cap: { type: 'color', default: [0.97, 0.6, 0.24], space: 'srgb', label: '버섯 갓' },
        stem: { type: 'color', default: [0.99, 0.96, 0.88], space: 'srgb', label: '버섯 대' },
        gill: { type: 'color', default: [0.93, 0.82, 0.62], space: 'srgb', label: '갓 아래' },
        ground: { type: 'color', default: [0.72, 0.86, 0.33], space: 'srgb', label: '땅' },
        moss: { type: 'color', default: [0.46, 0.66, 0.2], space: 'srgb', label: '이끼 자국' },
        bush: { type: 'color', default: [0.44, 0.65, 0.22], space: 'srgb', label: '덤불' },
        trunk: { type: 'color', default: [0.56, 0.6, 0.26], space: 'srgb', label: '나무줄기' },
        ink: { type: 'color', default: [0.2, 0.3, 0.08], space: 'srgb', label: '테두리 선' },
        inkThickness: { type: 'number', default: 3, min: 0, max: 8, step: 0.1, label: '테두리 두께(픽셀)' },
        pressedMix: { type: 'number', default: 0.7, min: 0, max: 1, step: 0.01, label: '맞은 갓이 공 색으로 물드는 세기' },
        squash: { type: 'number', default: 0.25, min: 0, max: 0.8, step: 0.01, label: '맞을 때 눌리는 정도' },
      },
    },
    ball: {
      label: '공',
      params: {
        color: { type: 'color', default: [0.99, 0.99, 0.96], space: 'srgb', label: '공 색' },
        rainbow: { type: 'number', default: 0.15, min: 0, max: 1, step: 0.01, label: '음높이 무지개 세기' },
        radius: { type: 'number', default: 0.3, min: 0.1, max: 1, step: 0.01, label: '공 반지름' },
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
      label: '배경과 빛',
      params: {
        background: { type: 'color', default: [0.72, 0.86, 0.33], space: 'srgb', label: '배경 색' },
        lightDirection: { type: 'vec3', default: [-0.5, 0.8, 0.45], min: -1, max: 1, label: '해 방향' },
        fovDegrees: { type: 'number', default: 40, min: 20, max: 80, step: 1, label: '세로 시야각(도)' },
        pitchDegrees: { type: 'number', default: 42, min: 10, max: 85, step: 1, label: '내려다보는 각(도)' },
        portraitPitchDegrees: { type: 'number', default: 40, min: 10, max: 89, step: 1, label: '세로 화면에서 내려다보는 각(도)' },
        yawDegrees: { type: 'number', default: 18, min: -60, max: 60, step: 1, label: '가로 화면에서 옆에서 보는 각(도)' },
        fill: { type: 'number', default: 0.88, min: 0.4, max: 1, step: 0.01, label: '버섯이 화면을 채우는 정도' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md)
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '해 방향' },
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'look.ground', group: '색', label: '땅' },
      { ref: 'look.bush', group: '색', label: '덤불' },
      { ref: 'look.cap', group: '색', label: '버섯 갓' },
      { ref: 'look.stem', group: '색', label: '버섯 대' },
      { ref: 'look.ink', group: '색', label: '테두리 선' },
      { ref: 'ball.color', group: '색', label: '공 색' },
    ],
  },
);

export const TUNED = KEYBOARD_TUNING.values;
