/**
 * 떨어뜨린 무더기 쌓기 (2026-12-01 사용자 요청). 물건을 하나씩 위에서 떨어뜨렸을 때 놓이는 자리를 구한다.
 * 물리 엔진 없이, 물건마다 아래에 이미 놓인 것(과 책상·받침)의 윗면 높이를 바닥면 여러 점에서 재고,
 * 그 점들을 모두 넘는 바닥 평면 가운데 가운데 높이가 가장 낮은 기울기를 고른다 (무게중심이 가장 낮은 자리 = 중력에 내려앉은 자리).
 * 그래서 다른 물건에 일부만 걸치면 걸친 쪽이 들려 비스듬히 기대고, 다 올라타면 그 위에 판판하게 놓인다.
 *
 * 좌표: 책상 판 위 x·y, 높이 z(책상 0). 물건의 기울기는 돌린 방향(`turn`) 기준 지역 축 u(가로)·v(세로)의 기울기다.
 */

/** 바닥 모양: 직사각형(가로·세로) 또는 원(반지름) */
export type PileShape =
  | { readonly kind: 'box'; readonly width: number; readonly depth: number }
  | { readonly kind: 'disc'; readonly radius: number };

export interface PileItem {
  readonly shape: PileShape;
  /** 두께 */
  readonly thickness: number;
  /** 떨어뜨린 자리 (책상 x·y)와 돌린 각 */
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/** 놓인 자리: 바닥면 가운데 높이(`z`)와 지역 축 기울기(`slopeU`·`slopeV`, 높이/거리) */
export interface PilePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
  readonly slopeU: number;
  readonly slopeV: number;
}

/** 미리 놓인 받침 (예: 잡지). 윗면이 판판한 직사각형이다 */
export interface PileSupport {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly width: number;
  readonly depth: number;
  readonly top: number;
}

/** 기울기를 찾는 범위(높이/거리)와 간격, 바닥면 재는 점 간격 */
export const PILE_SEARCH = { maxSlope: 0.7, step: 0.02, samples: 9 } as const;

interface Surface {
  readonly contains: (u: number, v: number) => boolean;
  readonly x: number;
  readonly y: number;
  readonly cos: number;
  readonly sin: number;
  /** 지역 u·v에서 윗면 높이 */
  readonly top: (u: number, v: number) => number;
}

function local(s: { x: number; y: number; cos: number; sin: number }, px: number, py: number): [number, number] {
  const dx = px - s.x;
  const dy = py - s.y;
  return [dx * s.cos + dy * s.sin, -dx * s.sin + dy * s.cos];
}

function inside(shape: PileShape, u: number, v: number): boolean {
  return shape.kind === 'box'
    ? Math.abs(u) <= shape.width / 2 && Math.abs(v) <= shape.depth / 2
    : u * u + v * v <= shape.radius * shape.radius;
}

/** 바닥면을 재는 지역 점들 (가장자리 포함 격자, 원은 격자에서 원 안 점과 둘레 점) */
export function footprintPoints(shape: PileShape, samples: number = PILE_SEARCH.samples): [number, number][] {
  const points: [number, number][] = [];
  const halfU = shape.kind === 'box' ? shape.width / 2 : shape.radius;
  const halfV = shape.kind === 'box' ? shape.depth / 2 : shape.radius;
  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < samples; j++) {
      const u = -halfU + (2 * halfU * i) / (samples - 1);
      const v = -halfV + (2 * halfV * j) / (samples - 1);
      if (inside(shape, u, v)) points.push([u, v]);
    }
  }
  if (shape.kind === 'disc') {
    const around = samples * 3;
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      points.push([Math.cos(a) * shape.radius, Math.sin(a) * shape.radius]);
    }
  }
  return points;
}

