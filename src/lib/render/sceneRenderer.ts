import {
  BIND_GROUP,
  BufferUsage,
  DEPTH_FORMAT,
  EMPTY_GROUP,
  UniformBlock,
  VertexLayout,
  type BindGroupLayoutDesc,
  type GpuBuffer,
  type GpuContext,
  type GpuPipeline,
  type GpuRenderPass,
  type PipelineDesc,
  type VertexSemantic,
} from '../gpu';
import type { Geometry } from '../geometry';
import { Frustum, Matrix4, normalize, type Sphere } from '../math';
import { Camera, type InstanceSet, type Material, type Mesh, type Node, type Scene } from '../scene';
import type { FrameView } from '../../runtime/frame';
import { FRAME_LAYOUT, OBJECT_LAYOUT, OBJECT_STRIDE } from './frameUniforms';
import { GeometryBuffers, EVICT_AFTER_FRAMES } from './geometryBuffers';
import { MaterialBindings } from './materialBindings';
import type { MaterialRegistry, MaterialType } from './materialType';
import { RenderGraph } from './renderGraph';
import type { FeatureFrame, RenderFeature } from './renderFeature';
import { RenderQueue } from './renderQueue';
import { ScenePass, type SceneDrawer } from './scenePass';
import { assembleShader } from './shaderAssembly';

/**
 * 구간 시간을 재는 쪽 (실행 틀이 공용 프로파일러를 넣는다. render 층은 프로파일러를 가져오지 않는다).
 * 디버그 패널에서 끈 구간은 돌리지 않을 수 있다 (`prep`을 끄면 지난 그리기 목록을 그대로 그린다).
 */
export interface RenderTimer {
  time(name: string, run: () => void): unknown;
}

export const NO_TIMER: RenderTimer = { time: (_name, run) => run() };

/** 한 프레임을 그린 결과 */
export interface RenderStats {
  /** 그린 그리기 수 */
  readonly draws: number;
  /** 화면 밖이라 건너뛴 수 */
  readonly culled: number;
  /** 파이프라인을 기다리느라 건너뛴 수 */
  readonly pending: number;
  /** 오류로 건너뛴 수 (재질 타입·속성이 없거나 셰이더 컴파일 실패) */
  readonly failed: number;
}

const FRAME_GROUP: BindGroupLayoutDesc = [{ kind: 'uniform' }];
const OBJECT_GROUP: BindGroupLayoutDesc = [{ kind: 'uniform', dynamic: true }];
/** 객체 칸 하나의 수 개수 */
const OBJECT_FLOATS = OBJECT_STRIDE / 4;
/** 몇 프레임마다 쓰지 않은 GPU 짝을 치운다 */
const SWEEP_EVERY = 60;

/** 재질 타입·변형·꼭짓점 흐름·상태 하나의 파이프라인 */
interface Variant {
  readonly desc: PipelineDesc;
  pipeline: GpuPipeline | null;
  failed: boolean;
}

/**
 * render 층의 장치 쪽 (docs/lib/render.md "그리는 차례"): 장면 → 그리기 목록 → 렌더 그래프 → 보내기. 장치 하나에 묶여 있고, 장치를 잃으면
 * `RenderContext`가 이것을 통째로 버리고 새 장치로 새로 만든다 (장면 데이터와 재질 타입은 창구에 남는다).
 *
 * 프레임마다: 월드 행렬 갱신(바뀐 것만) → 화면 밖 고르기(경계 구) → GPU 짝 맞추기(`version`이 바뀐 것만 올리기) → 파이프라인 고르기(변형 키,
 * 없으면 비동기로 맡기고 그 그리기는 건너뜀) → 객체 칸 한 번에 올리기 → 정렬 → 기능이 더한 패스와 메인 패스를 그래프로 돌리기.
 */
