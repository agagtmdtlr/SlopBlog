import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping } from 'three';
import { asin, atan, clamp, Fn, normalize, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { equirectHeights, type SphereHeightField } from '..';

/** 높이 그림 크기 (가로 = 경도). 1024 × 512에서 한 번 굽는 데 70ms쯤 (Node) */
const SIZE = { width: 1024, height: 512 } as const;

/**
 * 높이 마당을 셰이더가 읽는 그림으로 (docs/lib/heightField.md "높이 그림"): 등장방형 Half-float 한 채널.
 * Half-float라 어느 GPU에서나 선형으로 걸러 읽는다 (Float32는 걸러 읽기가 기능 선택이다). 높이를 고치면 `update()`로 다시 굽는다.
 */
export class HeightTexture {
  readonly texture: DataTexture;
  private readonly heights = new Float32Array(SIZE.width * SIZE.height);
  private readonly data = new Uint16Array(SIZE.width * SIZE.height);

  constructor(readonly field: SphereHeightField) {
    this.texture = new DataTexture(this.data, SIZE.width, SIZE.height, RedFormat, HalfFloatType);
    this.texture.wrapS = RepeatWrapping;
    this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.update();
  }

  update(): void {
    equirectHeights(this.field, SIZE.width, SIZE.height, this.heights);
    for (let k = 0; k < this.heights.length; k++) this.data[k] = DataUtils.toHalfFloat(this.heights[k]);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

/** 방향(월드, 행성 가운데 기준)의 높이 그림 좌표. `equirect.ts`의 `equirectUv`와 같은 식 */
export const equirectUvNode = Fn(([direction]: [Node<'vec3'>]) => {
  const d = normalize(direction);
  return vec2(atan(d.z, d.x).div(Math.PI * 2).add(0.5), asin(clamp(d.y, -1, 1)).div(Math.PI).add(0.5));
});
