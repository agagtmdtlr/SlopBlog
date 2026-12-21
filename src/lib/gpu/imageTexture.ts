import { TextureUsage } from './flags';
import { GpuTexture, mipCount, type GpuTextureOwner } from './texture';

/**
 * gpu 층이 올릴 수 있는 그림 텍스처의 꼴. scene 층 `ImageTexture`(lib/texture)가 이 꼴을 그대로 갖는다 (gpu 층은 그 층을 가져오지 않는다).
 */
export interface GpuImageSource {
  readonly image: GPUCopyExternalImageSource & { readonly width: number; readonly height: number };
  readonly colorSpace: 'srgb' | 'linear';
  readonly mipmaps: boolean;
  readonly flipY: boolean;
  readonly version: number;
  readonly label?: string;
}

/** 한 단계 작은 밉 그림을 만든다. 기본은 2D 캔버스로 줄여 그리기 (브라우저의 고른 축소) */
export type MipDownscaler = (source: CanvasImageSource, width: number, height: number) => GPUCopyExternalImageSource & CanvasImageSource;

export const canvasDownscale: MipDownscaler = (source, width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('밉을 만들 2D 캔버스가 없습니다');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
};

/**
 * 그림 텍스처 하나를 GPU에 둔다 (docs/lib/gpu.md "그림 텍스처"). 처음에 올리고, `update()`가 `version`이 바뀐 것을 보고 다시 올린다
 * (크기가 바뀌었으면 새로 만들고 `version`이 올라 바인드 그룹을 다시 만들 신호가 된다).
 * 밉은 CPU에서 캔버스로 줄여 층마다 올린다 (GPU 밉 만들기 패스는 렌더 그래프가 생기면 단계 3·4에서 볼 수 있다).
 * 형식: sRGB 그림은 `rgba8unorm-srgb`(셰이더가 선형으로 읽는다), 값 그림은 `rgba8unorm`.
 */
export class GpuImageTexture {
  private current: GpuTexture;
  private uploaded = -1;
  /** GPU 텍스처를 새로 만들 때마다 오른다 (바인드 그룹을 다시 만들 신호) */
  version = 0;

  constructor(
    private readonly owner: GpuTextureOwner,
    private readonly source: GpuImageSource,
    private readonly downscale: MipDownscaler = canvasDownscale,
  ) {
    this.current = new GpuTexture(owner, this.desc());
    this.update();
  }

  get texture(): GpuTexture {
    return this.current;
  }

  get format(): GPUTextureFormat {
    return this.texture.format;
  }

  /** 그림이 바뀌었으면 다시 올린다. 올렸으면 `true` */
  update(): boolean {
    if (this.uploaded === this.source.version) return false;
    const { width, height } = this.source.image;
    if (width !== this.current.width || height !== this.current.height) {
      this.current.destroy();
      this.current = new GpuTexture(this.owner, this.desc());
      this.version++;
    }
    this.upload();
    this.uploaded = this.source.version;
    return true;
  }

  destroy(): void {
    this.current.destroy();
  }

  private desc() {
    const { width, height } = this.source.image;
    return {
      width,
      height,
      format: (this.source.colorSpace === 'srgb' ? 'rgba8unorm-srgb' : 'rgba8unorm') as GPUTextureFormat,
      usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT,
      mipLevelCount: this.source.mipmaps ? mipCount(width, height) : 1,
      label: this.source.label,
    };
  }

  private upload(): void {
    const { image, flipY } = this.source;
    this.current.writeImage(image, flipY);
    const levels = this.current.desc.mipLevelCount ?? 1;
    let previous = image as unknown as CanvasImageSource;
    for (let level = 1; level < levels; level++) {
      const next = this.downscale(previous, Math.max(1, image.width >> level), Math.max(1, image.height >> level));
      this.current.writeImage(next, flipY, level);
      previous = next;
    }
  }
}
