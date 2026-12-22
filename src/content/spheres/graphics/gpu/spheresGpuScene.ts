import {
  boxGeometry,
  coneGeometry,
  cylinderGeometry,
  Geometry,
  octahedronGeometry,
  torusGeometry,
  torusKnotGeometry,
} from '../../../../lib/geometry';
import { ChunkGrid, Frustum, VisibleRanges } from '../../../../lib/culling';
import type { MaterialType, RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Scene } from '../../../../lib/scene';
import { installShading } from '../../../../lib/shading/wgsl';
import type { CameraView } from '../../../../runtime/frame';
import type { BurstPool } from '../../objects/burst';
import { MESH_SHAPE_KINDS, type ShapeKind, type SphereField } from '../../objects/sphereField';
import type { PointerWake } from '../../objects/wake';
import { TUNED } from '../../tuning';
import { BurstCull, cullMatrix, emptyStats, sameMatrix, type CullStats } from '../cullView';
import { packSrgb, SHAPE_MATERIAL, SPHERE_MATERIAL } from './fieldTypes';

/** 모양마다의 기본 지오메트리. 감싸는 구가 원점 가운데 반지름 1이 되게 맞춘다 */
const BASE_GEOMETRY: Record<Exclude<ShapeKind, 'sphere'>, () => Geometry> = {
  cube: () => boxGeometry({ width: 1, height: 1, depth: 1 }),
  torus: () => torusGeometry({ radius: 1, tube: 0.36, radialSegments: 10, tubularSegments: 24 }),
  cone: () => coneGeometry({ radius: 0.8, height: 1.6, radialSegments: 20 }),
  cylinder: () => cylinderGeometry({ radiusTop: 0.75, radiusBottom: 0.75, height: 1.4, radialSegments: 20 }),
  octahedron: () => octahedronGeometry({ radius: 1 }),
  torusKnot: () => torusKnotGeometry({ radius: 1, tube: 0.3, tubularSegments: 48, radialSegments: 6 }),
};

/**
 * 구·도형의 음영 갈래: 두 재질 타입과, 프레임마다 그 갈래의 튜닝 값을 재질에 쓰는 일.
 * 구체 들판은 개체별 재질(`SPHERES_LOOK`), 홀로그램 들판은 무지개빛 호일(`holo/graphics/gpu/holoTypes.ts`)이다.
 */
export interface FieldGpuLook {
  readonly sphere: MaterialType;
  readonly shape: MaterialType;
  apply(material: Material): void;
}

/** 구체 들판의 갈래: 툰 단계·가장자리 빛·무늬 크기 (튜닝 `sphere`) */
export const SPHERES_LOOK: FieldGpuLook = {
  sphere: SPHERE_MATERIAL,
  shape: SHAPE_MATERIAL,
  apply(material) {
    const look = TUNED.sphere;
    material.set('toonEdges', look.toonEdges).set('toonLevels', look.toonLevels).set('rim', look.rim).set('rimEdge', look.rimEdge).set('patternScale', look.patternScale);
  },
};

/** 구 인스턴스 한 칸: 가운데 xyz·반지름, 묶은 색·재질 번호 */
const SPHERE_STRIDE = 6;
/** 도형 인스턴스 한 칸: 자리 xyz·크기, 쿼터니언, 묶은 색·(재질 번호 × 256 + 도는 빠르기) */
const SHAPE_STRIDE = 10;

/** 그릴 것: 배치를 나눈 구와 도형, 클릭 폭발로 생기는 개체 */
interface FieldParts {
  spheres: SphereField;
  shapes: SphereField;
  burst?: BurstPool;
}

/** 배치의 `i`번 구를 인스턴스 칸으로 쓴다 */
function writeSphere(out: Float32Array, at: number, field: SphereField, i: number): void {
  const c = i * 4;
  for (let k = 0; k < 4; k++) out[at + k] = field.bounds[c + k];
  out[at + 4] = packSrgb(field.colors[c], field.colors[c + 1], field.colors[c + 2]);
  out[at + 5] = field.materials[i];
}

/** 배치의 `i`번 도형을 인스턴스 칸으로 쓴다 */
function writeShape(out: Float32Array, at: number, field: SphereField, i: number): void {
  const c = i * 4;
  for (let k = 0; k < 4; k++) {
    out[at + k] = field.bounds[c + k];
    out[at + 4 + k] = field.rotations[c + k];
  }
  out[at + 8] = packSrgb(field.colors[c], field.colors[c + 1], field.colors[c + 2]);
  out[at + 9] = field.materials[i] * 256 + field.colors[c + 3];
}

