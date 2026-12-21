import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { BRUSH_MAP_SIZE, drawBrushStrokeMap } from './brushStrokeMap';

export { BRUSH_MAP_SIZE, BRUSH_SEED, drawBrushStrokeMap, drawBrushStrokeValues } from './brushStrokeMap';

/** 붓결 그림 텍스처 (선형 값, 반복, 밉맵, docs/lib/shading/modules.md "붓결 그림"). 여러 재질이 한 장을 함께 쓴다 */
export function createBrushStrokeTexture(size = BRUSH_MAP_SIZE, seed?: number): DataTexture {
  const texture = new DataTexture(drawBrushStrokeMap(size, seed), size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.name = 'brush-strokes';
  texture.needsUpdate = true;
  return texture;
}
