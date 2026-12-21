import { Geometry } from '../../../../lib/geometry';
import { Vector3 } from '../../../../lib/math';
import { gust } from './curtain';
import type { LeafShadow } from './windowMask';

/**
 * 창밖 풍경 (2026-12-13 사용자 요청: 창밖 풍경의 디테일을 3D 오브제로 살린다. 고른 층은 이웃 지붕, 전봇대·전깃줄, 나뭇가지와 잎 그림자).
 * 판 좌표(x 오른쪽, y 안쪽, z 위, 책상 윗면 z = 0, 월드 1 = 9cm)이고 방 묶음(`deskRoom.ts`)에 들어간다. 창 바깥 면은 x = −10.4.
 *
 * 메인 카메라는 창을 비스듬히(방위 약 133~142°, 높이 −18°~+4°) 보므로 보이는 몫은 좁은 쐐기다. 그 쐐기 안에 아래부터
 * 가까운 이웃집 지붕(굴뚝), 불 켜진 창이 있는 건물 두 채(물탱크·안테나), 그 뒤 납작한 건물, 하늘을 가로지르는 전깃줄 세 가닥과 굵은 줄 하나,
 * 위에서 늘어진 잎을 둔다. 전봇대는 화면 오른쪽 끝 밖에 서 있다. 나뭇가지는 창 앞 왼쪽 위에서 뻗어 와,
 * 카메라에 보이는 잎(창 뒤쪽)과 보이지 않는 잎(창 앞쪽, 커튼·벽 뒤)이 있다. 보이지 않는 잎이 책상에, 보이는 잎이 뒤 벽에 그늘을 진다.
 * 자리·크기·칠은 아래 상수, 빛·안개·창 불빛·흔들림은 튜닝 `outside`(창밖)다. 빛을 받는 셰이더는 `shaders/outside.*`(three 길)·`graphics/gpu/homeOutside.ts`(gpu 길).
 * 여기는 three 없는 모양(`lib/geometry`)과 흔들림·잎 그늘 셈이고, 두 길이 함께 쓴다 (docs/plans/webgpuPort/homePort.md H6c).
 */
export const OUTSIDE = {
  /** 땅 높이 (판 좌표 z, 약 9m 아래: 방은 3층쯤이다) */
  ground: -100,
  /**
   * 집: x·y 범위, 처마·용마루 높이, 지붕 꼴(`y`: 용마루가 y를 따라, `x`: x를 따라, `flat`: 평지붕), 벽·지붕 칠 (선형 RGB).
   * 창은 카메라 쪽 두 면(+x, −y)에 칸을 맞춰 낸다.
   */
  houses: [
    { x: [-150, -82], y: [50, 105], eave: -33, ridge: -24, roof: 'y', wall: [0.3, 0.21, 0.2], top: [0.16, 0.1, 0.11] },
    { x: [-165, -112], y: [84, 118], eave: -12, ridge: -12, roof: 'flat', wall: [0.27, 0.23, 0.25], top: [0.15, 0.13, 0.15] },
    { x: [-180, -122], y: [118, 158], eave: -20, ridge: -11, roof: 'x', wall: [0.31, 0.25, 0.21], top: [0.17, 0.1, 0.09] },
    { x: [-205, -178], y: [172, 215], eave: -8, ridge: -8, roof: 'flat', wall: [0.25, 0.22, 0.27], top: [0.14, 0.12, 0.15] },
  ],
  /** 처마가 벽 밖으로 나온 길이 */
  overhang: 2,
  /** 창: 너비·높이, 칸 간격(가로·세로), 처마에서 첫 줄까지, 벽 끝에서 띄움, 유리 칠 */
  windows: { width: 5, height: 6, step: [12, 12], below: 5, margin: 6, glass: [0.05, 0.05, 0.07] },
  /** 굴뚝 (앞집 지붕), 물탱크 (평지붕 건물), 안테나 (용마루 건물): 자리와 칠 */
  chimney: { x: [-125, -121], y: [72, 76], z: [-28, -19], color: [0.25, 0.18, 0.17] },
  tank: { x: -140, y: 100, z: [-12, -5], radius: 4, color: [0.2, 0.24, 0.26] },
  antenna: {
    x: -150,
    y: 138,
    z: [-14, -1],
    bars: [
      [-3, 5],
      [-5.5, 3.5],
    ],
    radius: 0.25,
    color: [0.1, 0.1, 0.1],
  },
  /** 전봇대 (화면 오른쪽 끝 밖), 팔걸이, 건너편 전봇대 자리, 전깃줄 세 가닥(팔걸이에서 옆 자리, 높이), 늘어짐, 굵기 */
  pole: { x: -25.2, y: 22.3, top: 22, radius: 1.3, color: [0.33, 0.31, 0.3], arm: { half: 3.5, z: [7.8, 8.8], color: [0.2, 0.2, 0.2] } },
  wires: {
    far: [-28, -60],
    lines: [
      { dx: -3, z: [9, 9], sag: 3, radius: 0.05 },
      { dx: 0, z: [9.8, 9.8], sag: 3, radius: 0.05 },
      { dx: 3, z: [9, 9], sag: 3, radius: 0.05 },
      { dx: 1.6, z: [4.5, 4], sag: 5, radius: 0.09 },
    ],
    color: [0.04, 0.04, 0.05],
  },
  /**
   * 나뭇가지: 큰 가지 마디(창 앞 왼쪽 위에서 창 뒤쪽으로, 매끈한 곡선으로 잇는다), 밑동 굵기와 끝 굵기 몫, 잔가지(큰 가지 위 자리 0~1, 끝까지의 거리),
   * 잔가지 굵기, 잔가지마다 곁가지 수·길이 몫, 잔가지·곁가지마다 잎 수, 잎(길이·폭, 가운데 접힘, 끝 처짐, 잎자루 길이), 칠.
   * 앞쪽 잔가지는 길게 늘어져 커튼·벽 뒤에서 책상 위로 그늘을 진다.
   */
  branch: {
    limb: [
      [-21, -20, 16],
      [-17, -9, 13.6],
      [-14.5, 0, 12.2],
      [-13, 6, 11.6],
    ],
    radius: 0.2,
    tipRadius: 0.4,
    twigs: [
      { at: 0.12, reach: [1.2, 0.5, -8.5] },
      { at: 0.2, reach: [0.4, 2.4, -7.8] },
      { at: 0.28, reach: [0.9, 1.2, -6.2] },
      { at: 0.36, reach: [-0.8, 1.9, -6.6] },
      { at: 0.44, reach: [0.6, 0.4, -4.6] },
      { at: 0.56, reach: [1.0, -0.8, -1.8] },
      { at: 0.64, reach: [-1.0, 1.4, -1.5] },
      { at: 0.72, reach: [1.4, 0.6, -2.0] },
      { at: 0.8, reach: [-0.6, -1.2, -1.2] },
      { at: 0.88, reach: [1.1, 1.3, -1.6] },
      { at: 0.96, reach: [0.2, 0.9, -0.8] },
    ],
    twigRadius: 0.07,
    sprigs: { count: 2, length: 0.4 },
    leaves: { twig: 12, sprig: 6 },
    leaf: { length: 0.85, width: 0.52, fold: 0.22, curl: 0.12, stalk: 0.18 },
    bark: [0.12, 0.08, 0.06],
    green: [0.09, 0.15, 0.05],
    /** 잎마다 빛깔: 노랗게 바랜 잎, 붉게 물든 잎의 몫과 그 칠 */
    yellow: { share: 0.18, color: [0.2, 0.17, 0.04] },
    red: { share: 0.06, color: [0.22, 0.07, 0.03] },
  },
} as const;

