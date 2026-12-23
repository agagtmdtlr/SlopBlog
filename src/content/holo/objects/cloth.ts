import type { Vec3 } from '../../../lib/math/math';

/** 천을 만드는 값 */
export interface CrumpleClothOptions {
  /** 한 변의 점 수 (격자는 `count × count`) */
  readonly count: number;
  /** 한 변의 길이 (월드 단위, 바닥 가운데에 놓인다) */
  readonly size: number;
  /** 천 두께의 절반: 바닥에서 이만큼 떠 있다 */
  readonly thickness: number;
}

/** 이 콘텐츠의 천 (2026-12-22 사용자 요청: 바닥에 놓인 홀로그래피 천) */
export const CLOTH_OPTIONS: CrumpleClothOptions = { count: 64, size: 2.6, thickness: 0.008 };

/** 풀이 값. 보이는 모양보다 놀이 규칙에 가까워 튜닝에 두지 않는다 */
export const CLOTH_SOLVER = {
  /** 한 걸음의 거리 제약 반복 수 */
  iterations: 6,
  /** 걸음마다 남기는 속도 몫 */
  damping: 0.986,
  /** 바닥에 닿은 점이 미끄러지는 몫을 줄이는 비율 (0 미끄러움 ~ 1 붙음) */
  friction: 0.8,
  /** 한 걸음에 이보다 덜 밀리는 바닥 점은 멈춘다 (정지 마찰) */
  grip: 0.003,
  /** 한 칸 건너 굽힘의 단단함. 작을수록 잘게 접힌다 */
  bend: 0.08,
  /** 접힌 자리가 그 모양을 기억하는 빠르기 (걸음마다 몫) */
  crease: 0.03,
  /** 천끼리 밀어내는 거리 (격자 간격 배) */
  separation: 0.72,
  gravity: 9.8,
} as const;

/** 화면의 손이 천에 하는 일 */
export const HAND = {
  /** 구기기 붓 반지름과 걸음마다 가운데로 모으는 몫 */
  crumpleRadius: 0.38,
  crumplePull: 0.06,
  /** 구길 때 들어 올리는 높이의 끝 (붓 가운데 기준) */
  crumpleLift: 0.3,
  /** 펴기 붓 반지름과 걸음마다 펼친 자리로 되돌리는 몫 */
  spreadRadius: 0.55,
  spreadPull: 0.08,
  /** 모두 펴기: 걸리는 시간(초)과 걸음마다 몫 */
  flattenSeconds: 1.8,
  flattenPull: 0.035,
} as const;

/** 광선이 천에 닿은 자리 */
export interface ClothHit {
  distance: number;
  point: Vec3;
}

/**
 * 바닥에 깔린 천 (docs/content/holo.md "천"): 위치 기반(Verlet) 질량-스프링 격자. GPU와 DOM에 의존하지 않는다.
 * 이웃(가로·세로)과 대각은 단단히, 한 칸 건너는 굽힘으로 약하게 묶는다. 바닥은 마찰로 천을 붙잡아, 밀면 미끄러지지 않고 주름이 솟는다.
 * 천끼리는 공간 해시로 가까운 점을 밀어내 접힌 겹이 서로 뚫지 않는다. 접힌 자리는 굽힘의 쉬는 길이가 조금씩 줄어 모양을 기억한다 (호일 원단처럼).
 * 점 번호는 `j × count + i` (i가 +X, j가 +Z), 자리는 `pos`에 (x, y, z)로 끼운다. 그리는 쪽은 이 배열을 그대로 정점 자리로 쓴다.
 */
export class CrumpleCloth {
  readonly count: number;
  readonly size: number;
  readonly spacing: number;
  readonly thickness: number;
  readonly points: number;
  readonly pos: Float32Array;
  readonly prev: Float32Array;
  /** 펼친 자리 (펴기가 되돌아갈 곳) */
  readonly rest: Float32Array;
  /** 거리 제약: 두 점, 길이, 단단함. `bendStart`부터는 굽힘이다 */
  private readonly ca: Int32Array;
  private readonly cb: Int32Array;
  private readonly length: Float32Array;
  private readonly restLength: Float32Array;
  private readonly stiffness: Float32Array;
  private readonly bendStart: number;
  /** 이번 걸음에 펴기가 닿은 몫 (굽힘 기억을 지운다) */
  private readonly touched: Float32Array;
  // 공간 해시 (자기 충돌)
  private readonly tableSize = 1 << 15;
  private readonly cellStart: Int32Array;
  private readonly cellCursor: Int32Array;
  private readonly cellIds: Int32Array;
  private readonly cellOf: Int32Array;
  private readonly cellX: Int32Array;
  private readonly cellY: Int32Array;
  private readonly cellZ: Int32Array;

