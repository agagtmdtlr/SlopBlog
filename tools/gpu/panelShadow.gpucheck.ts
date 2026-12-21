import { describe, expect, it } from 'vitest';
import { boxGeometry, planeGeometry } from '../../src/lib/geometry';
import { PanelShadowFeature, RenderContext } from '../../src/lib/render';
import { Material, Mesh, Scene, SceneLights } from '../../src/lib/scene';
import { installShading, PBR_MATERIAL } from '../../src/lib/shading/wgsl';
import type { FrameView } from '../../src/runtime/frame';
import { headlessGpu, loadDawn, readTexture } from './headless';

/** 위에서 내려다본 바닥. 해는 끄고(검정) 판 광원 하나만 바닥을 비춘다 */
const VIEW: FrameView = {
  camera: { position: [0, 8, 0.01], target: [0, 0, 0], up: [0, 0, -1], fovY: 0.9, near: 0.1, far: 30 },
  environment: { lightDirection: [0, 1, 0], lightColor: [0, 0, 0], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: [0, 0, 0] },
};
const SIZE = 96;
const PANEL = { position: [0, 3, 0] as [number, number, number], normal: [0, -1, 0] as [number, number, number] };

const dawn = await loadDawn();

/** 판 광원 아래 바닥과 그 사이 상자를 그린다. 그림자 기능이 있으면 판 바로 아래에서 본다 */
async function renderPanel(withShadow: boolean) {
  const errors: string[] = [];
  const gpu = await headlessGpu(SIZE, SIZE, errors);
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  installShading(render);
  const scene = new Scene('panel shadow');
  const ground = new Mesh(planeGeometry({ width: 8, height: 8 }).rotateX(-Math.PI / 2), new Material(PBR_MATERIAL.name, { roughness: 0.9, baseColor: [0.8, 0.8, 0.8] }));
  const box = new Mesh(boxGeometry(), new Material(PBR_MATERIAL.name, { roughness: 0.9 }));
  box.setPosition(1, 1.2, 0);
  box.setScale(0.6, 0.2, 0.6);
  box.castShadow = true;
  scene.add(ground, box);
  render.addScene(scene);
  const lights = SceneLights.fromEnvironment(VIEW.environment);
  lights.setPanels([{ ...PANEL, color: [6, 6, 6] }], 0.3);
  render.lights = lights;
  if (withShadow) {
    const feature = new PanelShadowFeature({ panels: 1, size: 256, fov: 130 });
    feature.setPanel(0, { eye: PANEL.position, target: [0, 0, 0], up: [0, 0, -1] }).setCount(1);
    render.enable(feature);
  }
  let stats = render.render(VIEW);
  for (let i = 0; i < 300 && (stats.pending > 0 || stats.draws === 0); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 5));
    stats = render.render(VIEW);
  }
  render.render(VIEW);
  await gpu.idle();
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  render.dispose();
  return { pixels, errors };
}

/** 바닥 자리 (x, z)를 화면 픽셀 밝기(빨강)로 읽는다 (위에서 본 그림: x 오른쪽, z 아래) */
function at(pixels: Uint8Array, x: number, z: number): number {
  const half = 8 * Math.tan(0.45);
  const px = Math.round(((x / half) * 0.5 + 0.5) * (SIZE - 1));
  const py = Math.round(((z / half) * 0.5 + 0.5) * (SIZE - 1));
  return pixels[(py * SIZE + px) * 4];
}

describe.skipIf(!dawn)('판 광원 그림자 (PanelShadowFeature)', () => {
  it('판과 바닥 사이 상자가 바닥에 그림자를 드리우고, 그 밖은 그림자 기능이 없을 때와 같다', async () => {
    const lit = await renderPanel(false);
    const shaded = await renderPanel(true);
    expect(lit.errors).toEqual([]);
    expect(shaded.errors).toEqual([]);
    // 판(0, 3, 0)에서 상자(1, 1.2, 0)를 지나 바닥에 닿는 곳: x ≈ 1 × 3 / 1.8 ≈ 1.67
    const under = { lit: at(lit.pixels, 1.67, 0), shaded: at(shaded.pixels, 1.67, 0) };
    const open = { lit: at(lit.pixels, -1.67, 0), shaded: at(shaded.pixels, -1.67, 0) };
    console.log('그림자 자리', under, '빈 자리', open);
    expect(under.lit).toBeGreaterThan(40);
    expect(under.shaded).toBeLessThan(under.lit * 0.3);
    expect(Math.abs(open.shaded - open.lit)).toBeLessThanOrEqual(2);
  });
});
