import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { WATERCOLOR_PARAMS } from '../../lib/shading/post/passes/watercolor/params';
import { DEPTH_OF_FIELD_EDGE_PARAMS, DEPTH_OF_FIELD_PARAMS } from '../../lib/shading/post/passes/depthOfField/params';
import { layoutPage } from '../../lib/sceneObjects';
import { defineTuning } from '../../lib/tuning';
import { KIND_SPECS, LAYOUT, LAYOUT_FILE, SPACES } from './placement';
import saved from './tuning.json';

/** 이 콘텐츠가 넣을 수 있는 스크린 패스 (편집기 순서 목록) */
export const PLANET_PASS_OPTIONS: readonly PassModuleName[] = ['depthOfField', 'watercolor', 'filmLook'];

/** 작은 행성 씬의 튜닝 값 (docs/content/planet.md). 땅 높이는 `terrain.json`(편집기 지형 도구)에 있다. GPU와 DOM에 의존하지 않는다 */
export const PLANET_TUNING = defineTuning(
  'planet',
  'src/content/planet/tuning.json',
  {
    light: {
      label: '빛과 배경',
      params: {
        sunDirection: { type: 'vec3', default: [0.55, 0.45, 0.7], min: -1, max: 1, label: '해 방향' },
        sunSpeed: { type: 'number', default: 0.04, min: 0, max: 0.5, step: 0.005, label: '해가 도는 빠르기 (라디안/초)', help: '해가 행성 둘레를 돌아 밝은 곳이 옮겨 간다. 0이면 멈춘다. 편집기가 열려 있으면 해 방향 그대로 멈춘다' },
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
      files: ['graphics/gpu/planetTypes.ts'],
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
      files: ['graphics/gpu/planetTypes.ts'],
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
      files: ['graphics/gpu/planetTypes.ts'],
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
        relief: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.05, label: '털 결 도드라짐', help: '물감이 두꺼운 털 줄이 빛을 받게 하는 붓결 노멀. 0이면 매끈하다', group: '붓결 노멀' },
        press: { type: 'number', default: 0.45, min: 0, max: 1.5, step: 0.01, label: '붓칠마다 기울기', help: '붓칠 하나가 통째로 기울어 이웃과 빛을 달리 받는 정도', group: '붓결 노멀' },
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
        chain: passChainParam(PLANET_PASS_OPTIONS, ['depthOfField', 'watercolor']),
      },
    },
    // 4단계 디오라마 연출: 화면 가운데 땅에 초점을 맞추고 앞뒤와 화면 가장자리를 흐려 손바닥만 한 피규어처럼 보인다 (초점은 focus.ts)
    depthOfField: {
      label: '미니어처 흐림 (피사계 심도, 스크린 패스)',
      files: ['../../lib/shading/post/gpu/depthOfField.ts', '../../lib/shading/post/gpu/depthOfFieldSoft.ts', 'focus.ts'],
      params: {
        ...DEPTH_OF_FIELD_PARAMS,
        ...DEPTH_OF_FIELD_EDGE_PARAMS,
        focusFront: { type: 'number', default: 0.1, min: 0, max: 1, step: 0.01, label: '앞쪽 선명 여유', help: '초점(화면 가운데 땅)에서 카메라 쪽으로 선명한 거리. 그 자리에서 화면에 보이는 높이의 반이 1', group: '초점' },
        focusDepth: { type: 'number', default: 0.1, min: 0, max: 2, step: 0.01, label: '선명한 깊이', help: '초점에서 안쪽으로 선명한 거리. 작을수록 선명한 곳이 좁고 더 작은 물건처럼 보인다', group: '초점' },
        focusKeep: { type: 'number', default: 0.05, min: 0, max: 0.5, step: 0.005, label: '가장 얇은 선명한 두께', help: '가까이 다가가도 초점 앞뒤로 이만큼 (바탕 반지름 몫) 은 선명해 집과 나무가 함께 또렷하다', group: '초점' },
        focusEase: { type: 'number', default: 0.25, min: 0, max: 2, step: 0.05, label: '초점 옮기는 시간 (초)', help: '산에서 바다로 넘어갈 때 초점이 천천히 따라간다. 0이면 바로 맞춘다', group: '초점' },
      },
    },
    watercolor: {
      label: '수채화 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/watercolor.ts'],
      params: WATERCOLOR_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/gpu/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
    objects: layoutPage({ file: LAYOUT_FILE, layout: LAYOUT, kinds: KIND_SPECS, spaces: SPACES, label: '소품 배치', help: '위도·경도·방향. 높이는 그 자리 땅을 따른다' }),
    // 씨앗과 규칙으로 나무를 뿌린다. 땅을 고치거나 소품을 옮기면 다시 뿌린다 (forest.ts)
    forest: {
      label: '숲 (저절로 자란다)',
      files: ['forest.ts', 'graphics/gpu/planetGpuScene.ts'],
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        seed: { type: 'int', default: 1, min: 0, max: 9999, label: '씨앗', help: '바꾸면 같은 규칙으로 다른 숲이 자란다' },
        candidates: { type: 'int', default: 14000, min: 500, max: 40000, label: '후보 자리 수', help: '구 전체에 고르게 흩는 자리. 많을수록 숲이 촘촘하다', group: '얼마나' },
        density: { type: 'number', default: 0.75, min: 0, max: 1, step: 0.01, label: '빽빽함', help: '알맞은 자리에 나무가 설 몫', group: '얼마나' },
        clump: { type: 'number', default: -0.2, min: -1, max: 1, step: 0.01, label: '뭉침 문턱', help: '클수록 숲이 작은 무리로 갈라지고 빈 풀밭이 늘어난다', group: '얼마나' },
        clumpScale: { type: 'number', default: 5, min: 0.5, max: 30, step: 0.1, label: '뭉치 크기', help: '구 반지름 1에 들어가는 숲 무리 무늬 수. 클수록 무리가 잘다', group: '얼마나' },
        shore: { type: 'number', default: 0.009, min: 0, max: 0.1, step: 0.001, label: '가장 낮은 높이 (해수면 위)', help: '모래톱 위에서부터 자라게 둔다', group: '어디에' },
        treeLine: { type: 'number', default: 0.062, min: 0.005, max: 0.3, step: 0.001, label: '나무 한계선 (해수면 위)', help: '이 높이 위 바위·눈 쪽에는 자라지 않는다. 끝으로 갈수록 성기고 작아진다', group: '어디에' },
        pineLine: { type: 'number', default: 0.03, min: 0, max: 0.3, step: 0.001, label: '뾰족한 나무가 늘어나는 높이', help: '아래는 둥근 나무, 위는 뾰족한 나무가 많다', group: '어디에' },
        flatness: { type: 'number', default: 0.9, min: 0, max: 1, step: 0.005, label: '자랄 수 있는 기울기 (1이 평지)', help: '이보다 가파른 비탈에는 자라지 않는다', group: '어디에' },
        clear: { type: 'number', default: 0.03, min: 0, max: 0.2, step: 0.001, label: '소품 둘레 빈터', help: '손으로 놓은 집·등대·바위·나무 둘레를 비우는 거리 (구 반지름 1 기준)', group: '어디에' },
        sizeMin: { type: 'number', default: 0.55, min: 0.2, max: 3, step: 0.01, label: '가장 작은 크기', group: '모양' },
        sizeMax: { type: 'number', default: 1.0, min: 0.2, max: 3, step: 0.01, label: '가장 큰 크기', group: '모양' },
        pine: { type: 'color', default: [0.114, 0.323, 0.156], space: 'linear', label: '뾰족한 나무 잎', group: '모양' },
        leaf: { type: 'color', default: [0.262, 0.539, 0.195], space: 'linear', label: '둥근 나무 잎', group: '모양' },
        tint: { type: 'number', default: 0.18, min: 0, max: 0.6, step: 0.01, label: '나무마다 색 흔들림', group: '모양' },
      },
    },
    // 바다를 떠도는 배 (boats.ts)
    boats: {
      label: '배',
      files: ['boats.ts', 'graphics/gpu/boatSets.ts'],
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        seed: { type: 'int', default: 1, min: 0, max: 9999, label: '씨앗', help: '바꾸면 배가 다른 자리에서 떠난다' },
        count: { type: 'int', default: 10, min: 0, max: 40, label: '배 수', help: '넓은 바다가 모자라면 덜 뜬다' },
        size: { type: 'number', default: 1.8, min: 0.4, max: 4, step: 0.05, label: '크기', help: '클수록 좁은 물길에 들어가지 않는다' },
        speed: { type: 'number', default: 0.02, min: 0, max: 0.15, step: 0.002, label: '빠르기 (라디안/초)', help: '앞이 막히면 느려지며 돌아 나온다' },
        wake: { type: 'number', default: 9, min: 0, max: 20, step: 0.5, label: '물결이 남는 시간 (초)', help: '지나간 자리에 남는 붓자국 같은 거품 줄. 갈수록 퍼지고 옅어진다. 0이면 물결이 없다' },
      },
    },
    // 플레이 중 땅을 누르면 서는 집 (village.ts). 바꾼 값은 다음에 세우는 집부터 쓴다
    village: {
      label: '누르면 서는 집',
      files: ['village.ts', 'graphics/gpu/planetGpuScene.ts'],
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        shore: { type: 'number', default: 0.003, min: 0, max: 0.1, step: 0.001, label: '가장 낮은 높이 (해수면 위)', group: '어디에' },
        flatness: { type: 'number', default: 0.88, min: 0, max: 1, step: 0.005, label: '설 수 있는 기울기 (1이 평지)', help: '이보다 가파른 비탈에는 서지 않는다', group: '어디에' },
        spacing: { type: 'number', default: 0.036, min: 0, max: 0.2, step: 0.001, label: '집 사이 거리', help: '다른 집·소품과 이보다 가까우면 서지 않는다 (구 반지름 1 기준)', group: '어디에' },
        clear: { type: 'number', default: 0.026, min: 0, max: 0.2, step: 0.001, label: '둘레 나무 비우기', help: '집에서 이 거리 안의 숲 나무를 치운다', group: '어디에' },
        sizeMin: { type: 'number', default: 0.8, min: 0.2, max: 3, step: 0.01, label: '가장 작은 크기', group: '모양' },
        sizeMax: { type: 'number', default: 1.1, min: 0.2, max: 3, step: 0.01, label: '가장 큰 크기', group: '모양' },
        popSeconds: { type: 'number', default: 0.45, min: 0, max: 2, step: 0.05, label: '솟아오르는 시간 (초)', help: '0이면 바로 선다', group: '모양' },
      },
    },
    // 행성 둘레를 도는 구름 띠 (clouds.ts)
    clouds: {
      label: '구름 띠',
      files: ['clouds.ts', 'graphics/gpu/planetGpuScene.ts'],
      params: {
        enabled: { type: 'bool', default: true, label: '켜기' },
        seed: { type: 'int', default: 1, min: 0, max: 9999, label: '씨앗', help: '바꾸면 구름 자리와 모양이 바뀐다' },
        count: { type: 'int', default: 12, min: 0, max: 40, label: '구름 수' },
        size: { type: 'number', default: 0.07, min: 0.02, max: 0.2, step: 0.005, label: '크기', help: '구름 한 덩이의 크기 (바탕 반지름 1 기준). 구름마다 0.7~1.3배로 흔든다', group: '모양' },
        color: { type: 'color', default: [0.97, 0.96, 0.94], space: 'linear', label: '색', group: '모양' },
        height: { type: 'number', default: 0.19, min: 0.05, max: 0.28, step: 0.005, label: '높이', help: '바탕 땅 위 높이. 해 그림자 상자 안에 들도록 바깥 끝은 1.3에서 멈춘다', group: '자리' },
        heightJitter: { type: 'number', default: 0.03, min: 0, max: 0.1, step: 0.005, label: '높이 흔들림', group: '자리' },
        band: { type: 'number', default: 50, min: 0, max: 85, step: 1, label: '떠다니는 위도 (± 도)', help: '적도에서 이 위도까지 구름이 흩어진다', group: '자리' },
        speed: { type: 'number', default: 0.025, min: 0, max: 0.3, step: 0.005, label: '도는 빠르기 (라디안/초)', help: '구름마다 0.8~1.2배로 흔든다. 0이면 멈춘다', group: '움직임' },
        shadowRate: { type: 'int', default: 6, min: 1, max: 30, label: '그림자 다시 그리기 (초당)', help: '구름·배·해가 움직이는 동안 해 그림자를 이만큼 자주 다시 그린다. 낮출수록 가볍다', group: '움직임' },
      },
    },
    camera: {
      label: '구도',
      params: {
        fovDegrees: { type: 'number', default: 30, min: 8, max: 60, step: 0.5, label: '세로 시야각(도)' },
        spin: { type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.005, label: '가만히 두면 도는 빠르기 (라디안/초)', help: '끌거나 바퀴를 굴리지 않으면 천천히 돈다. 0이면 돌지 않는다', group: '저절로 돌기' },
        idleDelay: { type: 'number', default: 4, min: 0, max: 30, step: 0.5, label: '돌기 시작까지 (초)', help: '마지막으로 끌거나 굴린 뒤 이만큼 지나면 돌기 시작한다', group: '저절로 돌기' },
      },
    },
  },
  saved,
  {
    // 편집기 페이지 목록의 묶음 (docs/tools/editor/panel.md "패널 배치")
    sections: [
      { name: '빛·그림자', pages: ['light', 'shadow'] },
      { name: '땅·바다', pages: ['terrain', 'sea', 'forest', 'village', 'boats', 'clouds'] },
      { name: '구도·붓', pages: ['camera', 'brush'] },
      { name: '후처리', pages: ['post', 'depthOfField', 'watercolor', 'filmLook'] },
    ],
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 코지한 수채화 디오라마를 정하는 값만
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
