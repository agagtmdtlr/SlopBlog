import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GpuImageTexture, type GpuImageSource } from '../gpu';
import { ImageTexture, type TextureImage } from '.';
import { syncThreeTexture, toThreeTexture } from './graphics/three';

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
