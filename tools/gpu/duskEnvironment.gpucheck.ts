import { describe, expect, it } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { headlessGpu, headlessThree, loadDawn } from './headless';

/**
 * 노을 방 환경 큐브 맵 (메인 페이지): gpu 길 `enableDuskEnvironment`(광선으로 찾는 밝기 식)가 three 길 `createDuskRoom` + `createNodeSceneEnvironment`(CubeCamera 래스터화)와
 * 면·밉마다 같은 값인지 견준다. 창의 노을 하늘 그림은 같은 픽셀(사이트는 캔버스 그림)로, 반사띠는 같은 방향으로 둔다.
 */
const SIZE = 32;
const SKY = 8;

async function readHalfLayer(device: GPUDevice, texture: GPUTexture, layer: number, mip: number): Promise<Float32Array> {
  const width = Math.max(1, texture.width >> mip);
  const height = Math.max(1, texture.height >> mip);
  const bytesPerRow = Math.ceil((width * 8) / 256) * 256;
  const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture, mipLevel: mip, origin: { x: 0, y: 0, z: layer } }, { buffer, bytesPerRow }, [width, height, 1]);
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const raw = new Uint16Array(buffer.getMappedRange().slice(0));
  buffer.unmap();
  buffer.destroy();
  const { halfToFloat } = await import('../../src/lib/shading/wgsl/environment/dfgLut');
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = halfToFloat(raw[(y * bytesPerRow) / 2 + x * 4 + c]);
  return out;
}

const dawn = await loadDawn();

describe.skipIf(!dawn)('노을 방 환경 큐브 맵: three 길과 gpu 길', () => {
  it('면 여섯·밉마다 값이 같다 (상대 차이)', async () => {
    // 하늘 그림: 위로 갈수록 붉은 띠 (0번 줄이 그림 아래)
    const data = new Uint8Array(SKY * SKY * 4);
    for (let y = 0; y < SKY; y++) for (let x = 0; x < SKY; x++) data.set([60 + y * 24, 40 + x * 10, 120 - y * 10, 255], (y * SKY + x) * 4);
    const direction = [0.3, -0.2, 0.93] as [number, number, number];

    // three 길
    const three = await headlessThree(4, 4);
    const { THREE } = three;
    const { createDuskRoom, createReflectionStrip, REFLECTION_STRIP } = await import('../../src/content/home/handheld/graphics/duskRoom');
    const { createNodeSceneEnvironment } = await import('../../src/lib/shading/node/environment');
    const sky = new THREE.DataTexture(data, SKY, SKY);
    sky.colorSpace = THREE.SRGBColorSpace;
    sky.needsUpdate = true;
    const room = createDuskRoom([createReflectionStrip({ direction: new THREE.Vector3(...direction), ...REFLECTION_STRIP })], sky);
    const theirs = createNodeSceneEnvironment(three.renderer, room, SIZE);
    await three.renderer.backend.device.queue.onSubmittedWorkDone();
    const theirTexture = (three.renderer.backend as unknown as { get(o: object): { texture: GPUTexture } }).get(theirs.texture).texture;

    // gpu 길
    const errors: string[] = [];
    const gpu = await headlessGpu(4, 4, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    const { enableDuskEnvironment } = await import('../../src/content/home/handheld/graphics/gpu/duskEnvironment');
    const { reflectionStripFrame } = await import('../../src/content/home/handheld/look/duskEnvironment');
    const { HOME_ENVIRONMENT } = await import('../../src/content/home/handheld/look/homeLights');
    enableDuskEnvironment(render, { width: SKY, height: SKY, data }, reflectionStripFrame(direction), SIZE);
    const view = { camera: { position: [0, 0, 1], target: [0, 0, 0], up: [0, 1, 0], fovY: 1, near: 0.1, far: 10 }, environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: [0, 0, 0] } } as const;
    for (let i = 0; i < 200 && !render.textures.get(HOME_ENVIRONMENT); i++) {
      render.render(view as never);
      await gpu.idle();
      await new Promise((r) => setTimeout(r, 5));
    }
    const ours = render.textures.get(HOME_ENVIRONMENT);
    expect(errors).toEqual([]);
    expect(ours).toBeDefined();
    const rows: string[] = [];
    for (let mip = 0; mip <= Math.log2(SIZE); mip++) {
      let sum = 0;
      let count = 0;
      let worst = 0;
      for (let face = 0; face < 6; face++) {
        const a = await readHalfLayer(gpu.device, ours!.gpu, face, mip);
        const b = await readHalfLayer(three.device, theirTexture, face, mip);
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(a[i] - b[i]) / Math.max(0.05, Math.abs(b[i]));
          worst = Math.max(worst, d);
          sum += d;
          count++;
        }
      }
      rows.push(`밉 ${mip}: 평균 상대 차이 ${(sum / count).toFixed(4)}, 최대 ${worst.toFixed(3)}`);
      expect(sum / count, `밉 ${mip}`).toBeLessThan(0.02);
    }
    console.log(rows.join('\n'));
    render.dispose();
  }, 60_000);
});
