import { describe, expect, it } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { TextureRef } from '../../src/lib/scene';
import { compareImages, headlessGpu, headlessThree, loadDawn, readTexture } from './headless';

/**
 * 창빛 가림 그림 (메인 페이지, docs/content/home/outside.md "창빛 가림 그림"): gpu 길 `WindowMaskFeature`가 three 길 `WindowMaskNodeRenderer`와 같은 그림을 내는지 견준다.
 * 같은 그늘 층 삼각형(늘어진 커튼·잎 몇·움직이는 창짝)과 같은 창 구멍 픽셀로 두 길이 그린다. three는 렌더 타깃을 uv 위아래를 뒤집어 읽으므로
 * (WebGPU 백엔드) 두 그림의 줄 차례는 서로 뒤집혀 있어야 재질이 같은 자리를 읽는다.
 */
const SIZE = 128;

const dawn = await loadDawn();

describe.skipIf(!dawn)('창빛 가림 그림: three 길과 gpu 길', () => {
  it('그늘 층·흐림·창 구멍 곱하기가 같다', async () => {
    const { shadowTriangles } = await import('../../src/content/home/handheld/look/windowMask');
    // 잎 둘 (12점 테두리)과 가지 하나: 창 앞 판 좌표
    const leaf = (cx: number, cy: number, cz: number) =>
      Array.from({ length: 12 }, (_, k) => {
        const a = (k / 12) * Math.PI * 2;
        return [cx, cy + Math.cos(a) * 0.6, cz + Math.sin(a) * 0.3];
      }).flat();
    const leaves = { leaves: [...leaf(-12, -4, 8), ...leaf(-12, 0, 10)], leafPoints: 12, twigs: [-12, -6, 6, -12, 1, 11], twigWidth: [0.2], opacity: 0.6 };
    const triangles = shadowTriangles(null, leaves);
    const copy = { positions: triangles.positions.slice(), shades: triangles.shades.slice(), curtain: triangles.curtain, count: triangles.count };
    // 창 구멍: 가운데 밝은 사각, 0번 줄이 창 면 아래
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const lit = x > SIZE * 0.2 && x < SIZE * 0.8 && y > SIZE * 0.1 && y < SIZE * 0.6 ? 255 : 30;
        data.set([lit, lit, lit, 255], (y * SIZE + x) * 4);
      }
    const blurPixels = 2;

    // three 길
    const three = await headlessThree(4, 4);
    const { WindowMaskNodeRenderer } = await import('../../src/content/home/shaders/windowMask');
    const hole = new three.THREE.DataTexture(data, SIZE, SIZE);
    hole.needsUpdate = true;
    const theirs = new WindowMaskNodeRenderer(SIZE, hole, blurPixels);
    theirs.render(three.renderer as never, copy);
    await three.device.queue.onSubmittedWorkDone();
    const theirTexture = (three.renderer.backend as unknown as { get(o: object): { texture: GPUTexture } }).get(theirs.texture).texture;
    const b = await readTexture(three.device, theirTexture);

    // gpu 길
    const errors: string[] = [];
    const gpu = await headlessGpu(4, 4, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    const { WindowMaskFeature } = await import('../../src/content/home/handheld/graphics/gpu/windowMaskFeature');
    const ref = new TextureRef('mask');
    const feature = new WindowMaskFeature(ref, render.textures, { size: SIZE, hole: { width: SIZE, height: SIZE, data }, blurPixels });
    render.enable(feature);
    feature.setTriangles(copy);
    const view = { camera: { position: [0, 0, 1], target: [0, 0, 0], up: [0, 1, 0], fovY: 1, near: 0.1, far: 10 }, environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: [0, 0, 0] } } as const;
    for (let i = 0; i < 200 && !render.textures.get(ref); i++) {
      render.render(view as never);
      await gpu.idle();
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(errors).toEqual([]);
    const ours = render.textures.get(ref);
    expect(ours).toBeDefined();
    const a = await readTexture(gpu.device, ours!.gpu);
    const flip = (pixels: Uint8Array) => {
      const out = new Uint8Array(pixels.length);
      const row = SIZE * 4;
      for (let y = 0; y < SIZE; y++) out.set(pixels.subarray(y * row, (y + 1) * row), (SIZE - 1 - y) * row);
      return out;
    };
    const direct = compareImages(a, b);
    const flipped = compareImages(a, flip(b));
    console.log(`창빛 가림 그림: 뒤집어 견줌 평균 ${flipped.mean.toFixed(3)} 최대 ${flipped.max}, 그대로 견줌 평균 ${direct.mean.toFixed(3)}`);
    expect(flipped.mean).toBeLessThan(0.5);
    render.dispose();
  }, 60_000);
});