type Vec3 = readonly [number, number, number];

/** 삼각형들을 모아 지오메트리를 만든다 (면마다 정점을 따로 두는 평평한 면, 관 둘레는 고른 법선) */
class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly glow: number[] = [];
  readonly leaf: number[] = [];
  readonly sway: number[] = [];
  /** 잎: 잎자루→끝 0~1, 가운데→가장자리 −1~1. 나무껍질: 길이 쪽 자리와 둘레 몫 + 1 (1 이상이면 껍질). 그 밖은 0 */
  readonly uv: number[] = [];

  vertex(p: Vec3, n: Vec3, color: Vec3, glow = 0, leaf = 0, sway = 0, uv: readonly [number, number] = [0, 0]): void {
    this.position.push(...p);
    this.normal.push(...n);
    this.color.push(...color);
    this.glow.push(glow);
    this.leaf.push(leaf);
    this.sway.push(sway);
    this.uv.push(uv[0], uv[1]);
  }

  get count(): number {
    return this.position.length / 3;
  }

  /**
   * 굽은 점열을 잇는 매끈한 관: 점마다 굵기·칠이 다르고, 고리 축을 앞 고리에서 이어 받아 비틀리지 않는다.
   * 나무껍질 무늬 자리(길이, 둘레 + 1)를 uv에 둔다. 각 마디를 `segment`로 알려 준다 (잎 그늘의 가지 마디).
   */
  smoothTube(points: readonly Vec3[], radii: readonly number[], sides: number, colors: readonly Vec3[], segment?: (a: Vec3, b: Vec3, width: number) => void): void {
    const n = points.length;
    const sub = (a: Vec3, b: Vec3) => new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const tangents = points.map((_, i) => sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]).normalize());
    const [s0] = frame(points[0], points[1]);
    let side = new Vector3(...s0);
    const rings: { p: Vec3; n: Vec3 }[][] = [];
    let along = 0;
    const alongs: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = tangents[i];
      side = side.sub(t.clone().multiplyScalar(side.dot(t))).normalize();
      const up = new Vector3().crossVectors(t, side);
      if (i > 0) along += sub(points[i], points[i - 1]).length();
      alongs.push(along);
      const ring: { p: Vec3; n: Vec3 }[] = [];
      for (let k = 0; k <= sides; k++) {
        const angle = (2 * Math.PI * k) / sides;
        const nx = side.x * Math.cos(angle) + up.x * Math.sin(angle);
        const ny = side.y * Math.cos(angle) + up.y * Math.sin(angle);
        const nz = side.z * Math.cos(angle) + up.z * Math.sin(angle);
        const p = points[i];
        ring.push({ p: [p[0] + nx * radii[i], p[1] + ny * radii[i], p[2] + nz * radii[i]], n: [nx, ny, nz] });
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < n; i++) {
      segment?.(points[i], points[i + 1], radii[i] + radii[i + 1]);
      for (let k = 0; k < sides; k++) {
        const a0 = rings[i][k];
        const a1 = rings[i][k + 1];
        const b0 = rings[i + 1][k];
        const b1 = rings[i + 1][k + 1];
        const ua = alongs[i] / 0.35;
        const ub = alongs[i + 1] / 0.35;
        const c0 = colors[i];
        const c1 = colors[i + 1];
        // 바깥을 보는 돌림: (a0, b1, b0), (a0, a1, b1)
        this.vertex(a0.p, a0.n, c0, 0, 0, 0, [ua, 1 + k / sides]);
        this.vertex(b1.p, b1.n, c1, 0, 0, 0, [ub, 1 + (k + 1) / sides]);
        this.vertex(b0.p, b0.n, c1, 0, 0, 0, [ub, 1 + k / sides]);
        this.vertex(a0.p, a0.n, c0, 0, 0, 0, [ua, 1 + k / sides]);
        this.vertex(a1.p, a1.n, c0, 0, 0, 0, [ua, 1 + (k + 1) / sides]);
        this.vertex(b1.p, b1.n, c1, 0, 0, 0, [ub, 1 + (k + 1) / sides]);
      }
    }
  }

  /** 평평한 삼각형. `inside`를 주면 그 점에서 멀어지는 쪽을 보게 돌림을 맞춘다 */
  tri(a: Vec3, b: Vec3, c: Vec3, color: Vec3, opts: { inside?: Vec3; glow?: number; leaf?: number } = {}): void {
    let n = faceNormal(a, b, c);
    if (opts.inside) {
      const center = [(a[0] + b[0] + c[0]) / 3 - opts.inside[0], (a[1] + b[1] + c[1]) / 3 - opts.inside[1], (a[2] + b[2] + c[2]) / 3 - opts.inside[2]];
      if (n[0] * center[0] + n[1] * center[1] + n[2] * center[2] < 0) {
        [b, c] = [c, b];
        n = [-n[0], -n[1], -n[2]];
      }
    }
    for (const p of [a, b, c]) this.vertex(p, n, color, opts.glow, opts.leaf);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, opts: { inside?: Vec3; glow?: number; leaf?: number } = {}): void {
    this.tri(a, b, c, color, opts);
    this.tri(a, c, d, color, opts);
  }

  /** 축에 맞춘 상자 (윗면과 옆면, 아랫면은 보이지 않아 뺀다) */
  box(x: readonly [number, number], y: readonly [number, number], z: readonly [number, number], color: Vec3): void {
    const inside: Vec3 = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2];
    const p = (i: number, j: number, k: number): Vec3 => [x[i], y[j], z[k]];
    this.quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), color, { inside });
    this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), color, { inside });
    this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), color, { inside });
    this.quad(p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), color, { inside });
    this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), color, { inside });
  }

  /** 점들을 잇는 관 (둘레 `sides`각, 둘레 법선). `sway`는 점마다 전깃줄 출렁임 몫 */
  tube(points: readonly Vec3[], radius: number, sides: number, color: Vec3, sway?: readonly number[]): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      const [s, t] = frame(a, b);
      const ring = (p: Vec3, k: number): [Vec3, Vec3] => {
        const angle = (2 * Math.PI * k) / sides;
        const n: Vec3 = [s[0] * Math.cos(angle) + t[0] * Math.sin(angle), s[1] * Math.cos(angle) + t[1] * Math.sin(angle), s[2] * Math.cos(angle) + t[2] * Math.sin(angle)];
        return [[p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius], n];
      };
      for (let k = 0; k < sides; k++) {
        const [a0, na0] = ring(a, k);
        const [a1, na1] = ring(a, k + 1);
        const [b0, nb0] = ring(b, k);
        const [b1, nb1] = ring(b, k + 1);
        const wa = sway?.[i] ?? 0;
        const wb = sway?.[i + 1] ?? 0;
        // 바깥을 보는 돌림: (a0, b1, b0), (a0, a1, b1)
        this.vertex(a0, na0, color, 0, 0, wa);
        this.vertex(b1, nb1, color, 0, 0, wb);
        this.vertex(b0, nb0, color, 0, 0, wb);
        this.vertex(a0, na0, color, 0, 0, wa);
        this.vertex(a1, na1, color, 0, 0, wa);
        this.vertex(b1, nb1, color, 0, 0, wb);
      }
    }
  }

  geometry(): Geometry {
    const g = new Geometry();
    g.setAttribute('position', new Float32Array(this.position), 3);
    g.setAttribute('normal', new Float32Array(this.normal), 3);
    g.setAttribute('aColor', new Float32Array(this.color), 3);
    g.setAttribute('aGlow', new Float32Array(this.glow), 1);
    g.setAttribute('aLeaf', new Float32Array(this.leaf), 1);
    g.setAttribute('aSway', new Float32Array(this.sway), 1);
    g.setAttribute('aUv', new Float32Array(this.uv), 2);
    return g;
  }
}

function faceNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** a→b 방향에 수직인 두 축 (s × t = a→b 방향) */
function frame(a: Vec3, b: Vec3): [Vec3, Vec3] {
  const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const helper = Math.abs(d.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
  const s = new Vector3().crossVectors(helper, d).normalize();
  const t = new Vector3().crossVectors(d, s).normalize();
  return [
    [s.x, s.y, s.z],
    [t.x, t.y, t.z],
  ];
}

/** 0~1 고른 수를 내는 작은 난수 (자리가 매번 같게) */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type House = (typeof OUTSIDE.houses)[number];

function addHouse(out: Builder, house: House, random: () => number): void {
  const { x, y, eave, ridge, roof, wall, top } = house;
  const ground = OUTSIDE.ground;
  out.box(x, y, [ground, eave], wall);
  const o = OUTSIDE.overhang;
  const inside: Vec3 = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, ground];
  if (roof === 'y') {
    const xm = (x[0] + x[1]) / 2;
    out.quad([x[1] + o, y[0] - o, eave - 1], [x[1] + o, y[1] + o, eave - 1], [xm, y[1] + o, ridge], [xm, y[0] - o, ridge], top, { inside });
    out.quad([x[0] - o, y[1] + o, eave - 1], [x[0] - o, y[0] - o, eave - 1], [xm, y[0] - o, ridge], [xm, y[1] + o, ridge], top, { inside });
    out.tri([x[0], y[0], eave], [x[1], y[0], eave], [xm, y[0], ridge], wall, { inside });
    out.tri([x[0], y[1], eave], [x[1], y[1], eave], [xm, y[1], ridge], wall, { inside });
  } else if (roof === 'x') {
    const ym = (y[0] + y[1]) / 2;
    out.quad([x[0] - o, y[0] - o, eave - 1], [x[1] + o, y[0] - o, eave - 1], [x[1] + o, ym, ridge], [x[0] - o, ym, ridge], top, { inside });
    out.quad([x[1] + o, y[1] + o, eave - 1], [x[0] - o, y[1] + o, eave - 1], [x[0] - o, ym, ridge], [x[1] + o, ym, ridge], top, { inside });
    out.tri([x[1], y[0], eave], [x[1], y[1], eave], [x[1], ym, ridge], wall, { inside });
    out.tri([x[0], y[0], eave], [x[0], y[1], eave], [x[0], ym, ridge], wall, { inside });
  } else {
    // 평지붕: 벽 위에 조금 넓은 난간 판
    out.box([x[0] - 0.5, x[1] + 0.5], [y[0] - 0.5, y[1] + 0.5], [eave, eave + 2], top);
  }
  // 카메라 쪽 두 면(+x, −y)의 창. 시드(0~1)가 켜진 몫보다 작으면 불이 켜진다
  const { width, height, step, below, margin, glass } = OUTSIDE.windows;
  for (const face of ['x', 'y'] as const) {
    const span = face === 'x' ? y : x;
    for (let z = eave - below; z - height > ground + 10; z -= step[1]) {
      for (let s = span[0] + margin; s + width < span[1] - margin + 2; s += step[0]) {
        const glow = 1 + random();
        if (face === 'x') {
          const px = x[1] + 0.1;
          out.quad([px, s, z - height], [px, s + width, z - height], [px, s + width, z], [px, s, z], glass, { inside, glow });
        } else {
          const py = y[0] - 0.1;
          out.quad([s, py, z - height], [s + width, py, z - height], [s + width, py, z], [s, py, z], glass, { inside, glow });
        }
      }
    }
  }
}