export class SceneRenderer implements SceneDrawer {
  readonly buffers: GeometryBuffers;
  readonly materials: MaterialBindings;
  readonly graph: RenderGraph;
  readonly queue = new RenderQueue();
  readonly camera = new Camera();
  readonly scenePass: ScenePass;
  clearColor: readonly [number, number, number] = [0, 0, 0];
  private readonly frameBlock = new UniformBlock(FRAME_LAYOUT);
  private readonly frameBuffer: GpuBuffer;
  private frameGroup: GPUBindGroup | null = null;
  private readonly objectBuffer: GpuBuffer;
  private objectGroup: GPUBindGroup | null = null;
  private objectGroupVersion = -1;
  private objectData = new Float32Array(OBJECT_FLOATS * 64);
  private objectCount = 0;
  private readonly variants = new Map<string, Variant>();
  private readonly normals = new WeakMap<Node, { version: number; data: Float32Array }>();
  private readonly frustum = new Frustum();
  private readonly scratch = new Matrix4();
  private readonly matrix = new Float32Array(16);
  private readonly reported = new Set<string>();
  private frameNumber = 0;
  private stats = { draws: 0, culled: 0, pending: 0, failed: 0 };

  constructor(
    readonly gpu: GpuContext,
    private readonly registry: MaterialRegistry,
    private readonly timer: RenderTimer = NO_TIMER,
    private readonly onError: (error: unknown) => void = (error) => console.error(error),
  ) {
    this.buffers = new GeometryBuffers(gpu);
    this.materials = new MaterialBindings(gpu);
    this.graph = new RenderGraph(gpu);
    this.scenePass = new ScenePass(this);
    this.frameBuffer = gpu.buffer(BufferUsage.UNIFORM, FRAME_LAYOUT.size, 'frame uniforms');
    this.objectBuffer = gpu.buffer(BufferUsage.UNIFORM, OBJECT_STRIDE * 64, 'object uniforms');
  }

  /** 장면들을 한 프레임 그린다. 장치를 잃었으면 아무것도 하지 않는다 */
  render(scenes: readonly Scene[], view: FrameView, features: readonly RenderFeature[], seconds: number): RenderStats {
    if (this.gpu.isLost) return { draws: 0, culled: 0, pending: 0, failed: 0 };
    this.gpu.resizeToDisplay();
    this.frameNumber++;
    this.buffers.beginFrame(this.frameNumber);
    this.materials.beginFrame(this.frameNumber);
    this.stats = { draws: 0, culled: 0, pending: 0, failed: 0 };
    this.timer.time('prep', () => {
      this.camera.setFromView(view.camera).update(this.gpu.aspect);
      this.writeFrame(view, seconds);
      this.frustum.setFromMatrix(this.camera.viewProjection.toArray(this.matrix), 'webgpu');
      this.queue.clear();
      this.objectCount = 0;
      for (const scene of scenes) {
        scene.updateWorld();
        scene.traverseVisible((node) => this.collect(node));
      }
      if (this.objectCount > 0) this.objectBuffer.write(this.objectData.subarray(0, this.objectCount * OBJECT_FLOATS));
      this.queue.sort(this.camera.near, this.camera.far);
    });
    this.timer.time('scene', () => {
      const frame = this.gpu.beginFrame();
      const featureFrame: FeatureFrame = { gpu: this.gpu, graph: this.graph, scenes, camera: this.camera, view, scenePass: this.scenePass };
      for (const feature of features) feature.beforeScene?.(featureFrame);
      this.graph.addPass(this.scenePass);
      for (const feature of features) feature.afterScene?.(featureFrame);
      this.graph.execute(frame);
      frame.submit();
    });
    if (this.frameNumber % SWEEP_EVERY === 0) {
      this.buffers.sweep();
      this.materials.sweep(EVICT_AFTER_FRAMES);
    }
    return { ...this.stats };
  }

  /** 메인 패스가 부른다: 정렬한 차례로 그린다 */
  drawQueue(pass: GpuRenderPass): void {
    const order = this.queue.order;
    if (order.length === 0) return;
    pass.setBindGroup(BIND_GROUP.frame, this.frameGroupFor());
    pass.setBindGroup(BIND_GROUP.pass, this.gpu.bindGroupLayouts.emptyGroup());
    const objectGroup = this.objectGroupFor();
    for (const index of order) {
      const item = this.queue.item(index);
      pass.setPipeline(item.pipeline);
      pass.setBindGroup(BIND_GROUP.material, item.material.group!);
      pass.setBindGroup(BIND_GROUP.object, objectGroup, [item.objectOffset]);
      const geometry = item.geometry;
      pass.setVertexBuffer(0, geometry.vertices.gpu);
      if (item.instances) pass.setVertexBuffer(1, item.instances.gpu);
      if (geometry.index) {
        pass.setIndexBuffer(geometry.index.gpu, geometry.indexFormat);
        pass.drawIndexed(geometry.count, item.instanceCount);
      } else {
        pass.draw(geometry.count, item.instanceCount);
      }
    }
  }

