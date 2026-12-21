import type { RenderContext } from '../../../../../lib/render';
import { EnvironmentCubeFeature, type EnvironmentImage } from '../../../../../lib/render/features/environmentCube';
import { duskEnvironmentWgsl, type StripFrame } from '../../look/duskEnvironment';
import { HOME_ENVIRONMENT } from '../../look/homeLights';

/** 노을 방 환경 큐브 맵 한 변 (three 길 `createNodeSceneEnvironment` 기본과 같다) */
export const DUSK_ENVIRONMENT_SIZE = 256;

/**
 * 노을 방 환경 큐브 맵을 켠다 (gpu 길, three 길 `createDuskRoom` + `createNodeSceneEnvironment`): 같은 방을 광선으로 찾는 밝기 식(`look/duskEnvironment.ts`)으로 굽고
 * 이름표 `HOME_ENVIRONMENT`에 건다. `sky`는 창에 비친 노을 하늘 그림(캔버스면 뒤집어 올린다), `strip`은 화면 렌즈 반사띠 판.
 */
export function enableDuskEnvironment(render: RenderContext, sky: EnvironmentImage['source'], strip: StripFrame | null, size = DUSK_ENVIRONMENT_SIZE): EnvironmentCubeFeature {
  const feature = new EnvironmentCubeFeature(HOME_ENVIRONMENT, render.textures, {
    size,
    radiance: duskEnvironmentWgsl(strip),
    images: [{ name: 'sky', source: sky, flipY: !('data' in sky), colorSpace: 'srgb' }],
    label: 'dusk room',
  });
  render.enable(feature);
  return feature;
}
