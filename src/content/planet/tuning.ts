import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { WATERCOLOR_PARAMS } from '../../lib/shading/post/passes/watercolor/params';
import { layoutPage } from '../../lib/sceneObjects';
import { defineTuning } from '../../lib/tuning';
import { KIND_SPECS, LAYOUT, LAYOUT_FILE, SPACES } from './placement';
import saved from './tuning.json';

/** 이 콘텐츠가 넣을 수 있는 스크린 패스 (편집기 순서 목록) */
export const PLANET_PASS_OPTIONS: readonly PassModuleName[] = ['watercolor', 'filmLook'];

/** 작은 행성 씬의 튜닝 값 (docs/content/planet.md). 땅 높이는 `terrain.json`(편집기 지형 탭)에 있다. GPU와 DOM에 의존하지 않는다 */
export const PLANET_TUNING = defineTuning(
  'planet',
  'src/content/planet/tuning.json',
  {
    light: {
      label: '빛과 배경',
      params: {
        sunDirection: { type: 'vec3', default: [0.55, 0.45, 0.7], min: -1, max: 1, label: '해 방향' },
        sunColor: { type: 'color', default: [1, 0.92, 0.8], space: 'linear', label: '해 색' },
        sunStrength: { type: 'number', default: 2.2, min: 0, max: 8, step: 0.05, label: '해 세기' },
        sky: { type: 'color', default: [0.5, 0.48, 0.78], space: 'linear', label: '해 쪽 둘레 빛', help: '그늘이 받는 빛이라 보라·파랑으로 두면 그림자가 물든다' },
        ground: { type: 'color', default: [0.12, 0.1, 0.22], space: 'linear', label: '밤 쪽 둘레 빛' },
        ambient: { type: 'number', default: 0.45, min: 0, max: 3, step: 0.05, label: '둘레 빛 세기' },
        background: { type: 'color', default: [0.93, 0.9, 0.84], space: 'srgb', label: '배경 색', help: '수채화 종이처럼 밝게 둔다' },
      },
    },
    terrain: {
      label: '땅 색',
      files: ['shaders/terrainColor.ts'],
      params: {
        sand: { type: 'color', default: [0.84, 0.71, 0.45], space: 'linear', label: '모래', group: '색' },
        grass: { type: 'color', default: [0.34, 0.58, 0.25], space: 'linear', label: '풀', group: '색' },
        forest: { type: 'color', default: [0.17, 0.37, 0.16], space: 'linear', label: '높은 풀', group: '색' },
        rock: { type: 'color', default: [0.45, 0.38, 0.33], space: 'linear', label: '바위', group: '색' },
        snow: { type: 'color', default: [0.92, 0.93, 0.96], space: 'linear', label: '눈', group: '색' },
        beach: { type: 'number', default: 0.006, min: 0, max: 0.1, step: 0.001, label: '모래톱 높이 (해수면 위)', group: '높이 띠' },
        forestLine: { type: 'number', default: 0.03, min: 0, max: 0.25, step: 0.002, label: '높은 풀이 되는 높이', group: '높이 띠' },
        rockLine: { type: 'number', default: 0.065, min: 0, max: 0.25, step: 0.002, label: '바위가 되는 높이', group: '높이 띠' },
        snowLine: { type: 'number', default: 0.095, min: 0, max: 0.3, step: 0.002, label: '눈이 덮는 높이', group: '높이 띠' },
        blend: { type: 'number', default: 0.008, min: 0.001, max: 0.06, step: 0.001, label: '띠 사이 번짐', group: '높이 띠' },
        cliff: { type: 'number', default: 0.82, min: 0, max: 1, step: 0.01, label: '바위가 드러나는 기울기 (1이 평지)', group: '높이 띠' },
        roughness: { type: 'number', default: 0.85, min: 0.04, max: 1, step: 0.01, label: '거칠기' },
      },
    },
    sea: {
      label: '바다',
      files: ['shaders/seaColor.ts'],
      params: {
        // 처음 땅(높이 0)과 겹쳐 깜빡이지 않게 조금 아래에 둔다. 땅을 내리면 바다가 드러난다
        level: { type: 'number', default: -0.02, min: -0.25, max: 0.25, step: 0.002, label: '해수면 (바탕 반지름에서)' },
        color: { type: 'color', default: [0.05, 0.17, 0.4], space: 'linear', label: '깊은 물 색', group: '색' },
        shallow: { type: 'color', default: [0.22, 0.64, 0.6], space: 'linear', label: '얕은 물 색', help: '물가 쪽 밝은 청록', group: '색' },
        shallowDepth: { type: 'number', default: 0.035, min: 0.002, max: 0.15, step: 0.001, label: '얕은 물 깊이', help: '이 깊이까지 얕은 물 색에서 깊은 물 색으로 넘어간다', group: '색' },
        foam: { type: 'color', default: [0.93, 0.95, 0.92], space: 'linear', label: '거품 색', group: '거품·물결' },
        foamWidth: { type: 'number', default: 0.006, min: 0, max: 0.04, step: 0.0005, label: '거품 폭 (깊이)', help: '물가 띠와 밀려오는 줄 사이의 깊이. 0이면 거품이 없다', group: '거품·물결' },
        waves: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: '물결 무늬', group: '거품·물결' },
        waveScale: { type: 'number', default: 9, min: 1, max: 40, step: 0.5, label: '물결 촘촘함', group: '거품·물결' },
        roughness: { type: 'number', default: 0.22, min: 0.04, max: 1, step: 0.01, label: '거칠기' },
        opacity: { type: 'number', default: 0.9, min: 0.1, max: 1, step: 0.01, label: '불투명도', apply: 'rebuild' },
        visible: { type: 'bool', default: true, label: '보이기' },
      },
    },
    brush: {
      label: '붓 조각',
      files: ['shaders/paintCells.ts'],
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        strength: { type: 'number', default: 0.85, min: 0, max: 1, step: 0.01, label: '세기', help: '0이면 붓 조각 없이 높이대로 매끈하게 칠한다' },
        size: { type: 'number', default: 0.035, min: 0.005, max: 0.2, step: 0.001, label: '조각 크기', help: '보로노이 칸 하나의 크기 (바탕 반지름 1 기준)' },
        stretch: { type: 'number', default: 2.4, min: 1, max: 6, step: 0.1, label: '붓 길이', help: '칸을 등고선 쪽으로 늘이는 배수. 1이면 둥근 점' },
        soft: { type: 'number', default: 0.35, min: 0.01, max: 1.5, step: 0.01, label: '경계 흐림', help: '이웃 칸과 섞이는 폭 (칸 단위)' },
        wobble: { type: 'number', default: 0.45, min: 0, max: 2, step: 0.01, label: '가장자리 흔들림', help: '칸 경계를 구불구불하게 미는 양 (칸 단위)' },
        hue: { type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.005, label: '색조 흔들림', help: '칸마다 색조를 돌리는 최대 몫 (1이 반 바퀴)', group: '칸마다 색 차이' },
        value: { type: 'number', default: 0.08, min: 0, max: 0.5, step: 0.005, label: '밝기 흔들림', help: '칸마다 밝기를 바꾸는 최대 몫', group: '칸마다 색 차이' },
        saturation: { type: 'number', default: 0.12, min: 0, max: 0.6, step: 0.005, label: '채도 흔들림', help: '칸마다 채도를 바꾸는 최대 몫', group: '칸마다 색 차이' },
        grain: { type: 'number', default: 0.5, min: 0, max: 1.5, step: 0.01, label: '붓결 세기', help: '털 결 붓자국 그림이 짙은 곳은 진하게, 옅은 곳은 종이가 비치게 하는 몫', group: '붓결' },
        grainScale: { type: 'number', default: 2, min: 0.3, max: 8, step: 0.05, label: '붓결 크기', help: '붓결 그림 한 장이 덮는 칸 수. 클수록 붓자국이 굵다', group: '붓결' },
        paper: { type: 'color', default: [0.85, 0.82, 0.76], space: 'linear', label: '비치는 종이 색', group: '붓결' },
      },
    },
    shadow: {
      label: '산 그림자',
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        softness: { type: 'number', default: 2.5, min: 1, max: 8, step: 0.25, label: '가장자리 부드럽기', help: '깊이 그림 비교 표본 사이 간격 (칸). 클수록 번진다' },
        bias: { type: 'number', default: 0.0008, min: 0, max: 0.01, step: 0.0001, label: '깊이 치우침' },
        normalBias: { type: 'number', default: 0.006, min: 0, max: 0.05, step: 0.0005, label: '법선 밀기', help: '해가 비스듬한 낮밤 경계에서 땅이 제 그림자에 얼룩지면 키운다' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(PLANET_PASS_OPTIONS, ['watercolor']),
      },
    },
    watercolor: {
      label: '수채화 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/watercolor.ts'],
      params: WATERCOLOR_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
    objects: layoutPage({ file: LAYOUT_FILE, layout: LAYOUT, kinds: KIND_SPECS, spaces: SPACES, label: '소품 배치', help: '위도·경도·방향. 높이는 그 자리 땅을 따른다' }),
    camera: {
      label: '구도',
      params: {
        fovDegrees: { type: 'number', default: 30, min: 8, max: 60, step: 0.5, label: '세로 시야각(도)' },
      },
    },
  },
  saved,
  {
    // 핵심 룩 (편집기 룩 탭, docs/tools/editor/look.md): 코지한 수채화 디오라마를 정하는 값만
    look: [
      { ref: 'light.sunDirection', group: '빛', label: '해 방향' },
      { ref: 'light.sunColor', group: '빛', label: '해 색' },
      { ref: 'light.sunStrength', group: '빛', label: '해 세기' },
      { ref: 'light.ambient', group: '둘레 빛', label: '둘레 빛 세기' },
      { ref: 'light.background', group: '색', label: '배경 색' },
      { ref: 'watercolor.saturation', group: '색', label: '채도' },
      { ref: 'shadow.softness', group: '그림자', label: '산 그림자 부드럽기' },
      { ref: 'watercolor.shadowTintAmount', group: '그림자', label: '그림자 물들임' },
      { ref: 'watercolor.edge', group: '후처리', label: '물감 가장자리' },
      { ref: 'brush.strength', group: '후처리', label: '붓 조각 세기' },
    ],
  },
);

export const TUNED = PLANET_TUNING.values;
