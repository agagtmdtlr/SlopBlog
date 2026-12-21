import { BufferUsage } from './flags';

/**
 * GPU 버퍼 하나와 그 크기 (docs/lib/gpu.md). 모자라면 두 배씩 늘려 새로 만든다 (그때 바인드 그룹을 다시 만들어야 하므로 `version`이 오른다).
 * 단계 0판이다. 단계 1에서 메모리 표시와 바뀐 범위만 올리기를 더한다.
 */
export class GpuBuffer {
  private buffer: GPUBuffer;
  private bytes: number;
  /** 버퍼를 새로 만들 때마다 오른다. 이 버퍼를 묶은 바인드 그룹은 숫자가 바뀌면 다시 만든다 */
  version = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly usage: GPUBufferUsageFlags,
    initialBytes: number,
    private readonly label?: string,
  ) {
    this.bytes = alignTo(Math.max(16, initialBytes), 16);
    this.buffer = this.make(this.bytes);
  }

  get gpu(): GPUBuffer {
    return this.buffer;
  }

  get size(): number {
    return this.bytes;
  }

  /** `data`를 `offset`(바이트)부터 쓴다. 자리가 모자라면 버퍼를 늘린다 (그때 앞의 내용은 사라지므로 늘 처음부터 쓰는 버퍼에 쓴다) */
  write(data: ArrayBufferView, offset = 0): void {
    const end = offset + data.byteLength;
    if (end > this.bytes) this.grow(end);
    this.device.queue.writeBuffer(this.buffer, offset, data.buffer, data.byteOffset, data.byteLength);
  }

  destroy(): void {
    this.buffer.destroy();
  }

  private grow(needed: number): void {
    let bytes = this.bytes;
    while (bytes < needed) bytes *= 2;
    this.buffer.destroy();
    this.bytes = bytes;
    this.buffer = this.make(bytes);
    this.version++;
  }

  private make(bytes: number): GPUBuffer {
    return this.device.createBuffer({ size: bytes, usage: this.usage | BufferUsage.COPY_DST, label: this.label });
  }
}

/** `value`를 `alignment`의 배수로 올린다 (WebGPU 버퍼 크기·uniform 오프셋 규칙) */
export const alignTo = (value: number, alignment: number): number => Math.ceil(value / alignment) * alignment;
