import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OctahedronGeometry,
  Sphere,
  TorusGeometry,
  TorusKnotGeometry,
} from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { ChunkGrid, Frustum, VisibleRanges } from '../../../lib/culling';
import type { BurstPool } from '../objects/burst';
import { MESH_SHAPE_KINDS, type ShapeKind, type SphereField } from '../objects/sphereField';
import type { PointerWake } from '../objects/wake';
import { TUNED } from '../tuning';
import { BurstCull, cullMatrix, emptyStats, sameMatrix, type CullStats } from './cullView';
import type { FieldLook } from './fieldMaterial';
import { FieldFrame } from '../shaders/fieldFrame';
import { FieldMaterialLook } from '../shaders/material';
import { WakeUniforms } from '../shaders/wake';
import { createShapeMaterial, createShapeSpin } from '../shaders/shape';

/** 모양마다의 기본 지오메트리. 만든 뒤 감싸는 구가 원점 가운데 반지름 1이 되게 맞춘다. */
const BASE_GEOMETRY: Record<Exclude<ShapeKind, 'sphere'>, () => BufferGeometry> = {
  cube: () => new BoxGeometry(1, 1, 1),
  torus: () => new TorusGeometry(1, 0.36, 10, 24),
  cone: () => new ConeGeometry(0.8, 1.6, 20),
  cylinder: () => new CylinderGeometry(0.75, 0.75, 1.4, 20),
  octahedron: () => new OctahedronGeometry(1),
  torusKnot: () => new TorusKnotGeometry(1, 0.3, 48, 6),
};

/** 한 모양의 인스턴스 그리기와 그 버퍼 */
interface ShapeBatch {
  mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  offsets: InstancedBufferAttribute;
  rotations: InstancedBufferAttribute;
  colors: InstancedBufferAttribute;
  materials: InstancedBufferAttribute;
  /** 이번 프레임에 채운 수 */
  filled: number;
}

/**
 * 구가 아닌 모양(정육면체, 토러스, 원뿔, 원기둥, 팔면체, 토러스 매듭)을 그리는 층 (docs/content/spheres.md).
 *
 * 모든 모양을 감싸는 구로 한 격자(`ChunkGrid`)에 묶어 한 번에 컬링하고, 보이는 개체를 모양별 인스턴스 버퍼에 나눠 모은다.
 * 모양마다 인스턴스 그리기 한 번이다. 개체는 처음 자세에서 자기 축으로 천천히 돈다(정점 셰이더, 감싸는 구는 그대로라 컬링과 무관).
 */
export class ShapeLayer implements RenderLayer {
  readonly object = new Group();
  readonly stats: CullStats = emptyStats();
  /** `false`면 컬링 없이 모든 모양을 그린다 (비교용, 개발 콘솔 `__content.shapes.culling = false`) */
  culling = true;