  constructor(options: CrumpleClothOptions = CLOTH_OPTIONS) {
    const n = options.count;
    this.count = n;
    this.size = options.size;
    this.spacing = options.size / (n - 1);
    this.thickness = options.thickness;
    this.points = n * n;
    this.pos = new Float32Array(this.points * 3);
    this.prev = new Float32Array(this.points * 3);
    this.rest = new Float32Array(this.points * 3);
    this.touched = new Float32Array(this.points);
    this.layOut();

    const a: number[] = [];
    const b: number[] = [];
    const len: number[] = [];
    const k: number[] = [];
    const tie = (i0: number, j0: number, i1: number, j1: number, stiffness: number) => {
      if (i0 >= n || i1 >= n || j1 >= n || i1 < 0) return;
      a.push(j0 * n + i0);
      b.push(j1 * n + i1);
      len.push(this.spacing * Math.hypot(i1 - i0, j1 - j0));
      k.push(stiffness);
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        tie(i, j, i + 1, j, 1);
        tie(i, j, i, j + 1, 1);
        tie(i, j, i + 1, j + 1, 0.9);
        tie(i + 1, j, i, j + 1, 0.9);
      }
    }
    this.bendStart = a.length;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        tie(i, j, i + 2, j, CLOTH_SOLVER.bend);
        tie(i, j, i, j + 2, CLOTH_SOLVER.bend);
      }
    }
    this.ca = Int32Array.from(a);
    this.cb = Int32Array.from(b);
    this.length = Float32Array.from(len);
    this.restLength = Float32Array.from(len);
    this.stiffness = Float32Array.from(k);

    this.cellStart = new Int32Array(this.tableSize + 1);
    this.cellCursor = new Int32Array(this.tableSize);
    this.cellIds = new Int32Array(this.points);
    this.cellOf = new Int32Array(this.points);
    this.cellX = new Int32Array(this.points);
    this.cellY = new Int32Array(this.points);
    this.cellZ = new Int32Array(this.points);
  }

  /** 처음 모양: 조금 여유를 두고 살짝 물결진 채 내려놓아 부드러운 주름이 남는다 */
  private layOut(): void {
    const { count: n, size, spacing, thickness, pos, prev, rest } = this;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const p = (j * n + i) * 3;
        const x = -size / 2 + i * spacing;
        const z = -size / 2 + j * spacing;
        rest[p] = x;
        rest[p + 1] = thickness;
        rest[p + 2] = z;
        pos[p] = x * 0.985;
        pos[p + 1] = thickness + 0.02 + 0.012 * (Math.sin(x * 3.1 + z * 1.9) + Math.sin(z * 4.7 - x * 1.3));
        pos[p + 2] = z * 0.988;
      }
    }
    prev.set(pos);
  }

  /** 처음 모양으로 되돌린다 (접힌 기억도 지운다) */
  reset(): void {
    this.layOut();
    this.length.set(this.restLength);
  }

  /** 천 전체가 펼친 자리에서 옮겨 간 몫 (x, z 평균). 펴기는 이만큼 옮긴 펼친 자리로 되돌린다 */
  drift(): [number, number] {
    const { pos, rest, points } = this;
    let x = 0;
    let z = 0;
    for (let p = 0; p < points * 3; p += 3) {
      x += pos[p] - rest[p];
      z += pos[p + 2] - rest[p + 2];
    }
    return [x / points, z / points];
  }

  /** 한 걸음 (`dt`초). `drive`는 중력으로 옮긴 뒤, 제약을 풀기 전에 손이 점을 옮기는 자리다 */
  step(dt: number, drive?: (cloth: CrumpleCloth) => void): void {
    const { pos, prev, points, thickness, ca, cb, length, stiffness } = this;
    const fall = -CLOTH_SOLVER.gravity * dt * dt;
    const damping = CLOTH_SOLVER.damping;
    for (let p = 0; p < points * 3; p += 3) {
      for (let c = 0; c < 3; c++) {
        const v = (pos[p + c] - prev[p + c]) * damping;
        prev[p + c] = pos[p + c];
        pos[p + c] += v;
      }
      pos[p + 1] += fall;
    }
    drive?.(this);

    const constraints = ca.length;
    for (let it = 0; it < CLOTH_SOLVER.iterations; it++) {
      for (let c = 0; c < constraints; c++) {
        const a = ca[c] * 3;
        const b = cb[c] * 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        const s = (stiffness[c] * (d - length[c])) / (d * 2);
        pos[a] += dx * s;
        pos[a + 1] += dy * s;
        pos[a + 2] += dz * s;
        pos[b] -= dx * s;
        pos[b + 1] -= dy * s;
        pos[b + 2] -= dz * s;
      }
      for (let p = 1; p < points * 3; p += 3) if (pos[p] < thickness) pos[p] = thickness;
    }
    this.separate();

    // 바닥: 뚫지 않고, 닿은 점은 마찰로 붙잡는다. 조금 밀리는 것은 아예 멈추고(정지 마찰), 크게 밀리면 덜 미끄러진다
    const keep = 1 - CLOTH_SOLVER.friction;
    const grip = CLOTH_SOLVER.grip;
    for (let p = 0; p < points * 3; p += 3) {
      if (pos[p + 1] > thickness + 1e-4) continue;
      pos[p + 1] = thickness;
      const sx = pos[p] - prev[p];
      const sz = pos[p + 2] - prev[p + 2];
      const slide = Math.hypot(sx, sz);
      const k = slide <= grip ? 0 : ((slide - grip) / slide) * keep;
      pos[p] = prev[p] + sx * k;
      pos[p + 2] = prev[p + 2] + sz * k;
    }

    // 접힌 자리의 기억: 굽힘이 줄어든 만큼 쉬는 길이가 따라 줄어든다
    for (let c = this.bendStart; c < constraints; c++) {
      const a = ca[c] * 3;
      const b = cb[c] * 3;
      const d = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
      if (d < length[c]) length[c] += (d - length[c]) * CLOTH_SOLVER.crease;
    }
  }

  /** 격자에서 가깝지 않은(두 칸 넘게 떨어진) 점끼리 `separation`보다 가까우면 밀어낸다 */
  private separate(): void {
    const { pos, points, count: n, tableSize, cellStart, cellCursor, cellIds, cellOf, cellX, cellY, cellZ } = this;
    const reach = CLOTH_SOLVER.separation * this.spacing;
    const inv = 1 / reach;
    const reach2 = reach * reach;
    cellCursor.fill(0);
    for (let p = 0; p < points; p++) {
      const x = Math.floor(pos[p * 3] * inv);
      const y = Math.floor(pos[p * 3 + 1] * inv);
      const z = Math.floor(pos[p * 3 + 2] * inv);
      cellX[p] = x;
      cellY[p] = y;
      cellZ[p] = z;
      const h = hashCell(x, y, z, tableSize);
      cellOf[p] = h;
      cellCursor[h]++;
    }
    let start = 0;
    for (let h = 0; h < tableSize; h++) {
      cellStart[h] = start;
      start += cellCursor[h];
      cellCursor[h] = cellStart[h];
    }
    cellStart[tableSize] = start;
    for (let p = 0; p < points; p++) cellIds[cellCursor[cellOf[p]]++] = p;

    for (let p = 0; p < points; p++) {
      const pi = p % n;
      const pj = (p / n) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const h = hashCell(cellX[p] + dx, cellY[p] + dy, cellZ[p] + dz, tableSize);
            for (let k = cellStart[h], end = cellStart[h + 1]; k < end; k++) {
              const q = cellIds[k];
              if (q <= p) continue;
              if (Math.abs(pi - (q % n)) <= 2 && Math.abs(pj - ((q / n) | 0)) <= 2) continue;
              const a = p * 3;
              const b = q * 3;
              const ex = pos[b] - pos[a];
              const ey = pos[b + 1] - pos[a + 1];
              const ez = pos[b + 2] - pos[a + 2];
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 >= reach2 || d2 < 1e-14) continue;
              const d = Math.sqrt(d2);
              const f = ((reach - d) / (d * 2)) * 0.8;
              pos[a] -= ex * f;
              pos[a + 1] -= ey * f;
              pos[a + 2] -= ez * f;
              pos[b] += ex * f;
              pos[b + 1] += ey * f;
              pos[b + 2] += ez * f;
            }
          }
        }
      }
    }
  }

  /**
   * 구기기: (cx, cz) 둘레 `radius` 안의 천을 가운데로 모으고 조금씩 들어 올린다. (mx, mz)는 이번 걸음에 손이 옮긴 몫이라 천이 손을 따라 끌려온다.
   * `random`은 들어 올리는 높이를 흩는다 (테스트는 고정 값을 넘긴다).
   */
  crumple(cx: number, cz: number, mx: number, mz: number, random: () => number = Math.random): void {
    const { pos, prev, points, thickness } = this;
    const radius = HAND.crumpleRadius;
    const r2 = radius * radius;
    for (let p = 0; p < points * 3; p += 3) {
      const ex = pos[p] - cx;
      const ez = pos[p + 2] - cz;
      const d2 = ex * ex + ez * ez;
      if (d2 >= r2) continue;
      let w = 1 - Math.sqrt(d2) / radius;
      w *= w;
      // 손이 옮긴 몫은 지난 자리도 함께 옮긴다: 속도가 되지 않고, 바닥 마찰이 손을 붙잡지 않는다
      const ux = (-ex * HAND.crumplePull + mx) * w;
      const uz = (-ez * HAND.crumplePull + mz) * w;
      pos[p] += ux;
      pos[p + 2] += uz;
      prev[p] += ux;
      prev[p + 2] += uz;
      if (pos[p + 1] < thickness + HAND.crumpleLift * w) pos[p + 1] += w * (0.006 + 0.02 * random());
    }
  }

  /**
   * 펴기: 둘레 `radius` 안(0이면 천 전체)의 점을 펼친 자리(`drift`만큼 옮긴)로 `pull`만큼 되돌리고 바닥에 누른다.
   * 닿은 자리의 접힌 기억도 함께 지운다.
   */
  spread(cx: number, cz: number, radius: number, pull: number, drift: readonly [number, number]): void {
    const { pos, prev, rest, points, thickness, touched } = this;
    const r2 = radius * radius;
    for (let p = 0; p < points; p++) {
      const a = p * 3;
      let w = 1;
      if (radius > 0) {
        const ex = pos[a] - cx;
        const ez = pos[a + 2] - cz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= r2) continue;
        w = 1 - Math.sqrt(d2) / radius;
        w *= 2 - w;
      }
      const ux = (rest[a] + drift[0] - pos[a]) * pull * w;
      const uz = (rest[a + 2] + drift[1] - pos[a + 2]) * pull * w;
      pos[a] += ux;
      pos[a + 2] += uz;
      prev[a] += ux;
      prev[a + 2] += uz;
      pos[a + 1] += (thickness - pos[a + 1]) * pull * 1.6 * w;
      touched[p] = pull * w;
    }
    const { ca, length, restLength } = this;
    for (let c = this.bendStart; c < ca.length; c++) {
      const t = touched[ca[c]];
      if (t > 0) length[c] += (restLength[c] - length[c]) * Math.min(1, t * 3);
    }
    touched.fill(0);
  }

  /** 광선이 천에 처음 닿는 자리 (앞뒤 면 모두). 손이 프레임마다 한 번 부른다 */
  raycast(origin: Vec3, direction: Vec3): ClothHit | null {
    const { pos, count: n } = this;
    let best = Infinity;
    const tri = (a: number, b: number, c: number) => {
      const t = rayTriangle(origin, direction, pos, a * 3, b * 3, c * 3);
      if (t !== null && t < best) best = t;
    };
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        if ((i + j) % 2 === 0) {
          tri(a, a + n, a + 1);
          tri(a + 1, a + n, a + n + 1);
        } else {
          tri(a, a + n, a + n + 1);
          tri(a, a + n + 1, a + 1);
        }
      }
    }
    if (best === Infinity) return null;
    return { distance: best, point: [origin[0] + direction[0] * best, origin[1] + direction[1] * best, origin[2] + direction[2] * best] };
  }

  /** 가장 높이 솟은 점의 높이 (테스트·디버그) */
  highest(): number {
    let top = -Infinity;
    for (let p = 1; p < this.pos.length; p += 3) top = Math.max(top, this.pos[p]);
    return top;
  }

  /** 가로·세로 이웃 거리가 쉬는 길이에서 가장 늘어난 비 (테스트: 1 둘레여야 천이 찢어지지 않는다) */
  maxStretch(): number {
    let worst = 0;
    const { pos, ca, cb, restLength, stiffness } = this;
    for (let c = 0; c < this.bendStart; c++) {
      if (stiffness[c] < 1) continue;
      const a = ca[c] * 3;
      const b = cb[c] * 3;
      worst = Math.max(worst, Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]) / restLength[c]);
    }
    return worst;
  }
}

function hashCell(x: number, y: number, z: number, size: number): number {
  return ((Math.imul(x, 92837111) ^ Math.imul(y, 689287499) ^ Math.imul(z, 283923481)) >>> 0) & (size - 1);
}

/** 광선-삼각형 (Möller–Trumbore). 닿으면 거리, 아니면 `null` */
function rayTriangle(o: Vec3, d: Vec3, p: Float32Array, a: number, b: number, c: number): number | null {
  const e1x = p[b] - p[a];
  const e1y = p[b + 1] - p[a + 1];
  const e1z = p[b + 2] - p[a + 2];
  const e2x = p[c] - p[a];
  const e2y = p[c + 1] - p[a + 1];
  const e2z = p[c + 2] - p[a + 2];
  const hx = d[1] * e2z - d[2] * e2y;
  const hy = d[2] * e2x - d[0] * e2z;
  const hz = d[0] * e2y - d[1] * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-12) return null;
  const f = 1 / det;
  const sx = o[0] - p[a];
  const sy = o[1] - p[a + 1];
  const sz = o[2] - p[a + 2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return null;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = f * (d[0] * qx + d[1] * qy + d[2] * qz);
  if (v < 0 || u + v > 1) return null;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  return t > 1e-6 ? t : null;
}