/** 늘어진 줄: 양 끝 사이를 `n`칸으로 나누고 가운데가 `sag`만큼 처진다. 출렁임 몫은 가운데가 1 */
export function sagLine(a: Vec3, b: Vec3, sag: number, n = 16): { points: Vec3[]; sway: number[] } {
  const points: Vec3[] = [];
  const sway: number[] = [];
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const bow = 4 * f * (1 - f);
    points.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f - sag * bow]);
    sway.push(bow);
  }
  return { points, sway };
}

/** 지붕·건물·굴뚝·물탱크·안테나·전봇대·전깃줄 (움직이지 않는 것, 전깃줄 출렁임은 셰이더가 한다) */
export function outsideSolidGeometry(): Geometry {
  const out = new Builder();
  const random = seeded(5);
  for (const house of OUTSIDE.houses) addHouse(out, house, random);
  const { chimney, tank, antenna, pole, wires } = OUTSIDE;
  out.box(chimney.x, chimney.y, chimney.z, chimney.color);
  // 물탱크: 둘레 10각 원통과 뚜껑
  const sides = 10;
  for (let k = 0; k < sides; k++) {
    const a0 = (2 * Math.PI * k) / sides;
    const a1 = (2 * Math.PI * (k + 1)) / sides;
    const at = (a: number, z: number): Vec3 => [tank.x + tank.radius * Math.cos(a), tank.y + tank.radius * Math.sin(a), z];
    const inside: Vec3 = [tank.x, tank.y, (tank.z[0] + tank.z[1]) / 2];
    out.quad(at(a0, tank.z[0]), at(a1, tank.z[0]), at(a1, tank.z[1]), at(a0, tank.z[1]), tank.color, { inside });
    out.tri([tank.x, tank.y, tank.z[1]], at(a0, tank.z[1]), at(a1, tank.z[1]), tank.color, { inside: [tank.x, tank.y, tank.z[0]] });
  }
  // 안테나: 기둥과 가로대 두 개 (y를 따라)
  out.tube(
    [
      [antenna.x, antenna.y, antenna.z[0]],
      [antenna.x, antenna.y, antenna.z[1]],
    ],
    antenna.radius,
    5,
    antenna.color,
  );
  for (const [dz, half] of antenna.bars) {
    const z = antenna.z[1] + dz;
    out.tube(
      [
        [antenna.x, antenna.y - half, z],
        [antenna.x, antenna.y + half, z],
      ],
      antenna.radius * 0.8,
      4,
      antenna.color,
    );
  }
  // 전봇대와 팔걸이
  out.tube(
    [
      [pole.x, pole.y, OUTSIDE.ground],
      [pole.x, pole.y, pole.top],
    ],
    pole.radius,
    8,
    pole.color,
  );
  out.box([pole.x - pole.arm.half, pole.x + pole.arm.half], [pole.y - 0.6, pole.y + 0.6], pole.arm.z, pole.arm.color);
  // 전깃줄: 팔걸이에서 건너편 전봇대로
  for (const line of wires.lines) {
    const { points, sway } = sagLine([pole.x + line.dx, pole.y, line.z[0]], [wires.far[0] + line.dx, wires.far[1], line.z[1]], line.sag);
    out.tube(points, line.radius, 4, wires.color, sway);
  }
  return out.geometry();
}