  private readonly material: MeshBasicNodeMaterial;
  private readonly frame = new FieldFrame();
  private readonly spin = createShapeSpin();
  private readonly bases: BufferGeometry[];
  private batches: ShapeBatch[] = [];
  /** 모양마다 전체 개체 수 */
  private totals: number[] = [];
  private grid!: ChunkGrid;
  /** 칸 순서로 늘어놓은 모양 번호(0부터, `MESH_SHAPE_KINDS`)와 인스턴스 값 */
  private sortedKinds!: Uint8Array;
  private sortedRotations!: Float32Array;
  private sortedColors!: Uint8Array;
  private sortedMaterials!: Uint8Array;
  private readonly frustum = new Frustum();
  private readonly ranges = new VisibleRanges();
  private readonly lastMatrix = new Float32Array(16);
  private lastCulling = true;
  private dirty = true;
  /** 클릭 폭발로 생긴 개체 (없으면 배치만 그린다) */
  private burst: BurstCull | null = null;
  private readonly wakeUniforms: WakeUniforms | null;
  private time = 0;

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
    this.material = createShapeMaterial(look, this.frame, this.spin, this.wakeUniforms);
    this.bases = MESH_SHAPE_KINDS.map((kind) => unitGeometry(BASE_GEOMETRY[kind]()));
    this.setField(field, burst);
  }

  /** 씬 시간 (초). 개체가 도는 각을 정한다. 일시 정지 중에는 멈춘다. */
  set(time: number): void {
    this.time = time;
  }

  /** 배치를 바꾼다 (메시 모양만 든 배치). 격자와 모양별 버퍼를 새로 만든다. */
  setField(field: SphereField, burst: BurstPool | null = null): void {
    this.burst = burst && new BurstCull(burst, false);
    this.grid = new ChunkGrid(field.bounds, TUNED.field.cellSize);
    const count = this.grid.count;
    this.sortedKinds = new Uint8Array(count);
    this.sortedRotations = new Float32Array(count * 4);
    this.sortedColors = new Uint8Array(count * 4);
    this.sortedMaterials = new Uint8Array(count);
    const perKind = new Array<number>(MESH_SHAPE_KINDS.length).fill(0);
    for (let slot = 0; slot < count; slot++) {
      const i = this.grid.order[slot];
      const kind = field.kinds[i] - 1;
      this.sortedKinds[slot] = kind;
      perKind[kind]++;
      this.sortedRotations.set(field.rotations.subarray(i * 4, i * 4 + 4), slot * 4);
      this.sortedColors.set(field.colors.subarray(i * 4, i * 4 + 4), slot * 4);
      this.sortedMaterials[slot] = field.materials[i];
    }

    for (const batch of this.batches) {
      this.object.remove(batch.mesh);
      batch.mesh.geometry.dispose();
    }
    this.totals = perKind;
    this.batches = this.bases.map((base, kind) => {
      // 폭발로 생길 도형의 자리까지 잡아 둔다.
      const capacity = perKind[kind] + (burst?.kindCapacity[kind + 1] ?? 0);
      const geometry = new InstancedBufferGeometry();
      geometry.index = base.index;
      geometry.setAttribute('position', base.getAttribute('position'));
      geometry.setAttribute('normal', base.getAttribute('normal'));
      geometry.boundingSphere = new Sphere();
      const offsets = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const rotations = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const colors = new InstancedBufferAttribute(new Uint8Array(capacity * 4), 4, true).setUsage(DynamicDrawUsage);
      geometry.setAttribute('aOffset', offsets);
      geometry.setAttribute('aRotation', rotations);
      geometry.setAttribute('aColor', colors);
      const materials = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
      geometry.setAttribute('aMaterial', materials);
      geometry.instanceCount = 0;
      const mesh = new Mesh(geometry, this.material);
      // 이 층이 개체마다 직접 컬링한다.
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return { mesh, offsets, rotations, colors, materials, filled: 0 };
    });
    this.stats.total = count;
    this.dirty = true;
  }

  /** 모양별 (이름, 이번에 그린 수, 전체 수). 디버그 패널이 읽는다. */
  perShape(): { name: string; drawn: number; total: number }[] {
    return MESH_SHAPE_KINDS.map((name, kind) => ({ name, drawn: this.batches[kind]?.filled ?? 0, total: (this.totals[kind] ?? 0) + (this.burst?.pool.kindCount[kind + 1] ?? 0) }));
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    this.cull(camera);

    this.spin.time.value = this.time;
    this.spin.spinMax.value = TUNED.field.spinMax;
    this.frame.update(camera, environment);
    this.look.update(environment);
    this.wakeUniforms?.update();
  }

  /** 절두체 안의 개체를 모양별 버퍼 앞쪽에 나눠 모은다. 행렬이 지난번과 같으면 그대로 둔다. */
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

    for (const batch of this.batches) batch.filled = 0;
    for (let r = 0; r < ranges.length; r++) {
      const end = ranges.starts[r] + ranges.counts[r];
      for (let slot = ranges.starts[r]; slot < end; slot++) {
        fill(this.batches[this.sortedKinds[slot]], slot, this.grid.spheres, this.sortedRotations, this.sortedColors, this.sortedMaterials);
      }
    }
    const { burst } = this;
    if (burst) {
      const from = burst.pool.field;
      for (let n = 0; n < burst.length; n++) {
        const slot = burst.slots[n];
        fill(this.batches[from.kinds[slot] - 1], slot, from.bounds, from.rotations, from.colors, from.materials);
      }
    }
    for (const batch of this.batches) {
      for (const attribute of [batch.offsets, batch.rotations, batch.colors, batch.materials]) {
        attribute.clearUpdateRanges();
        if (batch.filled > 0) attribute.addUpdateRange(0, batch.filled * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      batch.mesh.geometry.instanceCount = batch.filled;
    }

    const stats = this.stats;
    stats.total = this.grid.count + (burst?.total ?? 0);
    stats.visible = ranges.total + (burst?.length ?? 0);
    stats.cellsInside = ranges.cellsInside;
    stats.cellsPartial = ranges.cellsPartial;
    stats.cellsOutside = ranges.cellsOutside;
    stats.ranges = ranges.length;
    stats.milliseconds = performance.now() - started;
  }

  dispose(): void {
    for (const batch of this.batches) batch.mesh.geometry.dispose();
    for (const base of this.bases) base.dispose();
    this.material.dispose();
  }
}

/** `slot`번 개체를 모양 버퍼의 다음 칸에 옮긴다 */
function fill(batch: ShapeBatch, slot: number, bounds: Float32Array, rotations: Float32Array, colors: Uint8Array, materials: Uint8Array): void {
  (batch.materials.array as Float32Array)[batch.filled] = materials[slot];
  const at = batch.filled++ * 4;
  const s = slot * 4;
  const offset = batch.offsets.array as Float32Array;
  offset[at] = bounds[s];
  offset[at + 1] = bounds[s + 1];
  offset[at + 2] = bounds[s + 2];
  offset[at + 3] = bounds[s + 3];
  const rotation = batch.rotations.array as Float32Array;
  rotation[at] = rotations[s];
  rotation[at + 1] = rotations[s + 1];
  rotation[at + 2] = rotations[s + 2];
  rotation[at + 3] = rotations[s + 3];
  const color = batch.colors.array as Uint8Array;
  color[at] = colors[s];
  color[at + 1] = colors[s + 1];
  color[at + 2] = colors[s + 2];
  color[at + 3] = colors[s + 3];
}

/** 감싸는 구가 원점 가운데 반지름 1이 되게 옮기고 줄인다. */
function unitGeometry(geometry: BufferGeometry): BufferGeometry {
  geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere!;
  geometry.translate(-sphere.center.x, -sphere.center.y, -sphere.center.z);
  geometry.computeBoundingSphere();
  const radius = geometry.boundingSphere!.radius;
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  // 법선은 크기를 같은 비율로 바꿔도 방향이 같다. uv는 쓰지 않는다.
  geometry.deleteAttribute('uv');
  return geometry;
}
