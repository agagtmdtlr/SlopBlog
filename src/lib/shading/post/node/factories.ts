import type { PassFactory, StandalonePassValues } from '../passList';
import type { PassModuleName } from '../passes/modules';
import { createBloomNode } from './passes/bloom';
import { createHdrCameraNode } from './passes/hdrCamera';
import { createLensFlareNode } from './passes/lensFlare';
import { createSsaoNode } from './passes/ssao';
import { createFilmLookNode } from './passes/filmLook';
import { createLensDistortionNode } from './passes/lensDistortion';
import { createRetroNode } from './passes/retro';
import { createWatercolorNode } from './passes/watercolor';
import { createWetLensNode } from './passes/wetLens';
import type { NodeScreenPass } from './types';

/** `standalonePassFactories`의 TSL판: 튜닝 값만으로 만드는 모듈. 초점·빛 상자를 콘텐츠가 넣는 피사계 심도·빛줄기는 `createDepthOfFieldNode`·`createLightShaftsNode`로 직접 만든다 */
export function standaloneNodePassFactories(values: StandalonePassValues): Partial<Record<PassModuleName, PassFactory<NodeScreenPass>>> {
  const factories: Partial<Record<PassModuleName, PassFactory<NodeScreenPass>>> = {};
  const { lensDistortion, wetLens, filmLook, retro, bloom, lensFlare, ssao, hdrCamera, watercolor } = values;
  if (lensDistortion) factories.lensDistortion = () => createLensDistortionNode(lensDistortion);
  if (wetLens) factories.wetLens = () => createWetLensNode(wetLens);
  if (retro) factories.retro = () => createRetroNode(retro);
  if (lensFlare) factories.lensFlare = () => createLensFlareNode(lensFlare);
  if (bloom) factories.bloom = () => createBloomNode(bloom);
  if (ssao) factories.ssao = () => createSsaoNode(ssao);
  if (hdrCamera) factories.hdrCamera = () => createHdrCameraNode(hdrCamera);
  if (watercolor) factories.watercolor = () => createWatercolorNode(watercolor);
  if (filmLook) factories.filmLook = () => createFilmLookNode(filmLook);
  return factories;
}
