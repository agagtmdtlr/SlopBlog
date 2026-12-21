import { describe, expect, it } from 'vitest';
import { TextureUsage } from '../../src/lib/gpu';
import { RenderContext } from '../../src/lib/render';
import { Node, Scene } from '../../src/lib/scene';
import { installShading } from '../../src/lib/shading/wgsl';
import { CURTAIN, PRINT, curtainPanel } from '../../src/content/home/handheld/look/curtain';
import { weaveField, weaveNormalMap } from '../../src/content/home/handheld/look/curtainWeave';
import { HOME_CURTAIN_MASK } from '../../src/content/home/handheld/look/homeLights';
import { homeSceneMaterial } from '../../src/content/home/handheld/look/homeSceneMaterial';
import { WINDOW } from '../../src/content/home/handheld/look/room';
import { setWindowOpenAmount, windowOpenAmount } from '../../src/content/home/handheld/look/sash';
import { DESK } from '../../src/content/home/handheld/look/studentDesk';
import type { FrameView } from '../../src/runtime/frame';
import { headlessGpu, loadDawn, readTexture } from './headless';

/** 방 쪽에서 넓은 자락을 본다 (판 좌표: x 방 쪽, y 안쪽, z 위). 해는 창 밖(−x)에서 커튼 뒤를 비춘다 */
const VIEW: FrameView = {
  camera: { position: [6, -8.7, 8], target: [WINDOW.curtain.x, -8.7, 8], up: [0, 0, 1], fovY: 0.9, near: 0.1, far: 60 },
  environment: { lightDirection: [-1, 0, 0.35], lightColor: [3, 2.6, 2.2], skyColor: [0.05, 0.05, 0.06], groundColor: [0.03, 0.03, 0.03], background: [0, 0, 0] },
};
const SIZE = 64;

const dawn = await loadDawn();

/**
 * 커튼 자락 두 장을 gpu 길로 그린다 (무늬 그림은 Node에서 그릴 수 없어 빼고, 면 결 노멀 맵·보풀 광택·비침·uv로 읽는 해짐은 실제 값).
 * `behind`는 커튼 뒤 창 구멍 그림의 밝기 (1 창, 0 벽). `seconds`만큼 바람에 흔든 모양을 그린다
 */
async function renderCurtain(behind: number, seconds = 0) {
  const errors: string[] = [];
  const gpu = await headlessGpu(SIZE, SIZE, errors);
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  installShading(render);
  const material = homeSceneMaterial({
    baseColor: [1, 1, 1],
    roughness: CURTAIN.roughness,
    metersPerUnit: DESK.metersPerUnit,
    normalMap: weaveNormalMap(CURTAIN.weaveTile * DESK.metersPerUnit, weaveField(), PRINT.weaves),
    normalScale: 1,
    wear: { kind: 'fabric', extra: { uvScale: 20 } },
    sheen: [CURTAIN.sheen, CURTAIN.sheen, CURTAIN.sheen],
    sheenRoughness: CURTAIN.sheenRoughness,
    translucency: [CURTAIN.translucency, CURTAIN.translucency, CURTAIN.translucency],
    lightMask: 'curtain',
    doubleSided: true,
  });
  const mask = gpu.texture({ width: 4, height: 4, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'curtain mask' });
  mask.write(new Uint8Array(4 * 16).fill(Math.round(behind * 255)), 16);
  render.textures.set(HOME_CURTAIN_MASK, mask);
  const root = new Node('curtain');
  const panels = WINDOW.curtain.panels.map((p, i) => curtainPanel(p.y[0], p.y[1], p.fold, p.depth, i * 7 + 3, i ? CURTAIN.gatheredSway : 1, material));
  for (const panel of panels) {
    panel.mesh.setPosition(WINDOW.curtain.x, 0, 0);
    root.add(panel.mesh);
  }
  const scene = new Scene('curtain');
  scene.add(root);
  render.addScene(scene);
  let stats = render.render(VIEW);
  for (let i = 0; i < 300 && (stats.pending > 0 || stats.draws === 0); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 5));
    stats = render.render(VIEW);
  }
  if (seconds > 0) {
    for (let t = 0; t <= seconds; t += 1 / 30) for (const panel of panels) panel.update(t);
    stats = render.render(VIEW);
  }
  await gpu.idle();
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  render.dispose();
  let sum = 0;
  for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
  return { pixels, errors, stats, mean: sum / (pixels.length / 4) / 3 };
}

describe.skipIf(!dawn)('커튼 자락 (gpu 길)', () => {
  it('커튼 뒤가 창이면 비침으로 밝고 벽이면 어둡다', async () => {
    const window = await renderCurtain(1);
    const wall = await renderCurtain(0);
    expect(window.errors).toEqual([]);
    expect(wall.errors).toEqual([]);
    expect(window.stats.draws).toBe(2);
    console.log('창 뒤', window.mean.toFixed(1), '벽 뒤', wall.mean.toFixed(1));
    expect(window.mean).toBeGreaterThan(wall.mean + 10);
  });

  it('바람에 흔든 모양을 다시 올려 그린다', async () => {
    const before = windowOpenAmount();
    setWindowOpenAmount(1);
    try {
      const still = await renderCurtain(1);
      const blown = await renderCurtain(1, 4);
      expect(blown.errors).toEqual([]);
      let changed = 0;
      for (let i = 0; i < still.pixels.length; i += 4) if (Math.abs(still.pixels[i] - blown.pixels[i]) > 8) changed++;
      console.log('바뀐 픽셀', changed);
      expect(changed).toBeGreaterThan(SIZE * SIZE * 0.02);
    } finally {
      setWindowOpenAmount(before);
    }
  });
});
