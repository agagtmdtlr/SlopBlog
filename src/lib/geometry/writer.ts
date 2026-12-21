import { GeometryAttribute } from './attribute';
import { Geometry, makeIndex } from './geometry';

/**
 * 빌더가 꼭짓점을 쌓는 곳: 자리·법선·UV 수 배열, 색인, 재질 칸. `finish`가 `Float32Array` 속성의 `Geometry`로 만든다.
 * 빌더는 이것만 알면 되고 `Geometry`의 속을 몰라도 된다.
 */
export class GeometryWriter {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly indices: number[] = [];
  private readonly groups: { start: number; count: number; material: number }[] = [];
  private groupStart = 0;

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** 지금까지 더한 색인 중 앞 칸 뒤의 것을 재질 `material`의 칸으로 닫는다 */
  closeGroup(material: number): void {
    const count = this.indices.length - this.groupStart;
    this.groups.push({ start: this.groupStart, count, material });
    this.groupStart += count;
  }

  finish(label: string, { indexed = true, normals = true } = {}): Geometry {
    const geometry = new Geometry(label);
    geometry.setAttribute('position', GeometryAttribute.float(this.positions, 3));
    if (normals) geometry.setAttribute('normal', GeometryAttribute.float(this.normals, 3));
    geometry.setAttribute('uv', GeometryAttribute.float(this.uvs, 2));
    if (indexed) geometry.setIndex(makeIndex(this.indices));
    for (const g of this.groups) geometry.addGroup(g.start, g.count, g.material);
    return geometry;
  }
}
