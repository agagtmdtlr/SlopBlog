import { TextureUsage } from './flags';
import { GpuTexture, mipCount, type GpuTextureOwner } from './texture';

/** 값 그림 텍스처가 담는 형식 (한 텍셀 바이트: r16float 2, r32float 4, rgba8unorm 4) */
export type GpuDataFormat = 'r16float' | 'r32float' | 'rgba8unorm';

export const DATA_FORMAT_BYTES: Readonly<Record<GpuDataFormat, number>> = { r16float: 2, r32float: 4, rgba8unorm: 4 };

/**
 * gpu 층이 올릴 수 있는 값 그림의 꼴 (높이 그림·붓결 그림처럼 코드로 채운 배열). scene 층 `DataTexture`(lib/texture)가 이 꼴을 그대로 갖는다.
 * 밉은 `rgba8unorm`만 만든다 (CPU에서 2 × 2 평균).
 */
export interface GpuDataSource {
  readonly data: ArrayBufferView;
  readonly width: number;
  readonly height: number;
  readonly format: GpuDataFormat;
  readonly mipmaps: boolean;
  readonly version: number;
  readonly label?: string;
}

/**
 * 값 그림 하나를 GPU에 둔다 (docs/lib/gpu.md "그림 텍스처"). `GpuImageTexture`와 같은 꼴이다: 처음에 올리고, `update()`가 `version`이 바뀐 것을 보고 다시 올린다
 * (크기가 바뀌었으면 새로 만들고 `version`을 올려 바인드 그룹을 다시 만들게 한다).
 */
export class GpuDataTexture {
  private current: GpuTexture;
  private uploaded = -1;
  /** GPU 텍스처를 새로 만들 때마다 오른다 */
  version = 0;

  constructor(
    private readonly owner: GpuTextureOwner,
    private readonly source: GpuDataSource,
  ) {
    this.current = new GpuTexture(owner, this.desc());
    this.update();
  }

  get texture(): GpuTexture {
    return this.current;
  }

  update(): boolean {
    if (this.uploaded === this.source.version) return false;
    if (this.source.width !== this.current.width || this.source.height !== this.current.height) {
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
    const { width, height, format, mipmaps, label } = this.source;
    return {
      width,
      height,
      format,
      usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST,
      mipLevelCount: mipmaps && format === 'rgba8unorm' ? mipCount(width, height) : 1,
      label,
    };
  }

  private upload(): void {
    const { data, width, height, format } = this.source;
    const bytes = DATA_FORMAT_BYTES[format];
    this.current.write(data, width * bytes);
    const levels = this.current.desc.mipLevelCount ?? 1;
    let previous = new Uint8Array(data.buffer, data.byteOffset, width * height * bytes);
    let w = width;
    let h = height;
    for (let level = 1; level < levels; level++) {
      const next = halveRgba8(previous, w, h);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      this.current.write(next, w * 4, 0, level);
      previous = next;
    }
  }
}

/** RGBA 바이트 그림을 반으로 (2 × 2 평균, 홀수 끝은 가장자리 텍셀을 되풀이) */
export function halveRgba8(source: Uint8Array, width: number, height: number): Uint8Array {
  const w = Math.max(1, width >> 1);
  const h = Math.max(1, height >> 1);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(height - 1, y * 2);
    const y1 = Math.min(height - 1, y * 2 + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(width - 1, x * 2);
      const x1 = Math.min(width - 1, x * 2 + 1);
      for (let c = 0; c < 4; c++) {
        const sum = source[(y0 * width + x0) * 4 + c] + source[(y0 * width + x1) * 4 + c] + source[(y1 * width + x0) * 4 + c] + source[(y1 * width + x1) * 4 + c];
        out[(y * w + x) * 4 + c] = (sum + 2) >> 2;
      }
    }
  }
  return out;
}