/** 나뭇가지와 잎: 지오메트리와, 움직일 때 쓸 쉬는 자리·흔들림 몫, 잎 그늘에 쓸 잎 테두리·가지 마디 */
export interface BranchGeometry {
  readonly geometry: Geometry;
  /** 정점마다 쉬는 자리 (xyz) */
  readonly rest: Float32Array;
  /** 정점마다 큰 가지 흔들림 몫 (0 밑동 ~ 1 끝) */
  readonly bend: Float32Array;
  /** 정점마다 잎 떨림 몫 (잎자루 0 ~ 잎 끝 1, 잎이 아니면 0)과 잎 시드 */
  readonly flutter: Float32Array;
  readonly leafSeed: Float32Array;
  /** 잎마다 테두리 `leafPoints`점의 정점 번호 (잎자루, 한쪽 가장자리, 끝, 다른 쪽 가장자리 차례), 잎 끝 정점 번호 */
  readonly leafOutline: Uint32Array;
  readonly leafPoints: number;
  readonly leafTips: Uint32Array;
  /** 가지 마디 두 점의 판 좌표와 굵기 (잎 그늘) */
  readonly twigs: Float32Array;
  readonly twigWidth: Float32Array;
}

/** 흔들림·잎 그늘이 읽는 몫 (지오메트리 말고 나머지, 두 길의 짝이 같은 값을 쓴다) */
export type BranchMotion = Omit<BranchGeometry, 'geometry'>;

/** 잎 한 장을 잎자루→끝으로 나눈 칸 수와 칸마다의 자리 (0 잎자루 ~ 1 끝) */
const LEAF_STEPS = [0, 0.14, 0.32, 0.52, 0.72, 0.88, 1];

/** 잎 폭 꼴: 잎자루 쪽이 둥글게 넓어지고 끝으로 뾰족해진다 (가장 넓은 곳 1) */
function leafWidth(s: number): number {
  return Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 0.8) * (1 - 0.15 * s);
}

