import {
  BIND_GROUP,
  BufferUsage,
  DEPTH_FORMAT,
  SAMPLERS,
  TextureUsage,
  UniformBlock,
  VertexLayout,
  type BindGroupLayoutDesc,
  type GpuBuffer,
  type GpuContext,
  type GpuPipeline,
  type GpuRenderPass,
  type GpuTexture,
  type PipelineDesc,
  type VertexSemantic,
} from '../gpu';
import type { Geometry } from '../geometry';
import { Frustum, Matrix4, normalize, type Sphere } from '../math';
import { Camera, MAX_PANEL_LIGHTS, SceneLights, SkinnedMesh, type InstanceSet, type Material, type Mesh, type Node, type Scene } from '../scene';
import type { Vec3 } from '../math/math';
import type { FrameView } from '../../runtime/frame';
import type { DrawOverride } from './drawOverride';
import { DrawView, type DrawViewDesc } from './drawView';
import { FRAME_LAYOUT, OBJECT_LAYOUT, OBJECT_STRIDE, OCCLUSION_LAYOUT, PANEL_SHADOW_LAYOUT, PASS_GROUP, PASS_LAYOUT, SHADOW_DEPTH_FORMAT } from './frameUniforms';
import { GeometryBuffers, EVICT_AFTER_FRAMES } from './geometryBuffers';
import { MaterialBindings } from './materialBindings';
import type { MaterialRegistry, MaterialType } from './materialType';
import { generateMips } from './post/builtins';
import { PostRunner } from './post/postRunner';
import { RenderGraph } from './renderGraph';
import type { FeatureFrame, FeaturePrepare, RenderFeature, ScenePassInputs, ViewDrawer } from './renderFeature';
import { RenderQueue } from './renderQueue';
import { ScenePass, type SceneDrawer, type SceneTarget } from './scenePass';
import { assembleShader, type ShaderFlavor } from './shaderAssembly';
import type { StaticBatches } from './batching/staticBatches';
import type { ShaderLibrary } from './shaderLibrary';

/** 패스 묶음(그룹 1)에 꽂는 것 */
interface PassInputs {
  readonly shadowBuffer: GpuBuffer;
  readonly shadowTexture: GpuTexture;
  readonly occlusionBuffer: GpuBuffer;
  readonly occlusionTexture: GpuTexture;
  readonly panelShadowBuffer: GpuBuffer;
  readonly panelShadowTexture: GpuTexture;
  readonly sceneColor: GPUTextureView | null;
}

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

/** 톤 매핑 (프레임 uniform `tone`): 종류 0 ACES 근사식, 1 AgX, 2 없음 (HDR 타깃에 그리고 후처리가 맡는다) */
export interface ToneMapping {
  readonly kind: 0 | 1 | 2;
  /** AgX 노출 (곱) */
  readonly exposure?: number;
  readonly saturation?: number;
  readonly contrast?: number;
}

export const DEFAULT_TONE: ToneMapping = { kind: 0 };

const FRAME_GROUP: BindGroupLayoutDesc = [{ kind: 'uniform' }];
/** 그룹 3: 객체 칸(동적 오프셋) + 이번 프레임 뼈 행렬 (뼈로 움직이는 메시만 읽는다, 객체 칸 `flags.y`가 그 메시의 첫 뼈 번호) */
const OBJECT_GROUP: BindGroupLayoutDesc = [{ kind: 'uniform', dynamic: true }, { kind: 'read-only-storage' }];
/** 객체 칸 하나의 수 개수 */
const OBJECT_FLOATS = OBJECT_STRIDE / 4;
/** 몇 프레임마다 쓰지 않은 GPU 짝을 치운다 */
const SWEEP_EVERY = 60;

