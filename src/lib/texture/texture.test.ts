import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GpuImageTexture, type GpuImageSource } from '../gpu';
import { ImageTexture, type TextureImage } from '.';
import { linkThreeDataTexture, linkThreeTexture, syncThreeTexture, toThreeTexture } from './graphics/three';
import { DataTexture } from './dataTexture';

/** 크기만 있는 가짜 그림 (시험에는 캔버스가 없다) */
const fakeImage = (width: number, height: number) => ({ width, height }) as unknown as TextureImage;

function fakeOwner() {
  const calls: string[] = [];
  const device = {
    createTexture: (d: GPUTextureDescriptor) => {
      const size = d.size as GPUExtent3DDict;
      calls.push(`create ${size.width}x${size.height} ${d.format} mips ${d.mipLevelCount}`);
      return { destroy: () => calls.push('destroy'), createView: () => ({}) };
    },
    queue: {
      copyExternalImageToTexture: (_s: unknown, d: GPUTexelCopyTextureInfo, size: GPUExtent3DDict) => calls.push(`copy mip ${d.mipLevel} ${size.width}x${size.height}`),
    },
  };
  return { owner: { device: device as unknown as GPUDevice }, calls };
}

const halve = (_s: CanvasImageSource, width: number, height: number) => ({ width, height }) as unknown as GPUCopyExternalImageSource & CanvasImageSource;

