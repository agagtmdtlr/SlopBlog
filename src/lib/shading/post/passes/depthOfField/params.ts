import type { PageValues, Param } from '../../../../tuning/schema';

/**
 * 피사계 심도 모듈의 튜닝 값 (GPU 없이 읽는다). 초점 구간(가장 가까운·먼 선명한 거리)은 콘텐츠가 매 프레임 `setFocus`로 넣는다.
 * 구간 밖은 구간 끝과의 디옵터(1/거리) 차이에 `aperture` × 화면 높이를 곱한 반지름으로 흐리고, 반지름은 화면 높이의 `maxRadius`까지다.
 */
export const DEPTH_OF_FIELD_PARAMS = {
  enabled: { type: 'bool', default: true, label: '켜기' },
  aperture: { type: 'number', default: 2.2, min: 0, max: 10, step: 0.05, label: '조리개', help: '초점 구간 밖 디옵터 차이 1당 흐림 반지름 (화면 높이에 대한 몫)', group: '흐림' },
  maxRadius: { type: 'number', default: 0.03, min: 0, max: 0.1, step: 0.001, label: '가장 큰 흐림', help: '흐림 반지름의 최대 (화면 높이에 대한 몫)', group: '흐림' },
  samples: { type: 'int', default: 72, min: 8, max: 200, label: '표본 수', help: '흐림을 모으는 보겔 원판 표본 수', group: '품질', apply: 'reload' },
} as const satisfies Record<string, Param>;

export type DepthOfFieldValues = PageValues<{ label: string; params: typeof DEPTH_OF_FIELD_PARAMS }>;

/**
 * 화면 가장자리 흐림의 튜닝 값 (틸트 시프트 렌즈처럼 깊이와 상관없이 가운데에서 멀수록 흐리다). 부드러운 길(`createDepthOfFieldGpu`의 `soft`)만 쓴다.
 * 거리는 화면 가운데가 0, 위아래 끝이 1이다 (세로로 긴 화면은 폭 쪽으로 좁혀 잰다)
 */
export const DEPTH_OF_FIELD_EDGE_PARAMS = {
  edgeBlur: { type: 'number', default: 0, min: 0, max: 0.1, step: 0.001, label: '가장자리 흐림', help: '화면 끝에서 더하는 흐림 반지름 (화면 높이에 대한 몫). 0이면 거리만 따라 흐리다', group: '화면 가장자리' },
  edgeStart: { type: 'number', default: 0.35, min: 0, max: 1.5, step: 0.01, label: '선명한 가운데 크기', help: '화면 가운데에서 이만큼까지는 더 흐리지 않는다 (1이 위아래 끝)', group: '화면 가장자리' },
  edgeWidth: { type: 'number', default: 0.8, min: 0.05, max: 2, step: 0.01, label: '흐려지는 폭', help: '선명한 가운데 끝에서 이만큼 가면 가장자리 흐림이 다 든다', group: '화면 가장자리' },
} as const satisfies Record<string, Param>;

export type DepthOfFieldEdgeValues = PageValues<{ label: string; params: typeof DEPTH_OF_FIELD_EDGE_PARAMS }>;
