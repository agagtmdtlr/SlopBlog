import { GeometryAttribute, mergeGeometries, type Geometry } from '../../geometry';
import { Mesh, SkinnedMesh, type Material, type Node, type Scene } from '../../scene';
import { materialState, type MaterialRegistry } from '../materialType';
import { BatchPlanner, type BatchCandidate } from './batchPlanner';

/**
 * 정적 묶음 그리기 (docs/lib/render/batching.md). 오래 멈춘 메시 중 같은 재질·그림자 표시·그리는 순서인 것을 월드 좌표로 이은
 * 메시 하나(묶음)로 그린다. scene 트리는 건드리지 않는다: 구성원은 트리에 그대로 있고(누르기·편집기 고르기가 본다), render 층이
 * 메인 카메라와 그림자 같은 보기에서 구성원 대신 묶음을 그린다. 묶음 메시는 트리 밖의 scene `Mesh`라 GPU 짝은 늘 하던 대로 생긴다.
 *
 * - 후보: 보이는 `Mesh` (뼈 메시·`instanceCount` ≠ 1 빼고), 삼각형 목록, 재질 타입이 `batch`를 밝혔고 반투명·덧그리기가 아닌 것.
 * - 판단: `BatchPlanner` (30프레임 멈춤, 둘 이상, 프레임당 4묶음).
 * - 무늬 좌표: 공용 PBR이 읽는 물체 자체 좌표(× 크기)·법선을 `localPosition`·`localNormal`로 구워 둔다 (묶고 풀 때 무늬가 뛰지 않게).
 */
export interface StaticBatchStats {
  /** 지금 묶음 수 */
  readonly batches: number;
  /** 묶인 메시 수 */
  readonly members: number;
  /** 묶음 꼭짓점·삼각형 수 */
  readonly vertices: number;
  readonly triangles: number;
  /** 묶음 지오메트리 바이트 (CPU 쪽 배열 합, GPU에도 같은 만큼 올린다) */
  readonly bytes: number;
  /** 지난 `update`에서 새로 묶은·푼 수 */
  readonly built: number;
  readonly unbuilt: number;
}

export interface StaticBatchesOptions {
  readonly settleFrames?: number;
  readonly maxBuildsPerFrame?: number;
}

interface Batch {
  readonly mesh: Mesh;
  readonly members: readonly Mesh[];
  readonly triangles: number;
}

/** 노드마다 열쇠 글자를 다시 짓지 않게 둔다 (재질·표시가 바뀔 때만 새로) */
interface KeyCache {
  material: Material;
  layout: number;
  geometry: Geometry;
  geometryVersion: number;
  flags: number;
  renderOrder: number;
  key: string | null;
}


export class StaticBatches {
  /** 꺼 두면(`?batch=off`, 디버그 단추) 묶음을 모두 풀고 판단도 쉰다 */
  private on = true;
  private readonly planner: BatchPlanner<Mesh>;
  private readonly batches = new Map<string, Batch>();
  private readonly memberOf = new Map<Mesh, Batch>();
  private readonly keys = new WeakMap<Mesh, KeyCache>();
  private readonly candidates: BatchCandidate<Mesh>[] = [];
  private lastBuilt = 0;
  private lastUnbuilt = 0;

  constructor(
    private readonly registry: MaterialRegistry,
    options: StaticBatchesOptions = {},
  ) {
    this.planner = new BatchPlanner<Mesh>({ settleFrames: options.settleFrames ?? 30, maxBuildsPerFrame: options.maxBuildsPerFrame ?? 4 });
  }

  get enabled(): boolean {
    return this.on;
  }

  set enabled(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (!on) this.clear();
  }

  /** 이 메시가 묶음에 들어 있나 (render 층이 구성원 대신 묶음을 그린다) */
  covers(node: Node): boolean {
    return this.memberOf.has(node as Mesh);
  }

  /** 지금 그릴 묶음 메시마다 */
  forEachMesh(visit: (mesh: Mesh) => void): void {
    for (const batch of this.batches.values()) visit(batch.mesh);
  }

  get stats(): StaticBatchStats {
    let members = 0;
    let vertices = 0;
    let triangles = 0;
    let bytes = 0;
    for (const batch of this.batches.values()) {
      members += batch.members.length;
      vertices += batch.mesh.geometry.vertexCount;
      triangles += batch.triangles;
      bytes += batch.mesh.geometry.byteLength;
    }
    return { batches: this.batches.size, members, vertices, triangles, bytes, built: this.lastBuilt, unbuilt: this.lastUnbuilt };
  }

