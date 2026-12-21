import { defineTuning } from '../../lib/tuning';
import type { ColorParam } from '../../lib/tuning/schema';
import saved from './tuning.json';

/**
 * 거인의 손 씬의 튜닝 값 (docs/content/giantHand.md, docs/tools/editor.md).
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다. GPU와 DOM에 의존하지 않는다.
 */
const color = (label: string, value: [number, number, number]): ColorParam => ({ type: 'color', default: value, space: 'srgb', label });

export const GIANT_HAND_TUNING = defineTuning(
  'giant-hand',
  'src/content/giant-hand/tuning.json',
  {
    blockout: {
      label: '큐브 배치',
      files: ['../../lib/shading/styles/toon/toonNodeMaterial.ts'],
      params: {
        sky: color('하늘 색', [0.94, 0.93, 0.83]),
        grass: color('풀밭', [0.42, 0.52, 0.22]),
        mountain: color('산비탈', [0.48, 0.5, 0.53]),
        water: color('연못 물', [0.19, 0.42, 0.58]),
        skin: color('손', [0.79, 0.64, 0.55]),
        nail: color('손톱', [0.69, 0.48, 0.45]),
        coat: color('외투', [0.64, 0.52, 0.28]),
        patch: color('덧댄 천', [0.78, 0.74, 0.66]),
        hair: color('머리', [0.38, 0.19, 0.12]),
        boot: color('장화', [0.38, 0.2, 0.14]),
        skirt: color('치마', [0.2, 0.24, 0.36]),
        bird: color('새', [0.97, 0.97, 0.95]),
        rock: color('돌', [0.62, 0.62, 0.6]),
        rib: color('바위 결', [0.6, 0.61, 0.62]),
        moss: color('이끼', [0.35, 0.47, 0.17]),
        farMountain: color('먼 산', [0.45, 0.55, 0.62]),
        edge: color('모서리 선', [0.14, 0.13, 0.12]),
        lightDirection: { type: 'vec3', default: [0.6, 0.7, 0.35], min: -1, max: 1, label: '빛 방향', apply: 'reload' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 원화 블록 색과 빛
    look: [
      { ref: 'blockout.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'blockout.sky', group: '색', label: '하늘 색' },
      { ref: 'blockout.grass', group: '색', label: '풀밭' },
      { ref: 'blockout.mountain', group: '색', label: '산비탈' },
      { ref: 'blockout.water', group: '색', label: '연못 물' },
      { ref: 'blockout.skin', group: '색', label: '손' },
      { ref: 'blockout.coat', group: '색', label: '외투' },
      { ref: 'blockout.edge', group: '색', label: '모서리 선' },
    ],
  },
);

export const TUNED = GIANT_HAND_TUNING.values;