/** 큰 가지 곡선 (마디를 잇는 캣멀롬) 위 자리 f (0~1) */
function alongLimb(f: number): Vec3 {
  const limb = OUTSIDE.branch.limb;
  const n = limb.length - 1;
  const seg = Math.min(n - 1, Math.floor(f * n));
  const t = f * n - seg;
  const p0 = limb[Math.max(0, seg - 1)];
  const p1 = limb[seg];
  const p2 = limb[seg + 1];
  const p3 = limb[Math.min(n, seg + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  const out: number[] = [];
  for (let k = 0; k < 3; k++) out.push(0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
  return out as unknown as Vec3;
}

/** 세 점 2차 곡선 (가운데 점을 지난다) 위 자리 u와 그 방향 */
function curveThrough(a: Vec3, mid: Vec3, b: Vec3): (u: number) => { p: Vec3; tangent: Vector3 } {
  const c: Vec3 = [2 * mid[0] - (a[0] + b[0]) / 2, 2 * mid[1] - (a[1] + b[1]) / 2, 2 * mid[2] - (a[2] + b[2]) / 2];
  return (u) => {
    const v = 1 - u;
    const p: Vec3 = [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1], v * v * a[2] + 2 * v * u * c[2] + u * u * b[2]];
    const tangent = new Vector3(
      2 * v * (c[0] - a[0]) + 2 * u * (b[0] - c[0]),
      2 * v * (c[1] - a[1]) + 2 * u * (b[1] - c[1]),
      2 * v * (c[2] - a[2]) + 2 * u * (b[2] - c[2]),
    ).normalize();
    return { p, tangent };
  };
}

export function outsideBranchGeometry(): BranchGeometry {
  const { limb, radius, tipRadius, twigs, twigRadius, sprigs, leaves, leaf, bark, green, yellow, red } = OUTSIDE.branch;
  const out = new Builder();
  const random = seeded(11);
  const segments: number[] = [];
  const widths: number[] = [];
  const toShadow = (a: Vec3, b: Vec3, width: number) => {
    segments.push(...a, ...b);
    widths.push(width);
  };
  const barkTone = (): Vec3 => {
    const k = 0.8 + 0.4 * random();
    return [bark[0] * k, bark[1] * k, bark[2] * k];
  };
  const tube = (curve: (u: number) => Vec3, steps: number, r0: number, r1: number, sides: number) => {
    const points: Vec3[] = [];
    const radii: number[] = [];
    const colors: Vec3[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      points.push(curve(u));
      radii.push(r0 + (r1 - r0) * u);
      colors.push(barkTone());
    }
    out.smoothTube(points, radii, sides, colors, toShadow);
  };
  // 큰 가지: 마디를 매끈하게 잇고 끝으로 갈수록 가늘어진다
  tube(alongLimb, (limb.length - 1) * 8, radius, radius * tipRadius, 9);

  const outline: number[] = [];
  const tips: number[] = [];
  const leafRanges: [number, number][] = [];
  const steps = LEAF_STEPS.length - 1;
  const leafPoints = 2 * steps;

  /** 가지 위 자리 `on`(방향 `tangent`)에 잎자루와 잎 한 장. `size`는 잎 크기 몫, `end`면 가지 끝에서 앞으로 난다 */
  const addLeaf = (on: Vec3, tangent: Vector3, size: number, end: boolean) => {
    const pick = random();
    const shade = 0.75 + 0.45 * random();
    const special = pick < red.share ? red.color : pick < red.share + yellow.share ? yellow.color : null;
    const mixAmount = special ? 0.45 + 0.5 * random() : 0;
    const base: Vec3 = special
      ? [green[0] + (special[0] - green[0]) * mixAmount, green[1] + (special[1] - green[1]) * mixAmount, green[2] + (special[2] - green[2]) * mixAmount]
      : [green[0], green[1] * (0.9 + 0.2 * random()), green[2]];
    const color: Vec3 = [base[0] * shade, base[1] * shade, base[2] * shade];
    // 잎자루: 가지에 수직인 쪽으로 조금 아래로
    const angle = random() * 2 * Math.PI;
    const [s0, t0] = frame([0, 0, 0], [tangent.x, tangent.y, tangent.z]);
    const perp = new Vector3(
      s0[0] * Math.cos(angle) + t0[0] * Math.sin(angle),
      s0[1] * Math.cos(angle) + t0[1] * Math.sin(angle),
      s0[2] * Math.cos(angle) + t0[2] * Math.sin(angle),
    );
    const out1 = end ? tangent.clone() : perp.multiplyScalar(0.85).add(tangent.clone().multiplyScalar(0.45));
    out1.add(new Vector3((random() - 0.5) * 0.3, (random() - 0.5) * 0.3, -0.3 - 0.2 * random())).normalize();
    const stalk = leaf.stalk * size * (0.7 + 0.6 * random());
    const stem: Vec3 = [on[0] + out1.x * stalk, on[1] + out1.y * stalk, on[2] + out1.z * stalk];
    const stalkRadius = 0.022 * size;
    out.smoothTube([on, stem], [stalkRadius, stalkRadius * 0.8], 3, [color, color]);
    // 잎 날: 잎자루 방향에서 조금 더 처진다. 잎 면은 대체로 위(하늘)를 보고 잎마다 조금 돌아 있다
    const dir = out1
      .clone()
      .add(new Vector3(0, 0, -0.2))
      .normalize();
    let side = new Vector3().crossVectors(dir, new Vector3(0, 0, 1));
    if (side.lengthSq() < 1e-4) side = new Vector3(1, 0, 0);
    side.normalize().applyAxisAngle(dir, (random() - 0.5) * 1.2);
    let face = new Vector3().crossVectors(side, dir).normalize();
    if (face.z < 0) {
      side.negate();
      face.negate();
    }
    const length = leaf.length * size * (0.8 + 0.4 * random());
    const half = (leaf.width / 2) * size * (0.85 + 0.3 * random());
    const fold = leaf.fold * (0.6 + 0.8 * random());
    const curl = leaf.curl * (0.5 + random());
    // 잎 위 자리 (s 잎자루→끝, t 가운데 0 → 가장자리 ±1): 가장자리는 접혀 내려가고 끝은 처진다
    const at = (s: number, t: number): Vec3 => {
      const w = half * leafWidth(s) * t;
      const drop = fold * Math.abs(w) + curl * length * s * s;
      return [
        stem[0] + dir.x * length * s + side.x * w - face.x * drop,
        stem[1] + dir.y * length * s + side.y * w - face.y * drop,
        stem[2] + dir.z * length * s + side.z * w - face.z * drop,
      ];
    };
    const first = out.count;
    const indexOf = new Map<string, number>();
    const tri = (cells: [number, number][]) => {
      const points = cells.map(([k, t]) => at(LEAF_STEPS[k], t));
      const n = faceNormal(points[0], points[1], points[2]);
      // 잎 앞면(하늘 쪽)을 보도록 돌림을 맞춘다
      const flip = n[0] * face.x + n[1] * face.y + n[2] * face.z < 0;
      const order = flip ? [0, 2, 1] : [0, 1, 2];
      const normal: Vec3 = flip ? [-n[0], -n[1], -n[2]] : n;
      for (const o of order) {
        const [k, t] = cells[o];
        const key = k === 0 || k === steps ? `${k}` : `${k}:${t}`;
        if (!indexOf.has(key)) indexOf.set(key, out.count);
        out.vertex(points[o], normal, color, 0, 1, 0, [LEAF_STEPS[k], t]);
      }
    };
    for (const sign of [1, -1]) {
      tri([
        [0, 0],
        [1, sign],
        [1, 0],
      ]);
      for (let k = 1; k + 1 < steps; k++) {
        tri([
          [k, 0],
          [k, sign],
          [k + 1, sign],
        ]);
        tri([
          [k, 0],
          [k + 1, sign],
          [k + 1, 0],
        ]);
      }
      tri([
        [steps - 1, 0],
        [steps - 1, sign],
        [steps, 0],
      ]);
    }
    // 테두리: 잎자루, 한쪽 가장자리, 끝, 다른 쪽 가장자리 (거꾸로)
    outline.push(indexOf.get('0')!);
    for (let k = 1; k < steps; k++) outline.push(indexOf.get(`${k}:1`)!);
    outline.push(indexOf.get(`${steps}`)!);
    for (let k = steps - 1; k >= 1; k--) outline.push(indexOf.get(`${k}:-1`)!);
    tips.push(indexOf.get(`${steps}`)!);
    leafRanges.push([first, out.count]);
  };

  for (const twig of twigs) {
    const base = alongLimb(twig.at);
    // 잔가지는 가운데가 조금 솟은 곡선이고 끝으로 갈수록 가늘다
    const mid: Vec3 = [base[0] + twig.reach[0] * 0.5 + 0.3, base[1] + twig.reach[1] * 0.5, base[2] + twig.reach[2] * 0.45];
    const end: Vec3 = [base[0] + twig.reach[0], base[1] + twig.reach[1], base[2] + twig.reach[2]];
    const twigCurve = curveThrough(base, mid, end);
    tube((u) => twigCurve(u).p, 6, twigRadius * 1.4, twigRadius * 0.35, 6);
    const reach = Math.hypot(...twig.reach);
    // 곁가지: 잔가지 가운데쯤에서 갈라져 나와 조금 처진다
    const curves: { curve: typeof twigCurve; from: number; count: number }[] = [{ curve: twigCurve, from: 0.45, count: leaves.twig }];
    for (let c = 0; c < sprigs.count; c++) {
      const u = 0.45 + (0.35 * (c + random() * 0.6)) / sprigs.count;
      const { p, tangent } = twigCurve(u);
      const [s0, t0] = frame([0, 0, 0], [tangent.x, tangent.y, tangent.z]);
      const a = random() * 2 * Math.PI;
      const dir = new Vector3(s0[0] * Math.cos(a) + t0[0] * Math.sin(a), s0[1] * Math.cos(a) + t0[1] * Math.sin(a), s0[2] * Math.cos(a) + t0[2] * Math.sin(a))
        .add(tangent.clone().multiplyScalar(0.8))
        .add(new Vector3(0, 0, -0.25))
        .normalize();
      const length = sprigs.length * reach * (0.8 + 0.4 * random());
      const sprigEnd: Vec3 = [p[0] + dir.x * length, p[1] + dir.y * length, p[2] + dir.z * length];
      const sprigMid: Vec3 = [p[0] + dir.x * length * 0.5, p[1] + dir.y * length * 0.5, p[2] + dir.z * length * 0.5 + length * 0.06];
      const sprig = curveThrough(p, sprigMid, sprigEnd);
      tube((v) => sprig(v).p, 3, twigRadius * 0.6, twigRadius * 0.22, 4);
      curves.push({ curve: sprig, from: 0.25, count: leaves.sprig });
    }
    for (const { curve, from, count } of curves) {
      for (let k = 0; k < count; k++) {
        // 마지막 잎은 가지 끝에서 앞으로 나고, 나머지는 뒤쪽에 모인다. 끝 가까운 잎이 조금 작다
        const last = k === count - 1;
        const u = last ? 1 : from + (1 - from) * random();
        const { p, tangent } = curve(u);
        addLeaf(p, tangent, 1.08 - 0.25 * u, last);
      }
    }
  }
  const geometry = out.geometry();
  const position = geometry.getAttribute('position')!.array as Float32Array;
  const uv = geometry.getAttribute('aUv')!.array as Float32Array;
  const rest = new Float32Array(position);
  const count = position.length / 3;
  const bend = new Float32Array(count);
  const flutter = new Float32Array(count);
  const leafSeed = new Float32Array(count);
  const start = limb[0];
  const reachAll = Math.hypot(limb[limb.length - 1][0] - start[0], limb[limb.length - 1][1] - start[1], limb[limb.length - 1][2] - start[2]);
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(rest[i * 3] - start[0], rest[i * 3 + 1] - start[1], rest[i * 3 + 2] - start[2]);
    bend[i] = Math.min(1, d / reachAll) ** 1.5;
  }
  // 잎 떨림: 잎자루는 가만히, 끝과 가장자리가 크게
  for (const [from, to] of leafRanges) {
    const seed = random();
    for (let v = from; v < to; v++) {
      leafSeed[v] = seed;
      flutter[v] = Math.min(1, uv[v * 2] + 0.3 * Math.abs(uv[v * 2 + 1]));
    }
  }
  // 흔들림은 정점 셰이더가 한다 (`outside.ts`의 가지 흔들림, 2026-12-14 사용자 요청: CPU가 매 프레임 정점 2만여 개를 옮기던 것을 GPU로)
  geometry.setAttribute('aBend', bend, 1);
  geometry.setAttribute('aFlutter', flutter, 1);
  geometry.setAttribute('aLeafSeed', leafSeed, 1);
  // WebGPU는 한 그리기에 꼭짓점 버퍼 8개까지라 TSL판은 세 값을 묶은 `aBranch`(굽힘, 떨림, 잎 씨앗)를 읽는다 (GLSL판은 위 셋을 따로 읽는다)
  const packed = new Float32Array(bend.length * 3);
  for (let i = 0; i < bend.length; i++) packed.set([bend[i], flutter[i], leafSeed[i]], i * 3);
  geometry.setAttribute('aBranch', packed, 3);
  return {
    geometry,
    rest,
    bend,
    flutter,
    leafSeed,
    leafOutline: new Uint32Array(outline),
    leafPoints,
    leafTips: new Uint32Array(tips),
    twigs: new Float32Array(segments),
    twigWidth: new Float32Array(widths),
  };
}

/** 시각마다 가지 전체가 함께 받는 흔들림: 바람 세기와 큰 가지 끝이 옮겨 가는 몫 (판 좌표). 정점 셰이더도 같은 값을 받는다 */
export function branchSwayAt(seconds: number, amount: number): { wind: number; x: number; y: number; z: number } {
  const wind = amount * (0.35 + 0.65 * gust(seconds));
  // 큰 가지: 창 쪽(+x)·아래로 천천히 휘었다 돌아온다
  return {
    wind,
    x: wind * 0.35 * Math.sin(seconds * 0.8),
    y: wind * 0.25 * Math.sin(seconds * 0.53 + 1.1),
    z: wind * 0.2 * Math.sin(seconds * 1.1 + 0.4),
  };
}

/**
 * 나뭇가지가 바람에 흔들린 자리 (판 좌표, `rest`와 같은 꼴). 잎은 따로 조금 떤다. 화면의 가지는 정점 셰이더가 같은 식으로 옮기고
 * (`outside.ts`), CPU는 잎 그늘에 쓰는 점만 `only`(정점 번호)로 골라 옮긴다. `only`가 없으면 모든 정점을 옮긴다.
 */
export function swayBranch(branch: BranchMotion, seconds: number, amount: number, out: Float32Array, only?: ArrayLike<number>): void {
  const { rest, bend, flutter, leafSeed } = branch;
  const { wind, x: sx, y: sy, z: sz } = branchSwayAt(seconds, amount);
  const move = (i: number) => {
    const b = bend[i];
    const f = flutter[i] * wind * 0.12 * Math.sin(seconds * (3 + 2 * leafSeed[i]) + leafSeed[i] * 40);
    out[i * 3] = rest[i * 3] + sx * b + f;
    out[i * 3 + 1] = rest[i * 3 + 1] + sy * b + f * 0.6;
    out[i * 3 + 2] = rest[i * 3 + 2] + sz * b + f;
  };
  if (only) for (let k = 0; k < only.length; k++) move(only[k]);
  else for (let i = 0; i < bend.length; i++) move(i);
}

/** 지금 자리의 잎 테두리와 가지 마디를 잎 그늘 꼴로 (가지 마디는 큰 가지 흔들림만 따른다) */
export function leafShadowOf(branch: BranchMotion, position: ArrayLike<number>, opacity: number): LeafShadow {
  const leaves = new Float32Array(branch.leafOutline.length * 3);
  branch.leafOutline.forEach((v, k) => {
    leaves[k * 3] = position[v * 3];
    leaves[k * 3 + 1] = position[v * 3 + 1];
    leaves[k * 3 + 2] = position[v * 3 + 2];
  });
  return { leaves, leafPoints: branch.leafPoints, twigs: branch.twigs, twigWidth: branch.twigWidth, opacity };
}

/** 잎 그늘을 다시 그리는 가장 짧은 간격 (초). 커튼 그늘(`deskCurtain.ts`)과 같다 */
export const LEAF_SHADOW_INTERVAL = 1 / 12;
