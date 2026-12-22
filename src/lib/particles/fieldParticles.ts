import { BufferUsage, ShaderStage, UniformBlock, type BindGroupLayoutDesc, type ComputePipelineDesc, type GpuBuffer, type GpuContext } from '../gpu';
import type { FeatureFrame, RenderFeature } from '../render';
import { BufferRef } from '../scene';
import type { VectorField } from '../vectorField';
import { PARTICLE_STEP_WGSL, STEP_LAYOUT, WORKGROUP_SIZE } from './particles.wgsl';
import { MAX_STEP_SECONDS, PARTICLE_STRIDE, type ParticleMotion } from './simulation';

const GROUP: BindGroupLayoutDesc = [
  { kind: 'uniform', visibility: ShaderStage.COMPUTE },
  { kind: 'read-only-storage', visibility: ShaderStage.COMPUTE },
  { kind: 'storage', visibility: ShaderStage.COMPUTE },
];

const PIPELINE: ComputePipelineDesc = { label: 'field particles', code: PARTICLE_STEP_WGSL, bindGroups: [GROUP] };

export interface FieldParticlesOptions {
  readonly field: VectorField;
  readonly motion: ParticleMotion;
  readonly count: number;
  /** 처음 보일 때 미리 흘려 둘 걸음 수 (걸음마다 `MAX_STEP_SECONDS`). 막 뿌린 고른 구름 대신 흐름의 모양이 바로 보인다 */
  readonly warmup?: number;
}

/**
 * 벡터 필드를 타고 흐르는 파티클의 GPU 시뮬레이션 (docs/lib/particles.md). render 층 기능으로 켠다 (`RenderContext.enable`).
 * 프레임마다 메인 패스 앞의 컴퓨트 패스 하나가 모든 파티클을 `advance`로 모은 시간만큼 옮긴다. 상태는 GPU 저장 버퍼에만 있고
 * 이름표 `particles`로 재질에 꽂아(`streakMaterial`) 그린다. 필드의 `version`이 바뀌면 다시 올린다.
 */
export class FieldParticles implements RenderFeature {
  readonly name = 'field-particles';
  /** 파티클 상태 버퍼의 이름표 (파티클마다 `vec4f` 둘) */
  readonly particles = new BufferRef('field particles');
  field: VectorField;
  motion: ParticleMotion;
  count: number;
  private readonly warmup: number;
  private block = new UniformBlock(STEP_LAYOUT);
  private gpu: GpuContext | null = null;
  private uniforms: GpuBuffer | null = null;
  private fieldBuffer: GpuBuffer | null = null;
  private state: GpuBuffer | null = null;
  private group: GPUBindGroup | null = null;
  private groupKey = '';
  private uploaded: { field: VectorField; version: number } | null = null;
  private seconds = 0;
  private started = false;
  private waiting = false;

  constructor(
    /** 이름표를 풀 곳 (`RenderContext.buffers`) */
    private readonly buffers: Map<BufferRef, GpuBuffer>,
    options: FieldParticlesOptions,
  ) {
    this.field = options.field;
    this.motion = options.motion;
    this.count = options.count;
    this.warmup = options.warmup ?? 0;
  }

  /** 다음에 그릴 때 이만큼(초) 흐르게 한다. 부르지 않으면 멈춰 있다 */
  advance(seconds: number): void {
    this.seconds += seconds;
  }

  attach(gpu: GpuContext): void {
    this.gpu = gpu;
    this.uniforms = gpu.buffer(BufferUsage.UNIFORM, STEP_LAYOUT.size, 'field particles step');
    // 새 버퍼에는 값을 모두 다시 올린다
    this.block = new UniformBlock(STEP_LAYOUT);
    this.started = false;
  }

  prepare(): void {
    const gpu = this.gpu;
    if (!gpu) return;
    const bytes = this.count * PARTICLE_STRIDE * 4;
    if (!this.state || this.state.size < bytes) {
      this.state?.destroy();
      this.state = gpu.buffer(BufferUsage.STORAGE | BufferUsage.COPY_SRC, bytes, 'field particles state');
      this.buffers.set(this.particles, this.state);
      this.started = false;
    }
    if (this.uploaded?.field !== this.field || this.uploaded.version !== this.field.version) {
      this.fieldBuffer ??= gpu.buffer(BufferUsage.STORAGE, this.field.data.byteLength, 'vector field');
      this.fieldBuffer.write(this.field.data);
      this.uploaded = { field: this.field, version: this.field.version };
    }
  }

  beforeScene(frame: FeatureFrame): void {
    const { gpu, state, uniforms, fieldBuffer } = this;
    if (!gpu || !state || !uniforms || !fieldBuffer) return;
    const pipeline = gpu.computePipelines.get(PIPELINE);
    this.waiting = pipeline === null;
    if (!pipeline) return;
    const steps = this.started ? (this.seconds > 0 ? 1 : 0) : 1 + this.warmup;
    const dt = this.started ? Math.min(this.seconds, MAX_STEP_SECONDS) : MAX_STEP_SECONDS;
    this.seconds = 0;
    if (steps === 0) return;
    this.started = true;
    const { field, motion } = this;
    const values = { fieldMin: field.min, fieldMax: field.max, fieldSize: field.size, dt, count: this.count, ...motion };
    for (const [name, value] of Object.entries(values)) this.block.set(name, value);
    this.block.flush(uniforms);
    const key = `${uniforms.id}#${uniforms.version}|${fieldBuffer.id}#${fieldBuffer.version}|${state.id}#${state.version}`;
    if (!this.group || this.groupKey !== key) {
      this.group = gpu.device.createBindGroup({
        label: 'field particles',
        layout: gpu.bindGroupLayouts.get(GROUP),
        entries: [uniforms, fieldBuffer, state].map((buffer, binding) => ({ binding, resource: { buffer: buffer.gpu } })),
      });
      this.groupKey = key;
    }
    const group = this.group;
    const workgroups = Math.ceil(this.count / WORKGROUP_SIZE);
    // 메인 패스보다 먼저 더한 패스라 먼저 돈다 (렌더 그래프는 의존이 같으면 더한 차례)
    frame.graph.addPass({
      name: 'field particles',
      setup: (builder) => builder.sideEffect(),
      execute: (context) => {
        const pass = context.frame.beginComputePass('particles');
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        for (let i = 0; i < steps; i++) pass.dispatchWorkgroups(workgroups);
        pass.end();
      },
    });
  }

  pending(): number {
    return this.waiting ? 1 : 0;
  }

  /** 상태 버퍼 (GPU 확인 도구가 읽는다) */
  get stateBuffer(): GpuBuffer | null {
    return this.state;
  }

  detach(): void {
    this.uniforms?.destroy();
    this.fieldBuffer?.destroy();
    this.state?.destroy();
    this.buffers.delete(this.particles);
    this.gpu = this.uniforms = this.fieldBuffer = this.state = this.group = this.uploaded = null;
  }
}
