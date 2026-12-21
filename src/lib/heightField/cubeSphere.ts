/**
 * 정육면체를 부풀린 구의 격자 (docs/lib/heightField.md). 면 여섯마다 (해상도 + 1)² 정점을 두고, 정점의 방향(단위 벡터)과
 * 면끼리 겹치는 모서리 정점의 짝(`canon`), 이웃 정점(`neighbors`), 삼각형 번호(`indices`)를 만든다. GPU·DOM에 의존하지 않는다.
 *
 * 면 좌표 s·t(-1~1)는 같은 각 간격으로 나눈다 (`tan(s·π/4)`): 면 가운데와 모서리의 칸 크기가 비슷하다.
 */

export type Vec3 = readonly [number, number, number];

/** 면 이름. 저장 파일의 키이고 차례가 면 번호다 */
export const FACE_NAMES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const;
export type FaceName = (typeof FACE_NAMES)[number];

/** 면마다 바깥 법선 n과 면 위 축 u·v (u × v = n이라 (u, v) 차례로 감으면 바깥을 본다) */
const FACES: readonly { readonly n: Vec3; readonly u: Vec3; readonly v: Vec3 }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

const QUARTER = Math.PI / 4;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** 면 좌표(s, t: -1~1)의 방향 (단위 벡터) */
export function faceDirection(face: number, s: number, t: number, out: number[] = [0, 0, 0]): number[] {
  const { n, u, v } = FACES[face];
  const a = Math.tan(s * QUARTER);
  const b = Math.tan(t * QUARTER);
  const x = n[0] + a * u[0] + b * v[0];
  const y = n[1] + a * u[1] + b * v[1];
  const z = n[2] + a * u[2] + b * v[2];
  const length = Math.hypot(x, y, z);
  out[0] = x / length;
  out[1] = y / length;
  out[2] = z / length;
  return out;
}

/** 방향(길이 상관없음)이 지나는 면과 면 좌표 s·t (-1~1) */
export function faceCoords(direction: Vec3): { face: number; s: number; t: number } {
  const [x, y, z] = direction;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  const face = ax >= ay && ax >= az ? (x >= 0 ? 0 : 1) : ay >= az ? (y >= 0 ? 2 : 3) : z >= 0 ? 4 : 5;
  const { n, u, v } = FACES[face];
  const depth = dot(direction, n);
  const clamp = (value: number) => Math.min(1, Math.max(-1, value));
  return { face, s: clamp(Math.atan(dot(direction, u) / depth) / QUARTER), t: clamp(Math.atan(dot(direction, v) / depth) / QUARTER) };
}

/** 정육면체 구 격자. 같은 해상도면 같은 내용이라 `sphereGrid`로 나눠 쓴다 */
export class SphereGrid {
  /** 한 면의 칸 수 (가로·세로 같다) */
  readonly resolution: number;
  /** 한 줄의 정점 수 (`resolution + 1`) */
  readonly side: number;
  /** 한 면의 정점 수 */
  readonly perFace: number;
  /** 모든 정점 수 (모서리는 면마다 따로 있다) */
  readonly count: number;
  /** 정점 방향 (x, y, z 차례, 단위 벡터) */
  readonly directions: Float32Array;
  /** 같은 방향의 정점 중 대표 번호. 모서리 정점은 여러 면에 있고, 값은 대표가 갖고 나머지는 따라 쓴다 */
  readonly canon: Int32Array;
  /** 대표 정점 번호 (`canon[i] === i`인 것) */
  readonly uniques: Int32Array;
  /** 대표가 아닌 정점 번호와 그 대표 (값을 바꾼 뒤 `syncDuplicates`가 옮긴다) */
  readonly duplicates: Int32Array;
  /** 대표 정점마다 이웃 대표 정점: `neighbors.slice(neighborStart[i], neighborStart[i + 1])` (대표가 아니면 비었다) */
  readonly neighborStart: Int32Array;
  readonly neighbors: Int32Array;
  /** 삼각형 정점 번호 (바깥에서 보아 반시계) */
  readonly indices: Uint32Array;

