import { describe, expect, it } from 'vitest';
import { boxGeometry, sphereGeometry } from '../../src/lib/geometry';
import { GpuRenderModes } from '../../src/lib/editable/gpu/renderModes';
import { RenderContext } from '../../src/lib/render';
import { Material, Mesh, Scene, SceneLights } from '../../src/lib/scene';
import { installShading, PBR_MATERIAL } from '../../src/lib/shading/wgsl';
import type { RenderMode } from '../../src/lib/editable';
import type { FrameView } from '../../src/runtime/frame';
import { headlessGpu, loadDawn, readTexture } from './headless';

const dawn = await loadDawn();
const SIZE = 96;

/**
 * 편집기 렌더 모드의 gpu 길 (`lib/editable/gpu/renderModes.ts`, 포팅 단계 7): 실제 장치(Dawn)로 빨간 PBR 상자와 공을 네 모드로 그려
 * 광원 보기는 회색 흙(빨강이 빠진다)과 광원 표시, 노멀은 법선 색, 와이어는 선(바탕이 비친다)인지 본다.
 */
describe.skipIf(!dawn)('렌더 모드 (gpu 길)', () => {
  it('실제·광원·와이어·노멀이 저마다 다르게 그려지고 오류가 없다', async () => {
    const errors: string[] = [];
    const gpu = await headlessGpu(SIZE, SIZE, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    installShading(render);
    render.lights = new SceneLights().setSun([0.3, 0.8, 0.5], [2, 2, 2]).setAmbient([0.3, 0.3, 0.3], [0.1, 0.1, 0.1]);
    const scene = new Scene('modes');
    const red = new Material(PBR_MATERIAL.name, { baseColor: [0.8, 0.05, 0.05], roughness: 0.6 }, 'red');
    scene.add(new Mesh(boxGeometry({ width: 1.2, height: 1.2, depth: 1.2 }), red, 'box').setRotation(0.4, 0.6, 0));
    scene.add(new Mesh(sphereGeometry({ radius: 0.4 }), red, 'ball').setPosition(1.1, 0.6, 0));
    render.addScene(scene);
    const view: FrameView = {
      camera: { position: [0, 0.5, 4], target: [0, 0, 0], up: [0, 1, 0], fovY: 0.8, near: 0.1, far: 50 },
      environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0.2, 0.2, 0.2], groundColor: [0.1, 0.1, 0.1], background: [0, 0, 0] },
    };
    const modes = new GpuRenderModes(render);
    const draw = async (mode: RenderMode) => {
      modes.set(mode, [{ position: [-1.2, 0.8, 0], direction: [1, 0, 0], color: [1, 0.6, 0.2], radius: 0.15, length: 1 }]);
      let stats = render.render(view);
      for (let i = 0; i < 40 && stats.pending > 0; i++) {
        await new Promise((r) => setTimeout(r, 20));
        stats = render.render(view);
      }
      expect(stats.pending, mode).toBe(0);
      await gpu.idle();
      return { pixels: await readTexture(gpu.device, gpu.backend.currentTexture()), stats };
    };
    /** 그린 픽셀(바탕 검정이 아닌 것)의 몫과, 그 픽셀에서 빨강이 초록·파랑보다 얼마나 센지 */
    const measure = (pixels: Uint8Array) => {
      let drawn = 0;
      let redness = 0;
      let blue = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        if (r + g + b < 6) continue;
        drawn++;
        redness += r - (g + b) / 2;
        blue += b;
      }
      return { drawn: drawn / (SIZE * SIZE), redness: redness / Math.max(1, drawn), blue: blue / Math.max(1, drawn) };
    };
    const lit = measure((await draw('lit')).pixels);
    const lighting = await draw('lighting');
    const clay = measure(lighting.pixels);
    const wire = measure((await draw('wireframe')).pixels);
    const normals = measure((await draw('normals')).pixels);
    console.log({ lit, clay, wire, normals, lightingDraws: lighting.stats.draws });
    expect(errors).toEqual([]);
    // 실제는 빨간 상자, 광원 보기는 회색 흙이라 빨강이 거의 빠진다 (광원 표시 공과 선이 더 그려진다)
    expect(lit.redness).toBeGreaterThan(30);
    expect(clay.redness).toBeLessThan(lit.redness / 3);
    expect(lighting.stats.draws).toBe(4);
    // 노멀은 면마다 다른 색이 칠해지고 (파랑이 든다), 와이어는 선이라 덜 덮는다
    expect(normals.drawn).toBeGreaterThan(0.1);
    expect(normals.blue).toBeGreaterThan(40);
    expect(wire.drawn).toBeGreaterThan(0.005);
    expect(wire.drawn).toBeLessThan(normals.drawn * 0.7);
    // 실제로 돌아오면 같은 그림
    const back = measure((await draw('lit')).pixels);
    expect(back.redness).toBeCloseTo(lit.redness, 0);
    modes.dispose();
    render.dispose();
  });
});