  /** 만든(또는 기다리는) 파이프라인 변형 수 */
  get variantCount(): number {
    return this.variants.size;
  }

  dispose(): void {
    this.graph.dispose();
    this.buffers.dispose();
    this.materials.dispose();
    this.frameBuffer.destroy();
    this.objectBuffer.destroy();
    this.variants.clear();
  }

  private writeFrame(view: FrameView, seconds: number): void {
    const camera = this.camera;
    const env = view.environment;
    const block = this.frameBlock;
    block.set('viewProjection', camera.viewProjection.toArray(this.matrix));
    block.set('view', camera.view.toArray(this.matrix));
    block.set('projection', camera.projection.toArray(this.matrix));
    block.set('cameraPosition', camera.position);
    block.set('time', seconds);
    block.set('lightDirection', normalize(env.lightDirection));
    block.set('near', camera.near);
    block.set('far', camera.far);
    block.set('lightColor', env.lightColor);
    block.set('skyColor', env.skyColor);
    block.set('groundColor', env.groundColor);
    block.set('background', env.background);
    block.set('fog', env.fog ? [env.fog.near, env.fog.far] : [0, 0]);
    block.set('resolution', [this.gpu.canvas.width, this.gpu.canvas.height]);
    block.flush(this.frameBuffer);
    this.clearColor = [env.background[0], env.background[1], env.background[2]];
  }

  private collect(node: Node): void {
    if (node.kind === 'mesh') {
      const mesh = node as Mesh;
      if (mesh.frustumCulled && !this.visible(mesh.geometry.boundingSphere, node)) {
        this.stats.culled++;
        return;
      }
      this.push(node, mesh.geometry, mesh.material, null);
    } else if (node.kind === 'instances') {
      const set = node as InstanceSet;
      if (set.count === 0) return;
      if (set.bounds && !this.visible(set.bounds, node)) {
        this.stats.culled++;
        return;
      }
      this.push(node, set.geometry, set.material, set);
    }
  }

  /** 노드 좌표의 구가 화면에 닿는가 */
  private visible(sphere: Sphere, node: Node): boolean {
    if (sphere.isEmpty()) return true;
    const w = node.world;
    const { x, y, z } = sphere.center;
    const cx = w[0] * x + w[4] * y + w[8] * z + w[12];
    const cy = w[1] * x + w[5] * y + w[9] * z + w[13];
    const cz = w[2] * x + w[6] * y + w[10] * z + w[14];
    const scale = Math.sqrt(Math.max(w[0] ** 2 + w[1] ** 2 + w[2] ** 2, w[4] ** 2 + w[5] ** 2 + w[6] ** 2, w[8] ** 2 + w[9] ** 2 + w[10] ** 2));
    return this.frustum.intersectsSphere(cx, cy, cz, sphere.radius * scale);
  }

  private push(node: Node, geometry: Geometry, material: Material, set: InstanceSet | null): void {
    try {
      const entry = this.registry.entry(material.type);
      const type = entry.type;
      const geo = this.buffers.geometry(geometry, vertexSemantics(type, geometry));
      const instances = set ? this.buffers.instanceSet(set) : null;
      const binding = this.materials.get(material, entry);
      const key = `${type.name}|${binding.definesKey}|${geo.streamKey}|${instances?.streamKey ?? '-'}|${binding.stateKey}|${geo.topology}`;
      let variant = this.variants.get(key);
      if (!variant) {
        const streams = instances ? [geo.stream, instances.stream] : [geo.stream];
        const desc: PipelineDesc = {
          label: type.name,
          code: assembleShader({ entry, streams, defines: binding.defines }),
          vertexLayout: new VertexLayout(streams),
          bindGroups: [FRAME_GROUP, EMPTY_GROUP, entry.groupLayout, OBJECT_GROUP],
          targets: [{ format: this.gpu.format, blend: binding.state.blend }],
          depth: { format: DEPTH_FORMAT, write: binding.state.depthWrite, compare: binding.state.depthCompare },
          cull: binding.state.cull,
          topology: geo.topology,
          samples: this.scenePass.samples,
        };
        variant = { desc, pipeline: null, failed: false };
        this.variants.set(key, variant);
        this.request(variant);
      }
      if (variant.failed) {
        this.stats.failed++;
        return;
      }
      if (!variant.pipeline) {
        this.stats.pending++;
        return;
      }
      const item = this.queue.push();
      item.pipeline = variant.pipeline;
      item.geometry = geo;
      item.material = binding;
      item.instances = instances?.buffer ?? null;
      item.instanceCount = set ? set.count : 1;
      item.objectOffset = this.writeObject(node);
      item.bucket = binding.state.bucket;
      item.distance = this.distanceTo(node);
      this.stats.draws++;
    } catch (error) {
      this.stats.failed++;
      this.report(error);
    }
  }

