/**
 * 사진용 WebGPU (docs/dev/shot.md): Dawn 장치(`../headless.ts`의 `loadDawn`)에 Node 바인딩이 갖추지 않은 브라우저 쪽 둘을 채운다.
 * 캔버스 컨텍스트(`getContext('webgpu')`)와 캔버스·이미지 올리기(`copyExternalImageToTexture`)다.
 */
import type * as Skia from '@napi-rs/canvas';

/** 캔버스 자리에 두는 텍스처 한 장. 캔버스 크기가 바뀌면 새로 만든다 */
export class ShotCanvasContext {
  private texture: GPUTexture | null = null;
  private config: GPUCanvasConfiguration | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {}

  configure(config: GPUCanvasConfiguration): void {
    this.config = config;
    this.release();
  }

  unconfigure(): void {
    this.config = null;
    this.release();
  }

  getCurrentTexture(): GPUTexture {
    const { config, canvas } = this;
    if (!config) throw new Error('캔버스를 설정하지 않았습니다');
    if (this.texture && (this.texture.width !== canvas.width || this.texture.height !== canvas.height)) this.release();
    this.texture ??= config.device.createTexture({
      size: [canvas.width, canvas.height],
      format: config.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING,
      viewFormats: [...(config.viewFormats ?? [])],
      label: 'shot canvas',
    });
    return this.texture;
  }

  private release(): void {
    this.texture?.destroy();
    this.texture = null;
  }
}

type Picture = Skia.Canvas | Skia.Image;

/** 그림의 RGBA 바이트 (알파를 곱하지 않은 값, `flipY`면 아랫줄부터) */
export function pixelsOf(skia: typeof Skia, source: Picture, width: number, height: number, flipY: boolean): Uint8Array {
  let canvas = source as Skia.Canvas;
  if (!('getContext' in source)) {
    canvas = skia.createCanvas(source.width, source.height);
    canvas.getContext('2d').drawImage(source, 0, 0);
  }
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (!flipY) return bytes;
  const row = width * 4;
  const flipped = new Uint8Array(bytes.length);
  for (let y = 0; y < height; y++) flipped.set(bytes.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
  return flipped;
}

/** 큐에 `copyExternalImageToTexture`를 넣는다. 사이트가 쓰는 rgba8 꼴만 안다 */
export function installImageUpload(device: GPUDevice, skia: typeof Skia): void {
  const queue = Object.getPrototypeOf(device.queue) as GPUQueue;
  Object.defineProperty(queue, 'copyExternalImageToTexture', {
    configurable: true,
    writable: true,
    value(this: GPUQueue, source: GPUCopyExternalImageSourceInfo, target: GPUCopyExternalImageDestInfo, size: GPUExtent3DDict) {
      if (!target.texture.format.startsWith('rgba8unorm')) throw new Error(`사진 도구는 ${target.texture.format}에 그림을 올릴 줄 모릅니다`);
      const height = size.height ?? 1;
      const bytes = pixelsOf(skia, source.source as unknown as Picture, size.width, height, source.flipY ?? false);
      this.writeTexture({ texture: target.texture, mipLevel: target.mipLevel ?? 0, origin: target.origin ?? [0, 0] }, bytes as Uint8Array<ArrayBuffer>, { bytesPerRow: size.width * 4, rowsPerImage: height }, size);
    },
  });
}
