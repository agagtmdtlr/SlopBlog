import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * 초원의 기차 씬의 튜닝 값 (docs/content/train.md). 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다.
 * GPU와 DOM에 의존하지 않는다. 카메라와 기차 기본값은 참고 그림의 차체 꼭짓점에 맞춰 계산한 것이다.
 */
export const TRAIN_TUNING = defineTuning(
  'train',
  'src/content/train/tuning.json',
  {
    camera: {
      label: '구도',
      params: {
        position: { type: 'vec3', default: [1.5, 7.4, 5.7], min: -40, max: 40, label: '카메라 자리' },
        pitchDegrees: { type: 'number', default: 24.8, min: 0, max: 80, step: 0.1, label: '내려다보는 각(도)' },
        yawDegrees: { type: 'number', default: 0, min: -60, max: 60, step: 0.1, label: '좌우 각(도, +가 오른쪽)' },
        fovDegrees: { type: 'number', default: 64, min: 20, max: 100, step: 0.5, label: '세로 시야각(도)' },
      },
    },
    train: {
      label: '기차',
      params: {
        width: { type: 'number', default: 2.8, min: 0.5, max: 8, step: 0.05, label: '폭' },
        height: { type: 'number', default: 2.96, min: 0.5, max: 8, step: 0.05, label: '높이' },
        base: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.05, label: '바닥에서 띄운 높이' },
        frontLength: { type: 'number', default: 12.9, min: 2, max: 40, step: 0.1, label: '앞 칸 길이' },
        frontHeadingDegrees: { type: 'number', default: 19.5, min: -60, max: 60, step: 0.1, label: '앞 칸 방향(도)' },
        gap: { type: 'number', default: 1.26, min: 0, max: 6, step: 0.02, label: '칸 사이' },
        rearLength: { type: 'number', default: 16.85, min: 2, max: 40, step: 0.1, label: '뒤 칸 길이' },
        rearHeadingDegrees: { type: 'number', default: 12.5, min: -60, max: 60, step: 0.1, label: '뒤 칸 방향(도)' },
        color: { type: 'color', default: [0.56, 0.6, 0.6], space: 'srgb', label: '차체 색' },
      },
    },
    terrain: {
      label: '지형',
      params: {
        flatRadius: { type: 'number', default: 55, min: 20, max: 200, step: 1, label: '평지 반지름' },
        riseDistance: { type: 'number', default: 150, min: 20, max: 400, step: 1, label: '언덕이 다 솟는 거리' },
        hillHeight: { type: 'number', default: 16, min: 0, max: 60, step: 0.5, label: '언덕 높이' },
        color: { type: 'color', default: [0.62, 0.8, 0.36], space: 'srgb', label: '풀밭 색' },
      },
    },
    environment: {
      label: '하늘과 빛',
      params: {
        sky: { type: 'color', default: [0.42, 0.72, 0.74], space: 'srgb', label: '하늘 색' },
        sunDirection: { type: 'vec3', default: [0.55, 0.75, 0.35], min: -1, max: 1, label: '해 방향' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 초원의 기차 색과 해
    look: [
      { ref: 'environment.sunDirection', group: '빛', label: '해 방향' },
      { ref: 'environment.sky', group: '색', label: '하늘 색' },
      { ref: 'train.color', group: '색', label: '차체 색' },
      { ref: 'terrain.color', group: '색', label: '풀밭 색' },
    ],
  },
);

export const TUNED = TRAIN_TUNING.values;