/** 프레임 uniform에 쓸 카메라 한 벌 (메인 카메라 또는 보기) */
interface FrameCamera {
  readonly viewProjection: ArrayLike<number>;
  readonly view: ArrayLike<number>;
  readonly projection: ArrayLike<number>;
  readonly position: Vec3;
  readonly near: number;
  readonly far: number;
}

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
export class SceneRenderer implements SceneDrawer, ViewDrawer, ScenePassInputs {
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
  /** 이번 프레임 뼈 행렬 (열 우선 16 × 뼈), 쓴 뼈 수, 같은 뼈대·묶음 행렬을 나눠 쓰는 메시가 다시 쓰지 않게 */
  private readonly boneBuffer: GpuBuffer;
  private boneData = new Float32Array(16 * 64);
  private boneCount = 0;
  private readonly boneSlots = new Map<string, number>();
  private readonly boneKeys = new WeakMap<object, number>();
  private objectGroupBones = -1;
  private readonly variants = new Map<string, Variant>();
  /** 기능이 부탁한 보기 (이름 → 장치 쪽 상태). 한 프레임 부탁하지 않으면 놓는다 */
  private readonly views = new Map<string, DrawView>();
  /** 이번 프레임에 객체 칸을 받은 노드 (보기 여럿이 한 칸을 나눠 쓴다) */
  private readonly slots = new Map<Node, number>();
  private readonly ownLights = new SceneLights();
  private readonly passBlock = new UniformBlock(PASS_LAYOUT);
  private readonly passBuffer: GpuBuffer;
  private readonly emptyShadow: GpuTexture;
  private emptyPassGroup: GPUBindGroup | null = null;
  private readonly resourceIds = new WeakMap<object, number>();
  private nextResourceId = 0;
  private shadowInput: { readonly buffer: GpuBuffer; readonly texture: GpuTexture } | null = null;
  /** 하늘 가림이 없을 때 꽂는 것: 방향 수 0인 uniform과 층 하나짜리 깊이 그림 */
  private readonly noOcclusionBuffer: GpuBuffer;
  private readonly noOcclusion: GpuTexture;
  private occlusionInput: { readonly buffer: GpuBuffer; readonly texture: GpuTexture } | null = null;
  private readonly noPanelShadowBuffer: GpuBuffer;
  private panelShadowInput: { readonly buffer: GpuBuffer; readonly texture: GpuTexture } | null = null;
  private shadowGroup: { group: GPUBindGroup; key: string } | null = null;
  /** 뒷배경이 없을 때 꽂는 검정 한 점, 뒷배경 밉을 채우는 셰이더 그리기 */
  private blackColor: GpuTexture | null = null;
  private backdropRunner: PostRunner | null = null;
  private viewMatrix = new Float32Array(16);
  private projectionMatrix = new Float32Array(16);
  private readonly normals = new WeakMap<Node, { version: number; data: Float32Array }>();
  private readonly frustum = new Frustum();
  private readonly scratch = new Matrix4();
  private readonly matrix = new Float32Array(16);
  private readonly reported = new Set<string>();
  private frameNumber = 0;
  /** 이번 프레임의 바꿔 그리기 (편집기 렌더 모드, `DrawOverride`) */
  private override: DrawOverride | null = null;
  /** 이번 프레임 정적 묶음 (없으면 묶지 않음) */
  private batches: StaticBatches | null = null;
  private stats = { draws: 0, culled: 0, pending: 0, failed: 0 };

  constructor(
    readonly gpu: GpuContext,
    private readonly registry: MaterialRegistry,
    private readonly library: ShaderLibrary | null = null,
    private readonly timer: RenderTimer = NO_TIMER,
    private readonly onError: (error: unknown) => void = (error) => console.error(error),
  ) {
    this.buffers = new GeometryBuffers(gpu);
    this.materials = new MaterialBindings(gpu);
    this.graph = new RenderGraph(gpu);
    this.scenePass = new ScenePass(this);
    this.frameBuffer = gpu.buffer(BufferUsage.UNIFORM, FRAME_LAYOUT.size, 'frame uniforms');
    this.objectBuffer = gpu.buffer(BufferUsage.UNIFORM, OBJECT_STRIDE * 64, 'object uniforms');
    this.boneBuffer = gpu.buffer(BufferUsage.STORAGE, 16 * 4 * 4, 'bone matrices');
    this.passBuffer = gpu.buffer(BufferUsage.UNIFORM, PASS_LAYOUT.size, 'pass uniforms (no shadow)');
    this.passBlock.flush(this.passBuffer);
    this.emptyShadow = gpu.texture({ width: 1, height: 1, format: SHADOW_DEPTH_FORMAT, usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT, label: 'no shadow' });
    this.noOcclusionBuffer = gpu.buffer(BufferUsage.UNIFORM, OCCLUSION_LAYOUT.size, 'sky occlusion uniforms (none)');
    new UniformBlock(OCCLUSION_LAYOUT).flush(this.noOcclusionBuffer);
    this.noOcclusion = gpu.texture({ width: 1, height: 1, format: SHADOW_DEPTH_FORMAT, usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT, label: 'no sky occlusion' });
    this.noPanelShadowBuffer = gpu.buffer(BufferUsage.UNIFORM, PANEL_SHADOW_LAYOUT.size, 'panel shadow uniforms (none)');
    new UniformBlock(PANEL_SHADOW_LAYOUT).flush(this.noPanelShadowBuffer);
  }