  constructor(resolution: number) {
    if (!Number.isInteger(resolution) || resolution < 1) throw new Error(`해상도는 1 이상 정수다: ${resolution}`);
    this.resolution = resolution;
    this.side = resolution + 1;
    this.perFace = this.side * this.side;
    this.count = this.perFace * FACE_NAMES.length;
    this.directions = new Float32Array(this.count * 3);
    const out = [0, 0, 0];
    for (let face = 0; face < FACE_NAMES.length; face++) {
      for (let j = 0; j < this.side; j++) {
        for (let i = 0; i < this.side; i++) {
          faceDirection(face, (i / resolution) * 2 - 1, (j / resolution) * 2 - 1, out);
          this.directions.set(out, this.index(face, i, j) * 3);
        }
      }
    }

    // 모서리 정점: 같은 방향(반올림)이면 하나로 본다
    this.canon = new Int32Array(this.count);
    const seen = new Map<string, number>();
    const scale = resolution * 64;
    const uniques: number[] = [];
    const duplicates: number[] = [];
    for (let i = 0; i < this.count; i++) {
      const key = `${Math.round(this.directions[i * 3] * scale)},${Math.round(this.directions[i * 3 + 1] * scale)},${Math.round(this.directions[i * 3 + 2] * scale)}`;
      const first = seen.get(key);
      if (first === undefined) {
        seen.set(key, i);
        this.canon[i] = i;
        uniques.push(i);
      } else {
        this.canon[i] = first;
        duplicates.push(i, first);
      }
    }
    this.uniques = Int32Array.from(uniques);
    this.duplicates = Int32Array.from(duplicates);

    const indices: number[] = [];
    for (let face = 0; face < FACE_NAMES.length; face++) {
      for (let j = 0; j < resolution; j++) {
        for (let i = 0; i < resolution; i++) {
          const a = this.index(face, i, j);
          const b = this.index(face, i + 1, j);
          const c = this.index(face, i + 1, j + 1);
          const d = this.index(face, i, j + 1);
          indices.push(a, b, c, a, c, d);
        }
      }
    }
    this.indices = Uint32Array.from(indices);

    // 이웃: 면 안의 위아래·좌우를 대표 번호로 모은다 (모서리 정점은 양쪽 면의 이웃을 다 가진다)
    const sets = new Map<number, Set<number>>();
    const link = (a: number, b: number) => {
      const ca = this.canon[a];
      const cb = this.canon[b];
      if (ca === cb) return;
      let set = sets.get(ca);
      if (!set) sets.set(ca, (set = new Set()));
      set.add(cb);
    };
    for (let face = 0; face < FACE_NAMES.length; face++) {
      for (let j = 0; j < this.side; j++) {
        for (let i = 0; i < this.side; i++) {
          const here = this.index(face, i, j);
          if (i > 0) link(here, this.index(face, i - 1, j));
          if (i < resolution) link(here, this.index(face, i + 1, j));
          if (j > 0) link(here, this.index(face, i, j - 1));
          if (j < resolution) link(here, this.index(face, i, j + 1));
        }
      }
    }
    this.neighborStart = new Int32Array(this.count + 1);
    const list: number[] = [];
    for (let i = 0; i < this.count; i++) {
      this.neighborStart[i] = list.length;
      const set = sets.get(i);
      if (set) list.push(...set);
    }
    this.neighborStart[this.count] = list.length;
    this.neighbors = Int32Array.from(list);
  }

  /** 면 `face`의 i번째 열, j번째 줄 정점 번호 */
  index(face: number, i: number, j: number): number {
    return face * this.perFace + j * this.side + i;
  }

  /** 대표가 갖는 값을 같은 방향의 다른 정점에 옮긴다 (`values`는 정점마다 `stride`개) */
  syncDuplicates(values: Float32Array, stride = 1): void {
    const d = this.duplicates;
    for (let k = 0; k < d.length; k += 2) {
      for (let c = 0; c < stride; c++) values[d[k] * stride + c] = values[d[k + 1] * stride + c];
    }
  }
}

const grids = new Map<number, SphereGrid>();

/** 해상도의 격자 (만든 것은 다시 쓴다) */
export function sphereGrid(resolution: number): SphereGrid {
  let grid = grids.get(resolution);
  if (!grid) grids.set(resolution, (grid = new SphereGrid(resolution)));
  return grid;
}
