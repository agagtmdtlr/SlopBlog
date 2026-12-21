import type { GpuMemory } from './memory';

/**
 * 텍스처 형식 한 텍셀의 바이트 (메모리 표시). 새 형식을 쓰면 여기에 한 줄 더한다.
 * 압축 형식은 4×4 블록의 바이트를 16으로 나눈 값이다.
 */
export const TEXEL_BYTES: Readonly<Record<string, number>> = {
  r8unorm: 1,
  rg8unorm: 2,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  bgra8unorm: 4,
  'bgra8unorm-srgb': 4,
  r16float: 2,
  rg16float: 4,
  rgba16float: 8,
  r32float: 4,
  rg32float: 8,
  rgba32float: 16,
  rg11b10ufloat: 4,
  rgb10a2unorm: 4,
  depth16unorm: 2,
  depth24plus: 4,
  'depth24plus-stencil8': 4,
  depth32float: 4,
  'bc7-rgba-unorm': 1,
  'bc7-rgba-unorm-srgb': 1,
  'etc2-rgba8unorm': 1,
  'astc-4x4-unorm': 1,
};

/** 텍스처 하나의 바이트 (밉 사슬·층·표본 수를 다 곱한다). 모르는 형식은 4바이트로 센다 */
export function textureBytes(desc: { width: number; height: number; layers?: number; format: GPUTextureFormat; mipLevelCount?: number; sampleCount?: number }): number {
  const texel = TEXEL_BYTES[desc.format] ?? 4;
  let width = desc.width;
  let height = desc.height;
  let pixels = 0;
  for (let level = 0; level < (desc.mipLevelCount ?? 1); level++) {
    pixels += width * height;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
  return pixels * (desc.layers ?? 1) * texel * (desc.sampleCount ?? 1);
}

/** 가로세로에서 밉 수 (1×1까지) */
export const mipCount = (width: number, height: number): number => Math.floor(Math.log2(Math.max(1, width, height))) + 1;

export interface GpuTextureDesc {
  readonly width: number;
  readonly height: number;
  /** 배열 층·큐브 면 수. 기본 1 */
  readonly layers?: number;
  readonly format: GPUTextureFormat;
  readonly usage: GPUTextureUsageFlags;
  readonly mipLevelCount?: number;
  readonly sampleCount?: number;
  readonly dimension?: GPUTextureDimension;
  readonly label?: string;
}

export interface GpuTextureOwner {
  readonly device: GPUDevice;
  readonly memory?: GpuMemory;
}

/**
 * GPU 텍스처 하나와 그 모양 (docs/lib/gpu.md "자원"). 크기를 바꾸면(`resize`) 새로 만들고 `version`을 올린다 (바인드 그룹을 다시 만들 신호).
 * 바이트는 `GpuMemory`에 적는다. 기본 보기(`view`)는 한 번 만들어 둔다.
 */
let nextTextureId = 1;

export class GpuTexture {
  /** 바인드 그룹 키에 넣는 번호 (만들 때 하나) */
  readonly id = nextTextureId++;
  private texture: GPUTexture;
  private defaultView: GPUTextureView | null = null;
  private cube: GPUTextureView | null = null;
  private array: GPUTextureView | null = null;
  private readonly layerViews: GPUTextureView[] = [];
  private release: () => void = () => {};
  private current: GpuTextureDesc;
  version = 0;

  constructor(
    private readonly owner: GpuTextureOwner,
    desc: GpuTextureDesc,
  ) {
    this.current = desc;
    this.texture = this.make(desc);
  }

  get gpu(): GPUTexture {
    return this.texture;
  }

  get desc(): GpuTextureDesc {
    return this.current;
  }

  get width(): number {
    return this.current.width;
  }

  get height(): number {
    return this.current.height;
  }

  get format(): GPUTextureFormat {
    return this.current.format;
  }

  /** 기본 보기 (텍스처 전체). 텍스처를 새로 만들면 다시 만든다 */
  get view(): GPUTextureView {
    return (this.defaultView ??= this.texture.createView());
  }

  /** 면 여섯을 큐브로 보는 보기 (층 6의 텍스처). 텍스처를 새로 만들면 다시 만든다 */
  cubeView(): GPUTextureView {
    return (this.cube ??= this.texture.createView({ dimension: 'cube', label: `${this.current.label ?? 'texture'} cube` }));
  }

  /** 층 전체를 배열로 보는 보기 (층이 하나여도 `2d-array`, 셰이더의 `texture_depth_2d_array` 따위). 텍스처를 새로 만들면 다시 만든다 */
  arrayView(): GPUTextureView {
    return (this.array ??= this.texture.createView({ dimension: '2d-array', label: `${this.current.label ?? 'texture'} array` }));
  }

  /** 층 하나만 보는 2D 보기 (층마다 따로 그릴 때) */
  layerView(layer: number): GPUTextureView {
    return (this.layerViews[layer] ??= this.texture.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, label: `${this.current.label ?? 'texture'} layer ${layer}` }));
  }

  /** 크기를 맞춘다. 바뀌었으면 새로 만들고 `true` (내용은 사라진다) */
  resize(width: number, height: number): boolean {
    if (width === this.current.width && height === this.current.height) return false;
    this.destroy();
    this.current = { ...this.current, width, height };
    this.texture = this.make(this.current);
    this.version++;
    return true;
  }

  /** 캔버스·이미지를 `mipLevel`번 밉·0번 층에 올린다 (그 밉 크기여야 한다. 텍스처에 `COPY_DST`·`RENDER_ATTACHMENT`가 있어야 한다) */
  writeImage(source: GPUCopyExternalImageSource, flipY = false, mipLevel = 0): void {
    const width = Math.max(1, this.width >> mipLevel);
    const height = Math.max(1, this.height >> mipLevel);
    this.owner.device.queue.copyExternalImageToTexture({ source, flipY }, { texture: this.texture, mipLevel }, { width, height });
  }

  /** 바이트를 `mipLevel`번 밉에 올린다. `bytesPerRow`는 그 밉 한 줄의 바이트 */
  write(data: ArrayBufferView, bytesPerRow: number, layer = 0, mipLevel = 0): void {
    const width = Math.max(1, this.width >> mipLevel);
    const height = Math.max(1, this.height >> mipLevel);
    this.owner.device.queue.writeTexture(
      { texture: this.texture, mipLevel, origin: { x: 0, y: 0, z: layer } },
      data.buffer,
      { offset: data.byteOffset, bytesPerRow, rowsPerImage: height },
      { width, height },
    );
  }

  destroy(): void {
    this.texture.destroy();
    this.defaultView = null;
    this.cube = null;
    this.array = null;
    this.layerViews.length = 0;
    this.release();
  }

  private make(desc: GpuTextureDesc): GPUTexture {
    this.release = this.owner.memory?.track('texture', textureBytes(desc)) ?? (() => {});
    return this.owner.device.createTexture({
      size: { width: desc.width, height: desc.height, depthOrArrayLayers: desc.layers ?? 1 },
      format: desc.format,
      usage: desc.usage,
      mipLevelCount: desc.mipLevelCount ?? 1,
      sampleCount: desc.sampleCount ?? 1,
      dimension: desc.dimension ?? '2d',
      label: desc.label,
    });
  }
}
