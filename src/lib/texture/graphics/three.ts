/**
 * 공존 기간의 짝 맞추기: 우리 `ImageTexture` → three.js 텍스처 (docs/lib/texture.md "three와 짝").
 * 설정은 메인 페이지의 `canvasTexture` 설정과 같은 뜻으로 옮긴다. 다시 그린 것은 `syncThreeTexture`가 `needsUpdate`로 알린다.
 * 단계 8에서 three와 함께 지운다.
 */
import {
  ClampToEdgeWrapping,
  DataTexture as ThreeDataTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoColorSpace,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
} from 'three';
import type { ImageTexture } from '../texture';
import type { DataTexture } from '../dataTexture';

const seen = new WeakMap<Texture, number>();

export function toThreeTexture(source: ImageTexture): Texture {
  // three `CanvasTexture`는 `needsUpdate`를 켜 둔 `Texture`일 뿐이라 그림 종류를 가리지 않고 `Texture` 하나로 만든다
  const texture = new Texture(source.image);
  texture.name = source.label;
  texture.colorSpace = source.colorSpace === 'srgb' ? SRGBColorSpace : NoColorSpace;
  texture.flipY = source.flipY;
  texture.anisotropy = source.anisotropy;
  texture.wrapS = texture.wrapT = source.repeat ? RepeatWrapping : ClampToEdgeWrapping;
  texture.magFilter = source.pixelated ? NearestFilter : LinearFilter;
  texture.minFilter = source.pixelated ? NearestFilter : source.mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = source.mipmaps;
  texture.needsUpdate = true;
  seen.set(texture, source.version);
  return texture;
}

/** 우리 텍스처가 다시 그려졌으면 three 텍스처에 알린다. 바뀌었으면 `true` */
export function syncThreeTexture(texture: Texture, source: ImageTexture): boolean {
  if (seen.get(texture) === source.version) return false;
  if (texture.image !== source.image) texture.image = source.image;
  texture.needsUpdate = true;
  seen.set(texture, source.version);
  return true;
}

const linked = new WeakMap<ImageTexture, Texture>();

/**
 * 우리 텍스처에 짝지은 three 텍스처 하나 (같은 텍스처는 늘 같은 three 텍스처). 다시 그리면(`needsUpdate`·`setImage`) 바로 따라간다.
 * 한 그림을 three 재질 여럿이 함께 쓰는 메인 페이지 소품이 쓴다 (docs/lib/texture.md "three와 짝").
 */
export function linkThreeTexture(source: ImageTexture): Texture {
  let texture = linked.get(source);
  if (!texture) {
    const made = toThreeTexture(source);
    source.onUpdate(() => syncThreeTexture(made, source));
    linked.set(source, (texture = made));
  }
  return texture;
}

/**
 * 우리 값 그림 → three `DataTexture` (위아래 그대로, 색 공간은 값 그림 설정). 밉맵을 켜면 선형 밉맵으로 읽는다. 단계 8에서 three와 함께 지운다.
 */
export function toThreeDataTexture(source: DataTexture): ThreeDataTexture {
  const rgba = source.format === 'rgba8unorm';
  const type = source.format === 'r16float' ? HalfFloatType : source.format === 'r32float' ? FloatType : UnsignedByteType;
  const texture = new ThreeDataTexture(source.data, source.width, source.height, rgba ? RGBAFormat : RedFormat, type);
  texture.name = source.label;
  texture.colorSpace = source.colorSpace === 'srgb' ? SRGBColorSpace : NoColorSpace;
  texture.wrapS = texture.wrapT = source.repeat ? RepeatWrapping : ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = source.mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = source.mipmaps;
  texture.anisotropy = source.anisotropy;
  texture.needsUpdate = true;
  return texture;
}

const linkedData = new WeakMap<DataTexture, ThreeDataTexture>();

/** 우리 값 그림에 짝지은 three 텍스처 하나 (`linkThreeTexture`의 값 그림판) */
export function linkThreeDataTexture(source: DataTexture): ThreeDataTexture {
  let texture = linkedData.get(source);
  if (!texture) linkedData.set(source, (texture = toThreeDataTexture(source)));
  return texture;
}