  /** 프레임마다 그리기 전에. 장면의 월드 행렬을 먼저 갱신한다 */
  update(scenes: readonly Scene[]): void {
    this.lastBuilt = this.lastUnbuilt = 0;
    if (!this.on) return;
    this.candidates.length = 0;
    for (const scene of scenes) {
      scene.updateWorld();
      scene.traverseVisible((node) => {
        const mesh = node as Mesh;
        if (node.kind !== 'mesh' || node instanceof SkinnedMesh || mesh.instanceCount !== 1) return;
        const key = this.keyOf(mesh);
        if (key === null) return;
        this.candidates.push({ item: mesh, key, matrix: mesh.world, shape: mesh.geometry.version });
      });
    }
    const { build, unbuild } = this.planner.update(this.candidates);
    for (const key of unbuild) this.release(key);
    for (const plan of build) this.make(plan.key, plan.members);
    this.lastBuilt = build.length;
    this.lastUnbuilt = unbuild.length;
  }

  /** 모두 푼다 (끌 때, 콘텐츠를 바꿀 때) */
  clear(): void {
    for (const key of [...this.batches.keys()]) this.release(key);
    this.planner.reset();
  }

  /** 묶을 수 없으면 `null` */
  private keyOf(mesh: Mesh): string | null {
    const { material, geometry } = mesh;
    const flags = (mesh.castShadow ? 1 : 0) | (mesh.receiveShadow ? 2 : 0) | (mesh.frustumCulled ? 4 : 0);
    const cached = this.keys.get(mesh);
    if (
      cached &&
      cached.material === material &&
      cached.layout === material.layoutVersion &&
      cached.geometry === geometry &&
      cached.geometryVersion === geometry.version &&
      cached.flags === flags &&
      cached.renderOrder === mesh.renderOrder
    )
      return cached.key;
    let key: string | null = null;
    if (this.registry.has(material.type) && geometry.topology === 'triangle-list') {
      const entry = this.registry.entry(material.type);
      const bucket = entry.type.batch === true ? materialState(entry.type, material).bucket : null;
      if (bucket === 'opaque' || bucket === 'cutout') {
        // 재질 객체(바인드 그룹을 같이 쓴다)·변형·그림자·순서·속성 구성이 같아야 한 그리기가 된다
        const attributes = [...geometry.attributes]
          .map(([name, a]) => `${name}:${a.array.constructor.name}:${a.itemSize}:${a.normalized ? 'n' : ''}`)
          .sort()
          .join('+');
        key = `${material.id}/${material.layoutVersion}|${flags}|${mesh.renderOrder}|${attributes}`;
      }
    }
    this.keys.set(mesh, { material, layout: material.layoutVersion, geometry, geometryVersion: geometry.version, flags, renderOrder: mesh.renderOrder, key });
    return key;
  }

  private make(key: string, members: readonly Mesh[]): void {
    this.release(key);
    const parts = members.map(bakeMember);
    const geometry = mergeGeometries(parts);
    geometry.label = `batch ${members[0].material.label}`;
    const first = members[0];
    const mesh = new Mesh(geometry, first.material, `batch ${key}`);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.frustumCulled = first.frustumCulled;
    mesh.renderOrder = first.renderOrder;
    mesh.updateWorld();
    const triangles = geometry.index ? geometry.index.length / 3 : geometry.vertexCount / 3;
    const batch: Batch = { mesh, members, triangles };
    this.batches.set(key, batch);
    for (const member of members) this.memberOf.set(member, batch);
  }

  private release(key: string): void {
    const batch = this.batches.get(key);
    if (!batch) return;
    this.batches.delete(key);
    for (const member of batch.members) if (this.memberOf.get(member) === batch) this.memberOf.delete(member);
  }
}

/**
 * 구성원 하나를 월드 좌표 지오메트리로 (위치·법선·탄젠트를 옮긴다. 감김은 따로 그릴 때와 같게 그대로).
 * 공용 PBR이 읽는 물체 자체 좌표 × 크기(`object.world` 첫 열 길이)와 자체 법선을 `localPosition`·`localNormal`로 남긴다.
 */
export function bakeMember(mesh: Mesh): Geometry {
  const source = mesh.geometry;
  const out = source.clone();
  const world = mesh.worldMatrix;
  const e = world.elements;
  const scale = Math.hypot(e[0], e[1], e[2]);
  const position = source.attribute('position');
  const local = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    local[i * 3] = position.get(i, 0) * scale;
    local[i * 3 + 1] = position.get(i, 1) * scale;
    local[i * 3 + 2] = position.get(i, 2) * scale;
  }
  out.setAttribute('localPosition', new GeometryAttribute(local, 3));
  const normal = source.getAttribute('normal');
  if (normal) {
    const n = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) for (let k = 0; k < 3; k++) n[i * 3 + k] = normal.get(i, k);
    out.setAttribute('localNormal', new GeometryAttribute(n, 3));
  }
  out.applyMatrix4(world);
  // 뒤집는 행렬(행렬식 < 0)이어도 감김은 그대로 둔다: gpu 길은 따로 그릴 때도 앞면 방향을 바꾸지 않으므로(파이프라인 frontFace 'ccw') 그 모습 그대로다
  // 색인이 없는 것과 있는 것을 섞지 않게 늘 색인을 단다
  if (!out.index) out.setIndex(Array.from({ length: out.vertexCount }, (_, i) => i));
  out.groups = [];
  return out;
}
