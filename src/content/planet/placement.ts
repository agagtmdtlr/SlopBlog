import { readLayout, sphereSpace, type KindSpec, type SpaceDef } from '../../lib/sceneObjects';
import LAYOUT_DATA from './layout.json';

/**
 * 행성 표면에 손으로 놓는 소품의 종류와 놓이는 곳 (배치 파일 `layout.json`, docs/content/planet/objects.md "소품").
 * 2026-12-21 사용자 결정: 숲은 자동으로 자라고 건물은 손으로 놓는다. 자리는 위도·경도·방향(도)이고 높이는 그 자리 땅을 따른다.
 * GPU와 DOM에 의존하지 않는다.
 */

/** 크기만 고르는 소품 (나무·집·등대): 1이 기본 크기 */
export interface SizeShape {
  readonly size: number;
}
/** 바위: 크기와 모양 씨앗 */
export interface RockShape extends SizeShape {
  readonly seed: number;
}

const size = (raw: Record<string, unknown>, where: string): number => {
  const value = raw.size ?? 1;
  if (typeof value !== 'number' || !(value >= 0.2 && value <= 4)) throw new Error(`${where}.size: 0.2~4여야 한다`);
  return value;
};
const sized = (label: string, help: string): KindSpec<SizeShape> => ({
  label,
  help,
  params(raw, where) {
    const extra = Object.keys(raw).filter((key) => key !== 'size');
    if (extra.length > 0) throw new Error(`${where}: 모르는 모양 값 ${extra.join(', ')}`);
    return { size: size(raw, where) };
  },
});

export const KIND_SPECS = {
  house: sized('작은 집', '그 자리 땅에 앉는다. 방향은 지붕 마루 방향'),
  lighthouse: sized('등대', '바닷가에 두면 좋다'),
  pine: sized('뾰족한 나무', '숲은 저절로 자라고, 이것은 손으로 놓는 한 그루다'),
  roundTree: sized('둥근 나무', '숲은 저절로 자라고, 이것은 손으로 놓는 한 그루다'),
  rock: {
    label: '바위',
    help: '씨앗이 모양을 정한다',
    params(raw, where) {
      const extra = Object.keys(raw).filter((key) => key !== 'size' && key !== 'seed');
      if (extra.length > 0) throw new Error(`${where}: 모르는 모양 값 ${extra.join(', ')}`);
      const seed = raw.seed ?? 1;
      if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0) throw new Error(`${where}.seed: 0 이상 정수여야 한다`);
      return { size: size(raw, where), seed };
    },
  } satisfies KindSpec<RockShape>,
} as const;

/**
 * 편집기가 끄는 구 (가운데·반지름). 땅은 바탕 반지름 1에서 오르내리므로 땅 높이의 가운데쯤인 1.02로 둔다.
 * 끄는 점이 실제 땅과 조금 어긋나도 소품은 자리의 땅 높이에 앉는다
 */
export const EDIT_SPHERE = { center: [0, 0, 0] as [number, number, number], radius: 1.02 };

export const SPACES: Readonly<Record<'surface', SpaceDef>> = {
  surface: sphereSpace({ sphere: () => EDIT_SPHERE }),
};

export const LAYOUT_FILE = 'src/content/planet/layout.json';
export const LAYOUT = readLayout(LAYOUT_DATA, { kinds: KIND_SPECS, spaces: SPACES });
