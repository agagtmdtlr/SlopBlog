import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';
import { LENS_DISTORTION_PARAMS } from '../../lib/shading/post/passes/lensDistortion/params';
import { WET_LENS_PARAMS } from '../../lib/shading/post/passes/wetLens/params';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';

/** 초원 체인에 넣을 수 있는 스크린 패스 (docs/tools/editor.md). 모두 튜닝 값만으로 돈다. */
export const MEADOW_PASS_OPTIONS: readonly PassModuleName[] = ['lensDistortion', 'wetLens', 'filmLook'];

/**
 * 초원의 튜닝 값 (docs/tools/editor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 * 여러 셰이더가 함께 읽는 값(빛, 하늘, 안개, 땅 색, 바람, 번개 빛)은 맨 앞 "환경" 페이지에 둔다 (D8).
 * 코드는 예전 상수 이름(`WIND`, `GRASS_BLADE`, `RAIN` …)으로 이 값을 읽는다. 각 상수는 이 값을 가리키는 보기다.
 *
 * GPU와 DOM에 의존하지 않는다. 상태 코드(`objects/`, `world.ts`)도 읽는다.
 */
export const MEADOW_TUNING = defineTuning(
  'meadow',
  'src/content/meadow/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        lightDirection: {
          type: 'vec3',
          default: [0.35, 0.75, -0.55],
          min: -1,
          max: 1,
          label: '해 방향',
          help: '해가 있는 쪽 (정규화해서 쓴다). 해는 움직이지 않는다.',
          group: '빛',
        },
        lightColor: { type: 'color', default: [0.85, 0.85, 0.86], space: 'linear', label: '햇빛', help: '구름에 걸러진 약한 회색 햇빛', group: '빛' },
        skyColor: { type: 'color', default: [0.32, 0.335, 0.35], space: 'linear', label: '하늘 앰비언트', group: '빛' },
        groundColor: { type: 'color', default: [0.12, 0.125, 0.12], space: 'linear', label: '땅 앰비언트', group: '빛' },
        background: {
          type: 'color',
          default: [0.41, 0.43, 0.445],
          space: 'srgb',
          label: '하늘·안개 색',
          help: '화면 출력값(sRGB). 배경과 거리 안개가 이 색이다.',
          group: '하늘과 안개',
        },
        fogNear: { type: 'number', default: 6, min: 0, max: 200, step: 1, label: '안개 시작', group: '하늘과 안개' },
        fogFar: { type: 'number', default: 125, min: 1, max: 400, step: 1, label: '안개 끝', help: '하늘 텔레비전 스폰 반경(165)보다 가까워야 생기고 사라지는 것이 안 보인다.', group: '하늘과 안개' },
        groundAlbedo: {
          type: 'color',
          default: [0.06, 0.15, 0.045],
          space: 'linear',
          label: '땅 색',
          help: '잔디 아래 땅. 먼 잎이 이 색을 받은 땅으로 녹아든다.',
          group: '땅',
        },
        windHeading: { type: 'number', default: -2.2, min: -3.1416, max: 3.1416, step: 0.01, label: '기본 방향', help: '바람이 불어 가는 수평 각도 (라디안, 0이 +X)', group: '바람' },
        windHeadingSwing: { type: 'number', default: 0.6, min: 0, max: 1.5, step: 0.01, label: '방향 흔들림', group: '바람' },
        windHeadingPeriod: { type: 'number', default: 90, min: 5, max: 300, step: 1, label: '흔들림 주기(초)', group: '바람' },
        windCalm: { type: 'number', default: 0.12, min: 0, max: 1, label: '잔잔할 때 세기', group: '바람' },
        windPeak: { type: 'number', default: 1, min: 0, max: 1, label: '거셀 때 세기', group: '바람' },
        windCycles: { type: 'vec2', default: [21, 34], min: 2, max: 200, step: 1, label: '불었다 잦아드는 주기(초)', group: '바람' },
        windGustSpeed: { type: 'vec2', default: [4, 11], min: 0, max: 40, step: 0.1, label: '돌풍 띠 빠르기', help: '잔잔할 때, 거셀 때 (단위/초)', group: '바람' },
        lightningColor: { type: 'color', default: [0.78, 0.84, 1.0], space: 'linear', label: '번개 빛 색', group: '번개 빛' },
        lightningLightBoost: { type: 'number', default: 4.5, min: 0, max: 12, step: 0.05, label: '직사광 더하기', group: '번개 빛' },
        lightningAmbientBoost: { type: 'number', default: 0.55, min: 0, max: 3, step: 0.01, label: '앰비언트 더하기', group: '번개 빛' },
        lightningBackgroundBoost: { type: 'number', default: 0.22, min: 0, max: 1, label: '하늘·안개 더하기', group: '번개 빛' },
        lightningDirectionPull: { type: 'number', default: 0.75, min: 0, max: 1, label: '빛 방향 기울기', help: '가장 밝을 때 빛 방향이 번개 쪽으로 기우는 몫', group: '번개 빛' },
      },
    },
    ground: {
      label: '땅',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.groundAlbedo', 'environment.fogNear', 'grass.saturation'],
      params: {
        swellStrength: {
          type: 'number',
          default: 0.5,
          min: 0,
          max: 2,
          step: 0.05,
          apply: 'reload',
          label: '너울 세기',
          help: '땅이 바다처럼 굽이치는 높이에 곱한다. 셰이더 원문에 들어가므로 저장 뒤 다시 불러와야 보인다.',
        },
      },
    },
    grass: {
      label: '잔디',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.windHeading', 'environment.fogNear', 'environment.groundAlbedo'],
      params: {
        height: { type: 'vec2', default: [0.9, 1.6], min: 0, max: 4, step: 0.01, label: '키', help: '보통 잎의 키 범위', group: '잎' },
        tallHeight: { type: 'vec2', default: [1.8, 2.5], min: 0, max: 5, step: 0.01, label: '긴 잎 키', group: '잎' },
        tallChance: { type: 'number', default: 0.12, min: 0, max: 1, label: '긴 잎 비율', group: '잎' },
        width: { type: 'vec2', default: [0.06, 0.11], min: 0.005, max: 0.5, step: 0.005, label: '밑동 폭', group: '잎' },
        pushReach: { type: 'number', default: 1.6, min: 0, max: 4, step: 0.05, label: '몸이 눕히는 거리', help: '몸 반지름의 배수', group: '잎' },
        rootColor: { type: 'color', default: [0.017, 0.069, 0.014], space: 'linear', label: '밑동 색', group: '색' },
        tipColor: { type: 'color', default: [0.111, 0.254, 0.045], space: 'linear', label: '끝 색', group: '색' },
        saturation: { type: 'number', default: 0.7, min: 0, max: 1.5, label: '채도', help: '흐린 날 빛에 맞춰 낮춘다. 땅도 같은 채도를 쓴다.', group: '색' },
        colorFade: { type: 'vec2', default: [80, 130], min: 0, max: 300, step: 1, label: '땅 색으로 녹는 거리', group: '색' },
      },
    },
    skyTv: {
      label: '하늘 텔레비전',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.fogNear'],
      params: {
        bodyColor: { type: 'color', default: [0.016, 0.016, 0.018], space: 'linear', label: '몸통', group: '색' },
        trimColor: { type: 'color', default: [0.024, 0.024, 0.027], space: 'linear', label: '테·손잡이', group: '색' },
        darkColor: { type: 'color', default: [0.007, 0.007, 0.008], space: 'linear', label: '조작판·스피커', group: '색' },
        saturation: { type: 'number', default: 0.8, min: 0, max: 1.5, label: '채도', group: '색' },
        screenGlow: { type: 'number', default: 1.5, min: 0, max: 5, step: 0.05, label: '화면 밝기', group: '방송 빛' },
        spill: { type: 'number', default: 0.55, min: 0, max: 3, step: 0.01, label: '앞면 번짐', help: '화면 빛이 테·몸통 앞면에 번지는 세기', group: '방송 빛' },
      },
    },
    skyTvGlow: {
      label: '텔레비전 빛 번짐',
      files: ['graphics/gpu/meadowTypes.ts'],
      params: {
        glow: { type: 'number', default: 0.5, min: 0, max: 3, step: 0.01, label: '세기', help: '화면 앞 공기에 퍼지는 빛 (가산 혼합)' },
      },
    },
    skyTvString: {
      label: '텔레비전 매단 줄',
      files: ['graphics/gpu/meadowTypes.ts'],
      params: {
        length: { type: 'number', default: 220, min: 0, max: 600, step: 1, label: '길이' },
        width: { type: 'number', default: 0.2, min: 0.005, max: 1, step: 0.005, label: '굵기' },
        minPixels: { type: 'number', default: 3, min: 0, max: 10, step: 0.1, label: '최소 픽셀 폭', help: '멀어서 가늘어지면 이 폭으로 넓히고 조금 옅게 한다' },
        color: { type: 'color', default: [0.02, 0.02, 0.022], space: 'linear', label: '색' },
      },
    },
    giant: {
      label: '거인',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.fogFar'],
      params: {
        color: { type: 'color', default: [0.035, 0.036, 0.04], space: 'linear', label: '몸 색' },
        haze: { type: 'number', default: 0.8, min: 0, max: 1, label: '안개 끝에서 받는 안개' },
        hazeFar: { type: 'number', default: 0.88, min: 0, max: 1, label: '더 멀리서 받는 안개' },
        fadeOut: { type: 'vec2', default: [340, 390], min: 0, max: 400, step: 1, label: '사라지는 거리', help: '카메라 먼 면(400)보다 앞에서 다 사라져야 잘리는 모습이 안 보인다' },
      },
    },
    lightning: {
      label: '번개',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.lightningColor'],
      params: {
        boltWidth: { type: 'vec2', default: [0.6, 5], min: 0, max: 20, step: 0.05, label: '줄기 폭', help: '심, 번짐', group: '줄기' },
        flashGain: { type: 'number', default: 2, min: 0, max: 6, step: 0.05, label: '줄기 밝기', group: '줄기' },
        cloudGlowSize: { type: 'number', default: 45, min: 0, max: 150, step: 1, label: '구름 번쩍임 크기', group: '구름' },
        cloudGlow: { type: 'number', default: 0.5, min: 0, max: 3, step: 0.01, label: '구름 번쩍임 세기', group: '구름' },
        interval: { type: 'vec2', default: [4, 12], min: 0.5, max: 60, step: 0.5, label: '번개 사이 시간(초)', group: '치기' },
        boltChance: { type: 'number', default: 0.65, min: 0, max: 1, label: '줄기가 땅까지 내리꽂힐 확률', group: '치기' },
      },
    },
    rain: {
      label: '비',
      files: ['graphics/gpu/meadowTypes.ts'],
      shared: ['environment.windCalm', 'environment.background'],
      params: {
        count: { type: 'int', default: 30000, min: 0, max: 100000, label: '빗줄기 수', group: '양' },
        radius: { type: 'number', default: 34, min: 1, max: 100, step: 1, label: '상자 수평 반지름', group: '양' },
        below: { type: 'number', default: 14, min: 0, max: 60, step: 1, label: '상자 아래 깊이', group: '양' },
        above: { type: 'number', default: 30, min: 1, max: 100, step: 1, label: '상자 위 높이', group: '양' },
        fallSpeed: { type: 'number', default: 24, min: 0, max: 80, step: 0.5, label: '떨어지는 빠르기', group: '움직임' },
        fallJitter: { type: 'number', default: 0.2, min: 0, max: 0.9, label: '빠르기 차이', group: '움직임' },
        drift: { type: 'vec2', default: [1.5, 10], min: 0, max: 40, step: 0.1, label: '바람에 밀림', help: '잔잔할 때, 거셀 때 (단위/초)', group: '움직임' },
        streakSeconds: { type: 'number', default: 0.04, min: 0, max: 0.2, step: 0.001, label: '줄기 길이(초)', group: '모양' },
        width: { type: 'number', default: 0.028, min: 0.001, max: 0.2, step: 0.001, label: '줄기 폭', group: '모양' },
        opacity: { type: 'number', default: 0.4, min: 0, max: 1, label: '불투명도', group: '모양' },
        brighten: { type: 'number', default: 0.6, min: 0, max: 1, label: '흰빛 섞기', help: '하늘색과 흰색을 이 몫으로 섞은 색', group: '모양' },
      },
    },
    camcorder: {
      label: '캠코더 HUD',
      files: ['graphics/gpu/camcorderHud.ts'],
      params: {
        margin: { type: 'number', default: 40, min: 0, max: 200, step: 1, label: '모서리 테 여백', group: 'HUD' },
        exposureKick: { type: 'number', default: 55, min: 0, max: 200, step: 1, label: '번개 때 노출 튐', group: 'HUD' },
        blinkSeconds: { type: 'number', default: 1, min: 0.1, max: 5, step: 0.05, label: 'REC 깜빡임 주기(초)', group: 'HUD' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(MEADOW_PASS_OPTIONS, ['lensDistortion', 'wetLens', 'filmLook']),
      },
    },
    lensDistortion: {
      label: '렌즈 왜곡 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/lensDistortion.ts'],
      params: LENS_DISTORTION_PARAMS,
    },
    wetLens: {
      label: '젖은 렌즈 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/wetLens.ts'],
      params: WET_LENS_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
  },
  saved,
  {
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 바람 부는 초원의 햇빛·하늘빛·잔디색
    look: [
      { ref: 'environment.lightDirection', group: '빛', label: '해 방향' },
      { ref: 'environment.lightColor', group: '빛', label: '햇빛' },
      { ref: 'environment.skyColor', group: '둘레 빛', label: '하늘 빛' },
      { ref: 'environment.groundColor', group: '둘레 빛', label: '땅 빛' },
      { ref: 'environment.background', group: '색', label: '하늘·안개 색' },
      { ref: 'environment.fogFar', group: '색', label: '안개 끝' },
      { ref: 'grass.saturation', group: '색', label: '잔디 채도' },
      { ref: 'grass.tipColor', group: '색', label: '잔디 끝 색' },
      { ref: 'filmLook.grain', group: '후처리', label: '필름 그레인' },
      { ref: 'filmLook.vignette', group: '후처리', label: '비네트' },
    ],
  },
);

/** 페이지별 값 (예전 상수들이 가리킨다) */
export const TUNED = MEADOW_TUNING.values;