  /** 파이프라인을 맡긴다. 실패는 한 번만 알리고 그 변형을 더 맡기지 않는다 (같은 오류로 프레임마다 다시 컴파일하지 않게) */
  private request(variant: Variant): void {
    this.gpu.pipelines.ready(variant.desc).then(
      (pipeline) => {
        variant.pipeline = pipeline;
      },
      (error: unknown) => {
        if (this.gpu.isLost) return;
        variant.failed = true;
        this.report(error);
      },
    );
  }

  private report(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (this.reported.has(message)) return;
    this.reported.add(message);
    this.onError(error);
  }

  /** 객체 칸에 월드·법선 행렬을 쓰고 바이트 오프셋을 돌려준다 */
  private writeObject(node: Node): number {
    const slot = this.objectCount++;
    if (this.objectData.length < this.objectCount * OBJECT_FLOATS) {
      const data = new Float32Array(this.objectData.length * 2);
      data.set(this.objectData);
      this.objectData = data;
    }
    const at = slot * OBJECT_FLOATS;
    this.objectData.set(node.world, at);
    this.objectData.set(this.normalMatrix(node), at + 16);
    return slot * OBJECT_STRIDE;
  }

  /** 월드 행렬의 역전치 (위 3×3). 월드가 바뀐 노드만 다시 계산한다 */
  private normalMatrix(node: Node): Float32Array {
    let cached = this.normals.get(node);
    if (!cached) this.normals.set(node, (cached = { version: -1, data: new Float32Array(16) }));
    if (cached.version !== node.worldVersion) {
      const m = this.scratch.copy(node.worldMatrix);
      if (m.determinant() !== 0) m.invert().transpose();
      m.toArray(cached.data);
      cached.data[3] = cached.data[7] = cached.data[11] = cached.data[12] = cached.data[13] = cached.data[14] = 0;
      cached.data[15] = 1;
      cached.version = node.worldVersion;
    }
    return cached.data;
  }

  private distanceTo(node: Node): number {
    const w = node.world;
    const p = this.camera.position;
    return Math.hypot(w[12] - p[0], w[13] - p[1], w[14] - p[2]);
  }

  /** 그룹 레이아웃은 공용 캐시의 것이라 어느 파이프라인과도 맞는다 */
  private frameGroupFor(): GPUBindGroup {
    if (!this.frameGroup) {
      const layout = this.gpu.bindGroupLayouts.get(FRAME_GROUP);
      this.frameGroup = this.gpu.device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: this.frameBuffer.gpu } }], label: 'frame' });
    }
    return this.frameGroup;
  }

  private objectGroupFor(): GPUBindGroup {
    if (!this.objectGroup || this.objectGroupVersion !== this.objectBuffer.version) {
      const layout = this.gpu.bindGroupLayouts.get(OBJECT_GROUP);
      this.objectGroup = this.gpu.device.createBindGroup({
        layout,
        entries: [{ binding: 0, resource: { buffer: this.objectBuffer.gpu, size: OBJECT_LAYOUT.size } }],
        label: 'objects',
      });
      this.objectGroupVersion = this.objectBuffer.version;
    }
    return this.objectGroup;
  }
}

/** 재질 타입이 읽을 지오메트리 속성: 늘 읽는 것 + 지오메트리에 있는 고를 것 */
export function vertexSemantics(type: MaterialType, geometry: Geometry): VertexSemantic[] {
  const out = [...type.vertex];
  for (const semantic of type.optionalVertex ?? []) if (geometry.hasAttribute(semantic) && !out.includes(semantic)) out.push(semantic);
  return out;
}
