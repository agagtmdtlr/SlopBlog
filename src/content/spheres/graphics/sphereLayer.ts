import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Sphere } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { ChunkGrid, Frustum, VisibleRanges } from '../../../lib/culling';
import type { BurstPool } from '../objects/burst';
import type { SphereField } from '../objects/sphereField';
import type { PointerWake } from '../objects/wake';
import { TUNED } from '../tuning';
import { BurstCull, cullMatrix, emptyStats, sameMatrix, type CullStats } from './cullView';
import type { FieldLook } from './fieldMaterial';
import { FieldFrame } from '../shaders/fieldFrame';
import { FieldMaterialLook } from '../shaders/material';
import { WakeUniforms } from '../shaders/wake';
import { createSphereMaterial } from '../shaders/sphere';

/**
 * 수십만 개의 구를 그리는 층 (docs/content/spheres.md).
 *
 * 구는 격자 칸(`ChunkGrid`)으로 묶여 있다. 프레임마다 카메라 절두체로 칸을 걸러 보이는 구만 인스턴스 버퍼 앞쪽에 모으고,
 * 모은 수만큼만 한 번의 인스턴스 그리기로 그린다. 카메라가 그대로면 컬링도 업로드도 하지 않는다.
 * 구 하나는 사각형 하나(임포스터)이고, 픽셀마다 광선-구 교차로 둥근 면과 깊이를 만든다.
 */
export class SphereLayer implements RenderLayer {
  readonly object: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  readonly stats: CullStats = emptyStats();
  /** `false`면 컬링 없이 모든 구를 그린다 (비교용, 개발 콘솔 `__content.spheres.culling = false`) */
  culling = true;

  private grid!: ChunkGrid;
  /** 칸 순서로 늘어놓은 구와 색 (원본) */
  private sortedColors!: Uint8Array;
  private sortedMaterials!: Uint8Array;
  private readonly frame = new FieldFrame();
  private sphereAttribute!: InstancedBufferAttribute;
  private colorAttribute!: InstancedBufferAttribute;
  private materialAttribute!: InstancedBufferAttribute;
  private readonly frustum = new Frustum();
  private readonly ranges = new VisibleRanges();
  private readonly lastMatrix = new Float32Array(16);
  private lastCulling = true;
  private dirty = true;
  /** 클릭 폭발로 생긴 개체 (없으면 배치만 그린다) */
  private burst: BurstCull | null = null;
  private readonly wakeUniforms: WakeUniforms | null;

  constructor(
    field: SphereField,
    private readonly canvas: HTMLCanvasElement,
    /** 음영 갈래. 기본은 개체별 재질 */
    private readonly look: FieldLook = new FieldMaterialLook(),
    burst: BurstPool | null = null,
    /** 포인터 반응 (없으면 개체가 제자리에 있다) */
    private readonly wake: PointerWake | null = null,
  ) {
    this.wakeUniforms = wake && new WakeUniforms(wake);
    this.object = new Mesh(
      createQuadGeometry(),
      createSphereMaterial(look, this.frame, this.wakeUniforms),
    );
    this.object.frustumCulled = false;
    this.setField(field, burst);
  }

