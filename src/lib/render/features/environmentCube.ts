import { BufferUsage, TextureUsage, VertexLayout, type GpuBuffer, type GpuContext, type GpuPipeline, type GpuTexture, type PipelineDesc } from '../../gpu';
import { cross, normalize, type Vec3 } from '../../math/math';
import type { TextureRef } from '../../scene';
import type { FeatureFrame, RenderFeature } from '../renderFeature';

/** 환경 큐브 맵 형식 (three 길 `CubeRenderTarget`의 HalfFloat와 같다) */
export const ENVIRONMENT_FORMAT: GPUTextureFormat = 'rgba16float';

export interface EnvironmentCubeOptions {
  /** 큐브 한 면의 크기 (px). 기본 128 */
  readonly size?: number;
  /** `fn environmentRadiance(dir: vec3f) -> vec3f`를 담은 WGSL (월드 방향 → 선형 밝기). 예: `lib/shading/wgsl`의 방 환경 */
  readonly radiance: string;
  /** 밝기 식이 읽는 그림 (`<name>Texture`·`<name>Sampler`, 고른 늘이기). 굽기 전에 한 번 올린다 */
  readonly images?: readonly EnvironmentImage[];
  readonly label?: string;
}

/**
 * 환경 밝기 식이 읽는 그림 하나: 캔버스·이미지(`flipY`면 뒤집어 올린다) 또는 RGBA 픽셀(0번 줄부터). `srgb`면 읽을 때 선형으로 바뀐다
 */
export interface EnvironmentImage {
  readonly name: string;
  readonly source: (GPUCopyExternalImageSource & { readonly width: number; readonly height: number }) | { readonly width: number; readonly height: number; readonly data: Uint8Array };
  readonly flipY?: boolean;
  readonly colorSpace?: 'srgb' | 'linear';
}

/**
 * three `CubeCamera`(WebGPU 좌표계)가 면마다 쓰는 카메라: 보는 곳과 위쪽 (층 차례 +X −X +Y −Y +Z −Z).
 * three는 이 카메라로 그린 면을 가로·세로 모두 뒤집힌 채 저장한다 (렌더 타깃의 위아래). 그래서 굽는 셰이더는 화면 오른쪽·위를 거꾸로 쓰고,
 * 이렇게 그린 큐브를 three처럼 `vec3(-d.x, d.y, d.z)`로 읽는다 (`environmentDirection`). `tools/gpu/environment.gpucheck.ts`가 면·밉마다 견준다.
 */
const FACES: readonly (readonly [Vec3, Vec3])[] = [
  [[-1, 0, 0], [0, -1, 0]],
  [[1, 0, 0], [0, -1, 0]],
  [[0, 1, 0], [0, 0, 1]],
  [[0, -1, 0], [0, 0, -1]],
  [[0, 0, 1], [0, -1, 0]],
  [[0, 0, -1], [0, -1, 0]],
];

/** 면 하나의 오른쪽·위·앞 (three `Object3D.lookAt`: z = 눈 − 보는 곳, x = up × z, y = z × x) */
export function cubeFaceBasis(face: number): { right: Vec3; up: Vec3; forward: Vec3 } {
  const [target, upHint] = FACES[face];
  const z = normalize([-target[0], -target[1], -target[2]]);
  const x = normalize(cross(upHint, z));
  const y = cross(z, x);
  return { right: x, up: y, forward: [-z[0], -z[1], -z[2]] };
}

const FULLSCREEN = /* wgsl */ `@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const BAKE_HEAD = /* wgsl */ `struct Face {
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  size: vec4f,
}
@group(0) @binding(0) var<uniform> face: Face;
${FULLSCREEN}

@fragment
fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let ndc = vec2f(1.0 - p.x / face.size.x * 2.0, p.y / face.size.y * 2.0 - 1.0);
  let dir = normalize(face.forward.xyz + ndc.x * face.right.xyz + ndc.y * face.up.xyz);
  return vec4f(environmentRadiance(dir), 1.0);
}
`;

const DOWNSAMPLE = /* wgsl */ `@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
${FULLSCREEN}

