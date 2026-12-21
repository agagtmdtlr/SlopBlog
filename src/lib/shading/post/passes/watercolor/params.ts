import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 수채화 모듈의 튜닝 값 (GPU 없이 읽는다, docs/lib/screenPass.md "모듈"). 2026-12-21 사용자 결정: 작은 행성은
 * "사실적인 표면보다 코지한 스타일(water color)". 어느 콘텐츠에나 더할 수 있는 공용 모듈이다.
 * 물감 뭉침(쿠와하라 꼴) → 물감 가장자리 짙어짐 → 그림자 쪽 색 물들임 → 종이 쪽으로 옅게 → 종이 결·물감 가라앉음 차례로 입히고,
 * 화면을 손으로 그린 듯 조금 흔든다. 종이 결은 메인 패스 깊이로 배경에만 입힐 수 있다 (`grainBackgroundOnly`). 픽셀 값은 기준 높이(`unitHeight`, 폭은 16:9) 화면에서의 크기다 (`filmLookUnit`과 같은 단위).
 */
export const WATERCOLOR_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  radius: { type: 'number', default: 3, min: 0, max: 10, step: 0.25, label: '물감 뭉침 (픽셀)', help: '둘레에서 고른 고른 색으로 칠해 붓질 덩어리처럼 보이게 하는 반경. 0이면 끈다', group: '물감' },
  edge: { type: 'number', default: 0.55, min: 0, max: 2, step: 0.05, label: '가장자리 짙어짐', help: '색이 바뀌는 곳에 물감이 고여 짙고 진해지는 세기', group: '물감' },
  edgeWidth: { type: 'number', default: 1.5, min: 0.5, max: 6, step: 0.25, label: '가장자리 폭 (픽셀)', group: '물감' },
  saturation: { type: 'number', default: 0.85, min: 0, max: 2, step: 0.01, label: '채도', help: '1보다 작으면 파스텔처럼 차분하다', group: '색' },
  paper: { type: 'color', default: [0.97, 0.95, 0.9], space: 'srgb', label: '종이 색', group: '색' },
  wash: { type: 'number', default: 0.12, min: 0, max: 0.6, step: 0.01, label: '옅게 (종이 비침)', help: '물감이 얇아 종이 색이 비치는 몫. 밝은 곳일수록 더 비친다', group: '색' },
  shadowTint: { type: 'color', default: [0.42, 0.4, 0.72], space: 'srgb', label: '그림자 색', help: '어두운 곳이 이 색 쪽으로 물든다 (보라·파랑 그림자)', group: '색' },
  shadowTintAmount: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: '그림자 물들임', group: '색' },
  grain: { type: 'number', default: 0.12, min: 0, max: 0.5, step: 0.01, label: '종이 결', help: '종이 섬유 무늬로 밝기가 오르내리는 몫', group: '종이' },
  grainSize: { type: 'number', default: 2.5, min: 0.5, max: 12, step: 0.25, label: '종이 결 크기 (픽셀)', group: '종이' },
  granulation: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: '물감 가라앉음', help: '짙은 물감이 종이 오목한 곳에 가라앉아 얼룩지는 몫', group: '종이' },
  // 2026-12-21 사용자 결정 (작은 행성): "종이 질감은 배경에만 적용해줘"
  grainBackgroundOnly: { type: 'bool', default: true, label: '종이 결은 배경에만', help: '켜면 종이 결·물감 가라앉음을 장면이 그려지지 않은 배경에만 입힌다 (깊이로 가른다)', group: '종이' },
  wobble: { type: 'number', default: 1.2, min: 0, max: 6, step: 0.1, label: '흔들림 (픽셀)', help: '선이 손으로 그은 듯 구불구불한 거리', group: '흔들림' },
  wobbleSize: { type: 'number', default: 40, min: 4, max: 200, step: 1, label: '흔들림 크기 (픽셀)', help: '구불거림 한 번의 길이', group: '흔들림' },
  unitHeight: {
    type: 'number',
    default: 720,
    min: 120,
    max: 2160,
    step: 1,
    label: '기준 높이',
    help: '픽셀 값이 이 높이(폭은 16:9)의 화면 기준이다. 화면이 크면 함께 커진다',
    group: '흔들림',
  },
} as const satisfies Record<string, Param>;

export type WatercolorValues = PageValues<{ label: string; params: typeof WATERCOLOR_PARAMS }>;

/** 쿠와하라 한 쪽의 표본 자리 (반경 1 기준): 가운데에서 그 쪽으로 0·½·1 칸씩 3 × 3. 셰이더와 시험이 같이 쓴다 */
export const WATERCOLOR_SECTOR_TAPS: readonly (readonly [number, number])[] = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => [x, y] as const));

/**
 * 네 쪽 고른 색의 무게 (CPU판, 셰이더와 같은 식): 쪽마다 밝기 분산이 작을수록 크다. 쿠와하라처럼 가장 고른 쪽을 고르되
 * 부드럽게 섞어 쪽 경계에서 깜빡이지 않는다.
 */
export function sectorWeight(variance: number): number {
  return 1 / (1e-4 + variance * variance * 400);
}
