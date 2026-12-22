import { describe, expect, it } from 'vitest';
import { boxGeometry } from '../../src/lib/geometry';
import { OriginGrid } from '../../src/lib/editable/gpu/originGrid';
import { RenderContext } from '../../src/lib/render';
import { Material, Mesh, Scene } from '../../src/lib/scene';
import type { FrameView } from '../../src/runtime/frame';
import { headlessGpu, loadDawn, readTexture } from './headless';

const dawn = await loadDawn();
const SIZE = 128;

/** 편집기 원점 그리드(`lib/editable/gpu/originGrid.ts`)를 실제 장치로 그려 축 색이 보이고, 앞의 물체에 가려지고, 끄면 사라지는지 본다 */
describe.skipIf(!dawn)('원점 그리드 (gpu 길)', () => {
  it('바닥과 겹쳐도 축이 보이고 물체는 가리지 않는다', async () => {
    const errors: string[] = [];
    const gpu = await headlessGpu(SIZE, SIZE, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    const scene = new Scene('grid check');
    // 윗면이 원점 높이인 회색 바닥과, 원점에서 비껴 선 초록 상자
    scene.add(new Mesh(boxGeometry({ width: 40, height: 1, depth: 40 }), new Material('unlit', { color: [0.3, 0.3, 0.3] }), 'ground').setPosition(0, -0.5, 0));
    scene.add(new Mesh(boxGeometry({ width: 1, height: 2, depth: 1 }), new Material('unlit', { color: [0, 1, 0] }), 'box').setPosition(1.5, 1, 0));
    render.addScene(scene);
    const view: FrameView = {
      camera: { position: [0, 4, 6], target: [0, 0, 0], up: [0, 1, 0], fovY: 0.9, near: 0.1, far: 100 },
      environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0.2, 0.2, 0.2], groundColor: [0.1, 0.1, 0.1], background: [0, 0, 0] },
    };
    const count = async () => {
      let stats = render.render(view);
      for (let i = 0; i < 40 && stats.pending > 0; i++) {
        await new Promise((r) => setTimeout(r, 20));
        stats = render.render(view);
      }
      await gpu.idle();
      const pixels = await readTexture(gpu.device, gpu.backend.currentTexture());
      const seen = { red: 0, blue: 0, green: 0 };
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        if (g > 240 && r < 10 && b < 10) seen.green++;
        else if (r > b + 60 && r > g + 60) seen.red++;
        else if (b > r + 60) seen.blue++;
      }
      return seen;
    };
    const before = await count();
    const grid = new OriginGrid();
    grid.show(render);
    const on = await count();
    grid.show(null);
    const off = await count();
    console.log({ before, on, off });
    expect(errors).toEqual([]);
    expect(before.red + before.blue).toBe(0);
    expect(on.red).toBeGreaterThan(SIZE / 3);
    expect(on.blue).toBeGreaterThan(SIZE / 3);
    // 상자 앞면은 그리드에 덮이지 않는다 (맨 아래 모서리만 조금 겹친다)
    expect(on.green).toBeGreaterThan(before.green * 0.95);
    expect(off).toEqual(before);
    render.dispose();
  });
});
