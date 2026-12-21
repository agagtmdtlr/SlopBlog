import { BufferUsage, DEPTH_FORMAT, FrameTarget, GpuBuffer, MSAA_SAMPLES, type GpuDevice } from '../../../../lib/gpu';
import { mat4LookAt, mat4Multiply, mat4PerspectiveZO, normalize, type Quat, type Vec3 } from '../../../../lib/math/math';
import { loadTrace, profiler, READY_MARK } from '../../../../lib/profiler';
import type { FrameView } from '../../../../runtime/frame';
import { TOON_DEFAULTS } from '../../../../lib/shading/styles/toon/toonMaterial';
import { TUNED } from '../../tuning';
import { BALL_COUNT, GROUND_HALF_SIZE, type BoxStackWorld } from '../../world';
import { boxShape, groundShape, SHAPE_STRIDE, sphereShape, type Shape } from './shapes';
import toonSource from './toon.wgsl?raw';

const BOX_COLORS = ['boxA', 'boxB', 'boxC'] as const;
/** 인스턴스 하나의 수 개수: 모델 행렬 16 + 바탕색 3 + 맞춤 1 */
const INSTANCE_FLOATS = 20;
/** `Frame` uniform: 투영×뷰 16 + 카메라 자리 4 + 빛 방향 4 */
const FRAME_FLOATS = 24;
/** `Toon` uniform: 경계 2 + rim 1 + 맞춤 1 + 밝기 4 */
const TOON_FLOATS = 8;

/** 상자·공 툰 값 (three 길 `BoxStackLayer`와 같다). 바닥은 툰 기본값에 rim 0 */
const BODY_TOON = { shadeEdges: [0.55, 0.15], shadeLevels: [1, 0.8, 0.62], rim: 0.2 } as const;
const GROUND_TOON = { shadeEdges: TOON_DEFAULTS.shadeEdges, shadeLevels: TOON_DEFAULTS.shadeLevels, rim: 0 } as const;

/** GPU에 올린 모양 하나 */
interface ShapeBuffers {
  readonly vertices: GPUBuffer;
  readonly indices: GPUBuffer;
  readonly indexCount: number;
}

/**
 * 상자 쌓기를 순수 WebGPU로 그린다 (`?engine=gpu`, 단계 0 시험, docs/plans/webgpuPort.md). three 길의 `BoxStackLayer`와 같은 장면이다:
 * 상자·공은 인스턴싱, 바닥은 판 하나, 공용 툰 식(`toon.wgsl`). 파이프라인 하나, 그리기 셋, MSAA 4.
 * 파이프라인은 비동기로 만들고(`createRenderPipelineAsync`), 준비되기 전 프레임은 배경색만 칠한다.
 * 처음 다 그린 프레임의 GPU 일이 끝나면 로딩 끝(`ready`)을 찍는다 (`?profile`의 LOAD 줄로 three 길과 견준다).
 * 단계 0판이라 틀(재질 등록·그리기 목록·렌더 그래프) 없이 한 파일에 둔다. 단계 3에서 그 틀 위로 옮긴다.
 */
export class BoxStackGpuView {
  private readonly device: GPUDevice;
  private readonly target: FrameTarget;
  private readonly frameUniform: GpuBuffer;
  private readonly bodyToon: GpuBuffer;
  private readonly groundToon: GpuBuffer;
  private readonly boxInstances: GpuBuffer;
  private readonly ballInstances: GpuBuffer;
  private readonly groundInstance: GpuBuffer;
  private readonly cube: ShapeBuffers;
  private readonly sphere: ShapeBuffers;
  private readonly ground: ShapeBuffers;
  private pipeline: GPURenderPipeline | null = null;
  private frameGroup: GPUBindGroup | null = null;
  private bodyGroup: GPUBindGroup | null = null;
  private groundGroup: GPUBindGroup | null = null;
  private readonly frameData = new Float32Array(FRAME_FLOATS);
  private instanceData = new Float32Array(0);
  private readonly groundData = new Float32Array(INSTANCE_FLOATS);
  private drawnOnce = false;
  private disposed = false;

