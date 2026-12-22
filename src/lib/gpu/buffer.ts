import { BufferUsage } from './flags';
import type { GpuMemory, GpuResourceKind } from './memory';

/** 버퍼를 만드는 데 필요한 것 (`GpuContext`가 이 모양이다). 테스트는 가짜 장치를 넣는다 */
export interface GpuBufferOwner {
  readonly device: GPUDevice;
  readonly memory?: GpuMemory;
}

/** 쓰임 표시로 메모리 표의 갈래를 정한다: 꼭짓점·인덱스면 지오메트리, 아니면 버퍼 */
export const resourceKindOf = (usage: GPUBufferUsageFlags): GpuResourceKind =>
  usage & (BufferUsage.VERTEX | BufferUsage.INDEX) ? 'geometry' : 'buffer';

let nextBufferId = 1;

/**
 * GPU 버퍼 하나와 그 크기 (docs/lib/gpu.md "자원"). 모자라면 두 배씩 늘려 새로 만든다 (그때 바인드 그룹을 다시 만들어야 하므로 `version`이 오른다).
 * 만든 크기는 `GpuMemory`에 적는다. 쓰기는 늘 `COPY_DST`로 대기열에 올린다 (`writeBuffer`).
 */
export class GpuBuffer {
  /** 바인드 그룹 키에 넣는 번호 (만들 때 하나) */
  readonly id = nextBufferId++;
  private buffer: GPUBuffer;
  private bytes: number;
  private release: () => void = () => {};
  private readonly device: GPUDevice;
  private readonly memory?: GpuMemory;
  /** 버퍼를 새로 만들 때마다 오른다. 이 버퍼를 묶은 바인드 그룹은 숫자가 바뀌면 다시 만든다 */
  version = 0;

  constructor(
    owner: GpuBufferOwner,
    private readonly usage: GPUBufferUsageFlags,
    initialBytes: number,
    private readonly label?: string,
  ) {
    this.device = owner.device;
    this.memory = owner.memory;
    this.bytes = alignTo(Math.max(16, initialBytes), 16);
    this.buffer = this.make(this.bytes);
  }

  /** 내용을 담아 만든다 (지오메트리처럼 한 번 올리고 두는 버퍼) */
  static withData(owner: GpuBufferOwner, usage: GPUBufferUsageFlags, data: ArrayBufferView, label?: string): GpuBuffer {
    const buffer = new GpuBuffer(owner, usage, data.byteLength, label);
    buffer.write(data);
    return buffer;
  }

  get gpu(): GPUBuffer {
    return this.buffer;
  }

  get size(): number {
    return this.bytes;
  }

  /**
   * `data`를 `offset`(바이트)부터 쓴다. 자리가 모자라면 버퍼를 늘린다 (그때 앞의 내용은 사라지므로 늘 처음부터 쓰는 버퍼에 쓴다).
   * 쓰는 길이는 4바이트 배수로 올린다 (`writeBuffer` 규칙, 홀수 개 Uint16 인덱스).
   */
  write(data: ArrayBufferView, offset = 0): void {
    const length = alignTo(data.byteLength, 4);
    const end = offset + length;
    if (end > this.bytes) this.grow(end);
    if (length === data.byteLength) {
      this.device.queue.writeBuffer(this.buffer, offset, data.buffer, data.byteOffset, data.byteLength);
      return;
    }
    const padded = new Uint8Array(length);
    padded.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    this.device.queue.writeBuffer(this.buffer, offset, padded.buffer, 0, length);
  }

  destroy(): void {
    this.buffer.destroy();
    this.release();
  }

  private grow(needed: number): void {
    let bytes = this.bytes;
    while (bytes < needed) bytes *= 2;
    this.destroy();
    this.bytes = bytes;
    this.buffer = this.make(bytes);
    this.version++;
  }

  private make(bytes: number): GPUBuffer {
    this.release = this.memory?.track(resourceKindOf(this.usage), bytes) ?? (() => {});
    return this.device.createBuffer({ size: bytes, usage: this.usage | BufferUsage.COPY_DST, label: this.label });
  }
}

/** `value`를 `alignment`의 배수로 올린다 (WebGPU 버퍼 크기·uniform 오프셋 규칙) */
export const alignTo = (value: number, alignment: number): number => Math.ceil(value / alignment) * alignment;
