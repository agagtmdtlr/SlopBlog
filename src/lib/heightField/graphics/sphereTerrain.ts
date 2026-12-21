import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { surfaceMesh, type SphereHeightField } from '..';

/**
 * 높이 마당의 메시 (docs/lib/heightField.md "메시"). 정점 자리는 CPU에서 한 번 굽고, 높이를 고치면 `update`로 다시 굽는다
 * (실행 중 매 프레임 하는 일은 없다). 가운데가 원점이고 바탕 반지름은 `radius`다.
 */
export class SphereTerrainGeometry {
  readonly geometry = new BufferGeometry();
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;

  constructor(
    readonly field: SphereHeightField,
    private radius: number,
  ) {
    const { count, indices } = field.grid;
    this.positions = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('normal', new BufferAttribute(this.normals, 3));
    this.geometry.setIndex(new BufferAttribute(indices, 1));
    this.update();
  }

  /** 높이나 바탕 반지름이 바뀐 뒤 자리와 법선을 다시 굽는다 */
  update(radius = this.radius): void {
    this.radius = radius;
    surfaceMesh(this.field, radius, this.positions, this.normals);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.boundingSphere = new Sphere(new Vector3(), radius + this.field.relief);
    this.geometry.boundingBox = null;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