/** 물건 하나를 떨어뜨려 놓인 자리를 구한다 (`surfaces` 위, 책상 높이 0) */
function settle(item: PileItem, surfaces: readonly Surface[]): PilePose {
  const cos = Math.cos(item.turn);
  const sin = Math.sin(item.turn);
  const points = footprintPoints(item.shape).map(([u, v]) => {
    const px = item.x + u * cos - v * sin;
    const py = item.y + u * sin + v * cos;
    let support = 0;
    for (const s of surfaces) {
      const [su, sv] = local(s, px, py);
      if (s.contains(su, sv)) support = Math.max(support, s.top(su, sv));
    }
    return { u, v, support };
  });

  // 바닥 평면 z = c + gu·u + gv·v 가 모든 점의 받침보다 높아야 한다. c는 기울기마다 그 최솟값이고, c가 가장 낮은 기울기를 고른다.
  // c(gu, gv)는 일차식들의 최댓값이라 볼록하다. 같은 높이면 덜 기운 쪽을 고른다.
  // 빠르게 (편집기에서 잡지·게임기·무더기를 끌면 움직일 때마다 다시 쌓는다, docs/tools/abstractView.md "함정·한계"):
  // c는 점들의 최댓값이라 지금 가장 좋은 값을 넘는 점이 하나라도 나오면 그 기울기는 이길 수 없어 바로 버린다.
  // 이웃 기울기는 같은 점이 최댓값이기 쉬우므로 앞 기울기에서 최댓값이던 점부터 본다. 고르는 결과는 모든 점을 다 보는 것과 같다.
  const count = points.length;
  const pu = new Float64Array(count);
  const pv = new Float64Array(count);
  const ps = new Float64Array(count);
  points.forEach((p, k) => {
    pu[k] = p.u;
    pv[k] = p.v;
    ps[k] = p.support;
  });
  let bestC = Infinity;
  let bestU = 0;
  let bestV = 0;
  let hint = 0;
  const { maxSlope, step } = PILE_SEARCH;
  const steps = Math.round(maxSlope / step);
  for (let i = -steps; i <= steps; i++) {
    const gu = i * step;
    for (let j = -steps; j <= steps; j++) {
      const gv = j * step;
      // 이 값을 넘으면 더 낮지도, 같은 높이로 치지도 않는다
      const limit = bestC + 1e-6;
      let c = ps[hint] - gu * pu[hint] - gv * pv[hint];
      if (c > limit) continue;
      let top = hint;
      for (let k = 0; k < count; k++) {
        const value = ps[k] - gu * pu[k] - gv * pv[k];
        if (value > c) {
          c = value;
          top = k;
          if (c > limit) break;
        }
      }
      hint = top;
      if (c > limit) continue;
      const tilt = gu * gu + gv * gv;
      if (c < bestC - 1e-6 || tilt < bestU * bestU + bestV * bestV) {
        bestC = c;
        bestU = gu;
        bestV = gv;
      }
    }
  }
  return { x: item.x, y: item.y, z: bestC, turn: item.turn, slopeU: bestU, slopeV: bestV };
}

/** 물건들을 주어진 차례로 떨어뜨려 놓인 자리를 구한다 */
export function dropPile(items: readonly PileItem[], supports: readonly PileSupport[] = []): PilePose[] {
  const surfaces: Surface[] = supports.map((s) => ({
    x: s.x,
    y: s.y,
    cos: Math.cos(s.turn),
    sin: Math.sin(s.turn),
    contains: (u, v) => Math.abs(u) <= s.width / 2 && Math.abs(v) <= s.depth / 2,
    top: () => s.top,
  }));
  const poses: PilePose[] = [];
  for (const item of items) {
    const pose = settle(item, surfaces);
    poses.push(pose);
    // 윗면: 기울어진 바닥면에서 면에 수직으로 두께만큼 위 (연직 높이로는 두께 × √(1 + 기울기²))
    const lift = item.thickness * Math.sqrt(1 + pose.slopeU ** 2 + pose.slopeV ** 2);
    surfaces.push({
      x: pose.x,
      y: pose.y,
      cos: Math.cos(pose.turn),
      sin: Math.sin(pose.turn),
      contains: (u, v) => inside(item.shape, u, v),
      top: (u, v) => pose.z + lift + pose.slopeU * u + pose.slopeV * v,
    });
  }
  return poses;
}
