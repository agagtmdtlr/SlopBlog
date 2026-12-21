import type { ListParam, Param } from '../../../tuning/schema';
import { validatePassOrder, type PassTraits } from '../screenPass';
import { DEPTH_OF_FIELD_PARAMS } from './depthOfField/params';
import { FILM_LOOK_PARAMS } from './filmLook/params';
import { LENS_DISTORTION_PARAMS } from './lensDistortion/params';
import { LENS_FLARE_PARAMS } from './lensFlare/params';
import { BLOOM_PARAMS } from './bloom/params';
import { SSAO_PARAMS } from './ssao/params';
import { LIGHT_SHAFTS_PARAMS } from './lightShafts/params';
import { WET_LENS_PARAMS } from './wetLens/params';
import { TITLE_CARD_PARAMS } from './titleCard/params';
import { RETRO_PARAMS } from './retro/params';
import { HDR_CAMERA_PARAMS } from './hdrCamera/params';
import { WATERCOLOR_PARAMS } from './watercolor/params';

/**
 * 스크린 패스 모듈 목록 (docs/tools/editor.md). 만들지 않고도(GPU 없이) 순서를 검사하고 편집기에 보일 수 있게
 * 모듈마다 성질, 튜닝 조각, 셰이더 파일을 둔다. 성질은 만든 모듈과 같아야 한다 (`node/node.test.ts`).
 */
export interface PassModuleInfo extends PassTraits {
  /** 편집기에 보일 이름 */
  readonly label: string;
  readonly needsHdr?: boolean;
  /** 튜닝 조각 (`enabled` 포함). 콘텐츠 `tuning.ts`가 모듈 이름을 id로 페이지에 넣는다. */
  readonly params: Record<string, Param>;
  /** 셰이더 소스 파일 (`lib/shading/post/passes/` 기준) */
  readonly file: string;
  /**
   * 콘텐츠 없이 튜닝 값만으로 만들 수 있으면 `true` (`createStandalonePass`). 어느 콘텐츠에나 더할 수 있다 (결정 C7).
   * `false`면 콘텐츠가 만들 때나 매 프레임 값을 넣어 줘야 해서(초점 구간, 빛 상자) 그 콘텐츠 안에서만 켜고 끄고 순서를 바꾼다.
   */
  readonly standalone: boolean;
}

export const PASS_MODULES = {
  ssao: {
    name: 'ssao',
    label: '둘레 빛 가림 (SSAO)',
    kind: 'linear',
    needsDepth: true,
    params: SSAO_PARAMS,
    file: '../node/passes/ssao.ts',
    standalone: true,
  },
  depthOfField: {
    name: 'depthOfField',
    label: '피사계 심도',
    kind: 'linear',
    needsDepth: true,
    params: DEPTH_OF_FIELD_PARAMS,
    file: '../node/passes/depthOfField.ts',
    standalone: false,
  },
  lightShafts: {
    name: 'lightShafts',
    label: '부피 빛줄기',
    kind: 'linear',
    needsDepth: true,
    params: LIGHT_SHAFTS_PARAMS,
    file: '../node/passes/lightShafts.ts',
    standalone: false,
  },
  lensDistortion: {
    name: 'lensDistortion',
    label: '렌즈 왜곡',
    kind: 'linear',
    warps: true,
    params: LENS_DISTORTION_PARAMS,
    file: '../node/passes/lensDistortion.ts',
    standalone: true,
  },
  wetLens: {
    name: 'wetLens',
    label: '젖은 렌즈',
    kind: 'linear',
    warps: true,
    needsMipmaps: true,
    params: WET_LENS_PARAMS,
    file: '../node/passes/wetLens.ts',
    standalone: true,
  },
  lensFlare: {
    name: 'lensFlare',
    label: '렌즈 플레어',
    kind: 'linear',
    params: LENS_FLARE_PARAMS,
    file: '../node/passes/lensFlare.ts',
    standalone: true,
  },
  bloom: {
    name: 'bloom',
    label: '블룸',
    kind: 'linear',
    params: BLOOM_PARAMS,
    file: '../node/passes/bloom.ts',
    standalone: true,
  },
  titleCard: {
    name: 'titleCard',
    label: '제목 카드',
    kind: 'linear',
    params: TITLE_CARD_PARAMS,
    file: '../node/passes/titleCard.ts',
    standalone: false,
  },
  hdrCamera: {
    name: 'hdrCamera',
    label: 'HDR 카메라 (노출·톤)',
    kind: 'linear',
    needsHdr: true,
    params: HDR_CAMERA_PARAMS,
    file: '../node/passes/hdrCamera.ts',
    standalone: true,
  },
  retro: {
    name: 'retro',
    label: '레트로 열화',
    kind: 'linear',
    warps: true,
    params: RETRO_PARAMS,
    file: '../node/passes/retro.ts',
    standalone: true,
  },
  watercolor: {
    name: 'watercolor',
    label: '수채화',
    kind: 'linear',
    warps: true,
    needsDepth: true,
    params: WATERCOLOR_PARAMS,
    file: '../node/passes/watercolor.ts',
    standalone: true,
  },
  filmLook: {
    name: 'filmLook',
    label: '필름 룩',
    kind: 'display',
    params: FILM_LOOK_PARAMS,
    file: '../node/passes/filmLook.ts',
    standalone: true,
  },
} as const satisfies Record<string, PassModuleInfo>;

export type PassModuleName = keyof typeof PASS_MODULES;

export const isPassModule = (name: string): name is PassModuleName => Object.hasOwn(PASS_MODULES, name);

/** 이름 목록의 순서 문제. 괜찮으면 `null`. 모르는 이름도 문제다. */
export function passOrderProblem(names: readonly string[]): string | null {
  const unknown = names.filter((name) => !isPassModule(name));
  if (unknown.length > 0) return `모르는 스크린 패스 ${unknown.join(', ')}`;
  try {
    validatePassOrder(names.map((name) => PASS_MODULES[name as PassModuleName]));
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/**
 * 콘텐츠 튜닝의 체인 순서 값 (목록 값, 결정 C3). `options`는 이 콘텐츠가 넣을 수 있는 모듈,
 * `defaults`는 처음 순서다. 순서 규칙(`validatePassOrder`)을 어기는 목록은 받지 않는다.
 */
export function passChainParam(options: readonly PassModuleName[], defaults: readonly PassModuleName[]): ListParam {
  return {
    type: 'list',
    label: '순서',
    help: '위에서부터 차례로 화면에 입힌다. 깊이를 읽는 모듈은 화면을 휘는 모듈보다 앞에, 덧입히기(display) 모듈은 맨 뒤에 둔다',
    default: defaults,
    options,
    check: passOrderProblem,
  };
}
