import { Geometry } from '../geometry';
import { DataTexture, toHalf } from '../texture';
import { equirectHeights } from './equirect';
import { surfaceMesh, type SphereHeightField } from './sphereHeightField';

/**
 * 높이 마당을 scene 데이터(`lib/scene`)가 그리는 꼴로 (docs/lib/heightField.md "메시", "높이 그림").
 * three.js·DOM 없음.
 */

/** 높이 그림 크기 (가로 = 경도) */
export const HEIGHT_DATA_SIZE = { width: 1024, height: 512 } as const;

/** 높이 마당의 메시 (`lib/geometry`). 높이나 바탕 반지름이 바뀌면 `update`로 자리·법선을 다시 굽는다 */
export class SphereTerrainMesh {
  readonly geometry = new Geometry('sphere terrain');
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;

  constructor(
    readonly field: SphereHeightField,
    private radius: number,
  ) {
    const { count, indices } = field.grid;
    this.positions = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.geometry.setAttribute('position', this.positions, 3).setAttribute('normal', this.normals, 3).setIndex(indices);
    this.update();
  }

  update(radius = this.radius): void {
    this.radius = radius;
    surfaceMesh(this.field, radius, this.positions, this.normals);
    this.geometry.attribute('position').markChanged();
    this.geometry.attribute('normal').markChanged();
    this.geometry.markChanged();
  }
}

/** 높이 그림 (등장방형 반정밀도 한 채널, `r16float`). 높이를 고치면 `update()`로 다시 굽는다 */
export class HeightData {
  readonly texture: DataTexture;
  private readonly heights = new Float32Array(HEIGHT_DATA_SIZE.width * HEIGHT_DATA_SIZE.height);
  private readonly data = new Uint16Array(HEIGHT_DATA_SIZE.width * HEIGHT_DATA_SIZE.height);

  constructor(readonly field: SphereHeightField) {
    this.texture = new DataTexture(this.data, HEIGHT_DATA_SIZE.width, HEIGHT_DATA_SIZE.height, 'r16float', { label: 'heights' });
    this.update();
  }

  update(): void {
    equirectHeights(this.field, HEIGHT_DATA_SIZE.width, HEIGHT_DATA_SIZE.height, this.heights);
    for (let k = 0; k < this.heights.length; k++) this.data[k] = toHalf(this.heights[k]);
    this.texture.needsUpdate();
  }
}