describe('ImageTexture', () => {
  it('설정 낱말이 읽는 방법이 된다 (기본: sRGB, 밉, 가장자리 늘이기)', () => {
    expect(new ImageTexture(fakeImage(4, 4)).sampling).toEqual({ wrap: 'clamp-to-edge', filter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 1 });
    expect(new ImageTexture(fakeImage(4, 4), { repeat: true, anisotropy: 4 }).sampling).toEqual({ wrap: 'repeat', filter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
    const pixel = new ImageTexture(fakeImage(4, 4), { pixelated: true, anisotropy: 8 });
    expect(pixel.mipmaps).toBe(false);
    expect(pixel.sampling).toEqual({ wrap: 'clamp-to-edge', filter: 'nearest', mipmapFilter: 'nearest', maxAnisotropy: 1 });
  });

  it('gpu 층이 그대로 받는 꼴이다', () => {
    const source: GpuImageSource = new ImageTexture(fakeImage(2, 2)) as unknown as GpuImageSource;
    expect(source.colorSpace).toBe('srgb');
  });
});

describe('GpuImageTexture', () => {
  it('밉 사슬을 층마다 올리고, 다시 그린 것만 다시 올린다', () => {
    const { owner, calls } = fakeOwner();
    const texture = new ImageTexture(fakeImage(8, 4), { label: 'sign' });
    const gpu = new GpuImageTexture(owner, texture as unknown as GpuImageSource, halve);
    expect(calls).toEqual(['create 8x4 rgba8unorm-srgb mips 4', 'copy mip 0 8x4', 'copy mip 1 4x2', 'copy mip 2 2x1', 'copy mip 3 1x1']);
    expect(gpu.update()).toBe(false);
    texture.needsUpdate();
    calls.length = 0;
    expect(gpu.update()).toBe(true);
    expect(calls[0]).toBe('copy mip 0 8x4');
    expect(gpu.version).toBe(0);
  });

  it('크기가 바뀌면 새로 만들고 version을 올린다. 값 그림은 선형 형식', () => {
    const { owner, calls } = fakeOwner();
    const texture = new ImageTexture(fakeImage(4, 4), { colorSpace: 'linear', mipmaps: false });
    const gpu = new GpuImageTexture(owner, texture as unknown as GpuImageSource, halve);
    texture.setImage(fakeImage(16, 8));
    gpu.update();
    expect(calls).toEqual(['create 4x4 rgba8unorm mips 1', 'copy mip 0 4x4', 'destroy', 'create 16x8 rgba8unorm mips 1', 'copy mip 0 16x8']);
    expect(gpu.version).toBe(1);
  });
});

describe('three 짝 맞추기', () => {
  it('설정을 three 텍스처 값으로 옮기고, 다시 그린 것만 알린다', () => {
    const source = new ImageTexture(fakeImage(4, 4), { colorSpace: 'linear', repeat: true, pixelated: true });
    const texture = toThreeTexture(source);
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.magFilter).toBe(THREE.NearestFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.flipY).toBe(true);
    expect(syncThreeTexture(texture, source)).toBe(false);
    source.needsUpdate();
    expect(syncThreeTexture(texture, source)).toBe(true);
    const color = toThreeTexture(new ImageTexture(fakeImage(4, 4)));
    expect(color.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(color.minFilter).toBe(THREE.LinearMipmapLinearFilter);
  });
});

describe('값 그림 (DataTexture)', () => {
  it('반정밀도 비트는 three DataUtils.toHalfFloat과 같다 (정규·비정규·넘침·부호)', async () => {
    const { toHalf } = await import('.');
    const values = [0, -0, 1, -1, 0.5, 0.1, 0.0123, 1e-5, 6e-8, 1e-9, 65504, 1e6, -1e6, 0.33333, 123.456];
    let seed = 7;
    for (let i = 0; i < 2000; i++) {
      seed = (seed * 16807) % 2147483647;
      values.push(((seed / 2147483647) - 0.5) * 2 ** ((i % 40) - 20));
    }
    for (const v of values) expect(toHalf(v), String(v)).toBe(THREE.DataUtils.toHalfFloat(v));
  });

  it('배열 길이가 크기와 맞아야 하고, 밉은 rgba8unorm만 켜진다. 고치면 version이 오른다', async () => {
    const { DataTexture } = await import('.');
    expect(() => new DataTexture(new Uint16Array(3), 2, 2, 'r16float')).toThrow();
    const heights = new DataTexture(new Uint16Array(4), 2, 2, 'r16float', { mipmaps: true });
    expect(heights.mipmaps).toBe(false);
    const strokes = new DataTexture(new Uint8Array(16), 2, 2, 'rgba8unorm', { mipmaps: true });
    expect(strokes.mipmaps).toBe(true);
    strokes.needsUpdate();
    expect(strokes.version).toBe(1);
  });

  it('밉은 2 × 2 평균(반올림)이고 홀수 끝은 가장자리 텍셀을 되풀이한다', async () => {
    const { halveRgba8 } = await import('../gpu');
    const source = new Uint8Array([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 10, 20, 30, 40, 11, 21, 31, 41, 12, 22, 32, 42]);
    // 3 × 2 → 1 × 1: 앞 2 × 2만
    expect([...halveRgba8(source, 3, 2)]).toEqual([6, 11, 16, 21]);
    expect([...halveRgba8(new Uint8Array([9, 9, 9, 9]), 1, 1)]).toEqual([9, 9, 9, 9]);
  });
});

describe('한 짝 three 텍스처 (공존 기간)', () => {
  it('같은 그림은 같은 three 텍스처이고, 다시 그리면 바로 따라간다', () => {
    const image = new ImageTexture({ width: 2, height: 2 } as TextureImage);
    const three = linkThreeTexture(image);
    expect(linkThreeTexture(image)).toBe(three);
    const calls: number[] = [];
    const off = image.onUpdate(() => calls.push(image.version));
    const before = three.version;
    image.needsUpdate();
    expect(three.version).toBeGreaterThan(before);
    off();
    image.needsUpdate();
    expect(calls).toEqual([1]);
  });

  it('값 그림은 되풀이·밉·이방성·색 공간을 three에 옮긴다', () => {
    const data = new DataTexture(new Uint8Array(16), 2, 2, 'rgba8unorm', { mipmaps: true, repeat: true, anisotropy: 8, colorSpace: 'srgb', label: 'knit' });
    const three = linkThreeDataTexture(data);
    expect(linkThreeDataTexture(data)).toBe(three);
    expect([three.wrapS, three.minFilter, three.magFilter, three.generateMipmaps, three.anisotropy, three.colorSpace, three.flipY, three.name]).toEqual([
      THREE.RepeatWrapping,
      THREE.LinearMipmapLinearFilter,
      THREE.LinearFilter,
      true,
      8,
      THREE.SRGBColorSpace,
      false,
      'knit',
    ]);
    expect(new DataTexture(new Uint16Array(4), 2, 2, 'r16float', { colorSpace: 'srgb' }).colorSpace).toBe('linear');
  });
});