  constructor(
    private readonly gpu: GpuDevice,
    onError: (error: unknown) => void,
  ) {
    const device = (this.device = gpu.device);
    this.target = new FrameTarget(gpu);
    this.frameUniform = new GpuBuffer(device, BufferUsage.UNIFORM, FRAME_FLOATS * 4, 'box-stack frame');
    this.bodyToon = new GpuBuffer(device, BufferUsage.UNIFORM, TOON_FLOATS * 4, 'box-stack toon body');
    this.groundToon = new GpuBuffer(device, BufferUsage.UNIFORM, TOON_FLOATS * 4, 'box-stack toon ground');
    this.bodyToon.write(toonValues(BODY_TOON));
    this.groundToon.write(toonValues(GROUND_TOON));
    this.boxInstances = new GpuBuffer(device, BufferUsage.VERTEX, 128 * INSTANCE_FLOATS * 4, 'box-stack boxes');
    this.ballInstances = new GpuBuffer(device, BufferUsage.VERTEX, BALL_COUNT * INSTANCE_FLOATS * 4, 'box-stack balls');
    this.groundInstance = new GpuBuffer(device, BufferUsage.VERTEX, INSTANCE_FLOATS * 4, 'box-stack ground');
    this.cube = this.upload(boxShape(1));
    this.sphere = this.upload(sphereShape(1, 24, 16));
    this.ground = this.upload(groundShape(GROUND_HALF_SIZE * 2));
    // 바닥은 제자리(단위 행렬)
    this.groundData.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    void loadTrace
      .time('gpu:pipeline', () => this.createPipeline())
      .catch((error: unknown) => {
        if (!this.disposed) onError(error);
      });
  }

  /** 한 프레임을 그린다. `alpha`는 지난 고정 걸음과 이번 걸음 사이의 보간 비율 */
  draw(world: BoxStackWorld, alpha: number, view: FrameView): void {
    if (this.disposed || this.gpu.isLost) return;
    this.gpu.resizeToDisplay();
    const ready = this.pipeline !== null;
    let boxes = 0;
    let balls = 0;
    profiler.time('prep', () => {
      if (!ready) return;
      this.writeFrame(view);
      [boxes, balls] = this.writeInstances(world, alpha);
    });
    profiler.time('scene', () => {
      const encoder = this.device.createCommandEncoder();
      const pass = this.target.begin(encoder, view.environment.background);
      if (ready) {
        pass.setPipeline(this.pipeline!);
        pass.setBindGroup(0, this.frameGroup!);
        pass.setBindGroup(1, this.groundGroup!);
        this.drawShape(pass, this.ground, this.groundInstance.gpu, 0, 1);
        pass.setBindGroup(1, this.bodyGroup!);
        this.drawShape(pass, this.cube, this.boxInstances.gpu, 0, boxes);
        this.drawShape(pass, this.sphere, this.ballInstances.gpu, 0, balls);
      }
      pass.end();
      this.device.queue.submit([encoder.finish()]);
    });
    if (ready && !this.drawnOnce) {
      this.drawnOnce = true;
      void this.gpu.idle().then(() => {
        if (Number.isNaN(loadTrace.readyAt)) loadTrace.mark(READY_MARK);
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.target.dispose();
    for (const buffer of [this.frameUniform, this.bodyToon, this.groundToon, this.boxInstances, this.ballInstances, this.groundInstance]) buffer.destroy();
    for (const shape of [this.cube, this.sphere, this.ground]) {
      shape.vertices.destroy();
      shape.indices.destroy();
    }
  }

  private async createPipeline(): Promise<void> {
    const module = this.device.createShaderModule({ code: toonSource, label: 'box-stack toon' });
    const pipeline = await this.device.createRenderPipelineAsync({
      label: 'box-stack toon',
      layout: 'auto',
      vertex: {
        module,
        entryPoint: 'vs',
        buffers: [
          {
            arrayStride: SHAPE_STRIDE * 4,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
            ],
          },
          {
            arrayStride: INSTANCE_FLOATS * 4,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 2, offset: 0, format: 'float32x4' },
              { shaderLocation: 3, offset: 16, format: 'float32x4' },
              { shaderLocation: 4, offset: 32, format: 'float32x4' },
              { shaderLocation: 5, offset: 48, format: 'float32x4' },
              { shaderLocation: 6, offset: 64, format: 'float32x3' },
            ],
          },
        ],
      },
      fragment: { module, entryPoint: 'fs', targets: [{ format: this.gpu.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: MSAA_SAMPLES },
    });
    if (this.disposed) return;
    const group = (index: number, buffer: GpuBuffer) =>
      this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(index), entries: [{ binding: 0, resource: { buffer: buffer.gpu } }] });
    this.frameGroup = group(0, this.frameUniform);
    this.bodyGroup = group(1, this.bodyToon);
    this.groundGroup = group(1, this.groundToon);
    this.pipeline = pipeline;
  }

