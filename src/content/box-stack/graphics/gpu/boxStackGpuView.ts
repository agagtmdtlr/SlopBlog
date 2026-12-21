import {
  BIND_GROUP,
  BufferUsage,
  DEPTH_FORMAT,
  EMPTY_GROUP,
  FrameTarget,
  MSAA_SAMPLES,
  UniformBlock,
  UniformLayout,
  VertexLayout,
  type BindGroupLayoutDesc,
  type GpuBuffer,
  type GpuContext,
  type GpuPipeline,
  type GpuRenderPass,
  type PipelineDesc,
  type VertexBufferDesc,
} from '../../../../lib/gpu';
import { boxGeometry, planeGeometry, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { Matrix4, normalize, type Quat, type Vec3 } from '../../../../lib/math';
import { loadTrace, profiler, READY_MARK } from '../../../../lib/profiler';
import type { FrameView } from '../../../../runtime/frame';
import { TOON_DEFAULTS } from '../../../../lib/shading/styles/toon/toonMaterial';
import { TUNED } from '../../tuning';
import { BALL_COUNT, GROUND_HALF_SIZE, type BoxStackWorld } from '../../world';
import toonSource from './toon.wgsl?raw';

const BOX_COLORS = ['boxA', 'boxB', 'boxC'] as const;
/** 인스턴스 하나의 수 개수: 모델 행렬 16 + 바탕색 3 + 맞춤 1 */
const INSTANCE_FLOATS = 20;

/** 프레임 uniform 스키마 (gpu 층 `UniformLayout`이 WGSL struct 글과 바이트 위치를 만든다) */
const FRAME_LAYOUT = new UniformLayout('Frame', [
  { name: 'viewProjection', type: 'mat4x4f' },
  { name: 'cameraPosition', type: 'vec3f' },
  { name: 'lightDirection', type: 'vec3f' },
]);

/** 툰 재질 uniform 스키마 */
const TOON_LAYOUT = new UniformLayout('Toon', [
  { name: 'shadeEdges', type: 'vec2f' },
  { name: 'rim', type: 'f32' },
  { name: 'shadeLevels', type: 'vec3f' },
]);

/** 상자·공 툰 값 (three 길 `BoxStackLayer`와 같다). 바닥은 툰 기본값에 rim 0 */
const BODY_TOON = { shadeEdges: [0.55, 0.15], shadeLevels: [1, 0.8, 0.62], rim: 0.2 } as const;
const GROUND_TOON = { shadeEdges: TOON_DEFAULTS.shadeEdges, shadeLevels: TOON_DEFAULTS.shadeLevels, rim: 0 } as const;

/** 모양에서 셰이더가 읽는 속성: 자리·법선을 끼워 넣은 흐름 하나 (UV는 올리지 않는다) */
const SHAPE_STREAMS = [['position', 'normal']] as const;

/** 인스턴스 버퍼(모델 행렬·색) */
const INSTANCE_BUFFER: VertexBufferDesc = {
  stepMode: 'instance',
  stride: INSTANCE_FLOATS * 4,
  attributes: [
    { semantic: 'instanceMatrix', format: 'float32x4' },
    { semantic: 'instanceColor', format: 'float32x3' },
  ],
};

const UNIFORM_GROUP: BindGroupLayoutDesc = [{ kind: 'uniform' }];

/** 툰 파이프라인 하나: 프레임·(빈) 패스·재질 그룹, MSAA 4, 깊이. 꼭짓점 레이아웃은 모양 흐름 + 인스턴스 */
const pipelineDesc = (format: GPUTextureFormat, vertexLayout: VertexLayout): PipelineDesc => ({
  label: 'box-stack toon',
  code: `${FRAME_LAYOUT.wgsl}\n\n${TOON_LAYOUT.wgsl}\n\n${toonSource}`,
  vertexLayout,
  bindGroups: [UNIFORM_GROUP, EMPTY_GROUP, UNIFORM_GROUP],
  targets: [{ format }],
  depth: { format: DEPTH_FORMAT, write: true, compare: 'less' },
  cull: 'back',
  samples: MSAA_SAMPLES,
});

/** GPU에 올린 모양 하나 */
interface ShapeBuffers {
  readonly vertices: GpuBuffer;
  readonly indices: GpuBuffer;
  readonly indexCount: number;
  readonly indexFormat: GPUIndexFormat;
  /** 흐름의 꼴 (꼭짓점 레이아웃) */
  readonly stream: VertexBufferDesc;
}

/** 파이프라인이 준비된 뒤 만드는 바인드 그룹 */
interface Groups {
  readonly frame: GPUBindGroup;
  readonly pass: GPUBindGroup;
  readonly body: GPUBindGroup;
  readonly ground: GPUBindGroup;
}

/**
 * 상자 쌓기를 순수 WebGPU로 그린다 (`?engine=gpu`, docs/plans/webgpuPort.md). three 길의 `BoxStackLayer`와 같은 장면이다:
 * 상자·공은 인스턴싱, 바닥은 판 하나, 공용 툰 식(`toon.wgsl`). 파이프라인 하나, 그리기 셋, MSAA 4.
 * 단계 1부터 gpu 층(`GpuContext`)의 캐시·레이아웃·프레임으로 그린다: 파이프라인은 `PipelineCache`가 비동기로 만들고
 * (준비되기 전 프레임은 배경색만), uniform은 스키마(`UniformLayout`)에서 struct 글과 값 자리를 얻으며, 그리기는 세는 패스(`GpuRenderPass`)로 한다.
 * 처음 다 그린 프레임의 GPU 일이 끝나면 로딩 끝(`ready`)을 찍는다 (`?profile`의 LOAD 줄로 three 길과 견준다).
 * 단계 2부터 모양은 공용 지오메트리(`lib/geometry`의 상자·구·판, three 빌더와 같은 꼭짓점)이고, 꼭짓점 레이아웃은 그 흐름에서 얻는다.
 * 재질 등록·그리기 목록은 단계 3의 틀로 옮긴다.
 */
export class BoxStackGpuView {
  private readonly target: FrameTarget;
  private readonly frame = new UniformBlock(FRAME_LAYOUT);
  private readonly bodyToon = new UniformBlock(TOON_LAYOUT);
  private readonly groundToon = new UniformBlock(TOON_LAYOUT);
  private readonly frameUniform: GpuBuffer;
  private readonly bodyUniform: GpuBuffer;
  private readonly groundUniform: GpuBuffer;
  private readonly boxInstances: GpuBuffer;
  private readonly ballInstances: GpuBuffer;
  private readonly groundInstance: GpuBuffer;
  private readonly cube: ShapeBuffers;
  private readonly sphere: ShapeBuffers;
  private readonly ground: ShapeBuffers;
  private pipeline: GpuPipeline | null = null;
  private groups: Groups | null = null;
  private instanceData = new Float32Array(0);
  private readonly groundData = new Float32Array(INSTANCE_FLOATS);
  private drawnOnce = false;
  private disposed = false;
  private readonly projection = new Matrix4();
  private readonly view = new Matrix4();
  private readonly viewProjection = new Matrix4();
  private readonly matrix = new Float32Array(16);

  constructor(
    private readonly gpu: GpuContext,
    onError: (error: unknown) => void,
  ) {
    this.target = new FrameTarget(gpu);
    this.frameUniform = gpu.buffer(BufferUsage.UNIFORM, FRAME_LAYOUT.size, 'box-stack frame');
    this.bodyUniform = gpu.buffer(BufferUsage.UNIFORM, TOON_LAYOUT.size, 'box-stack toon body');
    this.groundUniform = gpu.buffer(BufferUsage.UNIFORM, TOON_LAYOUT.size, 'box-stack toon ground');
    setToon(this.bodyToon, BODY_TOON);
    setToon(this.groundToon, GROUND_TOON);
    this.bodyToon.flush(this.bodyUniform);
    this.groundToon.flush(this.groundUniform);
    this.boxInstances = gpu.buffer(BufferUsage.VERTEX, 128 * INSTANCE_FLOATS * 4, 'box-stack boxes');
    this.ballInstances = gpu.buffer(BufferUsage.VERTEX, BALL_COUNT * INSTANCE_FLOATS * 4, 'box-stack balls');
    this.groundInstance = gpu.buffer(BufferUsage.VERTEX, INSTANCE_FLOATS * 4, 'box-stack ground');
    // three 길과 같은 모양: BoxGeometry(1, 1, 1), SphereGeometry(1, 24, 16), 눕힌 PlaneGeometry
    this.cube = this.upload(boxGeometry(), 'cube');
    this.sphere = this.upload(sphereGeometry({ widthSegments: 24, heightSegments: 16 }), 'sphere');
    this.ground = this.upload(planeGeometry({ width: GROUND_HALF_SIZE * 2, height: GROUND_HALF_SIZE * 2 }).rotateX(-Math.PI / 2), 'ground');
    const vertexLayout = new VertexLayout([this.cube.stream, INSTANCE_BUFFER]);
    // 바닥은 제자리(단위 행렬)
    this.groundData.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    void loadTrace
      .time('gpu:pipeline', () => gpu.pipelines.ready(pipelineDesc(gpu.format, vertexLayout)))
      .then((pipeline) => {
        if (this.disposed) return;
        this.groups = this.makeGroups(pipeline);
        this.pipeline = pipeline;
      })
      .catch((error: unknown) => {
        if (!this.disposed && !gpu.isLost) onError(error);
      });
  }

  /** 한 프레임을 그린다. `alpha`는 지난 고정 걸음과 이번 걸음 사이의 보간 비율 */
  draw(world: BoxStackWorld, alpha: number, view: FrameView): void {
    if (this.disposed || this.gpu.isLost) return;
    this.gpu.resizeToDisplay();
    const pipeline = this.pipeline;
    const groups = this.groups;
    let boxes = 0;
    let balls = 0;
    profiler.time('prep', () => {
      if (!pipeline) return;
      this.writeFrame(view);
      [boxes, balls] = this.writeInstances(world, alpha);
    });
    profiler.time('scene', () => {
      const frame = this.gpu.beginFrame();
      const pass = this.target.begin(frame, view.environment.background);
      if (pipeline && groups) {
        pass.setPipeline(pipeline);
        pass.setBindGroup(BIND_GROUP.frame, groups.frame);
        pass.setBindGroup(BIND_GROUP.pass, groups.pass);
        pass.setBindGroup(BIND_GROUP.material, groups.ground);
        drawShape(pass, this.ground, this.groundInstance, 1);
        pass.setBindGroup(BIND_GROUP.material, groups.body);
        drawShape(pass, this.cube, this.boxInstances, boxes);
        drawShape(pass, this.sphere, this.ballInstances, balls);
      }
      frame.submit();
    });
    if (pipeline && !this.drawnOnce) {
      this.drawnOnce = true;
      void this.gpu.idle().then(() => {
        if (Number.isNaN(loadTrace.readyAt)) loadTrace.mark(READY_MARK);
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.target.dispose();
    for (const buffer of [this.frameUniform, this.bodyUniform, this.groundUniform, this.boxInstances, this.ballInstances, this.groundInstance]) buffer.destroy();
    for (const shape of [this.cube, this.sphere, this.ground]) {
      shape.vertices.destroy();
      shape.indices.destroy();
    }
  }

  private makeGroups(pipeline: GpuPipeline): Groups {
    const device = this.gpu.device;
    const uniform = (index: number, buffer: GpuBuffer, label: string) =>
      device.createBindGroup({ layout: pipeline.bindGroupLayouts[index], entries: [{ binding: 0, resource: { buffer: buffer.gpu } }], label });
    return {
      frame: uniform(BIND_GROUP.frame, this.frameUniform, 'box-stack frame'),
      pass: this.gpu.bindGroupLayouts.emptyGroup(),
      body: uniform(BIND_GROUP.material, this.bodyUniform, 'box-stack toon body'),
      ground: uniform(BIND_GROUP.material, this.groundUniform, 'box-stack toon ground'),
    };
  }

  /** 지오메트리를 자리·법선 흐름 하나와 색인으로 올린다 (단계 3에서 render 층이 지오메트리 `version`을 보고 맡는다) */
  private upload(geometry: Geometry, name: string): ShapeBuffers {
    const [stream] = geometry.vertexStreams(SHAPE_STREAMS);
    const index = geometry.index!;
    return {
      vertices: this.gpu.bufferWithData(BufferUsage.VERTEX, stream.data, `box-stack ${name} vertices`),
      indices: this.gpu.bufferWithData(BufferUsage.INDEX, index, `box-stack ${name} indices`),
      indexCount: index.length,
      indexFormat: geometry.indexFormat,
      stream: { stride: stream.stride, attributes: stream.attributes },
    };
  }

  private writeFrame(view: FrameView): void {
    const camera = view.camera;
    this.projection.makePerspective(camera.fovY, this.gpu.aspect, camera.near, camera.far);
    this.view.makeView(camera.position, camera.target, camera.up);
    this.frame.set('viewProjection', this.viewProjection.multiplyMatrices(this.projection, this.view).toArray(this.matrix));
    this.frame.set('cameraPosition', camera.position);
    this.frame.set('lightDirection', normalize(view.environment.lightDirection));
    this.frame.flush(this.frameUniform);
    this.groundData.set(TUNED.look.ground, 16);
    this.groundInstance.write(this.groundData);
  }

  /** 상자와 (던진) 공의 자세·색을 인스턴스 버퍼에 쓴다. 그린 상자 수와 공 수를 돌려준다 */
  private writeInstances(world: BoxStackWorld, alpha: number): [number, number] {
    const boxes = world.boxCount;
    if (this.instanceData.length < Math.max(boxes, BALL_COUNT) * INSTANCE_FLOATS) this.instanceData = new Float32Array(Math.max(boxes, BALL_COUNT) * INSTANCE_FLOATS);
    const data = this.instanceData;
    const look = TUNED.look;
    for (let i = 0; i < boxes; i++) {
      const pose = world.boxPose(i, alpha);
      writeInstance(data, i * INSTANCE_FLOATS, pose.position, pose.rotation, world.boxSize, look[BOX_COLORS[(i * 7) % 3]]);
    }
    this.boxInstances.write(data.subarray(0, boxes * INSTANCE_FLOATS));
    let balls = 0;
    for (let i = 0; i < BALL_COUNT; i++) {
      if (!world.ballActive[i]) continue;
      const pose = world.ballPose(i, alpha);
      writeInstance(data, balls * INSTANCE_FLOATS, pose.position, pose.rotation, world.ballRadius, look.ball);
      balls++;
    }
    if (balls > 0) this.ballInstances.write(data.subarray(0, balls * INSTANCE_FLOATS));
    return [boxes, balls];
  }
}

/** 툰 값을 uniform 한 벌에 넣는다 */
function setToon(block: UniformBlock, toon: { shadeEdges: readonly number[]; shadeLevels: readonly number[]; rim: number }): void {
  block.set('shadeEdges', toon.shadeEdges);
  block.set('rim', toon.rim);
  block.set('shadeLevels', toon.shadeLevels);
}

/** 모양 하나를 인스턴스 `count`개로 그린다 */
function drawShape(pass: GpuRenderPass, shape: ShapeBuffers, instances: GpuBuffer, count: number): void {
  if (count === 0) return;
  pass.setVertexBuffer(0, shape.vertices.gpu);
  pass.setVertexBuffer(1, instances.gpu);
  pass.setIndexBuffer(shape.indices.gpu, shape.indexFormat);
  pass.drawIndexed(shape.indexCount, count);
}

/** 이동·회전·고른 크기의 모델 행렬(열 우선)과 색을 `out[offset…]`에 쓴다 (프레임마다 배열을 만들지 않는다) */
function writeInstance(out: Float32Array, offset: number, t: Vec3, q: Quat, s: number, color: readonly number[]): void {
  Matrix4.writeComposed(out, offset, t, q, s);
  out[offset + 16] = color[0];
  out[offset + 17] = color[1];
  out[offset + 18] = color[2];
  out[offset + 19] = 0;
}
