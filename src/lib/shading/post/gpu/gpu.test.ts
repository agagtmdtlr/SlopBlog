import { describe, expect, it } from 'vitest';
import { Matrix4 } from '../../../math';
import { Node } from '../../../scene';
import { ImageTexture, type TextureImage } from '../../../texture';
import type { Param } from '../../../tuning/schema';
import { PASS_MODULES, type PassModuleInfo } from '../passes/modules';
import { BLOOM_PARAMS } from '../passes/bloom/params';
import { HDR_CAMERA_PARAMS } from '../passes/hdrCamera/params';
import { DEPTH_OF_FIELD_PARAMS } from '../passes/depthOfField/params';
import { FILM_LOOK_PARAMS } from '../passes/filmLook/params';
import { LENS_DISTORTION_PARAMS } from '../passes/lensDistortion/params';
import { LENS_FLARE_PARAMS } from '../passes/lensFlare/params';
import { LIGHT_SHAFTS_PARAMS } from '../passes/lightShafts/params';
import { RETRO_PARAMS } from '../passes/retro/params';
import { WATERCOLOR_PARAMS } from '../passes/watercolor/params';
import { SSAO_PARAMS } from '../passes/ssao/params';
import { TITLE_CARD_PARAMS } from '../passes/titleCard/params';
import { WET_LENS_PARAMS } from '../passes/wetLens/params';
import {
  createBloomGpu,
  createDepthOfFieldGpu,
  createFilmLookGpu,
  createHdrCameraGpu,
  createLensDistortionGpu,
  createLensFlareGpu,
  createLightShaftsGpu,
  createRetroGpu,
  createSsaoGpu,
  createTitleCardGpu,
  createWatercolorGpu,
  createWetLensGpu,
  standaloneGpuPassFactories,
} from '.';

/**
 * gpu판 후처리 모듈의 성질 (WebGPU 포팅 8e에 TSL판 시험 `post/node/node.test.ts`에서 옮겼다). 장치 없이 만들기만 한다:
 * 텍스처·셰이더는 처음 그릴 때 만든다 (그림은 `tools/gpu/post.gpucheck.ts`가 본다).
 */
const defaults = <P extends Record<string, Param>>(params: P) =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, Array.isArray(p.default) ? [...p.default] : p.default])) as never;

describe('gpu판 후처리 모듈', () => {
  const image = new ImageTexture({ width: 1, height: 1 } as unknown as TextureImage);
  const made = [
    createLensDistortionGpu(defaults(LENS_DISTORTION_PARAMS)),
    createWetLensGpu(defaults(WET_LENS_PARAMS)),
    createRetroGpu(defaults(RETRO_PARAMS)),
    createFilmLookGpu(defaults(FILM_LOOK_PARAMS)),
    createWatercolorGpu(defaults(WATERCOLOR_PARAMS)),
    createTitleCardGpu(defaults(TITLE_CARD_PARAMS), { texture: image }),
    createBloomGpu(defaults(BLOOM_PARAMS)),
    createHdrCameraGpu(defaults(HDR_CAMERA_PARAMS)),
    createLensFlareGpu(defaults(LENS_FLARE_PARAMS)),
    createSsaoGpu(defaults(SSAO_PARAMS)),
    createDepthOfFieldGpu(defaults(DEPTH_OF_FIELD_PARAMS)),
    createLightShaftsGpu(defaults(LIGHT_SHAFTS_PARAMS), {
      box: new Node(),
      min: [0, 0, 0],
      max: [1, 1, 1],
      mask: { texture: () => null as never, matrix: new Matrix4() },
      color: [1, 1, 1],
    }),
  ];

  it('모듈 성질이 모듈 목록(PASS_MODULES)과 같다', () => {
    for (const pass of made) {
      expect(pass.gpuPass, pass.name).toBe(true);
      const info: PassModuleInfo = PASS_MODULES[pass.name as keyof typeof PASS_MODULES];
      expect(info, pass.name).toBeDefined();
      expect({ kind: pass.kind, needsDepth: pass.needsDepth ?? false, needsMipmaps: pass.needsMipmaps ?? false, warps: pass.warps ?? false }, pass.name).toEqual({
        kind: info.kind,
        needsDepth: info.needsDepth ?? false,
        needsMipmaps: info.needsMipmaps ?? false,
        warps: info.warps ?? false,
      });
    }
    expect(made.map((p) => p.name).sort()).toEqual(Object.keys(PASS_MODULES).sort());
    for (const pass of made) pass.dispose();
  });

  it('혼자 도는 모듈은 모두 gpu판 만드는 함수가 있다', () => {
    const standalone = Object.values(PASS_MODULES).filter((m) => m.standalone).map((m) => m.name).sort();
    const factories = standaloneGpuPassFactories({
      lensDistortion: defaults(LENS_DISTORTION_PARAMS),
      wetLens: defaults(WET_LENS_PARAMS),
      retro: defaults(RETRO_PARAMS),
      filmLook: defaults(FILM_LOOK_PARAMS),
      lensFlare: defaults(LENS_FLARE_PARAMS),
      bloom: defaults(BLOOM_PARAMS),
      ssao: defaults(SSAO_PARAMS),
      hdrCamera: defaults(HDR_CAMERA_PARAMS),
      watercolor: defaults(WATERCOLOR_PARAMS),
    });
    expect(Object.keys(factories).sort()).toEqual(standalone);
    for (const name of standalone) {
      const pass = factories[name as keyof typeof factories]!();
      expect(pass.name).toBe(name);
      pass.dispose();
    }
  });
});
