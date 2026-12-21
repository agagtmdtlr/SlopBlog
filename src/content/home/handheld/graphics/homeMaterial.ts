import { DoubleSide } from 'three';
import type { PbrOptions } from '../../../../lib/shading';
import type { Texture } from 'three';
import { linkThreeDataTexture, linkThreeTexture } from '../../../../lib/texture/graphics/three';
import type { HomeMaterialSpec, HomeTexture, HomeWear } from '../look/homeMaterial';
import { pbr, pbrSlotted, type PbrMaterial } from './pbr';
import { HOME_LIGHTS } from './materials';
import { DUSK } from './duskRoom';
import { wear } from './wear';
import { curtainLightMask } from './windowLight';

/**
 * 소품 재질 값 묶음(`look/homeMaterial.ts`) → three 길 재질 (공용 PBR TSL판, docs/plans/webgpuPort/homePort.md "재질 묶음").
 * 빛은 메인 방 광원 묶음(`HOME_LIGHTS`)에서, 해진 느낌 그림은 모든 소품이 함께 쓰는 한 장(`wear.ts`)에서 온다.
 * 그림(`ImageTexture`)은 `linkThreeTexture`로 한 짝을 함께 쓰고, 다시 그리면 따라간다. gpu 길 짝은 `gpu/homeSceneMaterial.ts`.
 */
export function homeMaterial(spec: HomeMaterialSpec): PbrMaterial {
  const options: PbrOptions = {
    baseColor: color(spec.baseColor),
    roughness: spec.roughness,
    metallic: spec.metallic,
    emissive: color(spec.emissive),
    exposure: spec.exposure,
    surface: spec.surface,
    wear: spec.wear ? homeWear(spec.wear) : undefined,
    lights: HOME_LIGHTS,
    lightColor: spec.sunBoost === undefined ? undefined : boostedSun(spec.sunBoost),
    metersPerUnit: spec.metersPerUnit,
    map: texture(spec.map),
    mapBump: spec.mapBump,
    metalRoughMap: texture(spec.metalRoughMap),
    normalMap: texture(spec.normalMap),
    normalScale: spec.normalScale,
    sheen: spec.sheen ? [...spec.sheen] : undefined,
    sheenRoughness: spec.sheenRoughness,
    translucency: spec.translucency ? [...spec.translucency] : undefined,
    lightMask: spec.lightMask === 'curtain' ? curtainLightMask() : undefined,
    opacity: spec.opacity,
    alphaTest: spec.alphaTest,
    side: spec.doubleSided ? DoubleSide : undefined,
    roomBoost: spec.roomBoost,
  };
  const material = spec.slotted ? pbrSlotted(options) : pbr(options);
  if (spec.label) material.name = spec.label;
  if (spec.depthWrite !== undefined) material.depthWrite = spec.depthWrite;
  if (spec.depthOffset) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = material.polygonOffsetUnits = spec.depthOffset;
  }
  return material;
}

/** 해진 느낌 묶음 이름 → 공용 PBR `wear` 옵션 */
export function homeWear(choice: HomeWear): NonNullable<PbrOptions['wear']> {
  return typeof choice === 'string' ? wear(choice) : wear(choice.kind, choice.extra);
}

/** 우리 그림 → 함께 쓰는 three 텍스처 (없으면 그대로) */
export function homeThreeTexture(source: HomeTexture): Texture {
  return 'data' in source ? linkThreeDataTexture(source) : linkThreeTexture(source);
}

function texture(source: HomeTexture | null | undefined): Texture | null | undefined {
  return source ? homeThreeTexture(source) : source;
}

/** 고정 색은 복사해서, 바뀌는 색(`{ value }`)은 그 객체를 넘긴다 */
function color(value: HomeMaterialSpec['baseColor']): PbrOptions['baseColor'] {
  if (value === undefined) return undefined;
  return 'value' in value ? (value as PbrOptions['baseColor']) : [...value];
}

/** 노을 창빛에 배율을 곱한 값. 튜닝(`windowSun`)이 `DUSK.sunColor`를 고치면 그리기마다 따라간다 */
function boostedSun(boost: number): { readonly value: readonly number[] } {
  const out = [0, 0, 0];
  return {
    get value() {
      for (let i = 0; i < 3; i++) out[i] = DUSK.sunColor[i] * boost;
      return out;
    },
  };
}
