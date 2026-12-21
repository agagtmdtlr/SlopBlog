import { BufferUsage, TextureUsage, VertexLayout, type GpuBuffer, type GpuContext, type GpuPipeline, type GpuTexture, type PipelineDesc } from '../../../../../lib/gpu';
import type { FeatureFrame, RenderFeature } from '../../../../../lib/render';
import type { TextureRef } from '../../../../../lib/scene';
import { gaussianWeights, type ShadowTriangles } from '../../look/windowMask';

/**
 * 창빛 가림 그림 (gpu 길, three 길 `shaders/windowMask.ts`의 `WindowMaskNodeRenderer`와 같은 차례, docs/content/home/outside.md "창빛 가림 그림"):
 * 1. 그늘 층: 흰 바탕에 커튼 띠(덮어 칠하기)와 잎·가지·움직이는 창짝(곱하기) 삼각형 (`look/windowMask.ts`의 `shadowTriangles`)
 * 2. 가로 가우스 흐림 → 3. 세로 가우스 흐림에 창 구멍 그림(처음 한 번 올린 캔버스)을 곱해 결과에 낸다.
 * 결과는 이름표(`HOME_LIGHT_MASK`)에 걸어 재질의 `LIGHT_MASK` 변형이 `windowMaskMatrix`로 구한 uv를 그대로(WebGPU 줄 차례) 읽는다.
 * 중간 그림은 three 길과 같은 줄 차례로 그리고(캔버스는 뒤집어 올리고 그늘 층은 y를 뒤집는다), three가 렌더 타깃을 uv 위아래를 뒤집어 읽는 몫을
 * 마지막 세로 흐림에서 뒤집어 낸다 (`tools/gpu/windowMask.gpucheck.ts`가 견준다).
 * 그늘 층이 바뀌었을 때(`setTriangles`)만 다시 그린다.
 */
export interface WindowMaskOptions {
  /** 그림 한 변 (픽셀) */
  readonly size: number;
  /**
   * 창 구멍 그림: 캔버스(위가 창 면 위, 뒤집어 올린다) 또는 이미 0번 줄이 창 면 아래인 RGBA 픽셀 (확인 도구)
   */
  readonly hole: (GPUCopyExternalImageSource & { readonly width: number; readonly height: number }) | { readonly width: number; readonly height: number; readonly data: Uint8Array };
  /** 흐림 표준편차 (그림 픽셀) */
  readonly blurPixels: number;
}

const FORMAT: GPUTextureFormat = 'rgba8unorm';

const LAYER_SHADER = /* wgsl */ `struct Out {
  @builtin(position) position: vec4f,
  @location(0) shade: f32,
}

@vertex
fn vs(@location(0) position: vec2f, @location(4) shade: f32) -> Out {
  return Out(vec4f(position.x, -position.y, 0.0, 1.0), shade);
}

@fragment
fn fs(input: Out) -> @location(0) vec4f {
  return vec4f(vec3f(input.shade), 1.0);
}
`;

const blurShader = (weights: readonly number[], withHole: boolean) => /* wgsl */ `struct Blur {
  step: vec4f,
}
@group(0) @binding(0) var<uniform> blur: Blur;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var sourceSampler: sampler;
@group(0) @binding(3) var hole: texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
}

const WEIGHTS = array<f32, ${weights.length}>(${weights.map((w) => w.toPrecision(9)).join(', ')});

@fragment
fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(source));
  // 마지막 단계는 위아래를 뒤집어 낸다: 결과의 0번 줄이 v 0 (WebGPU 그대로 읽는 재질 자리, three는 렌더 타깃을 뒤집어 읽는다)
  let f = ${withHole ? 'vec2f(p.x, size.y - p.y) / size' : 'p.xy / size'};
  var sum = textureSampleLevel(source, sourceSampler, f, 0.0).r * WEIGHTS[0];
  for (var i = 1; i < ${weights.length}; i++) {
    let off = blur.step.xy * f32(i);
    sum += (textureSampleLevel(source, sourceSampler, f + off, 0.0).r + textureSampleLevel(source, sourceSampler, f - off, 0.0).r) * WEIGHTS[i];
  }
  ${withHole ? 'sum *= textureSampleLevel(hole, sourceSampler, f, 0.0).r;' : ''}
  return vec4f(vec3f(sum), 1.0);
}
`;

