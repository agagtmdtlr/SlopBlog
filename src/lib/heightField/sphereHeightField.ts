import { faceCoords, sphereGrid, type SphereGrid, type Vec3 } from './cubeSphere';

/**
 * 구 표면의 높이 (docs/lib/heightField.md): 정육면체 구 격자의 정점마다 바탕 반지름에서 오르내린 높이(월드 단위) 하나.
 * 모서리에서 겹치는 정점은 늘 같은 값이다 (대표 정점이 갖고 `sync`가 옮긴다). GPU·DOM에 의존하지 않는다.
 */
export class SphereHeightField {
  readonly grid: SphereGrid;
  /** 정점마다 높이 (월드 단위, 바탕 반지름에서 바깥이 +) */
  readonly heights: Float32Array;

  constructor(
    resolution: number,
    /** 높이의 한계 (±, 월드 단위). 붓이 이 밖으로 밀지 않고, 저장 파일이 이 범위를 16비트로 나눈다 */
    readonly relief: number,
  ) {
    if (!(relief > 0)) throw new Error(`높이 한계는 0보다 크다: ${relief}`);
    this.grid = sphereGrid(resolution);
    this.heights = new Float32Array(this.grid.count);
  }

  get resolution(): number {
    return this.grid.resolution;
  }

  /** 대표 정점의 높이를 겹친 정점에 옮긴다 (높이를 직접 고친 뒤 부른다) */
  sync(): void {
    this.grid.syncDuplicates(this.heights);
  }

  /** 한 방향(길이 상관없음)의 높이: 그 면의 네 정점 사이를 잇는다 */
  heightAt(direction: Vec3): number {
    const { face, s, t } = faceCoords(direction);
    const { resolution } = this.grid;
    const x = ((s + 1) / 2) * resolution;
    const y = ((t + 1) / 2) * resolution;
    const i = Math.min(resolution - 1, Math.floor(x));
    const j = Math.min(resolution - 1, Math.floor(y));
    const fx = x - i;
    const fy = y - j;
    const h = this.heights;
    const g = this.grid;
    const a = h[g.index(face, i, j)];
    const b = h[g.index(face, i + 1, j)];
    const c = h[g.index(face, i, j + 1)];
    const d = h[g.index(face, i + 1, j + 1)];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  /** 높이를 모두 바꾼다 (같은 해상도가 아니면 방향마다 옮겨 읽는다) */
  copyFrom(other: SphereHeightField): void {
    if (other.resolution === this.resolution) {
      this.heights.set(other.heights);
    } else {
      const d = this.grid.directions;
      for (let k = 0; k < this.grid.count; k++) this.heights[k] = other.heightAt([d[k * 3], d[k * 3 + 1], d[k * 3 + 2]]);
    }
    const limit = this.relief;
    for (let k = 0; k < this.heights.length; k++) this.heights[k] = Math.min(limit, Math.max(-limit, this.heights[k]));
    this.sync();
  }
}

/** 표면의 한 점: 가운데에서 나가는 방향(단위 벡터)과 월드 자리 */
export interface SurfaceHit {
  readonly direction: Vec3;
  readonly point: Vec3;
}

const normalize = (x: number, y: number, z: number): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/**
 * 광선이 처음 닿는 표면 (구 가운데는 `center`, 바탕 반지름 `radius`). 높이 한계를 두른 구 안을 잘게 걷고 마지막 칸을 반씩 좁힌다.
 * 닿지 않으면 `null`
 */
export function rayHitSurface(field: SphereHeightField, center: Vec3, radius: number, origin: Vec3, direction: Vec3): SurfaceHit | null {
  const [dx, dy, dz] = normalize(...direction);
  const ox = origin[0] - center[0];
  const oy = origin[1] - center[1];
  const oz = origin[2] - center[2];
  const outer = radius + field.relief;
  // 바깥 구와 만나는 구간
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - outer * outer;
  const disc = b * b - c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const start = Math.max(0, -b - root);
  const end = -b + root;
  if (end < 0) return null;
  /** 광선 위 거리 t의 점이 표면보다 얼마나 바깥인지 (음수면 땅속) */
  const above = (t: number) => {
    const x = ox + dx * t;
    const y = oy + dy * t;
    const z = oz + dz * t;
    return Math.hypot(x, y, z) - (radius + field.heightAt([x, y, z]));
  };
  // 걸음: 한 칸의 높이를 놓치지 않게 칸 크기의 반쯤
  const step = Math.min((radius * Math.PI) / (4 * field.resolution), (end - start) / 8);
  let previous = start;
  if (above(previous) < 0) return hitAt(previous);
  for (let t = start + step; t <= end + step; t += step) {
    const here = Math.min(t, end);
    if (above(here) < 0) {
      let lo = previous;
      let hi = here;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (above(mid) < 0) hi = mid;
        else lo = mid;
      }
      return hitAt(hi);
    }
    previous = here;
    if (here === end) break;
  }
  return null;