  /**
   * 장면들을 한 프레임 그린다. 장치를 잃었으면 아무것도 하지 않는다.
   * `lights`가 없으면 `view.environment`의 해·하늘·땅으로 채운 묶음을 쓴다.
   */
  render(
    scenes: readonly Scene[],
    view: FrameView,
    features: readonly RenderFeature[],
    seconds: number,
    lights: SceneLights | null = null,
    tone: ToneMapping = DEFAULT_TONE,
    override: DrawOverride | null = null,
    /** 정적 묶음과 묶을 장면 (docs/lib/render/batching.md). 바꿔 그리기가 켜진 동안은 `null`로 넘긴다 */
    batching: { readonly batches: StaticBatches; readonly scenes: readonly Scene[] } | null = null,
  ): RenderStats {
    if (this.gpu.isLost) return { draws: 0, culled: 0, pending: 0, failed: 0 };
    this.gpu.resizeToDisplay();
    this.frameNumber++;
    this.buffers.beginFrame(this.frameNumber);
    this.materials.beginFrame(this.frameNumber);
    this.stats = { draws: 0, culled: 0, pending: 0, failed: 0 };
    this.override = override;
    this.batches = batching?.batches ?? null;
    if (batching) this.timer.time('batch', () => batching.batches.update(batching.scenes));
    const frameLights = lights ?? SceneLights.fromEnvironment(view.environment, this.ownLights);
    this.timer.time('prep', () => {
      const camera = this.camera.setFromView(view.camera).update(this.gpu.aspect);
      camera.viewProjection.toArray(this.matrix);
      this.writeFrame(
        this.frameBlock,
        { viewProjection: this.matrix, view: camera.view.toArray(this.viewMatrix), projection: camera.projection.toArray(this.projectionMatrix), position: camera.position, near: camera.near, far: camera.far },
        view,
        frameLights,
        tone,
        seconds,
      );
      this.clearColor = [view.environment.background[0], view.environment.background[1], view.environment.background[2]];
      this.frustum.setFromMatrix(this.matrix, 'webgpu');
      this.queue.clear();
      this.objectCount = 0;
      this.slots.clear();
      this.boneCount = 0;
      this.boneSlots.clear();
      for (const v of this.views.values()) v.requested = false;
      const prepare: FeaturePrepare = {
        gpu: this.gpu,
        scenes,
        camera: this.camera,
        view,
        lights: frameLights,
        addView: (desc) => this.addView(desc, view, frameLights, tone, seconds),
        setSceneTarget: (target) => {
          this.scenePass.target = target;
        },
      };
      this.scenePass.target = null;
      for (const feature of features) feature.prepare?.(prepare);
      // 메인 패스 타깃이 정해진 뒤에 출력 변환과 그리는 크기를 적는다
      const target = this.scenePass.target as SceneTarget | null;
      this.frameBlock.set('outputLinear', this.scenePass.linearOutput ? 1 : 0);
      this.frameBlock.set('clay', override?.clay ? 1 : 0);
      this.frameBlock.set('resolution', sceneSize(target, this.gpu.canvas.width, this.gpu.canvas.height));
      this.frameBlock.flush(this.frameBuffer);
      for (const [name, v] of this.views) {
        if (v.requested) continue;
        v.buffer.destroy();
        this.views.delete(name);
      }
      for (const scene of scenes) {
        scene.updateWorld();
        scene.traverseVisible((node) => this.collect(node));
      }
      // 묶인 구성원은 위에서 건너뛰었다: 그 대신 묶음 메시를 그린다
      this.batches?.forEachMesh((mesh) => this.collect(mesh));
      if (this.objectCount > 0) this.objectBuffer.write(this.objectData.subarray(0, this.objectCount * OBJECT_FLOATS));
      if (this.boneCount > 0) this.boneBuffer.write(this.boneData.subarray(0, this.boneCount * 16));
      this.queue.sort(this.camera.near, this.camera.far);
      for (const v of this.views.values()) v.queue.sort(v.desc.near, v.desc.far);
    });
    this.timer.time('scene', () => {
      const frame = this.gpu.beginFrame();
      this.shadowInput = null;
      this.occlusionInput = null;
      this.panelShadowInput = null;
      const featureFrame: FeatureFrame = {
        gpu: this.gpu,
        graph: this.graph,
        scenes,
        camera: this.camera,
        view,
        lights: frameLights,
        scenePass: this.scenePass,
        drawer: this,
        passInputs: this,
      };
      this.scenePass.clearSplit();
      for (const feature of features) feature.beforeScene?.(featureFrame);
      this.addBackdrop(this.scenePass.target);
      this.graph.addPass(this.scenePass);
      for (const feature of features) feature.afterScene?.(featureFrame);
      this.graph.execute(frame);
      frame.submit();
      for (const feature of features) this.stats.pending += feature.pending?.() ?? 0;
      if (this.scenePass.isSplit) this.stats.pending += this.backdropRunner?.pending ?? 0;
    });
    if (this.frameNumber % SWEEP_EVERY === 0) {
      this.buffers.sweep();
      this.materials.sweep(EVICT_AFTER_FRAMES);
    }
    return { ...this.stats };
  }

