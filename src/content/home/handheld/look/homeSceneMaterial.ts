import { Material, TextureRef } from '../../../../lib/scene';
import { WEAR_PROFILES, type HomeMaterialSpec, type LiveNumber, type LiveRgb, type Rgb, type WearProfile } from './homeMaterial';

/**
 * 소품 재질 값 묶음(`homeMaterial.ts`) → scene 층 재질 (`Material`, 공용 PBR 타입 `pbr`, docs/lib/shading/wgsl.md). 소품의 scene 노드 트리가 이것을 단다.
 * gpu 길은 그대로 그리고, three 길은 `userData.home`의 묶음을 `graphics/homeMaterial.ts`로 바꾼다 (`graphics/homeThree.ts`). 값 이름은 같은 공용 PBR 옵션이라 그대로 옮기고, 그림이 있으면 그 변형(`MAP` 따위)을 켠다.
 *
 * 그리는 동안 바뀌는 값(`{ value }`: 천장 등·로봇 눈 빛, 방 빛 배율)은 `syncHomeSceneMaterial`이 프레임마다 다시 넣는다.
 * 방 빛 배율·해 배율·해진 느낌 그림·세기는 메인 방 광원 묶음이 gpu 길에 들어올 때(포팅 메인 페이지 H3·H4) 재질 값과 텍스처 이름표로 잇는다:
 * 지금은 `userData.home`에 묶음을 두고 해진 느낌 그림 자리에 이름표 `home.wear`를 꽂는다.
 */
export const HOME_WEAR_TEXTURE = 'home.wear';

const wearRef = new TextureRef(HOME_WEAR_TEXTURE);

/** 공용 PBR 재질 타입 이름 (`lib/shading/wgsl/materials.ts`의 `PBR_MATERIAL`. 셰이더 글을 three 길 번들에 넣지 않으려고 이름만 쓴다) */
const PBR_TYPE = 'pbr';

export function homeSceneMaterial(spec: HomeMaterialSpec): Material {
  const material = new Material(PBR_TYPE, {}, spec.label ?? 'home');
  material.userData.home = spec;
  if (spec.roughness !== undefined) material.set('roughness', spec.roughness);
  if (spec.metallic !== undefined) material.set('metallic', spec.metallic);
  if (spec.exposure !== undefined) material.set('exposure', spec.exposure);
  if (spec.opacity !== undefined) material.set('opacity', spec.opacity);
  if (spec.metersPerUnit !== undefined) material.set('metersPerUnit', spec.metersPerUnit);
  if (spec.normalScale !== undefined) material.set('normalScale', spec.normalScale);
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
    material.setTexture('wear', wearRef).define('WEAR', true);
  }
  if (spec.sheen) material.set('sheen', spec.sheen).define('SHEEN', true);
  if (spec.alphaTest) material.set('alphaTest', spec.alphaTest).define('ALPHA_TEST', true);
  if (spec.doubleSided) material.define('DOUBLE_SIDED', true);
  syncHomeSceneMaterial(material);
  return material;
}

/** 그리는 동안 바뀌는 값(`{ value }`)을 지금 값으로 다시 넣는다 (같은 값이면 재질 `version`이 오르지 않는다) */
export function syncHomeSceneMaterial(material: Material): void {
  const spec = material.userData.home as HomeMaterialSpec | undefined;
  if (!spec) return;
  if (spec.baseColor) material.set('baseColor', rgb(spec.baseColor));
  if (spec.emissive) material.set('emissive', rgb(spec.emissive));
}

function rgb(value: Rgb | LiveRgb): readonly number[] {
  return 'value' in value ? value.value.slice(0, 3) : value;
}

/** 방 빛 배율의 지금 값 (광원 묶음이 gpu 길에 들어오면 쓴다) */
export function homeRoomBoost(spec: HomeMaterialSpec): number {
  const boost: number | LiveNumber | undefined = spec.roomBoost;
  return boost === undefined ? 1 : typeof boost === 'number' ? boost : boost.value;
}