const BLUR_GROUP = [{ kind: 'uniform' as const }, { kind: 'texture' as const }, { kind: 'sampler' as const }, { kind: 'texture' as const }];
const LAYER_LAYOUT = new VertexLayout([{ attributes: [{ semantic: 'position', format: 'float32x2' }] }, { attributes: [{ semantic: 'color', format: 'float32' }] }]);

export class WindowMaskFeature implements RenderFeature {
  readonly name = 'window mask';
  private gpu: GpuContext | null = null;
  private layer: GpuTexture | null = null;
  private temp: GpuTexture | null = null;
  private result: GpuTexture | null = null;
  private holeTexture: GpuTexture | null = null;
  private steps: GpuBuffer[] = [];
  private positions: GpuBuffer | null = null;
  private shades: GpuBuffer | null = null;
  private capacity = 0;
  private cover: GpuPipeline | null = null;
  private multiply: GpuPipeline | null = null;
  private blurX: GpuPipeline | null = null;
  private blurY: GpuPipeline | null = null;
  private triangles: ShadowTriangles | null = null;
  private dirty = false;
  private waiting = 0;

  constructor(
    readonly ref: TextureRef,
    private readonly textures: Map<TextureRef, GpuTexture>,
    private readonly options: WindowMaskOptions,
  ) {}

  /** 그늘 층 삼각형을 새로 받는다 (다음 프레임에 그림을 다시 그린다). 배열은 그릴 때 읽는다 */
  setTriangles(triangles: ShadowTriangles): void {
    this.triangles = triangles;
    this.dirty = true;
  }

  /** 결과 그림 (확인 도구가 읽는다) */
  get texture(): GpuTexture | null {
    return this.result;
  }

  attach(gpu: GpuContext): void {
    this.gpu = gpu;
    const { size } = this.options;
    const target = (label: string) =>
      gpu.texture({ width: size, height: size, format: FORMAT, usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC, label });
    this.layer = target('window mask layer');
    this.temp = target('window mask blur');
    this.result = target('window mask');
    const { hole } = this.options;
    this.holeTexture = gpu.texture({
      width: hole.width,
      height: hole.height,
      format: FORMAT,
      usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT,
      label: 'window hole',
    });
    if ('data' in hole) this.holeTexture.write(hole.data, hole.width * 4);
    else this.holeTexture.writeImage(hole, true);
    this.steps = [
      [1 / size, 0],
      [0, 1 / size],
    ].map(([x, y], i) => gpu.bufferWithData(BufferUsage.UNIFORM, new Float32Array([x, y, 0, 0]), `window mask step ${i}`));
    const layer = (blend: 'opaque' | 'multiply'): PipelineDesc => ({
      label: `window mask ${blend}`,
      code: LAYER_SHADER,
      vertexLayout: LAYER_LAYOUT,
      bindGroups: [],
      targets: [{ format: FORMAT, blend }],
      cull: 'none',
    });
    const weights = gaussianWeights(this.options.blurPixels);
    const blur = (withHole: boolean): PipelineDesc => ({
      label: `window mask blur ${withHole ? 'y' : 'x'}`,
      code: blurShader(weights, withHole),
      vertexLayout: new VertexLayout([]),
      bindGroups: [BLUR_GROUP],
      targets: [{ format: FORMAT }],
      cull: 'none',
    });
    const ready = (desc: PipelineDesc, set: (p: GpuPipeline) => void) => gpu.pipelines.ready(desc).then(set, (e: unknown) => console.error(e));
    ready(layer('opaque'), (p) => (this.cover = p));
    ready(layer('multiply'), (p) => (this.multiply = p));
    ready(blur(false), (p) => (this.blurX = p));
    ready(blur(true), (p) => (this.blurY = p));
  }