  /** 캔버스 색 형식 (`SceneDrawer`) */
  get canvasFormat(): GPUTextureFormat {
    return this.gpu.format;
  }

  /** 캔버스의 sRGB 보기 형식 (`SceneDrawer`) */
  get canvasSrgbFormat(): GPUTextureFormat | null {
    return this.gpu.canvasSrgbFormat;
  }

  /** 기능이 이번 프레임의 해 그림자를 넘긴다 (`ScenePassInputs`) */
  useShadow(shadow: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void {
    this.shadowInput = shadow;
  }

  /** 기능이 이번 프레임의 하늘 가림을 넘긴다 (`ScenePassInputs`) */
  useSkyOcclusion(occlusion: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void {
    this.occlusionInput = occlusion;
  }

  /** 기능이 이번 프레임의 판 광원 그림자를 넘긴다 (`ScenePassInputs`) */
  usePanelShadow(shadow: { readonly buffer: GpuBuffer; readonly texture: GpuTexture }): void {
    this.panelShadowInput = shadow;
  }

  /** 보기 하나를 그린다 (`ViewDrawer`): 보기의 프레임 묶음과 그림자 없는 패스 묶음으로 */
  drawView(pass: GpuRenderPass, view: DrawView): void {
    if (view.queue.order.length === 0) return;
    if (!view.group) {
      view.group = this.gpu.device.createBindGroup({ layout: this.gpu.bindGroupLayouts.get(FRAME_GROUP), entries: [{ binding: 0, resource: { buffer: view.buffer.gpu } }], label: `frame ${view.desc.name}` });
    }
    this.drawItems(pass, view.queue, view.group, this.emptyPassGroupFor());
  }

  /** 메인 패스가 부른다: 정렬한 차례로 그린다 (`SceneDrawer`). 나눈 메인 패스는 앞부분·뒷부분을 따로 부른다 */
  drawQueue(pass: GpuRenderPass, from = 0, to?: number, sceneColor: GPUTextureView | null = null): void {
    this.drawItems(pass, this.queue, this.frameGroupFor(), this.passGroupFor(sceneColor), from, to);
  }

  /** 정렬한 차례에서 뒷배경을 읽는 첫 그리기의 자리 (없으면 -1) */
  private firstSceneReader(): number {
    const order = this.queue.order;
    for (let i = 0; i < order.length; i++) if (this.queue.item(order[i]).material.state.readsScene) return i;
    return -1;
  }

  /**
   * 뒷배경 읽기 (`MaterialState.readsScene`): 읽는 그리기가 있으면 메인 패스를 그 앞에서 나누고, 앞부분 그림의 밉을 채운다 (three `viewportMipTexture`).
   * MSAA가 아니면 나누지 않는다 (읽는 재질은 검정을 읽는다).
   */
  private addBackdrop(target: SceneTarget | null): void {
    const at = this.firstSceneReader();
    if (at < 0 || this.scenePass.samples <= 1) return;
    const size = sceneSize(target, this.gpu.canvas.width, this.gpu.canvas.height);
    const snapshot = this.graph.createTexture({ label: 'scene backdrop', format: this.scenePass.colorFormat, size: target?.size, mips: 'full' });
    this.graph.addPass(this.scenePass.splitAt(at, snapshot));
    this.backdropRunner ??= new PostRunner(this.gpu, this.library, this.onError);
    this.backdropRunner.beginFrame();
    generateMips(this.backdropRunner, this.graph, snapshot, size);
  }

  private drawItems(pass: GpuRenderPass, queue: RenderQueue, frameGroup: GPUBindGroup, passGroup: GPUBindGroup, from = 0, to?: number): void {
    const order = queue.order.subarray(from, to ?? queue.order.length);
    if (order.length === 0) return;
    pass.setBindGroup(BIND_GROUP.frame, frameGroup);
    pass.setBindGroup(BIND_GROUP.pass, passGroup);
    const objectGroup = this.objectGroupFor();
    for (const index of order) {
      const item = queue.item(index);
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
    this.backdropRunner?.dispose();
    this.blackColor?.destroy();
    this.graph.dispose();
    this.buffers.dispose();
    this.materials.dispose();
    this.frameBuffer.destroy();
    this.objectBuffer.destroy();
    this.boneBuffer.destroy();
    this.passBuffer.destroy();
    this.emptyShadow.destroy();
    this.noOcclusionBuffer.destroy();
    this.noOcclusion.destroy();
    this.noPanelShadowBuffer.destroy();
    for (const v of this.views.values()) v.buffer.destroy();
    this.views.clear();
    this.variants.clear();
  }

  /** 보기를 만들거나 다시 쓰고 이번 프레임 값(투영·뷰·자리)을 적는다 */
  private addView(desc: DrawViewDesc, frameView: FrameView, lights: SceneLights, tone: ToneMapping, seconds: number): DrawView {
    let view = this.views.get(desc.name);
    if (!view) {
      view = new DrawView(desc, this.gpu.buffer(BufferUsage.UNIFORM, FRAME_LAYOUT.size, `frame uniforms ${desc.name}`));
      this.views.set(desc.name, view);
    }
    view.desc = desc;
    view.requested = true;
    view.queue.clear();
    view.draws = 0;
    view.pending = 0;
    const vp = this.scratch.fromArray(desc.projection).multiply(Matrix4.from(desc.view)).toArray(new Float32Array(16)) as Float32Array;
    view.frustum.setFromMatrix(vp, 'webgpu');
    this.writeFrame(view.block, { viewProjection: vp, view: desc.view, projection: desc.projection, position: desc.position, near: desc.near, far: desc.far }, frameView, lights, tone, seconds);
    view.block.flush(view.buffer);
    return view;
  }

  private writeFrame(block: UniformBlock, camera: FrameCamera, view: FrameView, lights: SceneLights, tone: ToneMapping, seconds: number): void {
    const env = view.environment;
    block.set('viewProjection', camera.viewProjection);
    block.set('view', camera.view);
    block.set('projection', camera.projection);
    block.set('cameraPosition', camera.position);
    block.set('time', seconds);
    block.set('near', camera.near);
    block.set('far', camera.far);
    const sun = lights.sun;
    const ambient = lights.ambient;
    block.set('lightDirection', normalize(sun.direction));
    block.set('lightColor', sun.color);
    block.set('skyColor', ambient.sky);
    block.set('groundColor', ambient.ground);
    block.set('up', normalize(ambient.up));
    block.set('room', lights.room);
    block.set('background', env.background);
    block.set('fog', env.fog ? [env.fog.near, env.fog.far] : [0, 0]);
    block.set('resolution', [this.gpu.canvas.width, this.gpu.canvas.height]);
    block.set('tone', [tone.kind, tone.exposure ?? 1, tone.saturation ?? 1, tone.contrast ?? 1]);
    const panels = lights.panels;
    block.set('panelCount', panels.length);
    block.set('panelSize', lights.panelExtent);
    const position = new Array<number>(MAX_PANEL_LIGHTS * 4).fill(0);
    const normal = new Array<number>(MAX_PANEL_LIGHTS * 4).fill(0);
    const color = new Array<number>(MAX_PANEL_LIGHTS * 4).fill(0);
    panels.forEach((panel, i) => {
      const n = normalize(panel.normal);
      for (let c = 0; c < 3; c++) {
        position[i * 4 + c] = panel.position[c];
        normal[i * 4 + c] = n[c];
        color[i * 4 + c] = panel.color[c];
      }
    });
    block.set('panelPosition', position);
    block.set('panelNormal', normal);
    block.set('panelColor', color);
  }

  private collect(node: Node): void {
    let geometry: Geometry;
    let material: Material;
    let set: InstanceSet | null = null;
    let bounds: Sphere | null;
    let castShadow: boolean;
    if (node.kind === 'mesh') {
      const mesh = node as Mesh;
      if (mesh.instanceCount <= 0) return;
      geometry = mesh.geometry;
      material = mesh.material;
      bounds = mesh.frustumCulled ? mesh.geometry.boundingSphere : null;
      castShadow = mesh.castShadow;
    } else if (node.kind === 'instances') {
      set = node as InstanceSet;
      if (set.count === 0) return;
      geometry = set.geometry;
      material = set.material;
      bounds = set.bounds;
      castShadow = set.castShadow;
    } else {
      return;
    }
    // 묶음 구성원은 메인 카메라·그림자 보기에서 묶음이 대신 그린다. 노드를 골라 그리는 보기(`only`, 제목 가림)는 구성원을 그대로 그린다
    const batched = this.batches?.covers(node) === true;
    if (!batched) {
      if (bounds && !this.visible(bounds, node, this.frustum)) this.stats.culled++;
      else this.push(this.queue, node, geometry, material, set, 'color', null);
    }
    for (const view of this.views.values()) {
      if (!view.requested) continue;
      const only = view.desc.only;
      if (only ? !only.has(node) : batched || !castShadow) continue;
      if (bounds && !this.visible(bounds, node, view.frustum)) continue;
      if (this.push(view.queue, node, geometry, material, set, 'depth', view)) view.draws++;
    }
  }

  /** 노드 좌표의 구가 절두체에 닿는가 */
  private visible(sphere: Sphere, node: Node, frustum: Frustum): boolean {
    if (sphere.isEmpty()) return true;
    const w = node.world;
    const { x, y, z } = sphere.center;
    const cx = w[0] * x + w[4] * y + w[8] * z + w[12];
    const cy = w[1] * x + w[5] * y + w[9] * z + w[13];
    const cz = w[2] * x + w[6] * y + w[10] * z + w[14];
    const scale = Math.sqrt(Math.max(w[0] ** 2 + w[1] ** 2 + w[2] ** 2, w[4] ** 2 + w[5] ** 2 + w[6] ** 2, w[8] ** 2 + w[9] ** 2 + w[10] ** 2));
    return frustum.intersectsSphere(cx, cy, cz, sphere.radius * scale);
  }

  /** 그리기 하나를 목록에 넣는다. 넣었으면 `true` (깊이 보기에서 재질이 그림자를 드리우지 않으면 `false`) */
  private push(queue: RenderQueue, node: Node, geometry: Geometry, material: Material, set: InstanceSet | null, flavor: ShaderFlavor, view: DrawView | null): boolean {
    const main = flavor === 'color';
    try {
      let entry = this.registry.entry(material.type);
      let binding = this.materials.get(material, entry);
      let lines = false;
      const swap = main ? this.override?.material : undefined;
      if (swap) {
        const replaced = swap(node, material, binding.state);
        if (!replaced) return false;
        if (replaced !== material) {
          entry = this.registry.entry(replaced.type);
          binding = this.materials.get(replaced, entry);
          lines = this.override!.lines === true;
        }
      }
      const type = entry.type;
      if (!main && !binding.state.castShadow && !view!.desc.only) return false;
      const geo = this.buffers.geometry(geometry, vertexSemantics(type, geometry, node instanceof SkinnedMesh), lines);
      const instances = set ? this.buffers.instanceSet(set) : null;
      const depthFragment = !main && type.depthFragment && binding.defines.some(([name, on]) => name === type.depthFragment!.when && on !== false) ? type.depthFragment.entry : null;
      const cull = main ? binding.state.cull : (view!.desc.cull ?? binding.state.cull);
      const depthKey = view ? `${view.desc.depthFormat}/${view.desc.depthBias ?? 0}/${view.desc.slopeBias ?? 0}/${cull}/${depthFragment ?? '-'}` : '';
      const colorFormat = main ? this.scenePass.colorFormat : '';
      const key = `${type.name}|${binding.definesKey}|${geo.streamKey}|${instances?.streamKey ?? '-'}|${binding.stateKey}|${geo.topology}|${flavor}${depthKey}|${colorFormat}`;
      let variant = this.variants.get(key);
      if (!variant) {
        const streams = instances ? [geo.stream, instances.stream] : [geo.stream];
        const code = assembleShader({ entry, streams, defines: binding.defines, library: this.library ?? undefined, flavor });
        const common = { label: main ? type.name : `${type.name} (${view!.desc.name})`, code, vertexLayout: new VertexLayout(streams), bindGroups: [FRAME_GROUP, PASS_GROUP, entry.groupLayout, OBJECT_GROUP], cull, topology: geo.topology };
        const desc: PipelineDesc = main
          ? {
              ...common,
              targets: [{ format: this.scenePass.colorFormat, blend: binding.state.blend }],
              depth: { format: DEPTH_FORMAT, write: binding.state.depthWrite, compare: binding.state.depthCompare },
              samples: this.scenePass.samples,
            }
          : {
              ...common,
              fragmentEntry: depthFragment,
              targets: [],
              depth: { format: view!.desc.depthFormat, write: true, compare: 'less', bias: view!.desc.depthBias, slopeBias: view!.desc.slopeBias },
              samples: 1,
            };
        variant = { desc, pipeline: null, failed: false };
        this.variants.set(key, variant);
        this.request(variant);
      }
      if (variant.failed) {
        if (main) this.stats.failed++;
        return false;
      }
      if (!variant.pipeline) {
        if (main) this.stats.pending++;
        else view!.pending++;
        return false;
      }
      const item = queue.push();
      item.pipeline = variant.pipeline;
      item.geometry = geo;
      item.material = binding;
      item.instances = instances?.buffer ?? null;
      item.instanceCount = set ? set.count : node.kind === 'mesh' ? (node as Mesh).instanceCount : 1;
      item.objectOffset = this.objectSlot(node);
      item.bucket = main ? binding.state.bucket : 'opaque';
      item.pass = main ? Math.min(15, Math.max(0, Math.round(node.renderOrder) + 8)) : 0;
      item.distance = main ? this.distanceTo(node, this.camera.position) : this.distanceTo(node, view!.desc.position);
      if (main) this.stats.draws++;
      return true;
    } catch (error) {
      if (main) this.stats.failed++;
      this.report(error);
      return false;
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

  /** 노드의 이번 프레임 객체 칸 (없으면 월드·법선 행렬·표시를 써서 만든다). 바이트 오프셋을 돌려준다 */
  private objectSlot(node: Node): number {
    const known = this.slots.get(node);
    if (known !== undefined) return known;
    const slot = this.objectCount++;
    if (this.objectData.length < this.objectCount * OBJECT_FLOATS) {
      const data = new Float32Array(this.objectData.length * 2);
      data.set(this.objectData);
      this.objectData = data;
    }
    const at = slot * OBJECT_FLOATS;
    this.objectData.set(node.world, at);
    this.objectData.set(this.normalMatrix(node), at + 16);
    const receive = (node as { receiveShadow?: boolean }).receiveShadow === true;
    this.objectData[at + 32] = receive ? 1 : 0;
    this.objectData[at + 33] = node instanceof SkinnedMesh ? this.boneSlot(node) : 0;
    this.objectData[at + 34] = this.objectData[at + 35] = 0;
    const offset = slot * OBJECT_STRIDE;
    this.slots.set(node, offset);
    return offset;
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

  private distanceTo(node: Node, p: Vec3): number {
    const w = node.world;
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

  /** 메인 패스의 패스 묶음: 기능이 넘긴 해 그림자·하늘 가림·판 광원 그림자(없으면 빈 것)과 뒷배경 그림(없으면 검정 한 점) */
  private passGroupFor(sceneColor: GPUTextureView | null = null): GPUBindGroup {
    const shadow = this.shadowInput;
    const occlusion = this.occlusionInput;
    const panel = this.panelShadowInput;
    if (!shadow && !occlusion && !panel && !sceneColor) return this.emptyPassGroupFor();
    const inputs: PassInputs = {
      shadowBuffer: shadow?.buffer ?? this.passBuffer,
      shadowTexture: shadow?.texture ?? this.emptyShadow,
      occlusionBuffer: occlusion?.buffer ?? this.noOcclusionBuffer,
      occlusionTexture: occlusion?.texture ?? this.noOcclusion,
      panelShadowBuffer: panel?.buffer ?? this.noPanelShadowBuffer,
      panelShadowTexture: panel?.texture ?? this.noOcclusion,
      sceneColor,
    };
    const key = [inputs.shadowBuffer, inputs.shadowTexture, inputs.occlusionBuffer, inputs.occlusionTexture, inputs.panelShadowBuffer, inputs.panelShadowTexture]
      .map((r) => `${this.resourceId(r)}.${r.version}`)
      .concat(sceneColor ? String(this.resourceId(sceneColor)) : '-')
      .join('/');
    if (this.shadowGroup?.key === key) return this.shadowGroup.group;
    const group = this.passGroup(inputs, shadow ? 'pass (shadow)' : occlusion ? 'pass (sky occlusion)' : 'pass (backdrop)');
    this.shadowGroup = { group, key };
    return group;
  }

  /** 패스 묶음 열쇠에 쓰는 자원 번호 (객체마다 한 번 매긴다) */
  private resourceId(resource: object): number {
    let id = this.resourceIds.get(resource);
    if (id === undefined) {
      id = this.nextResourceId++;
      this.resourceIds.set(resource, id);
    }
    return id;
  }

  private emptyPassGroupFor(): GPUBindGroup {
    return (this.emptyPassGroup ??= this.passGroup(
      { shadowBuffer: this.passBuffer, shadowTexture: this.emptyShadow, occlusionBuffer: this.noOcclusionBuffer, occlusionTexture: this.noOcclusion, panelShadowBuffer: this.noPanelShadowBuffer, panelShadowTexture: this.noOcclusion, sceneColor: null },
      'pass (no shadow)',
    ));
  }

  private passGroup(inputs: PassInputs, label: string): GPUBindGroup {
    if (!this.blackColor) {
      this.blackColor = this.gpu.texture({ width: 1, height: 1, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'no backdrop' });
      this.blackColor.write(new Uint8Array([0, 0, 0, 255]), 4);
    }
    return this.gpu.device.createBindGroup({
      layout: this.gpu.bindGroupLayouts.get(PASS_GROUP),
      entries: [
        { binding: 0, resource: { buffer: inputs.shadowBuffer.gpu } },
        { binding: 1, resource: inputs.shadowTexture.view },
        { binding: 2, resource: this.gpu.samplers.get(SAMPLERS.shadow) },
        { binding: 3, resource: inputs.sceneColor ?? this.blackColor.view },
        { binding: 4, resource: this.gpu.samplers.get(SAMPLERS.linearClamp) },
        { binding: 5, resource: { buffer: inputs.occlusionBuffer.gpu } },
        { binding: 6, resource: inputs.occlusionTexture.arrayView() },
        { binding: 7, resource: { buffer: inputs.panelShadowBuffer.gpu } },
        { binding: 8, resource: inputs.panelShadowTexture.arrayView() },
      ],
      label,
    });
  }

  /** 뼈로 움직이는 메시의 이번 프레임 첫 뼈 번호 (같은 뼈대·묶음 행렬이면 한 번만 쓴다) */
  private boneSlot(mesh: SkinnedMesh): number {
    const key = `${this.keyOf(mesh.skeleton)}/${mesh.bindMatrix.elements.join(',')}`;
    const known = this.boneSlots.get(key);
    if (known !== undefined) return known;
    const base = this.boneCount;
    const bones = mesh.skeleton.bones.length;
    this.boneCount += bones;
    if (this.boneData.length < this.boneCount * 16) {
      const data = new Float32Array(Math.max(this.boneData.length * 2, this.boneCount * 16));
      data.set(this.boneData);
      this.boneData = data;
    }
    mesh.writeBoneMatrices(this.boneData, base * 16);
    this.boneSlots.set(key, base);
    return base;
  }

  private keyOf(object: object): number {
    let id = this.boneKeys.get(object);
    if (id === undefined) {
      id = this.nextResourceId++;
      this.boneKeys.set(object, id);
    }
    return id;
  }

  private objectGroupFor(): GPUBindGroup {
    if (!this.objectGroup || this.objectGroupVersion !== this.objectBuffer.version || this.objectGroupBones !== this.boneBuffer.version) {
      const layout = this.gpu.bindGroupLayouts.get(OBJECT_GROUP);
      this.objectGroup = this.gpu.device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: this.objectBuffer.gpu, size: OBJECT_LAYOUT.size } },
          { binding: 1, resource: { buffer: this.boneBuffer.gpu } },
        ],
        label: 'objects',
      });
      this.objectGroupVersion = this.objectBuffer.version;
      this.objectGroupBones = this.boneBuffer.version;
    }
    return this.objectGroup;
  }
}

/** 재질 타입이 읽을 지오메트리 속성: 늘 읽는 것 + 지오메트리에 있는 고를 것 */
export function vertexSemantics(type: MaterialType, geometry: Geometry, skinned = false): VertexSemantic[] {
  const out = [...type.vertex];
  for (const semantic of type.optionalVertex ?? []) if (geometry.hasAttribute(semantic) && !out.includes(semantic)) out.push(semantic);
  // 뼈로 움직이는 메시는 어느 재질이든 뼈 번호·무게를 읽는다 (조립한 `modelMatrix(v)`가 스킨 행렬이 된다)
  if (skinned && geometry.hasAttribute('skinIndex') && geometry.hasAttribute('skinWeight')) for (const semantic of ['skinIndex', 'skinWeight'] as const) if (!out.includes(semantic)) out.push(semantic);
  return out;
}

/** 메인 패스를 그리는 픽셀 크기 (프레임 uniform `resolution`). 타깃이 없거나 캔버스 크기면 캔버스 크기 */
export function sceneSize(target: SceneTarget | null, width: number, height: number): [number, number] {
  const size = target?.size;
  if (!size || size === 'canvas') return [width, height];
  if ('scale' in size) return [Math.max(1, Math.round(width * size.scale)), Math.max(1, Math.round(height * size.scale))];
  return [size.width, size.height];
}
