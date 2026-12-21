import { Material, TextureRef } from '../../../../lib/scene';
import { TUNED } from '../tuning';
import { HOME_CURTAIN_MASK, HOME_ENVIRONMENT, HOME_LIGHT_MASK, HOME_ROOM, windowMaskMatrix } from './homeLights';
import { WEAR_PROFILES, type HomeMaterialSpec, type LiveNumber, type LiveRgb, type Rgb, type WearProfile } from './homeMaterial';

/**
 * 소품 재질 값 묶음(`homeMaterial.ts`) → scene 층 재질 (`Material`, 공용 PBR 타입 `pbr`, docs/lib/shading/wgsl.md). 소품의 scene 노드 트리가 이것을 단다.
 * gpu 길은 그대로 그리고, three 길은 `userData.home`의 묶음을 `graphics/homeMaterial.ts`로 바꾼다 (`graphics/homeThree.ts`). 값 이름은 같은 공용 PBR 옵션이라 그대로 옮기고, 그림이 있으면 그 변형(`MAP` 따위)을 켠다.
 *
 * 그리는 동안 바뀌는 값(`{ value }`: 천장 등·로봇 눈 빛, 방 빛 배율)은 `syncHomeSceneMaterial`이 프레임마다 다시 넣는다.
 * 메인 방 빛은 공용 PBR의 재질 값·변형으로 잇는다 (`homeLights.ts`): 해 배율 `lightScale`, 창빛 가림 그림 `LIGHT_MASK`(이름표 `HOME_LIGHT_MASK`),
 * 방 환경 맵 `ENV_MAP`(이름표 `HOME_ENVIRONMENT`, 세기 = `HOME_ROOM` 세기 × 소품 배율). 해진 느낌 그림 자리에는 이름표 `home.wear`를 꽂는다.
 */
export const HOME_WEAR_TEXTURE = 'home.wear';

/** 해진 느낌 그림 이름표 (모든 소품이 함께 쓰는 한 장. gpu 길 보기가 그림을 단다) */
export const HOME_WEAR_REF = new TextureRef(HOME_WEAR_TEXTURE);

/** 공용 PBR 재질 타입 이름 (`lib/shading/wgsl/materials.ts`의 `PBR_MATERIAL`. 셰이더 글을 three 길 번들에 넣지 않으려고 이름만 쓴다) */
const PBR_TYPE = 'pbr';

/** 창빛 가림 그림의 자리 (모든 소품이 같다) */
const MASK_MATRIX = Array.from(windowMaskMatrix().elements);

export function homeSceneMaterial(spec: HomeMaterialSpec): Material {
  const material = new Material(PBR_TYPE, {}, spec.label ?? 'home');
  material.userData.home = spec;
  if (spec.roughness !== undefined) material.set('roughness', spec.roughness);
  if (spec.metallic !== undefined) material.set('metallic', spec.metallic);
  if (spec.exposure !== undefined) material.set('exposure', spec.exposure);
  if (spec.opacity !== undefined) material.set('opacity', spec.opacity);
  if (spec.metersPerUnit !== undefined) material.set('metersPerUnit', spec.metersPerUnit);
  if (spec.sheenRoughness !== undefined) material.set('sheenRoughness', spec.sheenRoughness);
  if (spec.map) {
    material.setTexture('map', spec.map).define('MAP', true);
    if (spec.mapBump) material.set('mapBump', spec.mapBump).define('MAP_BUMP', true);
  }
  if (spec.metalRoughMap) material.setTexture('metalRough', spec.metalRoughMap).define('METAL_ROUGH_MAP', true);
  if (spec.normalMap) material.setTexture('normalMap', spec.normalMap).define('NORMAL_MAP', true);
  // 슬롯 재질은 프리셋이 무늬를 켤 수 있게 무늬 코드를 늘 넣는다 (번호 -1이면 셰이더가 건너뛴다)
  if ((spec.surface !== undefined && spec.surface >= 0) || spec.slotted) material.set('surface', spec.surface ?? -1).define('SURFACE', true);
  if (spec.wear) {
    const profile: WearProfile = typeof spec.wear === 'string' ? WEAR_PROFILES[spec.wear] : { ...WEAR_PROFILES[spec.wear.kind], ...spec.wear.extra };
    material.set('wearWeights', profile.weights);
    if (profile.edge !== undefined) material.set('wearEdge', profile.edge);
    if (profile.tile !== undefined) material.set('wearTile', profile.tile);
    if (profile.uvScale !== undefined) material.set('wearUvScale', profile.uvScale);
    material.setTexture('wear', HOME_WEAR_REF).define('WEAR', true);
  }
  if (spec.sheen) material.set('sheen', spec.sheen).define('SHEEN', true);
  if (spec.translucency) material.set('translucency', spec.translucency).define('TRANSLUCENCY', true);
  if (spec.alphaTest) material.set('alphaTest', spec.alphaTest).define('ALPHA_TEST', true);
  if (spec.doubleSided) material.define('DOUBLE_SIDED', true);
  // 메인 방 빛 (`homeLights.ts`): 해 배율, 창빛 가림 그림, 방 환경 맵. 그림은 gpu 길 보기가 이름표에 단다
  if (spec.sunBoost !== undefined) material.set('lightScale', spec.sunBoost);
  material.setTexture('lightMask', spec.lightMask === 'curtain' ? HOME_CURTAIN_MASK : HOME_LIGHT_MASK).set('lightMaskMatrix', MASK_MATRIX).define('LIGHT_MASK', true);
  material.setTexture('env', HOME_ENVIRONMENT).define('ENV_MAP', true);
  syncHomeSceneMaterial(material);
  return material;
}

/** 그리는 동안 바뀌는 값(`{ value }`)을 지금 값으로 다시 넣는다 (같은 값이면 재질 `version`이 오르지 않는다) */
export function syncHomeSceneMaterial(material: Material): void {
  const spec = material.userData.home as HomeMaterialSpec | undefined;
  if (!spec) return;
  if (spec.baseColor) material.set('baseColor', rgb(spec.baseColor));
  if (spec.emissive) material.set('emissive', rgb(spec.emissive));
  if (spec.normalScale !== undefined) material.set('normalScale', typeof spec.normalScale === 'number' ? spec.normalScale : spec.normalScale.value);
  // 해진 느낌 세기 (튜닝 `wear.strength`, 편집기 "해진 느낌". three 길 `wear.ts`와 같다)
  if (spec.wear) material.set('wearStrength', TUNED.wear.strength);
  // 방 빛 세기 × 소품 배율 (three 길 `boostedRoomIntensity`와 같다)
  const boost = spec.roomBoost === undefined ? 1 : typeof spec.roomBoost === 'number' ? spec.roomBoost : spec.roomBoost.value;
  material.set('envIntensity', HOME_ROOM.intensity.value * boost);
  material.set('envMaxLod', HOME_ROOM.maxLod.value);
}

function rgb(value: Rgb | LiveRgb): readonly number[] {
  return 'value' in value ? value.value.slice(0, 3) : value;
}

/** 방 빛 배율의 지금 값 (광원 묶음이 gpu 길에 들어오면 쓴다) */
export function homeRoomBoost(spec: HomeMaterialSpec): number {
  const boost: number | LiveNumber | undefined = spec.roomBoost;
  return boost === undefined ? 1 : typeof boost === 'number' ? boost : boost.value;
}
