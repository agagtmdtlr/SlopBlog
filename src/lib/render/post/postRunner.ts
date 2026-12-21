import { BufferUsage, SAMPLERS, UniformBlock, VertexLayout, type BlendMode, type GpuBuffer, type GpuContext, type GpuPipeline, type GpuTexture } from '../../gpu';
import { TextureHandle, type RenderGraph } from '../renderGraph';
import type { ShaderLibrary } from '../shaderLibrary';
import type { PostDefine, PostProgram } from './postProgram';

/** 그릴 때 텍스처 자리에 꽂는 것: 그래프 자원, 그 자원의 밉 한 단계, 또는 모듈이 지키는 텍스처 */
export type PostTextureInput = TextureHandle | { readonly handle: TextureHandle; readonly mip: number } | GpuTexture;

/** 후처리 셰이더 한 번 그리기 */
export interface PostDraw {
  readonly program: PostProgram;
  /** 그릴 곳 */
  readonly output: TextureHandle;
  /** 그릴 밉 단계 (밉맵 만들기). 기본 0 */
  readonly outputMip?: number;
  /** 그리는 픽셀 크기 (`params.resolution`) */
  readonly size: readonly [number, number];
  readonly textures?: Readonly<Record<string, PostTextureInput>>;
  readonly values?: Readonly<Record<string, number | ArrayLike<number>>>;
  readonly defines?: Readonly<Record<string, PostDefine>>;
  /** 섞기. 기본 덮어쓰기 */
  readonly blend?: BlendMode;
  /** 그래프에 보일 패스 이름. 기본 셰이더 이름 */
  readonly label?: string;
}

/** 그리기 하나의 결과 (그래프를 돌린 뒤 채워진다). 파이프라인이 준비되지 않아 지우기만 했으면 `ran`이 거짓이다 */
export interface PostDrawResult {
  ran: boolean;
}

interface Variant {
  pipeline: GpuPipeline | null;
  failed: boolean;
}

const EMPTY_LAYOUT = new VertexLayout([]);

const isHandle = (value: PostTextureInput): value is TextureHandle => value instanceof TextureHandle;
const isMip = (value: PostTextureInput): value is { readonly handle: TextureHandle; readonly mip: number } => !(value instanceof TextureHandle) && 'handle' in value;

/** 바인드 그룹을 캐시할 때 GPU 텍스처를 가리키는 작은 번호 */
let nextTextureId = 1;
const textureIds = new WeakMap<GPUTexture, number>();
const idOf = (texture: GPUTexture): number => {
  let id = textureIds.get(texture);
  if (id === undefined) textureIds.set(texture, (id = nextTextureId++));
  return id;
};

/** 바인드 그룹 캐시의 크기 상한 (넘으면 비운다: 창 크기가 바뀌어 타깃이 바뀐 따위) */
const MAX_CACHED_GROUPS = 256;

/**
 * 후처리 셰이더를 그래프에 그리는 쪽 (docs/lib/render.md "후처리"). 장치 하나에 묶이고(파이프라인·uniform 버퍼·바인드 그룹),
 * 후처리 체인 기능(`ScreenPassChain`)이 장치마다 하나 만든다. 모듈은 `draw`만 부르고 GPU를 만지지 않는다.
 *
 * - 파이프라인은 (셰이더·굽는 값·출력 형식·섞기·sRGB 쓰기)마다 한 번 맡긴다. 준비되기 전 그리기는 타깃을 검게 지우고 `pending`을 센다
 *   (render 층이 `RenderStats.pending`에 더해 LOAD 줄 `ready`가 기다린다). 컴파일 실패는 한 번 알리고 더 맡기지 않는다.
 * - uniform 버퍼는 셰이더마다 프레임 안 그리기 차례로 다시 쓴다 (그리기마다 따로라 같은 프레임 값이 섞이지 않는다).
 * - 바인드 그룹은 (버퍼·텍스처) 조합으로 캐시한다. 풀 타깃은 프레임 사이에 같은 텍스처라 대개 다시 만들지 않는다.
 */
export class PostRunner {
  private readonly variants = new Map<PostProgram, Map<string, Variant>>();
  private readonly buffers = new Map<PostProgram, { list: { buffer: GpuBuffer; block: UniformBlock; id: number }[]; used: number }>();
  private nextBufferId = 1;
  private readonly groups = new Map<string, GPUBindGroup>();
  private pendingCount = 0;
  private readonly reported = new Set<string>();

  constructor(
    readonly gpu: GpuContext,
    private readonly library: ShaderLibrary | null,
    private readonly onError: (error: unknown) => void = (error) => console.error(error),
  ) {}

  /** 프레임 처음에 부른다 (uniform 버퍼 차례를 처음으로) */
  beginFrame(): void {
    for (const pool of this.buffers.values()) pool.used = 0;
    this.pendingCount = 0;
  }

  /** 이번 프레임에 준비되지 않아 건너뛴 그리기 수 (그래프를 돌린 뒤) */
  get pending(): number {
    return this.pendingCount;
  }