  /** 구 배치를 바꾼다 (튜닝 `field`를 바꿨을 때). 격자와 버퍼를 새로 만든다. */
  setField(field: SphereField, burst: BurstPool | null = null): void {
    this.burst = burst && new BurstCull(burst, true);
    this.grid = new ChunkGrid(field.bounds, TUNED.field.cellSize);
    const count = this.grid.count;
    this.sortedColors = new Uint8Array(count * 4);
    this.sortedMaterials = new Uint8Array(count);
    for (let slot = 0; slot < count; slot++) {
      const i = this.grid.order[slot];
      this.sortedMaterials[slot] = field.materials[i];
      this.sortedColors.set(field.colors.subarray(i * 4, i * 4 + 4), slot * 4);
      this.sortedColors[slot * 4 + 3] = 255;
    }
    // 보이는 구를 앞쪽에 모아 다시 쓰는 버퍼다. 그 범위만 올린다. 폭발로 생길 구의 자리까지 잡아 둔다.
    const capacity = count + (burst?.kindCapacity[0] ?? 0);
    this.sphereAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.colorAttribute = new InstancedBufferAttribute(new Uint8Array(capacity * 4), 4, true).setUsage(DynamicDrawUsage);
    this.materialAttribute = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    // 크기가 바뀌므로 지오메트리째 새로 만들고 옛 GPU 버퍼는 지운다.
    const previous = this.object.geometry;
    const geometry = createQuadGeometry();
    geometry.setAttribute('aSphere', this.sphereAttribute);
    geometry.setAttribute('aColor', this.colorAttribute);
    geometry.setAttribute('aMaterial', this.materialAttribute);
    geometry.instanceCount = 0;
    this.object.geometry = geometry;
    previous.dispose();
    this.stats.total = count;
    this.dirty = true;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    this.cull(camera);

    this.frame.update(camera, environment);
    this.look.update(environment);
    this.wakeUniforms?.update();
  }

  /** 카메라 절두체 안의 구만 인스턴스 버퍼 앞쪽에 모은다. 행렬이 지난번과 같으면 그대로 둔다. */
  private cull(camera: CameraView): void {
    const matrix = cullMatrix(camera, this.canvas, this.wake);
    if (!this.dirty && !this.burst?.changed && this.culling === this.lastCulling && sameMatrix(matrix, this.lastMatrix)) return;
    this.lastMatrix.set(matrix);
    this.lastCulling = this.culling;
    this.dirty = false;

    const started = performance.now();
    const ranges = this.ranges;
    if (this.culling) {
      this.grid.cull(this.frustum.setFromMatrix(matrix), ranges);
    } else {
      ranges.reset(this.grid.count);
      ranges.push(0, this.grid.count);
    }
    this.burst?.collect(this.culling ? this.frustum : null);

    const spheres = this.sphereAttribute.array as Float32Array;
    const colors = this.colorAttribute.array as Uint8Array;
    const materials = this.materialAttribute.array as Float32Array;
    const source = this.grid.spheres;
    let offset = 0;
    for (let r = 0; r < ranges.length; r++) {
      const start = ranges.starts[r] * 4;
      const end = start + ranges.counts[r] * 4;
      spheres.set(source.subarray(start, end), offset);
      colors.set(this.sortedColors.subarray(start, end), offset);
      materials.set(this.sortedMaterials.subarray(start / 4, end / 4), offset / 4);
      offset = offset + end - start;
    }
    const { burst } = this;
    if (burst) {
      const from = burst.pool.field;
      for (let n = 0; n < burst.length; n++, offset += 4) {
        const s = burst.slots[n] * 4;
        for (let k = 0; k < 4; k++) spheres[offset + k] = from.bounds[s + k];
        for (let k = 0; k < 3; k++) colors[offset + k] = from.colors[s + k];
        colors[offset + 3] = 255;
        materials[offset / 4] = from.materials[s / 4];
      }
    }
    for (const attribute of [this.sphereAttribute, this.colorAttribute, this.materialAttribute]) {
      attribute.clearUpdateRanges();
      if (offset > 0) attribute.addUpdateRange(0, (offset / 4) * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    this.object.geometry.instanceCount = offset / 4;

    const stats = this.stats;
    stats.total = this.grid.count + (burst?.total ?? 0);
    stats.visible = offset / 4;
    stats.cellsInside = ranges.cellsInside;
    stats.cellsPartial = ranges.cellsPartial;
    stats.cellsOutside = ranges.cellsOutside;
    stats.ranges = ranges.length;
    stats.milliseconds = performance.now() - started;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

/** 구 하나를 그리는 사각형 (두 삼각형). three.js는 `position`의 개수로 그릴 정점 수를 정한다. */
function createQuadGeometry(): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), 2));
  // 2성분 `position`으로는 경계 구를 계산할 수 없다(NaN). 층 컬링은 끄고 이 층이 직접 컬링한다.
  geometry.boundingSphere = new Sphere();
  geometry.instanceCount = 0;
  return geometry;
}
