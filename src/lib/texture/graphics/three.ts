/**
 * 공존 기간의 짝 맞추기: 우리 `ImageTexture` → three.js 텍스처 (docs/lib/texture.md "three와 짝").
 * 설정은 메인 페이지의 `canvasTexture` 설정과 같은 뜻으로 옮긴다. 다시 그린 것은 `syncThreeTexture`가 `needsUpdate`로 알린다.
 * 단계 8에서 three와 함께 지운다.
 */
import { LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, ClampToEdgeWrapping } from 'three';
import type { ImageTexture } from '../texture';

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
