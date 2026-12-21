import { layoutPage } from '../../../lib/sceneObjects';
import { defineTuning, type MaterialParam } from '../../../lib/tuning';
import { cameraPage } from './cameraLayout';
import { DESK_LAYOUT, DESK_LAYOUT_FILE, DESK_REGISTRY } from './deskLayout';
import { materialOptions, ORIGINAL_MATERIAL } from '../../../lib/shading/materialPresets';
import { SOUND_PAGES } from '../soundTuning';
import saved from './tuning.json';
import { DEPTH_OF_FIELD_PARAMS } from '../../../lib/shading/post/passes/depthOfField/params';
import { LIGHT_SHAFTS_PARAMS } from '../../../lib/shading/post/passes/lightShafts/params';
import { LENS_DISTORTION_PARAMS } from '../../../lib/shading/post/passes/lensDistortion/params';
import { WET_LENS_PARAMS } from '../../../lib/shading/post/passes/wetLens/params';
import { FILM_LOOK_PARAMS } from '../../../lib/shading/post/passes/filmLook/params';
import { SSAO_PARAMS } from '../../../lib/shading/post/passes/ssao/params';
import { TITLE_CARD_PARAMS } from '../../../lib/shading/post/passes/titleCard/params';
import { RETRO_PARAMS } from '../../../lib/shading/post/passes/retro/params';
import { passChainParam, type PassModuleName } from '../../../lib/shading/post/passes/modules';

/**
 * 메인 페이지 체인에 넣을 수 있는 스크린 패스 (docs/tools/editor.md). 피사계 심도와 빛줄기는 이 장면이 값을 먹이고,
 * SSAO·렌즈 왜곡·젖은 렌즈·레트로 열화·필름 룩은 튜닝 값만으로 돈다. 체인에 없는 모듈의 페이지는 편집기에서 `(꺼짐)`으로 보인다.
 */
export const HOME_PASS_OPTIONS: readonly PassModuleName[] = [
  'ssao',
  'depthOfField',
  'lightShafts',
  'titleCard',
  'lensDistortion',
  'wetLens',
  'retro',
  'filmLook',
];

/** 레트로 느낌을 내는 모듈 (2026-12-13 사용자 요청). 주소에 `?retro=off`를 붙이면 체인에서 뺀다 (`withoutRetro`) */
export const HOME_RETRO_PASSES: readonly PassModuleName[] = ['retro', 'filmLook'];

/** 주소(`location.search`)가 `retro=off`면 체인 순서에서 레트로 모듈을 뺀다. */
export function withoutRetro(order: readonly string[], search: string): readonly string[] {
  if (new URLSearchParams(search).get('retro') !== 'off') return order;
  return order.filter((name) => !(HOME_RETRO_PASSES as readonly string[]).includes(name));
}

/**
 * 주소(`location.search`)가 `post=off`면 체인 순서에서 블로그 제목을 그리는 제목 카드만 남기고 후처리 효과를 모두 뺀다
 * (2026-12-14 사용자 요청: 후처리를 끈 성능과 비교). 내부 해상도와 MSAA는 그대로다.
 */
export function withoutPost(order: readonly string[], search: string): readonly string[] {
  if (new URLSearchParams(search).get('post') !== 'off') return order;
  return order.filter((name) => name === 'titleCard');
}

/** 소품의 PBR 재질 슬롯. 처음 재질이 기본값이라 화면이 바뀌지 않는다 (편집기 오브젝트 모드에서 바꾼다) */
const pbrSlot = (label: string, help: string): MaterialParam => ({
  type: 'material',
  style: 'pbr',
  label,
  help,
  default: ORIGINAL_MATERIAL,
  options: materialOptions('pbr'),
});

/**
 * 메인 페이지(게임기)의 튜닝 값 (docs/tools/editor.md). 책상 소품의 기준 자리, 메인 카메라, 스크린 패스의 순서와 모듈 값을 둔다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 *
 * GPU와 DOM에 의존하지 않는다.
 */
