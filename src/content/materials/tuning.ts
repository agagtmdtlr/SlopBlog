import { defineTuning } from '../../lib/tuning';
import { BLOOM_PARAMS } from '../../lib/shading/post/passes/bloom/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import saved from './tuning.json';

/** 재질 격자 체인에 넣을 수 있는 스크린 패스 */
export const MATERIALS_PASS_OPTIONS: readonly PassModuleName[] = ['bloom'];

/**
 * 재질 격자 씬의 튜닝 값 (docs/content/materials.md). 재질마다의 색·세기는 셰이더 파일의 상수고, 여기에는 빛과 후처리만 둔다.
 * GPU와 DOM에 의존하지 않는다.
 */
export const MATERIALS_TUNING = defineTuning(
  'materials',
  'src/content/materials/tuning.json',
  {
    environment: {
      label: '빛과 배경',
      params: {
        lightDirection: { type: 'vec3', default: [-0.35, 0.6, 0.7], min: -1, max: 1, label: '빛 방향', help: '표면에서 해를 향하는 방향' },
        background: { type: 'color', default: [0, 0, 0], space: 'srgb', label: '배경 색' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(MATERIALS_PASS_OPTIONS, ['bloom']),
      },
    },
    bloom: {
      label: '블룸 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/bloom.ts'],
      params: BLOOM_PARAMS,
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 재질 격자의 빛과 번짐
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'bloom.intensity', group: '후처리', label: '블룸 세기' },
      { ref: 'bloom.threshold', group: '후처리', label: '블룸 문턱' },
    ],
  },
);

export const TUNED = MATERIALS_TUNING.values;