  beforeScene(frame: FeatureFrame): void {
    this.waiting = 0;
    if (!this.dirty || !this.triangles || !this.gpu || !this.layer || !this.temp || !this.result || !this.holeTexture) return;
    if (!this.cover || !this.multiply || !this.blurX || !this.blurY) {
      this.waiting = 1;
      return;
    }
    this.dirty = false;
    const gpu = this.gpu;
    const { positions, shades, curtain, count } = this.triangles;
    if (!this.positions || !this.shades || count > this.capacity) {
      this.positions?.destroy();
      this.shades?.destroy();
      this.capacity = Math.max(count, Math.ceil(this.capacity * 1.5), 64);
      this.positions = gpu.buffer(BufferUsage.VERTEX | BufferUsage.COPY_DST, this.capacity * 8, 'window mask positions');
      this.shades = gpu.buffer(BufferUsage.VERTEX | BufferUsage.COPY_DST, this.capacity * 4, 'window mask shades');
    }
    this.positions.write(positions.subarray(0, count * 2));
    this.shades.write(shades.subarray(0, count));
    const [layer, temp, result, hole] = [this.layer, this.temp, this.result, this.holeTexture];
    const [cover, multiply, blurX, blurY] = [this.cover, this.multiply, this.blurX, this.blurY];
    const [positionBuffer, shadeBuffer] = [this.positions, this.shades];
    const steps = this.steps;
    const handle = frame.graph.importTexture(result, 'window mask');
    const textures = this.textures;
    const ref = this.ref;
    frame.graph.addPass({
      name: this.name,
      setup(builder) {
        builder.write(handle);
        builder.sideEffect();
      },
      execute(context) {
        const encoder = context.frame;
        const pass = encoder.beginRenderPass({ label: 'window mask layer', colorAttachments: [{ view: layer.view, clearValue: { r: 1, g: 1, b: 1, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
        pass.setVertexBuffer(0, positionBuffer.gpu);
        pass.setVertexBuffer(1, shadeBuffer.gpu);
        if (curtain > 0) {
          pass.setPipeline(cover);
          pass.draw(curtain);
        }
        if (count > curtain) {
          pass.setPipeline(multiply);
          pass.draw(count - curtain, 1, curtain);
        }
        pass.end();
        const sampler = gpu.samplers.get({ filter: 'linear' });
        const blurPass = (pipeline: GpuPipeline, source: GpuTexture, target: GpuTexture, step: GpuBuffer) => {
          const p = encoder.beginRenderPass({ label: 'window mask blur', colorAttachments: [{ view: target.view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
          p.setPipeline(pipeline);
          p.setBindGroup(
            0,
            gpu.device.createBindGroup({
              layout: gpu.bindGroupLayouts.get(BLUR_GROUP),
              entries: [
                { binding: 0, resource: { buffer: step.gpu } },
                { binding: 1, resource: source.view },
                { binding: 2, resource: sampler },
                { binding: 3, resource: hole.view },
              ],
            }),
          );
          p.draw(3);
          p.end();
        };
        blurPass(blurX, layer, temp, steps[0]);
        blurPass(blurY, temp, result, steps[1]);
        textures.set(ref, result);
      },
    });
  }

  pending(): number {
    return this.waiting;
  }

  detach(): void {
    if (this.result && this.textures.get(this.ref) === this.result) this.textures.delete(this.ref);
    for (const t of [this.layer, this.temp, this.result, this.holeTexture]) t?.destroy();
    for (const b of [...this.steps, this.positions, this.shades]) b?.destroy();
    this.layer = this.temp = this.result = this.holeTexture = null;
    this.positions = this.shades = null;
    this.steps = [];
    this.cover = this.multiply = this.blurX = this.blurY = null;
    this.gpu = null;
  }
}
