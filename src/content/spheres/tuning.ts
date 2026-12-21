import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * 구체 들판의 튜닝 값 (docs/tools/editor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다. GPU와 DOM에 의존하지 않는다.
 */
export const SPHERES_TUNING = defineTuning(
  'spheres',
  'src/content/spheres/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        lightDirection: { type: 'vec3', default: [0.45, 0.8, 0.35], min: -1, max: 1, label: '빛 방향', help: '빛이 오는 쪽 (정규화해서 쓴다)', group: '빛' },
        lightColor: { type: 'color', default: [1.25, 1.18, 1.05], space: 'linear', label: '빛 색', group: '빛' },
        skyColor: { type: 'color', default: [0.28, 0.3, 0.42], space: 'linear', label: '위 앰비언트', group: '빛' },
        groundColor: { type: 'color', default: [0.16, 0.1, 0.14], space: 'linear', label: '아래 앰비언트', group: '빛' },
        background: { type: 'color', default: [0.07, 0.06, 0.12], space: 'srgb', label: '배경·안개 색', help: '화면 출력값(sRGB). 먼 구가 이 색으로 녹아든다.', group: '안개와 시야' },
        fogNear: { type: 'number', default: 60, min: 0, max: 1000, step: 1, label: '안개 시작', group: '안개와 시야' },
        fogFar: { type: 'number', default: 420, min: 10, max: 2000, step: 1, label: '안개 끝', help: '시야 끝(far)보다 가까워야 구가 잘려 사라지는 것이 안 보인다.', group: '안개와 시야' },
        far: { type: 'number', default: 450, min: 50, max: 2000, step: 1, label: '시야 끝', help: '카메라 먼 면. 컬링도 이 거리에서 끊는다. 멀수록 그릴 구가 많아진다.', group: '안개와 시야' },
        fovDegrees: { type: 'number', default: 70, min: 30, max: 110, step: 1, label: '세로 시야각(도)', group: '안개와 시야' },
      },
    },
    sphere: {
      label: '구체·도형',
      files: ['shaders/sphere.ts', 'shaders/shape.ts', 'shaders/material.ts', 'shaders/fieldFrame.ts'],
      shared: ['environment.lightDirection', 'environment.background', 'environment.fogNear'],
      params: {
        toonEdges: { type: 'vec2', default: [0.45, 0.05], min: -1, max: 1, step: 0.01, label: '툰 경계', help: '밝음이 시작하는 N·L, 중간이 시작하는 N·L' },
        toonLevels: { type: 'vec3', default: [1, 0.62, 0.3], min: 0, max: 2, step: 0.01, label: '툰 단계 밝기', help: '밝음, 중간, 어두움' },
        rim: { type: 'number', default: 0.35, min: 0, max: 2, step: 0.01, label: '가장자리 빛' },
        rimEdge: { type: 'number', default: 0.62, min: 0, max: 1, step: 0.01, label: '가장자리 폭', help: '1 - N·V가 이 값보다 크면 가장자리' },
        patternScale: { type: 'number', default: 0.3, min: 0.02, max: 3, step: 0.01, label: '무늬 크기', help: '월드 한 단위를 몇 미터로 볼지. 클수록 나무결·돌 무늬가 잘다', group: '재질 무늬' },
      },
    },
    field: {
      label: '구체 배치',
      params: {
        count: { type: 'int', default: 300000, min: 1000, max: 1000000, label: '구 수', apply: 'rebuild' },
        seed: { type: 'int', default: 7, min: 0, max: 99999, label: '씨앗', apply: 'rebuild' },
        halfSize: { type: 'number', default: 700, min: 50, max: 3000, step: 10, label: '공간 반 크기', help: '구가 놓이는 정육면체의 반 변', apply: 'rebuild' },
        clusterCount: { type: 'int', default: 90, min: 0, max: 1000, label: '무리 수', apply: 'rebuild' },
        clusterShare: { type: 'number', default: 0.75, min: 0, max: 1, label: '무리에 드는 몫', help: '나머지는 공간에 고르게 흩어진다', apply: 'rebuild' },
        clusterSpread: { type: 'vec2', default: [12, 70], min: 1, max: 500, step: 1, label: '무리 퍼짐', help: '무리마다 이 사이에서 고른 표준 편차', apply: 'rebuild' },
        radius: { type: 'vec2', default: [0.4, 3.2], min: 0.05, max: 30, step: 0.05, label: '반지름 범위', help: '감싸는 구의 반지름. 작은 것이 더 많다', apply: 'rebuild' },
        shapeShare: { type: 'number', default: 0.5, min: 0, max: 1, label: '도형 몫', help: '구가 아닌 모양(정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭)의 몫. 모양마다 고르게 나눈다', group: '도형', apply: 'rebuild' },
        spinMax: { type: 'number', default: 0.6, min: 0, max: 4, step: 0.01, label: '가장 빠른 회전(라디안/초)', help: '도형마다 -이 값 ~ +이 값 사이로 제 축을 돈다', group: '도형' },
        paletteA: { type: 'color', default: [1, 0.62, 0.7], space: 'srgb', label: '색 1', group: '색', apply: 'rebuild' },
        paletteB: { type: 'color', default: [0.55, 0.8, 1], space: 'srgb', label: '색 2', group: '색', apply: 'rebuild' },
        paletteC: { type: 'color', default: [1, 0.86, 0.5], space: 'srgb', label: '색 3', group: '색', apply: 'rebuild' },
        paletteD: { type: 'color', default: [0.66, 1, 0.74], space: 'srgb', label: '색 4', group: '색', apply: 'rebuild' },
        paletteE: { type: 'color', default: [0.8, 0.66, 1], space: 'srgb', label: '색 5', group: '색', apply: 'rebuild' },
        scatterColor: { type: 'color', default: [0.86, 0.86, 0.92], space: 'srgb', label: '흩어진 구 색', group: '색', apply: 'rebuild' },
        cellSize: { type: 'number', default: 64, min: 4, max: 400, step: 1, label: '컬링 칸 크기', help: '작을수록 컬링이 촘촘하고 칸 검사가 늘어난다', group: '컬링', apply: 'rebuild' },
      },
    },
    materials: {
      label: '재질 비중',
      params: {
        toon: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '툰', apply: 'rebuild' },
        plasticGlossy: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '유광 플라스틱', apply: 'rebuild' },
        plasticMatte: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '무광 플라스틱', apply: 'rebuild' },
        metalBrushed: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '솔질한 금속', apply: 'rebuild' },
        chrome: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '크롬', apply: 'rebuild' },
        gold: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '금', apply: 'rebuild' },
        wood: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '나무', apply: 'rebuild' },
        stone: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '돌', apply: 'rebuild' },
        clay: { type: 'number', default: 1, min: 0, max: 10, step: 0.1, label: '도자기 흙', apply: 'rebuild' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 툰 구체 들판의 빛과 단계
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '빛 방향' },
      { ref: 'environment.lightColor', group: '빛', label: '빛 색' },
      { ref: 'sphere.rim', group: '빛', label: '가장자리 빛' },
      { ref: 'environment.skyColor', group: '둘레 빛', label: '위 둘레 빛' },
      { ref: 'environment.groundColor', group: '둘레 빛', label: '아래 둘레 빛' },
      { ref: 'environment.background', group: '색', label: '배경·안개 색' },
      { ref: 'sphere.toonLevels', group: '색', label: '툰 단계 밝기' },
      { ref: 'sphere.toonEdges', group: '그림자', label: '툰 경계' },
    ],
  },
);

export const TUNED = SPHERES_TUNING.values;
