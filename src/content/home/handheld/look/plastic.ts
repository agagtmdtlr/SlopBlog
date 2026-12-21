import type { Finish, PlasticOptions } from '../../../../lib/handheld/skin';
import { linearHex } from '../../../../lib/math/color';
import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { homeMaterialSpec, type HomeMaterialSpec } from './homeMaterial';

/** 책상 위 휴대용 게임기 플라스틱 재질 값 (두 길이 같이 쓴다: three 길 `graphics/materials.ts`의 `plastic`, gpu 길 게임기 모델 피부) */

/** 월드 단위 1(몸체 너비)이 실제 몇 미터인지. 표면 결의 크기를 실제 기기(너비 9cm)에 맞춘다. */
const METERS_PER_UNIT = 0.09;

const SURFACE: Record<Finish, number> = {
  rough: SURFACE_KINDS.plastic,
  glossy: SURFACE_KINDS.glossyPlastic,
  lens: SURFACE_KINDS.glass,
  flat: -1,
};

/** 게임기 플라스틱 재질 값 묶음 (마감 `finish`가 표면 무늬·해진 느낌·렌즈 투명도를 고른다) */
export function plasticSpec(options: PlasticOptions): HomeMaterialSpec {
  const finish = options.finish ?? 'flat';
  const glow = options.glow ? linearHex(options.glow.color).map((v) => v * options.glow!.strength) : [0, 0, 0];
  return homeMaterialSpec({
    srgb: options.color,
    roughness: options.roughness ?? 0.5,
    metallic: 0,
    emissive: glow as [number, number, number],
    exposure: 1,
    surface: SURFACE[finish],
    metersPerUnit: METERS_PER_UNIT,
    opacity: finish === 'lens' ? 0.16 : 1,
  });
}
