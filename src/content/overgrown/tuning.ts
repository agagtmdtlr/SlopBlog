import { layoutPage } from '../../lib/sceneObjects';
import { BLOOM_PARAMS } from '../../lib/shading/post/passes/bloom/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import { SSAO_PARAMS } from '../../lib/shading/post/passes/ssao/params';
import { defineTuning } from '../../lib/tuning';
import { KIND_SPECS, LAYOUT, LAYOUT_FILE, SPACES } from './placement';
import saved from './tuning.json';

export const OVERGROWN_PASS_OPTIONS: readonly PassModuleName[] = ['ssao', 'bloom'];

/** 이끼 낀 게임기 씬의 튜닝 값 (docs/content/overgrown.md). 큰 오브제의 자리는 `layout.json`에 있다. GPU와 DOM에 의존하지 않는다 */
export const OVERGROWN_TUNING = defineTuning(
  'overgrown',
  'src/content/overgrown/tuning.json',
  {
    light: {
      label: '빛과 배경',
      params: {
        sunDirection: { type: 'vec3', default: [0.3, 0.75, 0.5], min: -1, max: 1, label: '해 방향' },
        sunColor: { type: 'color', default: [1, 0.93, 0.82], space: 'linear', label: '해 색' },
        sunStrength: { type: 'number', default: 1.75, min: 0, max: 8, step: 0.05, label: '해 세기' },
        sky: { type: 'color', default: [0.52, 0.62, 0.8], space: 'linear', label: '하늘빛' },
        ground: { type: 'color', default: [0.2, 0.24, 0.12], space: 'linear', label: '땅에서 되비친 빛' },
        ambient: { type: 'number', default: 0.55, min: 0, max: 3, step: 0.05, label: '둘레 빛 세기' },
        screenGlow: { type: 'number', default: 0.08, min: 0, max: 2, step: 0.01, label: '액정이 앞을 비추는 세기' },
        background: { type: 'color', default: [0.135, 0.1, 0.115], space: 'srgb', label: '배경 색' },
      },
    },
    wind: {
      label: '바람',
      files: ['graphics/gpu/overgrownTypes.ts'],
      params: { strength: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.05, label: '세기' } },
    },
    weather: {
      label: '이끼와 얼룩',
      files: ['graphics/gpu/overgrownTypes.ts'],
      params: { moss: { type: 'number', default: 1, min: 0, max: 1, step: 0.05, label: '짙기' } },
    },
    camera: {
      label: '구도',
      params: {
        fovDegrees: { type: 'number', default: 22, min: 8, max: 60, step: 0.5, label: '세로 시야각(도)' },
      },
    },
    objects: layoutPage({ file: LAYOUT_FILE, layout: LAYOUT, kinds: KIND_SPECS, spaces: SPACES, label: '오브젝트 배치' }),
    post: { label: '후처리 순서 (스크린 패스)', params: { chain: passChainParam(OVERGROWN_PASS_OPTIONS, ['ssao', 'bloom']) } },
    ssao: { label: '둘레 빛 가림 (스크린 패스)', files: ['../../lib/shading/post/node/passes/ssao.ts'], params: SSAO_PARAMS },
    bloom: { label: '블룸 (스크린 패스)', files: ['../../lib/shading/post/node/passes/bloom.ts'], params: BLOOM_PARAMS },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 이끼 낀 게임기 섬의 햇빛과 이끼
    look: [
      { ref: 'light.sunDirection', group: '빛', label: '해 방향' },
      { ref: 'light.sunColor', group: '빛', label: '해 색' },
      { ref: 'light.sunStrength', group: '빛', label: '해 세기' },
      { ref: 'light.screenGlow', group: '빛', label: '액정 빛' },
      { ref: 'light.ambient', group: '둘레 빛', label: '둘레 빛 세기' },
      { ref: 'light.sky', group: '둘레 빛', label: '하늘빛' },
      { ref: 'light.background', group: '색', label: '배경 색' },
      { ref: 'weather.moss', group: '색', label: '이끼 덮임' },
      { ref: 'ssao.intensity', group: '그림자', label: '구석 그늘 (SSAO)' },
      { ref: 'bloom.intensity', group: '후처리', label: '블룸 세기' },
    ],
  },
);

export const TUNED = OVERGROWN_TUNING.values;