export const HOME_TUNING = defineTuning(
  'home',
  'src/content/home/handheld/tuning.json',
  {
    // 편집기의 오브젝트 모드에서 바꾼다 (docs/tools/editor.md). 책상 소품의 기준 자리이고, 값은 배치 파일 `layout.json`에 둔다
    // (`lib/sceneObjects`, 종류·놓이는 곳은 `deskLayout.ts`). 키는 배치 파일의 id = 편집 대상 id다.
    objects: layoutPage({ file: DESK_LAYOUT_FILE, layout: DESK_LAYOUT, ...DESK_REGISTRY, label: '오브젝트 배치' }),
    // 책상 소품의 재질 슬롯 (단계 4, 셰이딩이라 배치 파일이 아니라 tuning.json에 둔다, 결정 L4). 오브젝트 모드에서 바꾼다.
    // 키는 `<편집 대상 id><슬롯>`이고 `deskLayout.ts`의 종류 명세가 밝힌다.
    materials: {
      label: '소품 재질',
      kind: 'objects',
      params: {
        magazineCover: pbrSlot('잡지 표지', '표지 그림은 그대로 두고 그 위 마감(바탕색을 곱함·거칠기·금속성·결)을 바꾼다'),
        magazinePages: pbrSlot('잡지 종이 옆면', '종이 묶음의 옆면'),
        keyboardCase: pbrSlot('키보드 몸통', '쐐기꼴 케이스'),
        keyboardKeys: pbrSlot('키보드 키캡', '키캡 101개가 함께 쓰는 재질. 글자 그림은 그대로 두고 마감을 바꾼다'),
        mouseBody: pbrSlot('마우스', '몸체와 버튼 둘이 함께 쓰는 재질'),
        deskMatPrint: pbrSlot('장패드 인쇄면', '그림은 그대로 두고 그 위 마감(바탕색을 곱함·거칠기·금속성·결)을 바꾼다'),
        calendarPaper: pbrSlot('달력 종이', '달력 장 그림은 그대로 두고 그 위 마감(바탕색을 곱함·거칠기·금속성·결)을 바꾼다'),
        earphonesBody: pbrSlot('이어폰', '몸체·줄이 함께 쓰는 재질. 모델의 바탕 그림은 그대로 두고 마감을 바꾼다'),
      },
    },
    // 손에 든 카메라 (2026-12-06 사용자 요청, `cameraShake.ts`). 움직임 줄이기를 켜면 모두 꺼진다.
    // 메인 카메라 (결정 L5): 소품과 따로 선 자리. 값은 배치 파일 `layout.json`의 `camera` (`cameraLayout.ts`).
    camera: cameraPage(),
    handheldCamera: {
      label: '손에 든 카메라',
      params: {
        amount: { type: 'number', default: 0.5, min: 0, max: 3, step: 0.05, label: '손떨림 세기', help: '1이면 좌우·위아래로 약 0.25°까지 천천히 떨린다', group: '흔들림' },
        speed: { type: 'number', default: 0.5, min: 0.2, max: 3, step: 0.05, label: '손떨림 빠르기', help: '손떨림 노이즈와 흘렀다 돌아오기의 빠르기 배수', group: '흔들림' },
        roll: { type: 'number', default: 0.5, min: 0, max: 3, step: 0.05, label: '기울기', help: '1이면 좌우로 약 0.15°까지 기운다', group: '흔들림' },
        breath: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.05, label: '숨', help: '5초 남짓 주기로 위아래가 오르내리고 앞뒤로 아주 조금 밀린다. 1이면 약 0.1°', group: '흔들림' },
        drift: { type: 'number', default: 0.5, min: 0, max: 3, step: 0.05, label: '흘렀다 돌아오기', help: '가끔 구도가 한쪽으로 흘렀다가 천천히 돌아온다. 1이면 최대 약 0.3°', group: '흔들림' },
        follow: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '포인터 고개', help: '마우스·터치한 쪽으로 천천히 도는 세기. 1이면 화면 가장자리에서 좌우 0.8°, 위아래 0.5°', group: '반응' },
        overscan: { type: 'number', default: 0.015, min: 0, max: 0.08, step: 0.005, label: '화면 확대', help: '흔들려도 가장자리가 비지 않게 키우는 몫 (0.015면 1.5%)', group: '화면' },
      },
    },
    // 노을 창빛과 방 빛 (`graphics/duskRoom.ts`의 `DUSK.sunColor`, `materials.ts`의 `ENVIRONMENT`). 편집기의 광원 보기에서 고치려고 튜닝으로 뺐다
    // (2026-12-17 사용자 요청: 광원만 보이고 조절하는 렌더 모드). 기본값은 그 전 상수 그대로다 (세기 2.1 × 색 = [2.1, 0.78, 0.3], 방 빛 0.25).
    windowSun: {
      label: '노을 창빛',
      params: {
        intensity: {
          type: 'number',
          default: 2.1,
          min: 0,
          max: 6,
          step: 0.05,
          label: '세기',
          help: '창으로 드는 노을빛의 밝기 (색에 곱한다, 선형). 소품·커튼·창밖 지붕·빛줄기가 함께 따른다. 2.1이 처음 정한 노을이고 0이면 끈다. 방 반사 그림(환경 맵)은 처음 한 번 그린 그대로다',
          group: '해',
        },
        direction: {
          type: 'vec3',
          default: [-0.871, -0.317, 0.375],
          min: -1,
          max: 1,
          step: 0.005,
          label: '해 쪽 방향',
          help: '책상 판 좌표에서 해가 있는 쪽 (x 오른쪽, y 뒤, z 위, 길이는 상관없다). 기본은 왼쪽 앞에서 약 22° 낮게. 창빛 가림 그림·그림자·창밖 그림을 처음에 한 번 맞추므로 저장한 뒤 다시 불러와야 보인다',
          group: '해',
          apply: 'reload',
        },
        color: {
          type: 'color',
          default: [1, 0.78 / 2.1, 0.3 / 2.1],
          space: 'linear',
          label: '색',
          help: '노을빛 색 (선형, 가장 밝은 성분을 1로). 기본은 붉은 주황',
          group: '해',
        },
        room: {
          type: 'number',
          default: 0.25,
          min: 0,
          max: 1.5,
          step: 0.01,
          label: '방 빛',
          help: '방 둘레에서 되비친 빛(환경 맵)의 세기. 그림자가 없어 그늘을 채운다. 0.25면 바탕만 은은하게 (2026-12-13 사용자 요청으로 0.8에서 줄였다)',
          group: '방',
        },
      },
    },
    // 모니터 화면 빛 (`graphics/screenLight.ts`). 노을 창빛(세기 약 2)과 함께 소품을 비추게 맞춘 세기 (2026-12-13 사용자 요청).
    // 2026-12-17 사용자 요청("crt모니터 화면 빛세기를 줄여줘")으로 320 → 200.
    screenLight: {
      label: '모니터 화면 빛',
      params: {
        intensity: {
          type: 'number',
          default: 200,
          min: 0,
          max: 1200,
          step: 10,
          label: '세기',
          help: '화면 그림의 평균색(선형)에 곱한다. 화면 정면 9cm가 받는 밝기이고 거리 제곱으로 준다. 200이면 보통 미리 보기에서 키보드 윗면이 노을 창빛의 3분의 1쯤을 받는다 (320이면 절반쯤)',
          group: '빛',
        },
        size: {
          type: 'number',
          default: 1.6,
          min: 0.2,
          max: 6,
          step: 0.05,
          label: '판 크기',
          help: '빛을 내는 판의 크기 (월드, 화면 너비의 반쯤). 클수록 화면 바로 앞이 덜 타고 빛이 부드럽게 퍼진다. 천장 등도 함께 쓴다',
          group: '빛',
        },
        deskGlow: {
          type: 'number',
          default: 0.25,
          min: 0,
          max: 1,
          step: 0.01,
          label: '책상 번짐',
          help: '화면 앞 책상에 더해 그리는 옅은 빛 자국의 세기 (화면 평균색에 곱함). 2026-12-17 사용자 요청으로 화면 빛과 같은 비율로 0.4에서 0.25로 줄였다',
          group: '번짐',
        },
        dustGlow: {
          type: 'number',
          default: 0.3,
          min: 0,
          max: 8,
          step: 0.05,
          label: '먼지 반짝임',
          help: '화면 앞을 떠다니는 먼지가 화면 빛을 받아 반짝이는 세기 (2026-12-17 사용자 요청). 0이면 노을 창빛만 받고, 1이면 모니터에서 먼 커튼 쪽까지 반짝인다. 2026-12-18부터 먼지를 꺼 두어(`DUST_MOTES.enabled`) 지금은 화면에 영향이 없다',
          group: '번짐',
        },
      },
    },
    // 천장 등 (`graphics/ceilingLight.ts`, 2026-12-13 사용자 요청: 천장에서 비추는 조명). 노을·모니터 빛을 덮지 않게 낮게 켠 전구색.
    // 2026-12-17 사용자 요청("천장 조명도 밝기를 줄여줘")으로 60 → 35.
    ceilingLight: {
      label: '천장 등',
      params: {
        intensity: {
          type: 'number',
          default: 35,
          min: 0,
          max: 600,
          step: 5,
          label: '세기',
          help: '색에 곱한다. 갓 바로 아래 9cm가 받는 밝기이고 거리 제곱으로 준다. 35면 책상 윗면이 해가 든 자리 밝기의 14분의 1쯤을 받는다 (그늘이 아주 조금 밝아지는 정도, 60이면 8분의 1쯤). 0이면 끈다',
          group: '빛',
        },
        color: {
          type: 'color',
          default: [1, 0.52, 0.22],
          space: 'linear',
          label: '색',
          help: '빛과 유리 갓의 색 (선형). 기본은 노을보다 조금 덜 붉은 전구색(약 3000K)',
          group: '빛',
        },
      },
    },
    // 로봇 눈 빛 (`graphics/deskRobot.ts`의 `ROBOT.eyes`, 2026-12-13 사용자 요청: 얼굴 비추는 점 광원 대신 로봇 눈이 약하게 빛나게).
    robotEyes: {
      label: '로봇 눈 빛',
      params: {
        glow: {
          type: 'number',
          default: 1,
          min: 0,
          max: 8,
          step: 0.1,
          label: '세기',
          help: '눈동자가 스스로 내는 빛 (색에 곱한다, 톤 매핑 전 선형 밝기). 1이면 해가 든 크림색 면과 비슷하게 은은하고, 3을 넘으면 또렷이 켜진 불처럼 보인다. 0이면 짙은 유리알이다',
          group: '빛',
        },
        color: {
          type: 'color',
          default: [1, 0.55, 0.15],
          space: 'linear',
          label: '색',
          help: '눈 빛 색 (선형). 기본은 옛날 장난감 꼬마전구 같은 호박색',
          group: '빛',
        },
      },
    },
    // 책상 소품의 해진 느낌 (`graphics/wear.ts`, 2026-12-13 사용자 요청). 긁힘·손자국·올·닳음 그림을 재질 묶음마다 다른 무게로 거칠기에 섞는다.
    wear: {
      label: '해진 느낌',
      params: {
        strength: {
          type: 'number',
          default: 1,
          min: 0,
          max: 2,
          step: 0.05,
          label: '세기',
          help: '모든 소품의 긁힘·손자국·보풀·닳은 자리·모서리 닳음이 거칠기를 바꾸는 몫. 0이면 새것, 1이면 재질 묶음마다 정한 그대로, 2면 두 배',
          group: '거칠기',
        },
      },
    },
    // 창가 커튼의 면 결 노멀 맵 (`graphics/curtainWeave.ts`, 2026-12-13 사용자 요청: 노멀 맵으로 소재 질감이 더 잘 느껴지게).
    curtain: {
      label: '커튼',
      params: {
        weave: {
          type: 'number',
          default: 1,
          min: 0,
          max: 3,
          step: 0.05,
          label: '결 요철 세기',
          help: '면 결 노멀 맵(평직 올·굵은 실 마디·늘어진 잔주름)이 빛을 기울이는 몫. 0이면 매끈한 천, 1이면 실 높이 약 0.4mm 그대로, 2면 두 배',
          group: '천',
        },
      },
    },
    // 창밖 풍경 (`graphics/outsideView.ts`, 2026-12-13 사용자 요청: 창밖 이웃 지붕·전깃줄·나뭇가지를 3D로, 잎 그림자가 책상에 진다).
    outside: {
      label: '창밖',
      files: ['shaders/outside.ts'],
      params: {
        sunLight: { type: 'number', default: 0.9, min: 0, max: 3, step: 0.05, label: '노을빛', help: '해를 보는 지붕·벽면이 받는 노을빛 몫', group: '빛' },
        shade: { type: 'number', default: 2.5, min: 0, max: 6, step: 0.05, label: '그늘 밝기', help: '해를 등진 면이 받는 하늘빛 몫 (방 둘레 빛 색에 곱한다)', group: '빛' },
        leafGlow: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.05, label: '잎 비침', help: '해를 등지고 본 잎에 노을이 비쳐 드는 몫', group: '빛' },
        veins: { type: 'number', default: 0.5, min: 0, max: 1.5, step: 0.05, label: '잎맥', help: '잎 가운데 맥과 곁맥이 밝게 비쳐 보이는 몫 (가장자리는 조금 어둡다)', group: '잎·가지' },
        bark: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, label: '나무껍질 결', help: '가지 껍질의 세로 결이 밝고 어둡게 갈리는 몫', group: '잎·가지' },
        haze: { type: 'number', default: 0.55, min: 0, max: 1, step: 0.01, label: '먼 곳 옅어짐', help: '아주 먼 것이 뒤 하늘색으로 덮이는 가장 큰 몫', group: '공기' },
        hazeStart: { type: 'number', default: 4, min: 0, max: 20, step: 0.1, label: '옅어지기 시작 (m)', help: '카메라에서 이만큼 떨어진 뒤부터 옅어진다. 창 바깥 면이 약 2~3m', group: '공기' },
        hazeDistance: { type: 'number', default: 50, min: 1, max: 100, step: 0.5, label: '옅어지는 거리 (m)', help: '이만큼 더 멀어지면 가장 큰 몫의 약 63%까지 옅어진다', group: '공기' },
        windowColor: { type: 'color', default: [1, 0.62, 0.3], space: 'linear', label: '창 불빛 색', group: '창 불빛' },
        windowLight: { type: 'number', default: 1.4, min: 0, max: 4, step: 0.05, label: '창 불빛 세기', group: '창 불빛' },
        windowsOn: { type: 'number', default: 0.45, min: 0, max: 1, step: 0.01, label: '켜진 창 몫', help: '불이 켜진 창의 몫. 4분쯤에 한 번 이보다 0.15 늘었다 준다', group: '창 불빛' },
        sway: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '가지 흔들림', help: '나뭇가지·잎이 바람에 흔들리는 몫 (커튼과 같은 돌풍을 따른다)', group: '바람' },
        wireSway: { type: 'number', default: 0.25, min: 0, max: 2, step: 0.01, label: '전깃줄 출렁임', help: '전깃줄 가운데가 출렁이는 폭 (월드, 1 = 9cm)', group: '바람' },
        leafShadow: { type: 'number', default: 0.75, min: 0, max: 1, step: 0.01, label: '잎 그림자 짙기', help: '잎·가지가 창빛을 가리는 몫 (책상·벽에 지는 잎 그림자)', group: '그림자' },
      },
    },
    toneMapping: {
      label: '톤 매핑',
      files: ['../../lib/shading/node/color.ts'],
      params: {
        mapping: {
          type: 'select',
          default: 'agx',
          options: ['agx', 'aces'],
          label: '종류',
          help: 'PBR 재질이 밝기를 화면 값으로 누르는 곡선. agx는 밝은 노을빛이 필름처럼 하얗게 바래고, aces는 예전 곡선이다 (2026-12-13 사용자 선택: agx)',
        },
        exposure: {
          type: 'number',
          default: 1.4,
          min: 0.25,
          max: 4,
          step: 0.05,
          label: 'AgX 노출',
          help: 'AgX 앞에 곱한다. 1.4면 중간 회색이 예전 ACES와 비슷한 밝기다',
        },
        saturation: {
          type: 'number',
          default: 1.15,
          min: 0,
          max: 2,
          step: 0.01,
          label: 'AgX 채도',
          help: '곡선 뒤 채도 배율. AgX는 밝은 주황을 덜 짙게 내므로 조금 올렸다 (1이면 기본, 1.4가 Blender punchy)',
        },
        contrast: {
          type: 'number',
          default: 1.3,
          min: 0.5,
          max: 2,
          step: 0.01,
          label: 'AgX 대비',
          help: '중간 밝기를 두고 어두운 쪽을 누르는 몫 (1이면 기본 AgX). AgX는 그늘을 ACES보다 두 배쯤 밝게 내서 올렸다 (2026-12-17 사용자 요청: 그늘이 밝다)',
        },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(HOME_PASS_OPTIONS, ['ssao', 'lightShafts', 'titleCard', 'retro', 'filmLook']),
        // 내부 해상도 (2026-12-14 사용자 요청: GPU 줄이기로 0.75. 2026-12-18 사용자 요청: 기본 품질 1로 되돌렸다). 1보다 작으면 장면과 깊이를 읽는 앞 패스를 작게 그리고 제목 카드 앞에서 키운다.
        renderScale: {
          type: 'number',
          default: 1,
          min: 0.5,
          max: 1,
          step: 0.05,
          label: '내부 해상도',
          help: '장면과 SSAO·빛줄기를 그리는 크기의 화면에 대한 몫. 1이면 화면 크기 그대로, 작을수록 GPU가 덜 들고 흐려진다',
        },
        sharpness: {
          type: 'number',
          default: 0.5,
          min: 0,
          max: 1,
          step: 0.05,
          label: '키울 때 선명도',
          help: '내부 해상도를 화면 크기로 키울 때 이웃 픽셀과 견줘 선명하게 하는 정도. 0이면 쌍선형만',
        },
      },
    },
    ssao: {
      label: '둘레 빛 가림 SSAO (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/ssao.ts'],
      params: SSAO_PARAMS,
    },
    depthOfField: {
      label: '피사계 심도 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/depthOfField.ts'],
      params: {
        ...DEPTH_OF_FIELD_PARAMS,
        focusSpread: {
          type: 'number',
          default: 0.8,
          min: 0,
          max: 1.5,
          step: 0.01,
          label: '초점 구간 몫',
          help: '액정에서 몸체의 가장 가까운·먼 깊이까지의 이 몫만 선명하다. 1이면 몸체 전체가 선명하다',
          group: '초점',
        },
      },
    },
    lightShafts: {
      label: '창 틈새 빛줄기 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/lightShafts.ts'],
      params: LIGHT_SHAFTS_PARAMS,
    },
    titleCard: {
      label: '제목 카드 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/titleCard.ts'],
      params: TITLE_CARD_PARAMS,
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
    retro: {
      label: '레트로 열화 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/retro.ts'],
      params: RETRO_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/node/passes/filmLook.ts'],
      params: FILM_LOOK_PARAMS,
    },
    // 소리 (편집기의 소리 탭, `../soundTuning.ts`)
    ...SOUND_PAGES,
  },
  saved,
  {
    // 편집기 페이지 목록의 묶음 (docs/tools/editor/panel.md "패널 배치"). 셰이더 탭과 소리 탭이 각자 제 페이지만 보인다
    sections: [
      { name: '카메라·재질', pages: ['handheldCamera', 'materials'] },
      { name: '빛', pages: ['windowSun', 'screenLight', 'ceilingLight', 'robotEyes'] },
      { name: '방·창밖', pages: ['wear', 'curtain', 'outside'] },
      { name: '색·후처리', pages: ['toneMapping', 'post', 'ssao', 'depthOfField', 'lightShafts', 'titleCard', 'lensDistortion', 'wetLens', 'retro', 'filmLook'] },
      { name: '배경 소리', pages: ['soundMusic', 'soundOutside', 'soundFan', 'soundMonitor'] },
      { name: '손에 닿는 소리', pages: ['soundKey', 'soundMouse', 'soundButton', 'soundRobot', 'soundChair'] },
    ],
    // 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md): 노을 방의 밝기·색을 정하는 값만
    look: [
      { ref: 'windowSun.intensity', group: '빛', label: '노을 창빛 세기' },
      { ref: 'windowSun.color', group: '빛', label: '노을 창빛 색' },
      { ref: 'screenLight.intensity', group: '빛', label: '모니터 화면 빛' },
      { ref: 'windowSun.room', group: '둘레 빛', label: '방 빛' },
      { ref: 'toneMapping.exposure', group: '색', label: '노출' },
      { ref: 'toneMapping.contrast', group: '색', label: '대비' },
      { ref: 'toneMapping.saturation', group: '색', label: '채도' },
      { ref: 'outside.leafShadow', group: '그림자', label: '잎 그림자 짙기' },
      { ref: 'ssao.intensity', group: '그림자', label: '구석 그늘 (SSAO)' },
      { ref: 'filmLook.grain', group: '후처리', label: '필름 그레인' },
    ],
  },
);

/** 페이지별 값 */
export const TUNED = HOME_TUNING.values;

/** 편집기의 광원 보기에서 넘겨 볼 페이지 (광원의 세기·색과 그것을 누르는 톤 매핑, docs/tools/editor.md "렌더 모드") */
export const HOME_LIGHT_PAGES = ['windowSun', 'screenLight', 'ceilingLight', 'robotEyes', 'outside', 'toneMapping'] as const;