  private upload(shape: Shape): ShapeBuffers {
    const make = (data: Float32Array | Uint16Array, usage: GPUBufferUsageFlags) => {
      // 크기는 4바이트 배수여야 한다 (Uint16 인덱스가 홀수 개일 때)
      const buffer = this.device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage, mappedAtCreation: true });
      new (data.constructor as Float32ArrayConstructor | Uint16ArrayConstructor)(buffer.getMappedRange()).set(data);
      buffer.unmap();
      return buffer;
    };
    return { vertices: make(shape.vertices, BufferUsage.VERTEX), indices: make(shape.indices, BufferUsage.INDEX), indexCount: shape.indices.length };
  }

  private drawShape(pass: GPURenderPassEncoder, shape: ShapeBuffers, instances: GPUBuffer, first: number, count: number): void {
    if (count === 0) return;
    pass.setVertexBuffer(0, shape.vertices);
    pass.setVertexBuffer(1, instances);
    pass.setIndexBuffer(shape.indices, 'uint16');
    pass.drawIndexed(shape.indexCount, count, 0, 0, first);
  }

  private writeFrame(view: FrameView): void {
    const camera = view.camera;
    const projection = mat4PerspectiveZO(camera.fovY, this.gpu.aspect, camera.near, camera.far);
    this.frameData.set(mat4Multiply(projection, mat4LookAt(camera.position, camera.target, camera.up)), 0);
    this.frameData.set(camera.position, 16);
    this.frameData.set(normalize(view.environment.lightDirection), 20);
    this.frameUniform.write(this.frameData);
    const ground = TUNED.look.ground;
    this.groundData.set(ground, 16);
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

/** `Toon` uniform 값 */
function toonValues(toon: { shadeEdges: readonly number[]; shadeLevels: readonly number[]; rim: number }): Float32Array {
  return new Float32Array([toon.shadeEdges[0], toon.shadeEdges[1], toon.rim, 0, toon.shadeLevels[0], toon.shadeLevels[1], toon.shadeLevels[2], 0]);
}

/** 이동·회전·고른 크기의 모델 행렬(열 우선)과 색을 `out[offset…]`에 쓴다. 프레임마다 배열을 만들지 않으려고 `mat4FromTRS`를 펼쳤다 */
function writeInstance(out: Float32Array, offset: number, t: Vec3, q: Quat, s: number, color: readonly number[]): void {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  out[offset] = (1 - 2 * (yy + zz)) * s;
  out[offset + 1] = 2 * (xy + wz) * s;
  out[offset + 2] = 2 * (xz - wy) * s;
  out[offset + 3] = 0;
  out[offset + 4] = 2 * (xy - wz) * s;
  out[offset + 5] = (1 - 2 * (xx + zz)) * s;
  out[offset + 6] = 2 * (yz + wx) * s;
  out[offset + 7] = 0;
  out[offset + 8] = 2 * (xz + wy) * s;
  out[offset + 9] = 2 * (yz - wx) * s;
  out[offset + 10] = (1 - 2 * (xx + yy)) * s;
  out[offset + 11] = 0;
  out[offset + 12] = t[0];
  out[offset + 13] = t[1];
  out[offset + 14] = t[2];
  out[offset + 15] = 1;
  out[offset + 16] = color[0];
  out[offset + 17] = color[1];
  out[offset + 18] = color[2];
  out[offset + 19] = 0;
}