/** 컬링 한 번의 틀: 칸 격자, 절두체, 보이는 범위, 지난 행렬 (구·도형이 같은 꼴로 쓴다) */
class FieldCull {
  readonly stats: CullStats = emptyStats();
  /** `false`면 컬링 없이 모두 그린다 */
  culling = true;
  grid!: ChunkGrid;
  readonly ranges = new VisibleRanges();
  private readonly frustum = new Frustum();
  private readonly lastMatrix = new Float32Array(16);
  private lastCulling = true;
  dirty = true;
  /** 클릭 폭발로 생긴 개체 (없으면 배치만 그린다) */
  burst: BurstCull | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly wake: PointerWake | null,
  ) {}

  /** 행렬이 지난번과 같으면 `false` (아무것도 안 바뀜). 아니면 `ranges`를 채우고 `true` */
  run(camera: CameraView): boolean {
    const matrix = cullMatrix(camera, this.canvas, this.wake);
    if (!this.dirty && !this.burst?.changed && this.culling === this.lastCulling && sameMatrix(matrix, this.lastMatrix)) return false;
    this.lastMatrix.set(matrix);
    this.lastCulling = this.culling;
    this.dirty = false;
    if (this.culling) this.grid.cull(this.frustum.setFromMatrix(matrix), this.ranges);
    else {
      this.ranges.reset(this.grid.count);
      this.ranges.push(0, this.grid.count);
    }
    this.burst?.collect(this.culling ? this.frustum : null);
    return true;
  }

  record(started: number): void {
    const { stats, ranges, burst } = this;
    stats.total = this.grid.count + (burst?.total ?? 0);
    stats.visible = ranges.total + (burst?.length ?? 0);
    stats.cellsInside = ranges.cellsInside;
    stats.cellsPartial = ranges.cellsPartial;
    stats.cellsOutside = ranges.cellsOutside;
    stats.ranges = ranges.length;
    stats.milliseconds = performance.now() - started;
  }
}

/**
 * 구 인스턴스. 칸 순서로 미리 끼워 둔 칸(`sorted`)에서 보이는 범위만 `InstanceSet` 앞쪽에 옮긴다.
 * render 층이 바뀐 앞 `count`칸만 올린다.
 */
class SphereInstances extends FieldCull {
  readonly set: InstanceSet;
  private sorted = new Float32Array(0);

  constructor(field: SphereField, canvas: HTMLCanvasElement, material: Material, wake: PointerWake | null, burst?: BurstPool) {
    super(canvas, wake);
    const quad = new Geometry('spheres quad').setAttribute('position', new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
    this.set = new InstanceSet(quad, material, ['instanceData', 'instanceTag'], 1, 'spheres');
    this.setField(field, burst);
  }

  setField(field: SphereField, burst?: BurstPool): void {
    this.burst = burst ? new BurstCull(burst, true) : null;
    this.grid = new ChunkGrid(field.bounds, TUNED.field.cellSize);
    const count = this.grid.count;
    const sorted = new Float32Array(count * SPHERE_STRIDE);
    for (let slot = 0; slot < count; slot++) {
      const i = this.grid.order[slot];
      writeSphere(sorted, slot * SPHERE_STRIDE, field, i);
    }
    this.sorted = sorted;
    this.set.setCount(0);
    this.stats.total = count;
    this.dirty = true;
  }

  update(camera: CameraView): void {
    const started = performance.now();
    if (!this.run(camera)) return;
    const { ranges } = this;
    const { burst } = this;
    this.set.setCount(ranges.total + (burst?.length ?? 0));
    const data = this.set.data;
    let offset = 0;
    for (let r = 0; r < ranges.length; r++) {
      const start = ranges.starts[r] * SPHERE_STRIDE;
      const end = start + ranges.counts[r] * SPHERE_STRIDE;
      data.set(this.sorted.subarray(start, end), offset);
      offset += end - start;
    }
    if (burst) {
      const from = burst.pool.field;
      for (let n = 0; n < burst.length; n++, offset += SPHERE_STRIDE) writeSphere(data, offset, from, burst.slots[n]);
    }
    this.set.markChanged();
    this.record(started);
  }
}

/** 도형 인스턴스: 한 격자로 컬링하고 보이는 개체를 모양별 `InstanceSet`에 나눠 모은다 */
class ShapeInstances extends FieldCull {
  readonly sets: InstanceSet[];
  private totals: number[] = [];
  private kinds = new Uint8Array(0);
  private sorted = new Float32Array(0);

  constructor(field: SphereField, canvas: HTMLCanvasElement, material: Material, wake: PointerWake | null, burst?: BurstPool) {
    super(canvas, wake);
    this.sets = MESH_SHAPE_KINDS.map((kind) => new InstanceSet(unitGeometry(BASE_GEOMETRY[kind](), kind), material, ['instanceData', 'instanceData1', 'instanceTag'], 1, kind));
    this.setField(field, burst);
  }

  setField(field: SphereField, burst?: BurstPool): void {
    this.burst = burst ? new BurstCull(burst, false) : null;
    this.grid = new ChunkGrid(field.bounds, TUNED.field.cellSize);
    const count = this.grid.count;
    this.kinds = new Uint8Array(count);
    const sorted = new Float32Array(count * SHAPE_STRIDE);
    const totals = new Array<number>(MESH_SHAPE_KINDS.length).fill(0);
    for (let slot = 0; slot < count; slot++) {
      const i = this.grid.order[slot];
      const kind = field.kinds[i] - 1;
      this.kinds[slot] = kind;
      totals[kind]++;
      writeShape(sorted, slot * SHAPE_STRIDE, field, i);
    }
    this.sorted = sorted;
    this.totals = totals;
    // 폭발로 생길 도형의 자리까지 잡아 둔다.
    for (const [kind, set] of this.sets.entries()) set.setCount(totals[kind] + (burst?.kindCapacity[kind + 1] ?? 0)).setCount(0);
    this.stats.total = count;
    this.dirty = true;
  }

