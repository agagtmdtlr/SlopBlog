import { SortBucket, depthBits, sortDraws, writeSortKey, type GpuBuffer, type GpuPipeline } from '../gpu';
import type { GpuGeometry } from './geometryBuffers';
import type { MaterialBinding } from './materialBindings';
import type { DrawBucket } from './materialType';

const BUCKET: Readonly<Record<DrawBucket, SortBucket>> = {
  opaque: SortBucket.opaque,
  cutout: SortBucket.cutout,
  transparent: SortBucket.transparent,
  overlay: SortBucket.overlay,
};

/**
 * 그리기 하나 (계획 "핵심 객체"의 `DrawItem`): 파이프라인·지오메트리·재질 바인드 그룹·객체 칸·인스턴스와 정렬에 쓸 통·깊이.
 * 큐가 프레임마다 다시 쓰는 객체라 밖에 붙잡아 두지 않는다.
 */
export class DrawItem {
  pipeline!: GpuPipeline;
  geometry!: GpuGeometry;
  material!: MaterialBinding;
  /** 인스턴스 버퍼 (없으면 인스턴스 하나) */
  instances: GpuBuffer | null = null;
  instanceCount = 1;
  /** 객체 uniform 칸의 바이트 오프셋 (동적 오프셋) */
  objectOffset = 0;
  bucket: DrawBucket = 'opaque';
  /** 카메라에서 떨어진 거리 */
  distance = 0;
  /** 같은 통 안의 패스 번호 (0~15) */
  pass = 0;
}

/**
 * 그리기 목록 (docs/lib/render.md "그리기 목록", 결정 N4의 평평한 목록). 장면 트리를 훑어 `push`로 채우고, `sort`가 gpu 층 정렬 키
 * (통 → 패스 → 불투명은 파이프라인·재질·앞→뒤, 반투명은 뒤→앞)로 차례를 정한다. 항목과 키 배열은 프레임 사이에 다시 쓴다 (프레임마다 만들지 않는다).
 */
export class RenderQueue {
  private readonly items: DrawItem[] = [];
  private keys = new Uint32Array(128);
  private orderBuffer = new Uint32Array(64);
  private sorted: Uint32Array = this.orderBuffer.subarray(0, 0);
  count = 0;

  /** 비운다 (항목 객체는 남겨 다음 프레임에 다시 쓴다) */
  clear(): void {
    this.count = 0;
    this.sorted = this.orderBuffer.subarray(0, 0);
  }

  /** 새 그리기 하나. 값을 채워 쓴다 */
  push(): DrawItem {
    if (this.count === this.items.length) this.items.push(new DrawItem());
    const item = this.items[this.count++];
    item.instances = null;
    item.instanceCount = 1;
    item.pass = 0;
    return item;
  }

  item(index: number): DrawItem {
    return this.items[index];
  }

  /** 정렬 키를 쓰고 차례를 정한다. 돌려준 배열은 다음 `clear`까지 쓴다 */
  sort(near: number, far: number): Uint32Array {
    if (this.keys.length < this.count * 2) this.keys = new Uint32Array(this.count * 4);
    if (this.orderBuffer.length < this.count) this.orderBuffer = new Uint32Array(this.count * 2);
    for (let i = 0; i < this.count; i++) {
      const item = this.items[i];
      writeSortKey(this.keys, i, {
        bucket: BUCKET[item.bucket],
        pass: item.pass,
        pipeline: item.pipeline.id,
        material: item.material.id,
        depth: depthBits(item.distance, near, far),
      });
    }
    this.sorted = sortDraws(this.keys, this.count, this.orderBuffer);
    return this.sorted;
  }

  /** 정렬한 차례 (`sort` 뒤) */
  get order(): Uint32Array {
    return this.sorted;
  }
}