@fragment
fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(source)) * 0.5;
  return textureSampleLevel(source, sourceSampler, p.xy / size, 0.0);
}
`;

const BAKE_GROUP = [{ kind: 'uniform' as const }];

/** 굽기 그룹: 면 값과 그림마다 텍스처·샘플러 */
const bakeGroup = (images: number) => [...BAKE_GROUP, ...Array.from({ length: images }, () => [{ kind: 'texture' as const }, { kind: 'sampler' as const }]).flat()];

/** 그림 자리 선언 (밝기 식보다 앞에 둔다) */
const imageDeclarations = (images: readonly EnvironmentImage[]) =>
  images
    .map((image, i) => `@group(0) @binding(${1 + i * 2}) var ${image.name}Texture: texture_2d<f32>;\n@group(0) @binding(${2 + i * 2}) var ${image.name}Sampler: sampler;`)
    .join('\n');
const DOWN_GROUP = [{ kind: 'texture' as const }, { kind: 'sampler' as const }];

/**
 * 환경 큐브 맵 기능 (docs/lib/render.md "환경 큐브 맵"): 방향 → 밝기 WGSL(`radiance`)을 면 여섯에 그리고 면마다 밉을 채운 뒤,
 * 이름표(`TextureRef`, 큐브)에 건다. 재질은 큐브 텍스처 자리(`TextureSlot.dimension: 'cube'`)에 그 이름표를 꽂아 읽는다.
 * 한 번만 그린다 (파이프라인이 준비된 첫 프레임). 그때까지 이름표는 비어 재질이 검정을 읽고, 기다린 수를 `pending`으로 알린다.
 * three 길 `createNodeRoomEnvironment`(CubeCamera + 밉)와 같은 면·밉 차례다.
 */
export class EnvironmentCubeFeature implements RenderFeature {
  readonly name: string;
  readonly size: number;
  private gpu: GpuContext | null = null;
  private texture: GpuTexture | null = null;
  private faces: GpuBuffer[] = [];
  private bake: GpuPipeline | null = null;
  private down: GpuPipeline | null = null;
  private images: GpuTexture[] = [];
  private baked = false;
  private waiting = 0;

  constructor(
    readonly ref: TextureRef,
    private readonly textures: Map<TextureRef, GpuTexture>,
    private readonly options: EnvironmentCubeOptions,
  ) {
    if (ref.dimension !== 'cube') throw new Error(`환경 맵 이름표는 큐브여야 합니다 (${ref.label})`);
    this.name = `environment ${ref.label}`;
    this.size = options.size ?? 128;
  }

  /** 밉 단계 수 − 1 (가장 흐린 단계, three `EnvironmentMap.maxLod`와 같다) */
  get maxLod(): number {
    return Math.log2(this.size);
  }

  attach(gpu: GpuContext): void {
    this.gpu = gpu;
    this.baked = false;
    const mips = Math.floor(Math.log2(this.size)) + 1;
    this.texture = gpu.texture({
      width: this.size,
      height: this.size,
      layers: 6,
      format: ENVIRONMENT_FORMAT,
      mipLevelCount: mips,
      // 복사 원본: 확인 도구가 읽어 three 길과 견준다
      usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC,
      label: this.options.label ?? this.ref.label,
    });
    this.faces = [0, 1, 2, 3, 4, 5].map((face) => {
      const { right, up, forward } = cubeFaceBasis(face);
      const buffer = gpu.buffer(BufferUsage.UNIFORM, 64, `${this.ref.label} face ${face}`);
      buffer.write(new Float32Array([...right, 0, ...up, 0, ...forward, 0, this.size, this.size, 0, 0]));
      return buffer;
    });
    const common = { vertexLayout: new VertexLayout([]), targets: [{ format: ENVIRONMENT_FORMAT }], cull: 'none' as const };
    const images = this.options.images ?? [];
    this.images = images.map((image) => {
      const { source } = image;
      const texture = gpu.texture({
        width: source.width,
        height: source.height,
        format: image.colorSpace === 'linear' ? 'rgba8unorm' : 'rgba8unorm-srgb',
        usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT,
        label: `${this.ref.label} ${image.name}`,
      });
      if ('data' in source) texture.write(source.data, source.width * 4);
      else texture.writeImage(source, image.flipY ?? false);
      return texture;
    });
    const bake: PipelineDesc = {
      ...common,
      label: `${this.ref.label} bake`,
      code: `${imageDeclarations(images)}\n${this.options.radiance}\n${BAKE_HEAD}`,
      bindGroups: [bakeGroup(images.length)],
    };
    const down: PipelineDesc = { ...common, label: `${this.ref.label} mip`, code: DOWNSAMPLE, bindGroups: [DOWN_GROUP] };
    gpu.pipelines.ready(bake).then((p) => (this.bake = p), (e: unknown) => console.error(e));
    gpu.pipelines.ready(down).then((p) => (this.down = p), (e: unknown) => console.error(e));
  }

  beforeScene(frame: FeatureFrame): void {
    this.waiting = 0;
    if (this.baked || !this.texture || !this.gpu) return;
    if (!this.bake || !this.down) {
      this.waiting = 1;
      return;
    }
    const texture = this.texture;
    const gpu = this.gpu;
    const bake = this.bake;
    const down = this.down;
    const faces = this.faces;
    const size = this.size;
    const images = this.images;
    const imageSampler = gpu.samplers.get({ filter: 'linear' });
    const bakeLayout = bakeGroup(images.length);
    this.baked = true;
    const handle = frame.graph.importTexture(texture, this.ref.label);
    const textures = this.textures;
    const ref = this.ref;
    frame.graph.addPass({
      name: this.name,
      setup(builder) {
        builder.write(handle);
        builder.sideEffect();
      },
      execute(context) {
        const view = (layer: number, mip: number) =>
          texture.gpu.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });
        for (let face = 0; face < 6; face++) {
          const pass = context.frame.beginRenderPass({ label: `${ref.label} face ${face}`, colorAttachments: [{ view: view(face, 0), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
          pass.setPipeline(bake);
          const imageEntries = images.flatMap((image, i) => [
            { binding: 1 + i * 2, resource: image.view },
            { binding: 2 + i * 2, resource: imageSampler },
          ]);
          pass.setBindGroup(
            0,
            gpu.device.createBindGroup({ layout: gpu.bindGroupLayouts.get(bakeLayout), entries: [{ binding: 0, resource: { buffer: faces[face].gpu } }, ...imageEntries] }),
          );
          pass.draw(3);
          pass.end();
        }
        const sampler = gpu.samplers.get({ filter: 'linear' });
        const levels = Math.floor(Math.log2(size)) + 1;
        for (let mip = 1; mip < levels; mip++) {
          for (let face = 0; face < 6; face++) {
            const pass = context.frame.beginRenderPass({ label: `${ref.label} mip ${mip}`, colorAttachments: [{ view: view(face, mip), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
            pass.setPipeline(down);
            pass.setBindGroup(
              0,
              gpu.device.createBindGroup({
                layout: gpu.bindGroupLayouts.get(DOWN_GROUP),
                entries: [
                  { binding: 0, resource: view(face, mip - 1) },
                  { binding: 1, resource: sampler },
                ],
              }),
            );
            pass.draw(3);
            pass.end();
          }
        }
        // 다음 프레임부터 재질이 읽는다 (이번 프레임 재질 묶음은 이미 만들었다)
        textures.set(ref, texture);
      },
    });
  }

  pending(): number {
    return this.waiting;
  }

  detach(): void {
    if (this.texture && this.textures.get(this.ref) === this.texture) this.textures.delete(this.ref);
    this.texture?.destroy();
    for (const buffer of this.faces) buffer.destroy();
    for (const image of this.images) image.destroy();
    this.images = [];
    this.texture = null;
    this.faces = [];
    this.bake = this.down = null;
    this.gpu = null;
  }
}

/** 셰이더에서 three가 그린 큐브와 같은 면을 읽는 방향 (`vec3(-d.x, d.y, d.z)`, three `CubeTextureNode.setupUV`의 WebGPU 갈래) */
export const ENVIRONMENT_DIRECTION_WGSL = /* wgsl */ `fn environmentDirection(d: vec3f) -> vec3f {
  return vec3f(-d.x, d.y, d.z);
}`;
