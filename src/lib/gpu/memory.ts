/**
 * gpu 층이 만든 자원의 수와 바이트 (디버그 패널 MEM 줄, docs/lib/gpu.md "재기").
 * 브라우저는 GPU 메모리를 알려 주지 않으므로 우리가 만든 버퍼·텍스처의 크기를 더한 값이다 (드라이버의 맞춤·여분은 빠진다).
 * 자원은 만들 때 `track`으로 적고, 돌려받은 함수로 지울 때 뺀다.
 */
export type GpuResourceKind = 'geometry' | 'buffer' | 'texture';

export interface GpuMemoryTotals {
  /** 꼭짓점·인덱스 버퍼 수 */
  readonly geometries: number;
  /** 그 밖의 버퍼(uniform·저장·읽기) 수 */
  readonly buffers: number;
  readonly textures: number;
  /** 모두 더한 바이트 */
  readonly bytes: number;
}

export class GpuMemory {
  private readonly counts: Record<GpuResourceKind, number> = { geometry: 0, buffer: 0, texture: 0 };
  private total = 0;

  /** 자원 하나를 적는다. 돌려받은 함수를 지울 때 한 번 부른다 (두 번 불러도 한 번만 뺀다) */
  track(kind: GpuResourceKind, bytes: number): () => void {
    this.counts[kind]++;
    this.total += bytes;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.counts[kind]--;
      this.total -= bytes;
    };
  }

  get totals(): GpuMemoryTotals {
    return { geometries: this.counts.geometry, buffers: this.counts.buffer, textures: this.counts.texture, bytes: this.total };
  }
}
