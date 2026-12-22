import { defineTuning } from '../../../lib/tuning';
import { LENS_DISTORTION_PARAMS } from '../../../lib/shading/post/passes/lensDistortion/params';
import { LENS_FLARE_PARAMS } from '../../../lib/shading/post/passes/lensFlare/params';
import { BLOOM_PARAMS } from '../../../lib/shading/post/passes/bloom/params';
import { FILM_LOOK_PARAMS } from '../../../lib/shading/post/passes/filmLook/params';
import { passChainParam, type PassModuleName } from '../../../lib/shading/post/passes/modules';
import saved from './tuning.json';

/** 홀로그램 들판 체인에 넣을 수 있는 스크린 패스. 모두 튜닝 값만으로 돈다. */
export const HOLO_PASS_OPTIONS: readonly PassModuleName[] = ['lensFlare', 'bloom', 'lensDistortion', 'filmLook'];

/**
 * 홀로그램 들판의 튜닝 값 (docs/content/spheres.md "홀로그램 들판"). 배치(개체 수·무리·모양)는 구체 들판의 `field` 값을 그대로 쓴다.
 * GPU와 DOM에 의존하지 않는다.
 */
export const HOLO_TUNING = defineTuning(
  'holo',
  'src/content/spheres/holo/tuning.json',
  {
    environment: {
      label: '환경',
      params: {
        lightDirection: { type: 'vec3', default: [0.45, 0.8, 0.35], min: -1, max: 1, label: '빛 방향', help: '반짝임이 생기는 직사광 방향', group: '빛' },
        lightColor: { type: 'color', default: [1.3, 1.25, 1.3], space: 'linear', label: '빛 색', group: '빛' },
        background: { type: 'color', default: [0.0, 0.0, 0.01], space: 'srgb', label: '배경·안개 색', help: '화면 출력값(sRGB). 먼 개체가 이 색으로 녹아든다', group: '안개와 시야' },
        fogNear: { type: 'number', default: 80, min: 0, max: 1000, step: 1, label: '안개 시작', group: '안개와 시야' },
        fogFar: { type: 'number', default: 420, min: 10, max: 2000, step: 1, label: '안개 끝', help: '시야 끝(far)보다 가까워야 잘리는 것이 안 보인다', group: '안개와 시야' },
        far: { type: 'number', default: 450, min: 50, max: 2000, step: 1, label: '시야 끝', help: '카메라 먼 면이자 컬링 거리', group: '안개와 시야' },
        fovDegrees: { type: 'number', default: 70, min: 30, max: 110, step: 1, label: '세로 시야각(도)', group: '안개와 시야' },
      },
    },
    holo: {
      label: '홀로그램 재질',
      files: ['graphics/gpu/holoTypes.ts'],
      shared: ['environment.lightDirection', 'environment.lightColor'],
      params: {
        rippleScale: { type: 'number', default: 0.6, min: 0.05, max: 6, step: 0.01, label: '물결 촘촘함', help: '월드 한 단위에 물결 몇 개', group: '물결' },
        rippleDepth: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.01, label: '구김 세기', group: '물결' },
        rippleFlow: { type: 'number', default: 0.4, min: 0, max: 4, step: 0.01, label: '흐르는 빠르기', group: '물결' },
        filmAngle: { type: 'number', default: 1.6, min: 0, max: 6, step: 0.01, label: '각도 무지개', help: '가운데에서 가장자리로 색 고리가 도는 바퀴 수', group: '무지개빛' },
        filmRipple: { type: 'number', default: 0.35, min: 0, max: 2, step: 0.01, label: '물결 무지개', help: '물결 높이가 색을 미는 몫', group: '무지개빛' },
        filmSaturation: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: '색 짙기', help: '0이면 은빛 크롬', group: '무지개빛' },
        filmSilver: { type: 'color', default: [0.8, 0.82, 0.86], space: 'linear', label: '은빛', group: '무지개빛' },
        envIntensity: { type: 'number', default: 0.95, min: 0, max: 4, step: 0.01, label: '반사 밝기', group: '반사' },
        envStripes: { type: 'number', default: 3, min: 0, max: 20, step: 0.1, label: '반사 빛 띠', help: '반사 속 비스듬한 빛 띠의 촘촘함', group: '반사' },
        diffuse: { type: 'number', default: 0.08, min: 0, max: 1, step: 0.01, label: '확산광', group: '반사' },
        specPower: { type: 'number', default: 280, min: 4, max: 2000, step: 1, label: '반짝임 날카로움', group: '반짝임' },
        specIntensity: { type: 'number', default: 10, min: 0, max: 40, step: 0.1, label: '반짝임 세기', help: '흰색으로 포화해야 렌즈 플레어가 고른다', group: '반짝임' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(HOLO_PASS_OPTIONS, ['lensFlare', 'bloom']),
      },
    },
    lensFlare: {
      label: '렌즈 플레어 (스크린 패스)',
      files: ['../../../lib/shading/post/node/passes/lensFlare.ts'],
      params: LENS_FLARE_PARAMS,
    },
    bloom: {
      label: '블룸 (스크린 패스)',
      files: ['../../../lib/shading/post/node/passes/bloom.ts'],
      params: BLOOM_PARAMS,
    },
    lensDistortion: {
      label: '렌즈 왜곡 (스크린 패스)',
      files: ['../../../lib/shading/post/node/passes/lensDistortion.ts'],
      params: LENS_DISTORTION_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../../lib/shading/post/node/passes/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 홀로그램 무지개빛과 번짐
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'environment.lightColor', group: '빛', label: '빛 색' },
      { ref: 'holo.envIntensity', group: '둘레 빛', label: '반사 밝기' },
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'holo.filmSaturation', group: '색', label: '무지개빛 짙기' },
      { ref: 'bloom.intensity', group: '후처리', label: '블룸 세기' },
      { ref: 'lensFlare.intensity', group: '후처리', label: '렌즈 플레어 세기' },
      { ref: 'filmLook.grain', group: '후처리', label: '필름 그레인' },
    ],
  },
);

export const TUNED = HOLO_TUNING.values;
