import { describe, expect, it } from 'vitest';
import { Matrix4, Object3D, DataTexture, Vector3 } from 'three';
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
import type { Param } from '../../../tuning/schema';
import { planChain } from '../screenPass';
import { standaloneNodePassFactories } from './factories';
import { createBloomNode } from './passes/bloom';
import { createHdrCameraNode } from './passes/hdrCamera';
import { createDepthOfFieldNode } from './passes/depthOfField';
import { createFilmLookNode } from './passes/filmLook';
import { createLensDistortionNode } from './passes/lensDistortion';
import { createLensFlareNode } from './passes/lensFlare';
import { createLightShaftsNode } from './passes/lightShafts';
import { createRetroNode } from './passes/retro';
import { createWatercolorNode } from './passes/watercolor';
import { createSsaoNode } from './passes/ssao';
import { createTitleCardNode } from './passes/titleCard';
import { createWetLensNode } from './passes/wetLens';
import { NodeScreenPassChain, createNodeCopyPass } from './chain';
import type { NodeScreenPass } from './types';

const pass = (name: string, extra: Partial<NodeScreenPass> = {}): NodeScreenPass => ({
  tsl: true,
  name,
  kind: 'linear',
  enabled: true,
  render() {},
  dispose() {},
  ...extra,
});

describe('WebGPU 후처리 체인', () => {
  it('WebGL판과 같은 순서 규칙을 어기면 예외를 던진다', () => {
    const chain = new NodeScreenPassChain();
    expect(() => chain.setPasses([pass('film', { kind: 'display' }), pass('retro')])).toThrow(/display 패스/);
    expect(() => chain.setPasses([pass('lens', { warps: true }), pass('dof', { needsDepth: true })])).toThrow(/깊이/);
    expect(() => chain.setPasses([pass('a'), pass('a')])).toThrow(/두 번/);
    chain.dispose();
  });

  it('차례는 WebGL판과 같은 계산이고 늘 HDR이다', () => {
    const passes = [pass('wet', { needsMipmaps: true, warps: true }), pass('retro', { warps: true }), pass('film', { kind: 'display' })];
    const plan = planChain(passes, true);
    expect(plan.decode).toBe(true);
    expect(plan.steps.map((s) => s.pass.name)).toEqual(['wet', 'retro']);
    expect(plan.display.map((p) => p.name)).toEqual(['film']);
    expect(plan.steps.every((s) => !s.outputSrgb || s.last)).toBe(true);
  });

  it('복사 모듈을 만들고 지운다 (GPU 없이)', () => {
    const copy = createNodeCopyPass();
    expect(copy.tsl).toBe(true);
    copy.dispose();
  });
});

const defaults = <P extends Record<string, Param>>(params: P) =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, Array.isArray(p.default) ? [...p.default] : p.default])) as never;

describe('WebGPU 후처리 모듈', () => {
  const texture = new DataTexture(new Uint8Array(4), 1, 1);
  const made = [
    createLensDistortionNode(defaults(LENS_DISTORTION_PARAMS)),
    createWetLensNode(defaults(WET_LENS_PARAMS)),
    createRetroNode(defaults(RETRO_PARAMS)),
    createFilmLookNode(defaults(FILM_LOOK_PARAMS)),
    createWatercolorNode(defaults(WATERCOLOR_PARAMS)),
    createTitleCardNode(defaults(TITLE_CARD_PARAMS), { texture }),
    createBloomNode(defaults(BLOOM_PARAMS)),
    createHdrCameraNode(defaults(HDR_CAMERA_PARAMS)),
    createLensFlareNode(defaults(LENS_FLARE_PARAMS)),
    createSsaoNode(defaults(SSAO_PARAMS)),
    createDepthOfFieldNode(defaults(DEPTH_OF_FIELD_PARAMS)),
    createLightShaftsNode(defaults(LIGHT_SHAFTS_PARAMS), {
      box: new Object3D(),
      min: new Vector3(),
      max: new Vector3(1, 1, 1),
      mask: { texture, matrix: new Matrix4() },
      color: [1, 1, 1],
    }),
  ];

  it('모듈 성질이 모듈 목록(PASS_MODULES)과 같다', () => {
    for (const pass of made) {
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

  it('혼자 도는 모듈은 모두 TSL판 만드는 함수가 있다', () => {
    const standalone = Object.values(PASS_MODULES).filter((m) => m.standalone).map((m) => m.name).sort();
    const factories = standaloneNodePassFactories({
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
  });
});
