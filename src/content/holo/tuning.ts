import { defineTuning } from '../../lib/tuning';
import { LENS_DISTORTION_PARAMS } from '../../lib/shading/post/passes/lensDistortion/params';
import { LENS_FLARE_PARAMS } from '../../lib/shading/post/passes/lensFlare/params';
import { BLOOM_PARAMS } from '../../lib/shading/post/passes/bloom/params';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import saved from './tuning.json';

/** 홀로그래피 천 체인에 넣을 수 있는 스크린 패스. 모두 튜닝 값만으로 돈다. */
export const HOLO_PASS_OPTIONS: readonly PassModuleName[] = ['bloom', 'lensFlare', 'lensDistortion', 'filmLook'];

/**
 * 홀로그래피 천의 튜닝 값 (docs/content/holo.md). GPU와 DOM에 의존하지 않는다.
 * 천의 점 수·크기와 손의 세기는 놀이 규칙이라 `objects/cloth.ts`에 둔다.
 */
export const HOLO_TUNING = defineTuning(
  'holo',
  'src/content/holo/tuning.json',
  {
    environment: {
      label: '환경',
      params: {
        lightDirection: { type: 'vec3', default: [0.6, 0.55, 0.3], min: -1, max: 1, label: '빛 방향', help: '그림자와 반짝임이 생기는 직사광 방향', group: '빛' },
        lightColor: { type: 'color', default: [1.3, 1.25, 1.3], space: 'linear', label: '빛 색', group: '빛' },
        background: { type: 'color', default: [0.01, 0.01, 0.016], space: 'srgb', label: '배경 색', help: '화면 출력값(sRGB). 먼 바닥이 이 색으로 녹아든다', group: '빛' },
        cameraPosition: { type: 'vec3', default: [0.12, 1.42, 1.3], min: -5, max: 5, label: '카메라 자리', help: '바닥 천의 일부만 가까이 본다', group: '카메라' },
        cameraTarget: { type: 'vec3', default: [0, 0, -0.12], min: -5, max: 5, label: '바라보는 점', group: '카메라' },
        fovDegrees: { type: 'number', default: 38, min: 15, max: 90, step: 1, label: '세로 시야각(도)', group: '카메라' },
        sway: { type: 'number', default: 0.05, min: 0, max: 0.3, step: 0.005, label: '카메라 흔들림', help: '아주 느리게 흔들려 빛깔이 살아 움직인다', group: '카메라' },
      },
    },
    holo: {
      label: '홀로그래피 천',
      files: ['graphics/gpu/holoTypes.ts'],
      shared: ['environment.lightDirection', 'environment.lightColor'],
      params: {
        rippleScale: { type: 'number', default: 12, min: 0.5, max: 60, step: 0.1, label: '물결 촘촘함', help: '천 한 변에 깔리는 물결의 촘촘함', group: '물결' },
        rippleDepth: { type: 'number', default: 0.02, min: 0, max: 0.1, step: 0.001, label: '물결 구김', group: '물결' },
        rippleFlow: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.01, label: '물결 흐르는 빠르기', group: '물결' },
        filmRipple: { type: 'number', default: 0.35, min: 0, max: 2, step: 0.01, label: '물결 무지개', help: '물결 높이가 색을 미는 몫', group: '무지개빛' },
        weaveScale: { type: 'number', default: 360, min: 20, max: 800, step: 1, label: '결 촘촘함', help: '천 한 변에 실 몇 가닥', group: '결' },
        weaveDepth: { type: 'number', default: 0.0004, min: 0, max: 0.01, step: 0.0001, label: '결 깊이', group: '결' },
        filmAngle: { type: 'number', default: 1.6, min: 0, max: 6, step: 0.01, label: '각도 무지개', help: '정면에서 비스듬히 볼수록 색 고리가 도는 바퀴 수', group: '무지개빛' },
        filmFold: { type: 'number', default: 2.5, min: 0, max: 6, step: 0.01, label: '주름 무지개', help: '접힌 비탈이 기운 만큼 색을 미는 몫', group: '무지개빛' },
        filmSpread: { type: 'number', default: 0.15, min: 0, max: 4, step: 0.01, label: '자리 무지개', help: '바닥 자리를 따라 색이 바뀌는 몫', group: '무지개빛' },
        filmFlow: { type: 'number', default: 0.04, min: 0, max: 0.5, step: 0.005, label: '흐르는 빠르기', group: '무지개빛' },
        filmSaturation: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: '색 짙기', help: '0이면 은빛', group: '무지개빛' },
        filmSilver: { type: 'color', default: [0.8, 0.82, 0.86], space: 'linear', label: '은빛', group: '무지개빛' },
        envIntensity: { type: 'number', default: 0.8, min: 0, max: 4, step: 0.01, label: '반사 밝기', group: '반사' },
        envStripes: { type: 'number', default: 3, min: 0, max: 20, step: 0.1, label: '반사 빛 띠', help: '반사 속 비스듬한 빛 띠의 촘촘함', group: '반사' },
        shadowReflect: { type: 'number', default: 0.45, min: 0, max: 1, step: 0.01, label: '그늘 속 반사', help: '그림자 안에서 남는 반사 몫', group: '반사' },
        diffuse: { type: 'number', default: 0.1, min: 0, max: 1, step: 0.01, label: '확산광', group: '반사' },
        specPower: { type: 'number', default: 280, min: 4, max: 2000, step: 1, label: '반짝임 날카로움', group: '반짝임' },
        sparkleScale: { type: 'number', default: 180, min: 50, max: 2000, step: 1, label: '반짝이 촘촘함', help: '천 한 변에 반짝이 칸 몇 개', group: '반짝임' },
        sparkleAmount: { type: 'number', default: 0.03, min: 0, max: 0.5, step: 0.005, label: '반짝이 양', help: '반짝일 수 있는 칸의 몫', group: '반짝임' },
        sparkleIntensity: { type: 'number', default: 12, min: 0, max: 60, step: 0.1, label: '반짝이 세기', help: '흰색으로 포화해야 렌즈 플레어가 고른다', group: '반짝임' },
        specIntensity: { type: 'number', default: 10, min: 0, max: 40, step: 0.1, label: '반짝임 세기', help: '흰색으로 포화해야 렌즈 플레어가 고른다', group: '반짝임' },
      },
    },
    floor: {
      label: '바닥',
      files: ['graphics/gpu/holoTypes.ts'],
      shared: ['environment.lightDirection', 'environment.lightColor', 'environment.background'],
      params: {
        color: { type: 'color', default: [0.025, 0.025, 0.032], space: 'linear', label: '바닥 색', group: '바닥' },
        ambient: { type: 'number', default: 0.25, min: 0, max: 2, step: 0.01, label: '둘레 빛', help: '그림자 속 바닥 밝기', group: '바닥' },
        grain: { type: 'number', default: 0.12, min: 0, max: 0.5, step: 0.01, label: '얼룩 세기', group: '바닥' },
        grainScale: { type: 'number', default: 300, min: 10, max: 2000, step: 1, label: '얼룩 촘촘함', group: '바닥' },
        fadeNear: { type: 'number', default: 2.2, min: 0, max: 20, step: 0.1, label: '녹아들기 시작', help: '카메라에서 이 거리부터 배경 색으로', group: '바닥' },
        fadeFar: { type: 'number', default: 4.5, min: 0.5, max: 40, step: 0.1, label: '녹아들기 끝', group: '바닥' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(HOLO_PASS_OPTIONS, ['lensFlare', 'bloom']),
      },
    },
    bloom: {
      label: '블룸 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/bloom.ts'],
      params: BLOOM_PARAMS,
    },
    lensFlare: {
      label: '렌즈 플레어 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/lensFlare.ts'],
      params: LENS_FLARE_PARAMS,
    },
    lensDistortion: {
      label: '렌즈 왜곡 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/lensDistortion.ts'],
      params: LENS_DISTORTION_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 무지개빛과 빛
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'environment.lightColor', group: '빛', label: '빛 색' },
      { ref: 'holo.envIntensity', group: '둘레 빛', label: '반사 밝기' },
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'holo.filmSaturation', group: '색', label: '무지개빛 짙기' },
      { ref: 'holo.filmFold', group: '색', label: '주름 무지개' },
      { ref: 'holo.rippleFlow', group: '색', label: '물결 흐름' },
      { ref: 'bloom.intensity', group: '후처리', label: '블룸 세기' },
      { ref: 'lensFlare.intensity', group: '후처리', label: '렌즈 플레어 세기' },
    ],
  },
);

export const TUNED = HOLO_TUNING.values;
