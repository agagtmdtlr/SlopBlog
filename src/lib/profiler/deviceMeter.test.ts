import { describe, expect, it } from 'vitest';
import { bufferWriteBytes, DeviceMeter, textureWriteBytes, type MeteredDevice } from './deviceMeter';

describe('올린 바이트', () => {
  it('writeBuffer의 offset·size는 배열 보기면 요소 수, ArrayBuffer면 바이트다', () => {
    expect(bufferWriteBytes(new Float32Array(10))).toBe(40);
    expect(bufferWriteBytes(new Float32Array(10), 4)).toBe(24);
    expect(bufferWriteBytes(new Float32Array(10), 4, 2)).toBe(8);
    expect(bufferWriteBytes(new ArrayBuffer(40), 4, 2)).toBe(2);
    expect(bufferWriteBytes(new ArrayBuffer(40), 4)).toBe(36);
  });

  it('writeTexture는 줄 × 높이 × 층이고, 받은 자료보다 크게 세지 않는다', () => {
    expect(textureWriteBytes(new Uint8Array(1024), { bytesPerRow: 16 }, { width: 4, height: 4 })).toBe(64);
    expect(textureWriteBytes(new Uint8Array(1024), { bytesPerRow: 16 }, [4, 4, 2])).toBe(128);
    // 4 × 4 블록 압축: 높이 16이 블록 네 줄이다
    expect(textureWriteBytes(new Uint8Array(64), { bytesPerRow: 16 }, [16, 16])).toBe(64);
    expect(textureWriteBytes(new Uint8Array(64), { offset: 16 }, [4])).toBe(48);
  });
});

describe('DeviceMeter', () => {
  it('원래 함수를 그대로 부르며 세고, 되돌리면 그만 센다', () => {
    const seen: unknown[][] = [];
    class Queue {
      writeBuffer(...args: unknown[]) {
        seen.push([this instanceof Queue, ...args]);
      }
      writeTexture() {}
      copyExternalImageToTexture() {}
    }
    const device = {
      queue: new Queue(),
      createRenderPipeline: (desc: { label?: string }) => desc.label,
      createComputePipeline: () => 'compute',
    } as unknown as MeteredDevice;
    const meter = new DeviceMeter();
    const undo = meter.install(device);
    const data = new Uint8Array(8);
    device.queue.writeBuffer('b' as unknown as GPUBuffer, 0, data);
    device.queue.copyExternalImageToTexture({ source: {} as ImageBitmap }, {} as GPUTexture as never, [10, 5]);
    expect(seen).toEqual([[true, 'b', 0, data]]);
    expect(meter.uploadedBytes).toBe(8 + 200);
    expect(device.createRenderPipeline({ label: 'toon' } as GPURenderPipelineDescriptor)).toBe('toon');
    expect([meter.pipelines, meter.lastPipeline]).toEqual([1, 'toon']);
    undo();
    device.queue.writeBuffer('b' as unknown as GPUBuffer, 0, data);
    expect(meter.uploadedBytes).toBe(208);
    expect(Object.keys(device.queue)).toEqual([]);
  });
});