  /**
   * 이번 프레임 그래프에 그리기 하나를 더한다. 돌려받은 값은 그래프를 돌린 뒤 실제로 그렸는지 알려 준다
   * (프레임 사이에 값을 이어 가는 모듈이 준비 안 된 프레임을 건너뛰게: HDR 카메라의 적응 값)
   */
  draw(graph: RenderGraph, draw: PostDraw): PostDrawResult {
    const result: PostDrawResult = { ran: false };
    const program = draw.program;
    const encodeSrgb = draw.output.kind === 'canvas';
    const format = graph.formatOf(draw.output);
    const variant = this.variant(program, draw.defines ?? {}, format, draw.blend ?? 'opaque', encodeSrgb);
    const slot = this.uniforms(program);
    const block = slot.block;
    block.set('resolution', draw.size);
    block.set('texel', [1 / Math.max(1, draw.size[0]), 1 / Math.max(1, draw.size[1])]);
    for (const [name, value] of Object.entries(draw.values ?? {})) block.set(name, value);
    block.flush(slot.buffer);
    const inputs = program.textures.map((t) => {
      const input = draw.textures?.[t.name];
      if (!input) throw new Error(`${program.label}: 텍스처 자리 ${t.name}에 꽂은 것이 없습니다`);
      return input;
    });
    const runner = this;
    graph.addPass({
      name: draw.label ?? program.label,
      setup(builder) {
        for (const input of inputs) {
          if (isMip(input)) builder.read(input.handle);
          else if (isHandle(input)) builder.read(input);
        }
        builder.write(draw.output);
      },
      execute(context) {
        const target = context.mipView(draw.output, draw.outputMip ?? 0);
        const pipeline = variant.pipeline;
        const pass = context.frame.beginRenderPass({
          label: draw.label ?? program.label,
          colorAttachments: [{ view: target, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: draw.blend && draw.blend !== 'opaque' ? 'load' : 'clear', storeOp: 'store' }],
        });
        if (pipeline) {
          const views = inputs.map((input) => {
            if (isMip(input)) {
              const texture = context.texture(input.handle);
              return { texture: texture.gpu, view: (texture.desc.mipLevelCount ?? 1) > 1 ? mipViewOf(context, input) : texture.view };
            }
            if (isHandle(input)) return { texture: context.texture(input).gpu, view: context.view(input) };
            return { texture: input.gpu, view: input.view };
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, runner.group(program, pipeline, slot, views, inputs));
          pass.draw(3);
          result.ran = true;
        } else if (!variant.failed) {
          runner.pendingCount++;
        }
        pass.end();
      },
    });
    return result;
  }

  /** 장치와 함께 GPU 자원을 놓는다 */
  dispose(): void {
    for (const pool of this.buffers.values()) for (const { buffer } of pool.list) buffer.destroy();
    this.buffers.clear();
    this.variants.clear();
    this.groups.clear();
  }

  private variant(program: PostProgram, defines: Readonly<Record<string, PostDefine>>, format: GPUTextureFormat, blend: BlendMode, encodeSrgb: boolean): Variant {
    let table = this.variants.get(program);
    if (!table) this.variants.set(program, (table = new Map()));
    const key = `${Object.entries(defines)
      .map(([k, v]) => `${k}=${v}`)
      .join(',')}|${format}|${blend}|${encodeSrgb}`;
    let variant = table.get(key);
    if (variant) return variant;
    variant = { pipeline: null, failed: false };
    table.set(key, variant);
    const v = variant;
    try {
      const code = program.code(this.library, defines, encodeSrgb);
      this.gpu.pipelines
        .ready({ label: program.label, code, vertexLayout: EMPTY_LAYOUT, bindGroups: [program.bindings], targets: [{ format, blend }], depth: null, cull: 'none' })
        .then(
          (pipeline) => {
            v.pipeline = pipeline;
          },
          (error: unknown) => {
            if (this.gpu.isLost) return;
            v.failed = true;
            this.report(program.label, error);
          },
        );
    } catch (error) {
      v.failed = true;
      this.report(program.label, error);
    }
    return v;
  }

  private uniforms(program: PostProgram): { buffer: GpuBuffer; block: UniformBlock; id: number } {
    let pool = this.buffers.get(program);
    if (!pool) this.buffers.set(program, (pool = { list: [], used: 0 }));
    let slot = pool.list[pool.used];
    if (!slot) {
      slot = { buffer: this.gpu.buffer(BufferUsage.UNIFORM, program.layout.size, `${program.label} params`), block: new UniformBlock(program.layout), id: this.nextBufferId++ };
      pool.list.push(slot);
    }
    pool.used++;
    return slot;
  }

  private group(program: PostProgram, pipeline: GpuPipeline, slot: { buffer: GpuBuffer; id: number }, views: readonly { texture: GPUTexture; view: GPUTextureView }[], inputs: readonly PostTextureInput[]): GPUBindGroup {
    const buffer = slot.buffer;
    const key = `${program.label}|${pipeline.id}|${slot.id}|${views.map((v, i) => `${idOf(v.texture)}:${isMip(inputs[i]) ? (inputs[i] as { mip: number }).mip : '-'}`).join(',')}`;
    let group = this.groups.get(key);
    if (group) return group;
    if (this.groups.size >= MAX_CACHED_GROUPS) this.groups.clear();
    const samplers = this.gpu.samplers;
    group = this.gpu.device.createBindGroup({
      label: program.label,
      layout: pipeline.bindGroupLayouts[0],
      entries: [
        { binding: 0, resource: { buffer: buffer.gpu } },
        { binding: 1, resource: samplers.get({ filter: 'linear', mipmapFilter: 'linear' }) },
        { binding: 2, resource: samplers.get(SAMPLERS.nearestClamp) },
        { binding: 3, resource: samplers.get({ wrap: 'repeat', filter: 'linear' }) },
        ...views.map((v, i) => ({ binding: 4 + i, resource: v.view })),
      ],
    });
    this.groups.set(key, group);
    return group;
  }

  private report(label: string, error: unknown): void {
    if (this.reported.has(label)) return;
    this.reported.add(label);
    this.onError(error instanceof Error ? new Error(`후처리 ${label}: ${error.message}`) : error);
  }
}

/** 밉 한 단계만 읽는 보기 */
function mipViewOf(context: { mipView(handle: TextureHandle, mip: number): GPUTextureView }, input: { readonly handle: TextureHandle; readonly mip: number }): GPUTextureView {
  return context.mipView(input.handle, input.mip);
}
