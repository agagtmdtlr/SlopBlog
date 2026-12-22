import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * 전자 키보드 콘텐츠의 튜닝 값 (docs/content/keyboard.md). 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다.
 * 건반 배치(음 수, 크기, 계단 높이)와 공이 나는 시간·중력은 놀이 규칙이라 `keys.ts`·`balls.ts`에 둔다. GPU와 DOM에 의존하지 않는다.
 */
export const KEYBOARD_TUNING = defineTuning(
  'keyboard',
  'src/content/keyboard/tuning.json',
  {
    look: {
      label: '색',
      params: {
        white: { type: 'color', default: [0.96, 0.95, 0.91], space: 'srgb', label: '흰 건반' },
        black: { type: 'color', default: [0.13, 0.13, 0.15], space: 'srgb', label: '검은 건반' },
        pressedMix: { type: 'number', default: 0.55, min: 0, max: 1, step: 0.01, label: '맞은 건반이 공 색으로 물드는 세기' },
        body: { type: 'color', default: [0.27, 0.3, 0.36], space: 'srgb', label: '받침' },
        pressDepth: { type: 'number', default: 0.22, min: 0, max: 1, step: 0.01, label: '맞을 때 내려가는 깊이' },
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
      label: '배경과 빛',
      params: {
        background: { type: 'color', default: [0.12, 0.13, 0.17], space: 'srgb', label: '배경 색' },
        lightDirection: { type: 'vec3', default: [-0.35, 0.9, 0.45], min: -1, max: 1, label: '빛 방향' },
        fovDegrees: { type: 'number', default: 40, min: 20, max: 80, step: 1, label: '세로 시야각(도)' },
        pitchDegrees: { type: 'number', default: 38, min: 10, max: 85, step: 1, label: '내려다보는 각(도)' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md)
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'look.body', group: '색', label: '받침' },
      { ref: 'ball.color', group: '색', label: '공 색' },
      { ref: 'look.white', group: '색', label: '흰 건반' },
      { ref: 'look.black', group: '색', label: '검은 건반' },
    ],
  },
);

export const TUNED = KEYBOARD_TUNING.values;