  function hitAt(t: number): SurfaceHit {
    const x = ox + dx * t;
    const y = oy + dy * t;
    const z = oz + dz * t;
    const dir = normalize(x, y, z);
    const r = radius + field.heightAt(dir);
    return { direction: dir, point: [center[0] + dir[0] * r, center[1] + dir[1] * r, center[2] + dir[2] * r] };
  }
}

/** 방향 둘레의 접선 축 둘 (서로, 그리고 방향과 직각인 단위 벡터) */
export function tangentFrame(direction: Vec3): [Vec3, Vec3] {
  const [x, y, z] = direction;
  const helper: Vec3 = Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = normalize(helper[1] * z - helper[2] * y, helper[2] * x - helper[0] * z, helper[0] * y - helper[1] * x);
  const e2: Vec3 = [y * e1[2] - z * e1[1], z * e1[0] - x * e1[2], x * e1[1] - y * e1[0]];
  return [e1, e2];
}

/** 방향을 둘레 원으로 돌린 방향: 가운데 방향에서 각 `angle`(rad)만큼, 둘레 각 `around`(rad) 쪽 */
export function directionAround(center: Vec3, angle: number, around: number, frame = tangentFrame(center)): Vec3 {
  const [e1, e2] = frame;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const ca = Math.cos(around);
  const sa = Math.sin(around);
  return normalize(
    center[0] * c + (e1[0] * ca + e2[0] * sa) * s,
    center[1] * c + (e1[1] * ca + e2[1] * sa) * s,
    center[2] * c + (e1[2] * ca + e2[2] * sa) * s,
  );
}

/** 표면 점의 법선 (높이 기울기로 구한 단위 벡터, 가운데가 원점인 좌표) */
export function surfaceNormal(field: SphereHeightField, radius: number, direction: Vec3): Vec3 {
  const frame = tangentFrame(direction);
  const angle = Math.PI / (4 * field.resolution);
  const point = (dir: Vec3): Vec3 => {
    const r = radius + field.heightAt(dir);
    return [dir[0] * r, dir[1] * r, dir[2] * r];
  };
  const a = point(directionAround(direction, angle, 0, frame));
  const b = point(directionAround(direction, angle, Math.PI, frame));
  const c = point(directionAround(direction, angle, Math.PI / 2, frame));
  const d = point(directionAround(direction, angle, -Math.PI / 2, frame));
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  const n = normalize(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  // 바깥을 보게 맞춘다
  return n[0] * direction[0] + n[1] * direction[1] + n[2] * direction[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/**
 * 메시 정점 자리와 법선 (가운데가 원점, 바탕 반지름 `radius`). 법선은 둘레 삼각형 넓이 무게로 모으고, 모서리에서 겹친 정점은
 * 양쪽 면의 삼각형을 다 모아 같은 법선을 쓴다 (면 경계에 이음매가 보이지 않는다)
 */
export function surfaceMesh(field: SphereHeightField, radius: number, positions: Float32Array, normals: Float32Array): void {
  const { grid, heights } = field;
  const d = grid.directions;
  for (let k = 0; k < grid.count; k++) {
    const r = radius + heights[k];
    positions[k * 3] = d[k * 3] * r;
    positions[k * 3 + 1] = d[k * 3 + 1] * r;
    positions[k * 3 + 2] = d[k * 3 + 2] * r;
  }
  normals.fill(0);
  const { indices, canon } = grid;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    // 세 꼭짓점에 면 법선을 더한다 (배열을 만들지 않게 풀어 적는다: 128칸이면 삼각형이 20만 개다)
    const oa = canon[indices[t]] * 3;
    const ob = canon[indices[t + 1]] * 3;
    const oc = canon[indices[t + 2]] * 3;
    normals[oa] += nx;
    normals[oa + 1] += ny;
    normals[oa + 2] += nz;
    normals[ob] += nx;
    normals[ob + 1] += ny;
    normals[ob + 2] += nz;
    normals[oc] += nx;
    normals[oc + 1] += ny;
    normals[oc + 2] += nz;
  }
  for (const u of grid.uniques) {
    const o = u * 3;
    const length = Math.hypot(normals[o], normals[o + 1], normals[o + 2]) || 1;
    normals[o] /= length;
    normals[o + 1] /= length;
    normals[o + 2] /= length;
  }
  grid.syncDuplicates(normals, 3);
}