  perShape(): { name: string; drawn: number; total: number }[] {
    return MESH_SHAPE_KINDS.map((name, kind) => ({ name, drawn: this.sets[kind]?.count ?? 0, total: (this.totals[kind] ?? 0) + (this.burst?.pool.kindCount[kind + 1] ?? 0) }));
  }

  update(camera: CameraView): void {
    const started = performance.now();
    if (!this.run(camera)) return;
    const { ranges, sorted, kinds, sets, burst } = this;
    const filled = new Array<number>(sets.length).fill(0);
    for (let r = 0; r < ranges.length; r++) {
      const end = ranges.starts[r] + ranges.counts[r];
      for (let slot = ranges.starts[r]; slot < end; slot++) {
        const kind = kinds[slot];
        const data = sets[kind].data;
        data.set(sorted.subarray(slot * SHAPE_STRIDE, slot * SHAPE_STRIDE + SHAPE_STRIDE), filled[kind]++ * SHAPE_STRIDE);
      }
    }
    if (burst) {
      const from = burst.pool.field;
      for (let n = 0; n < burst.length; n++) {
        const slot = burst.slots[n];
        const kind = from.kinds[slot] - 1;
        writeShape(sets[kind].data, filled[kind]++ * SHAPE_STRIDE, from, slot);
      }
    }
    for (const [kind, set] of sets.entries()) set.setCount(filled[kind]).markChanged();
    this.record(started);
  }
}

/**
 * 구체 들판(과 홀로그램 들판)을 순수 WebGPU 길(docs/plans/webgpuPort.md)의 scene 데이터로 둔다. 음영 갈래는 `look`으로 고른다.
 * 컬링은 격자 코드(`lib/culling`)를 CPU에서 돌리고, 보이는 개체만 인스턴스 버퍼 앞쪽에 모은다. 재질 식은 `fieldTypes.ts`(WGSL).
 */
export class SpheresGpuScene {
  readonly scene = new Scene('spheres');
  readonly spheres: SphereInstances;
  readonly shapes: ShapeInstances;
  private readonly material: Material;
  private readonly shapeMaterial: Material;

  constructor(
    render: RenderContext,
    canvas: HTMLCanvasElement,
    field: FieldParts,
    private readonly look: FieldGpuLook = SPHERES_LOOK,
    private readonly wake: PointerWake | null = null,
  ) {
    installShading(render);
    for (const type of [look.sphere, look.shape]) render.materials.register(type);
    this.material = new Material(look.sphere.name, {}, 'spheres');
    this.shapeMaterial = new Material(look.shape.name, {}, 'shapes');
    this.spheres = new SphereInstances(field.spheres, canvas, this.material, wake, field.burst);
    this.shapes = new ShapeInstances(field.shapes, canvas, this.shapeMaterial, wake, field.burst);
    this.scene.add(this.spheres.set, ...this.shapes.sets);
    render.addScene(this.scene);
  }

  /** 배치를 바꾼다 (튜닝 `field`·`materials`) */
  setField(field: FieldParts): void {
    this.spheres.setField(field.spheres, field.burst);
    this.shapes.setField(field.shapes, field.burst);
  }

  get culling(): boolean {
    return this.spheres.culling;
  }

  set culling(on: boolean) {
    this.spheres.culling = on;
    this.shapes.culling = on;
  }

  /** 카메라로 컬링하고 튜닝 값·씬 시간(초, 도형이 도는 각, 홀로그램 물결 시각)을 재질에 쓴다. 그리기 전에 부른다 */
  sync(camera: CameraView, time: number): void {
    this.spheres.update(camera);
    this.shapes.update(camera);
    const { radius, spread, flow, limit } = TUNED.wake;
    for (const material of [this.material, this.shapeMaterial]) {
      this.look.apply(material);
      material.set('time', time).set('spinMax', TUNED.field.spinMax);
      if (this.wake) material.set('wakeHover', this.wake.hover).set('wakeShape', [radius, spread, flow, limit]).set('wakeSegments', this.wake.segments);
    }
  }
}

/** 감싸는 구가 원점 가운데 반지름 1이 되게 옮기고 줄인다. 법선은 방향이 같다. uv는 쓰지 않는다 */
function unitGeometry(geometry: Geometry, label: string): Geometry {
  const { center } = geometry.boundingSphere;
  geometry.translate(-center.x, -center.y, -center.z);
  const radius = geometry.boundingSphere.radius;
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  geometry.deleteAttribute('uv');
  geometry.label = `spheres ${label}`;
  return geometry;
}
