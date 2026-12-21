/**
 * 다면체 빌더: 꼭짓점·면을 구에 붙이고 `detail`번 나눈다 (three.js `PolyhedronGeometry`와 같은 식, MIT, 결정 N5).
 * 색인 없이 삼각형마다 꼭짓점 셋. `detail` 0이면 면마다 평평한 법선, 그 위면 매끈한 법선. GPU와 DOM에 의존하지 않는다.
 */
import { GeometryAttribute } from '../attribute';
import { Geometry } from '../geometry';
import { Vector2, Vector3 } from '../../math/vector';

export interface PolyhedronOptions {
  radius?: number;
  /** 0이면 그대로, 1 이상이면 면을 그만큼 잘게 나눠 구에 가까워진다 */
  detail?: number;
}

export function polyhedronGeometry(vertices: readonly number[], indices: readonly number[], { radius = 1, detail = 0 }: PolyhedronOptions = {}, label = 'polyhedron'): Geometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const push = (v: Vector3) => positions.push(v.x, v.y, v.z);
  const at = (i: number, out: Vector3) => out.set(vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]);

  const subdivide = (a: Vector3, b: Vector3, c: Vector3) => {
    const cols = detail + 1;
    const v: Vector3[][] = [];
    for (let i = 0; i <= cols; i++) {
      v[i] = [];
      const aj = a.clone().lerp(c, i / cols);
      const bj = b.clone().lerp(c, i / cols);
      const rows = cols - i;
      for (let j = 0; j <= rows; j++) v[i][j] = j === 0 && i === cols ? aj : aj.clone().lerp(bj, j / rows);
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < 2 * (cols - i) - 1; j++) {
        const k = Math.floor(j / 2);
        if (j % 2 === 0) {
          push(v[i][k + 1]);
          push(v[i + 1][k]);
          push(v[i][k]);
        } else {
          push(v[i][k + 1]);
          push(v[i + 1][k + 1]);
          push(v[i + 1][k]);
        }
      }
    }
  };
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < indices.length; i += 3) subdivide(at(indices[i], a), at(indices[i + 1], b), at(indices[i + 2], c));

  const vertex = new Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    vertex.set(positions[i], positions[i + 1], positions[i + 2]).normalize().multiplyScalar(radius);
    positions[i] = vertex.x;
    positions[i + 1] = vertex.y;
    positions[i + 2] = vertex.z;
  }

  const azimuth = (v: Vector3) => Math.atan2(v.z, -v.x);
  const inclination = (v: Vector3) => Math.atan2(-v.y, Math.sqrt(v.x * v.x + v.z * v.z));
  for (let i = 0; i < positions.length; i += 3) {
    vertex.set(positions[i], positions[i + 1], positions[i + 2]);
    uvs.push(azimuth(vertex) / 2 / Math.PI + 0.5, 1 - (inclination(vertex) / Math.PI + 0.5));
  }
  // 이음매: 면 가운데의 방위로 UV 끝을 고친다
  const centroid = new Vector3();
  const uv = new Vector2();
  const correct = (stride: number, point: Vector3, azi: number) => {
    uv.set(uvs[stride], uvs[stride + 1]);
    if (azi < 0 && uv.x === 1) uvs[stride] = uv.x - 1;
    if (point.x === 0 && point.z === 0) uvs[stride] = azi / 2 / Math.PI + 0.5;
  };
  for (let i = 0, j = 0; i < positions.length; i += 9, j += 6) {
    a.set(positions[i], positions[i + 1], positions[i + 2]);
    b.set(positions[i + 3], positions[i + 4], positions[i + 5]);
    c.set(positions[i + 6], positions[i + 7], positions[i + 8]);
    centroid.copy(a).add(b).add(c).divideScalar(3);
    const azi = azimuth(centroid);
    correct(j, a, azi);
    correct(j + 2, b, azi);
    correct(j + 4, c, azi);
  }
  for (let i = 0; i < uvs.length; i += 6) {
    const max = Math.max(uvs[i], uvs[i + 2], uvs[i + 4]);
    const min = Math.min(uvs[i], uvs[i + 2], uvs[i + 4]);
    if (max > 0.9 && min < 0.1) {
      if (uvs[i] < 0.2) uvs[i] += 1;
      if (uvs[i + 2] < 0.2) uvs[i + 2] += 1;
      if (uvs[i + 4] < 0.2) uvs[i + 4] += 1;
    }
  }

  const geometry = new Geometry(label);
  geometry.setAttribute('position', GeometryAttribute.float(positions, 3));
  geometry.setAttribute('normal', GeometryAttribute.float(positions, 3));
  geometry.setAttribute('uv', GeometryAttribute.float(uvs, 2));
  if (detail === 0) geometry.computeVertexNormals();
  else geometry.normalizeNormals();
  return geometry;
}

const PHI = (1 + Math.sqrt(5)) / 2;

export const tetrahedronGeometry = (options?: PolyhedronOptions): Geometry =>
  polyhedronGeometry([1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1], [2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1], options, 'tetrahedron');

export const octahedronGeometry = (options?: PolyhedronOptions): Geometry =>
  polyhedronGeometry(
    [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1],
    [0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2],
    options,
    'octahedron',
  );

export const icosahedronGeometry = (options?: PolyhedronOptions): Geometry =>
  polyhedronGeometry(
    [-1, PHI, 0, 1, PHI, 0, -1, -PHI, 0, 1, -PHI, 0, 0, -1, PHI, 0, 1, PHI, 0, -1, -PHI, 0, 1, -PHI, PHI, 0, -1, PHI, 0, 1, -PHI, 0, -1, -PHI, 0, 1],
    [
      0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
      3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
    ],
    options,
    'icosahedron',
  );

export function dodecahedronGeometry(options?: PolyhedronOptions): Geometry {
  const t = PHI;
  const r = 1 / t;
  return polyhedronGeometry(
    [
      -1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1,
      0, -r, -t, 0, -r, t, 0, r, -t, 0, r, t,
      -r, -t, 0, -r, t, 0, r, -t, 0, r, t, 0,
      -t, 0, -r, t, 0, -r, -t, 0, r, t, 0, r,
    ],
    [
      3, 11, 7, 3, 7, 15, 3, 15, 13, 7, 19, 17, 7, 17, 6, 7, 6, 15, 17, 4, 8, 17, 8, 10, 17, 10, 6, 8, 0, 16, 8, 16, 2, 8, 2, 10,
      0, 12, 1, 0, 1, 18, 0, 18, 16, 6, 10, 2, 6, 2, 13, 6, 13, 15, 2, 16, 18, 2, 18, 3, 2, 3, 13, 18, 1, 9, 18, 9, 11, 18, 11, 3,
      4, 14, 12, 4, 12, 0, 4, 0, 8, 11, 9, 5, 11, 5, 19, 11, 19, 7, 19, 5, 14, 19, 14, 4, 19, 4, 17, 1, 12, 14, 1, 14, 5, 1, 5, 9,
    ],
    options,
    'dodecahedron',
  );
}
