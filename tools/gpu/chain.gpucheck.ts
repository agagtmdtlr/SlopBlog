import { describe, expect, it } from 'vitest';
import { boxGeometry, planeGeometry, sphereGeometry } from '../../src/lib/geometry';
import { RenderContext, ShadowFeature, type ScreenPass } from '../../src/lib/render';
import { Material, Mesh, Scene } from '../../src/lib/scene';
import { installShading, PBR_MATERIAL, TOON_MATERIAL } from '../../src/lib/shading/wgsl';
import { createLensDistortionGpu, createBloomGpu, createFilmLookGpu, createSsaoGpu, createWatercolorGpu, createDepthOfFieldGpu, createWetLensGpu } from '../../src/lib/shading/post/gpu';
import { LENS_DISTORTION_PARAMS } from '../../src/lib/shading/post/passes/lensDistortion/params';
import { BLOOM_PARAMS } from '../../src/lib/shading/post/passes/bloom/params';
import { FILM_LOOK_PARAMS } from '../../src/lib/shading/post/passes/filmLook/params';
import { SSAO_PARAMS } from '../../src/lib/shading/post/passes/ssao/params';
import { WATERCOLOR_PARAMS } from '../../src/lib/shading/post/passes/watercolor/params';
import { DEPTH_OF_FIELD_PARAMS } from '../../src/lib/shading/post/passes/depthOfField/params';
import { WET_LENS_PARAMS } from '../../src/lib/shading/post/passes/wetLens/params';
import type { FrameView } from '../../src/runtime/frame';
import { compareImages, headlessGpu, loadDawn, readTexture } from './headless';

const defaults = <T extends Record<string, { default: unknown }>>(params: T) =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, structuredClone(p.default)])) as { -readonly [K in keyof T]: T[K]['default'] extends readonly (infer E)[] ? E[] : T[K]['default'] };

const VIEW: FrameView = {
  camera: { position: [3, 2.5, 4], target: [0, 0.5, 0], up: [0, 1, 0], fovY: 0.8, near: 0.1, far: 30 },
  environment: { lightDirection: [0.4, 0.8, 0.45], lightColor: [2.2, 2, 1.8], skyColor: [0.35, 0.4, 0.5], groundColor: [0.2, 0.18, 0.15], background: [0.55, 0.62, 0.7] },
};

const dawn = await loadDawn();

/** 장면 하나를 렌더 창구로 그린다 (파이프라인이 다 될 때까지). 마지막 캔버스 픽셀 */
async function renderScene(passes: (render: RenderContext) => ScreenPass[], options: { scale?: number } = {}) {
  const errors: string[] = [];
  const gpu = await headlessGpu(160, 96, errors);
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  installShading(render);
  const scene = new Scene('check');
  const ground = new Mesh(planeGeometry({ width: 8, height: 8 }).rotateX(-Math.PI / 2), new Material(PBR_MATERIAL.name, { roughness: 0.8 }).define('SURFACE', true).set('surface', 7));
  const box = new Mesh(boxGeometry(), new Material(TOON_MATERIAL.name, { color: [0.9, 0.5, 0.3] }));
  box.setPosition(0, 0.5, 0);
  const ball = new Mesh(sphereGeometry({ radius: 0.6 }), new Material(PBR_MATERIAL.name, { roughness: 0.2, metallic: 0.8, baseColor: [0.9, 0.9, 1] }));
  ball.setPosition(1.4, 0.6, 0.8);
  ground.receiveShadow = box.castShadow = ball.castShadow = true;
  scene.add(ground, box, ball);
  render.addScene(scene);
  render.enable(new ShadowFeature({ area: { center: [0, 0, 0], radius: 5 } }));
  render.setScreenPasses(passes(render));
  if (options.scale) render.post.renderScale = options.scale;
  let stats = render.render(VIEW);
  for (let i = 0; i < 300 && (stats.pending > 0 || stats.draws === 0); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 5));
    stats = render.render(VIEW);
  }
  await gpu.idle();
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  render.dispose();
  return { pixels, errors, stats };
}

describe.skipIf(!dawn)('gpu 길 후처리 체인 (렌더 창구 전체)', () => {
  it('하는 일이 없는 모듈(왜곡 0)을 거쳐도 체인 없이 캔버스에 그린 것과 같다: 선형 타깃 → sRGB 내보내기가 맞다', async () => {
    const direct = await renderScene(() => []);
    const identity = { ...defaults(LENS_DISTORTION_PARAMS), edge: 0, chroma: 0 };
    const chained = await renderScene(() => [createLensDistortionGpu(identity)]);
    expect(direct.errors).toEqual([]);
    expect(chained.errors).toEqual([]);
    expect(chained.stats.pending).toBe(0);
    const diff = compareImages(chained.pixels, direct.pixels);
    console.log('체인 거침 vs 바로', diff);
    // 반투명이 없어 8비트 반올림 차이뿐이다 (sRGB 8비트 → 선형 Half-float → sRGB)
    expect(diff.level).toBeGreaterThan(20);
    expect(diff.mean).toBeLessThan(1);
  });

  it('깊이를 읽는 모듈 + 밉맵 모듈 + display, 내부 해상도 0.5에서도 오류 없이 그린다', async () => {
    const result = await renderScene(
      () => {
        const dof = createDepthOfFieldGpu({ ...defaults(DEPTH_OF_FIELD_PARAMS), samples: 16 });
        dof.setFocus(4, 6);
        return [createSsaoGpu(defaults(SSAO_PARAMS)), dof, createWatercolorGpu(defaults(WATERCOLOR_PARAMS)), createBloomGpu(defaults(BLOOM_PARAMS)), createWetLensGpu(defaults(WET_LENS_PARAMS)), createFilmLookGpu(defaults(FILM_LOOK_PARAMS))];
      },
      { scale: 0.5 },
    ).catch((e) => ({ pixels: new Uint8Array(4), errors: [String(e)], stats: { pending: -1 } }));
    console.log('긴 체인', result.errors, result.stats);
    expect(result.errors).toEqual([]);
    expect(result.stats.pending).toBe(0);
    let sum = 0;
    for (let i = 0; i < result.pixels.length; i += 4) sum += result.pixels[i];
    expect(sum / (result.pixels.length / 4)).toBeGreaterThan(20);
  });
});
