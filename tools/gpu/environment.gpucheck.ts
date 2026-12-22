import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { halfToFloat } from '../../src/lib/shading/wgsl/environment/dfgLut';
import { enableRoomEnvironment } from '../../src/lib/shading/wgsl/environment';
import { headlessGpu, loadDawn } from './headless';
import REFERENCE from './environment.reference.json';

/**
 * 방 환경 큐브 맵 (gpu 길 `EnvironmentCubeFeature` + `roomEnvironmentWgsl`)이 예전 three 길 `createNodeRoomEnvironment`(RoomEnvironment를 CubeCamera로)와
 * 면·밉마다 같은 값인지 견준다 (결정 N8, 포팅 단계 6 재질 격자의 티타늄 반사).
 * three 길은 WebGPU 포팅 8e에 지웠다: 그 값은 지우기 전에 Dawn으로 떠 둔 면·밉마다 모든 텍셀의 RGB 반정밀도 비트(`environment.reference.json`)다.
 */
const SIZE = REFERENCE.size;

/** 기록값을 밉·면마다 수로 푼다 (밉 0부터, 밉마다 면 0~5, 면마다 행 차례 RGB) */
function referenceLayers(): Float32Array[][] {
  const bytes = inflateSync(Buffer.from(REFERENCE.half, 'base64'));
  const half = new Uint16Array(new Uint8Array(bytes).buffer);
  const mips: Float32Array[][] = [];
  let at = 0;
  for (let mip = 0; mip <= Math.log2(SIZE); mip++) {
    const width = Math.max(1, SIZE >> mip);
    const faces: Float32Array[] = [];
    for (let face = 0; face < 6; face++) {
      const out = new Float32Array(width * width * 3);
      for (let i = 0; i < out.length; i++) out[i] = halfToFloat(half[at++]);
      faces.push(out);
    }
    mips.push(faces);
  }
  expect(at).toBe(half.length);
  return mips;
}

/** rgba16float 텍스처의 층 하나·밉 하나를 수로 읽는다 */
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
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = halfToFloat(raw[(y * bytesPerRow) / 2 + x * 4 + c]);
  return out;
}

const dawn = await loadDawn();

describe.skipIf(!dawn)('방 환경 큐브 맵: 예전 three 길 기록값과 gpu 길', () => {
  it('면 여섯·밉마다 값이 같다 (상대 차이)', async () => {
    const theirs = referenceLayers();

    // gpu 길: 기능을 켜고 몇 프레임 그린다
    const errors: string[] = [];
    const gpu = await headlessGpu(4, 4, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    const room = enableRoomEnvironment(render, { size: SIZE });
    const view = { camera: { position: [0, 0, 1], target: [0, 0, 0], up: [0, 1, 0], fovY: 1, near: 0.1, far: 10 }, environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: [0, 0, 0] } } as const;
    for (let i = 0; i < 200 && !render.textures.get(room.ref); i++) {
      render.render(view as never);
      await gpu.idle();
      await new Promise((r) => setTimeout(r, 5));
    }
    const ours = render.textures.get(room.ref);
    expect(errors).toEqual([]);
    expect(ours).toBeDefined();
    expect(room.maxLod).toBe(REFERENCE.maxLod);

    const rows: string[] = [];
    for (let mip = 0; mip <= Math.log2(SIZE); mip++) {
      let worst = 0;
      let sum = 0;
      let count = 0;
      for (let face = 0; face < 6; face++) {
        const a = await readHalfLayer(gpu.device, ours!.gpu, face, mip);
        const b = theirs[mip][face];
        expect(a.length, `밉 ${mip} 면 ${face}`).toBe(b.length);
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(a[i] - b[i]) / Math.max(0.05, Math.abs(b[i]));
          worst = Math.max(worst, d);
          sum += d;
          count++;
        }
      }
      rows.push(`밉 ${mip}: 평균 상대 차이 ${(sum / count).toFixed(4)}, 최대 ${worst.toFixed(3)}`);
      expect(sum / count, `밉 ${mip}`).toBeLessThan(0.005);
    }
    console.log(rows.join('\n'));
    render.dispose();
  }, 60_000);
});
