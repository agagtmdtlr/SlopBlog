import type { ScreenPass } from '../../../render';
import type { PassFactory, StandalonePassValues } from '../passList';
import type { PassModuleName } from '../passes/modules';
import { createBloomGpu } from './bloom';
import { createFilmLookGpu } from './filmLook';
import { createHdrCameraGpu } from './hdrCamera';
import { createLensDistortionGpu } from './lensDistortion';
import { createLensFlareGpu } from './lensFlare';
import { createRetroGpu } from './retro';
import { createSsaoGpu } from './ssao';
import { createWatercolorGpu } from './watercolor';
import { createWetLensGpu } from './wetLens';

/**
 * `standaloneNodePassFactories`의 gpu판: 튜닝 값만으로 만드는 모듈. 초점·빛 상자·제목 그림을 콘텐츠가 넣는 피사계 심도·빛줄기·제목 카드는
 * `createDepthOfFieldGpu`·`createLightShaftsGpu`·`createTitleCardGpu`로 직접 만든다. `ScreenPassList`에 그대로 넣는다.
 */
export function standaloneGpuPassFactories(values: StandalonePassValues): Partial<Record<PassModuleName, PassFactory<ScreenPass>>> {
  const factories: Partial<Record<PassModuleName, PassFactory<ScreenPass>>> = {};
  const { lensDistortion, wetLens, filmLook, retro, bloom, lensFlare, ssao, hdrCamera, watercolor } = values;
  if (lensDistortion) factories.lensDistortion = () => createLensDistortionGpu(lensDistortion);
  if (wetLens) factories.wetLens = () => createWetLensGpu(wetLens);
  if (retro) factories.retro = () => createRetroGpu(retro);
  if (lensFlare) factories.lensFlare = () => createLensFlareGpu(lensFlare);
  if (bloom) factories.bloom = () => createBloomGpu(bloom);
  if (ssao) factories.ssao = () => createSsaoGpu(ssao);
  if (hdrCamera) factories.hdrCamera = () => createHdrCameraGpu(hdrCamera);
  if (watercolor) factories.watercolor = () => createWatercolorGpu(watercolor);
  if (filmLook) factories.filmLook = () => createFilmLookGpu(filmLook);
  return factories;
}
