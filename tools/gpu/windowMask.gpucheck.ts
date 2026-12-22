import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { TextureRef } from '../../src/lib/scene';
import { compareImages, headlessGpu, loadDawn, readTexture } from './headless';
import REFERENCE from './windowMask.reference.json';

/**
 * 창빛 가림 그림 (메인 페이지, docs/content/home/outside.md "창빛 가림 그림"): gpu 길 `WindowMaskFeature`가 예전 three 길 `WindowMaskNodeRenderer`와 같은 그림을 내는지 견준다.
 * 같은 그늘 층 삼각형(늘어진 커튼·잎 몇·움직이는 창짝)과 같은 창 구멍 픽셀로 그린다. three 길은 WebGPU 포팅 8d에 지웠다: 그 그림은 지우기 전에 Dawn으로 떠 둔
 * `windowMask.reference.json`이다. three는 렌더 타깃을 uv 위아래를 뒤집어 읽으므로 (WebGPU 백엔드) 떠 둘 때 줄 차례를 뒤집어 gpu 길 차례로 담았다.
 */
const SIZE = REFERENCE.size;

const dawn = await loadDawn();

describe.skipIf(!dawn)('창빛 가림 그림: 예전 three 길과 gpu 길', () => {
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
    const b = new Uint8Array(inflateSync(Buffer.from(REFERENCE.rgba, 'base64')));
    expect(b.length).toBe(a.length);
    const diff = compareImages(a, b);
    console.log(`창빛 가림 그림: 예전 three 길과 평균 ${diff.mean.toFixed(3)} 최대 ${diff.max}`);
    expect(diff.mean).toBeLessThan(0.5);
    render.dispose();
  }, 60_000);
});
