import { Geometry, mergeGeometries } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { smooth, tileNoise } from '../deskPaint';

/**
 * 침대 위 천 모양 (2026-12-23 사용자 요청: "이불은 자연스럽게 구겨져 있고, 베개도 반듯하게 놓여 있기보다 배치를 자연스럽게").
 * 천 시뮬레이션 없이 정해진 식으로 짓는다 (매번 같은 모양, 불러올 리소스 없음). three·DOM 없음. 쓰는 곳은 `bed.ts`.
 *
 * - 이불(`duvetGeometry`): 매트리스 위를 덮고 양옆으로 늘어진 한 장의 면. 가로 단면(옆으로 늘어짐 → 둥근 모서리 → 윗면 → 반대편)을 따라
 *   큰 불룩함(잠을 자고 나온 듯 뭉친 곳), 끝이 있는 비스듬한 주름, 옆자락의 세로 주름, 고르지 않은 아랫단을 더한다.
 *   머리 쪽은 비스듬히 접어 넘긴 자락(`foldGeometry`, 안감)이 위에 얹힌다. 창 쪽(왼쪽)으로 조금 끌려가 그쪽 자락이 더 길다.
 * - 베개(`pillowGeometry`): 모서리가 얇아지는 둥근 베개, 가운데가 눌려 파였다. 비스듬히 돌려 놓는 것은 `bed.ts`.
 *
 * 좌표는 침대 그룹 좌표(원점 침대 가운데 바닥, x 오른쪽, y 머리 쪽, z 위). 이불 그림 uv는 가로 단면 길이·세로 길이를 `tile`로 나눈 것이라 줄무늬가 천을 따라 흐른다.
 */
export interface DuvetSpec {
  /** 윗면 반폭(옆자락이 걸리는 x), 윗면 높이, 모서리 반지름 */
  readonly halfWidth: number;
  readonly top: number;
  readonly radius: number;
  /** 발치 끝 y, 머리 쪽 접힌 줄 y (가운데 기준, 비스듬함은 `foldSlant`) */
  readonly foot: number;
  readonly head: number;
  /** 아랫단 높이 (왼쪽·오른쪽 기준) */
  readonly hem: readonly [number, number];
  /** 접힌 줄이 오른쪽으로 갈수록 머리 쪽으로 가는 만큼, 접어 넘긴 자락 길이 (왼쪽·오른쪽) */
  readonly foldSlant: number;
  readonly foldDepth: readonly [number, number];
  /** 주름 무늬 씨앗, 이불 그림 한 장이 덮는 길이 */
  readonly seed: number;
  readonly tile: number;
  /**
   * 같은 주름 위에 겹쳐 덮는 천(담요)일 때: 면이 끝나는 줄(가운데 y와 오른쪽으로 갈수록 머리 쪽으로 가는 만큼)과 밑 천에서 띄운 두께.
   * 주름은 `foot`·`head`·`seed`로 정해지므로 같은 값을 주면 밑 이불과 같은 모양을 따라 얹힌다
   */
  readonly extent?: { readonly y: number; readonly slant: number };
  readonly lift?: number;
  /** 옆자락 주름·벌어짐 배율 (왼쪽·오른쪽). 벽에 붙은 쪽은 작게 해 벽을 뚫지 않는다. 기본 1 */
  readonly sideFold?: readonly [number, number];
}

/** 면 나눔 간격 (월드, 주름이 둥글게 보일 만큼) */
const STEP = 0.16;

/** 가로 단면 위 한 점: 자리 (x, z), 바깥 법선, 윗면에 얼마나 가까운지(0 옆자락 ~ 1 윗면), 윗단에서 내려온 깊이 */
interface Profile {
  x: number;
  z: number;
  nx: number;
  nz: number;
  top: number;
  drop: number;
}

/** 가로 단면: 왼쪽 옆자락(길이 `left`) → 둥근 모서리 → 윗면 → 모서리 → 오른쪽 옆자락. `a`는 왼쪽 아랫단에서 잰 길이 */
function profileAt(a: number, half: number, top: number, r: number, left: number, right: number, flare: readonly [number, number] = [1, 1]): Profile {
  const arc = (Math.PI * r) / 2;
  const flat = 2 * (half - r);
  if (a <= left) {
    const drop = left - a;
    // 아랫단 쪽이 조금 바깥으로 벌어진다
    return { x: -half - 0.22 * flare[0] * (drop / Math.max(left, 0.01)) ** 2, z: top - r - drop, nx: -1, nz: 0, top: 0, drop };
  }
  a -= left;
  if (a <= arc) {
    const t = a / arc;
    const angle = Math.PI - (t * Math.PI) / 2;
    return { x: -half + r + r * Math.cos(angle), z: top - r + r * Math.sin(angle), nx: Math.cos(angle), nz: Math.sin(angle), top: t, drop: 0 };
  }
  a -= arc;
  if (a <= flat) return { x: -half + r + a, z: top, nx: 0, nz: 1, top: 1, drop: 0 };
  a -= flat;
  if (a <= arc) {
    const t = a / arc;
    const angle = Math.PI / 2 - (t * Math.PI) / 2;
    return { x: half - r + r * Math.cos(angle), z: top - r + r * Math.sin(angle), nx: Math.cos(angle), nz: Math.sin(angle), top: 1 - t, drop: 0 };
  }
  const drop = Math.min(a - arc, right);
  return { x: half + 0.22 * flare[1] * (drop / Math.max(right, 0.01)) ** 2, z: top - r - drop, nx: 1, nz: 0, top: 0, drop };
}

/** 끝이 있는 주름 하나: 중심, 방향, 길이, 폭, 높이 */
interface Crease {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly length: number;
  readonly width: number;
  readonly height: number;
}

/** 이불 무늬 (윗면 높이 더하기, 옆자락 주름, 아랫단 흔들림)를 씨앗으로 만든다 */
function rumple(spec: DuvetSpec) {
  const rand = createRandom(spec.seed);
  const span = spec.head - spec.foot;
  const creases: Crease[] = [];
  for (let i = 0; i < 22; i++) {
    const angle = (rand() - 0.5) * 2.2 + (rand() < 0.5 ? 0 : Math.PI / 2);
    creases.push({
      x: (rand() * 2 - 1) * spec.halfWidth * 0.95,
      y: spec.foot + span * (0.08 + rand() * 0.84),
      dx: Math.cos(angle),
      dy: Math.sin(angle),
      length: 1.2 + rand() * 2.6,
      width: 0.18 + rand() * 0.3,
      height: (0.1 + rand() * 0.22) * (rand() < 0.25 ? -0.4 : 1),
    });
  }
  // 뭉친 곳: 가운데보다 창 쪽으로 치우친 긴 덩어리, 무릎 자리, 접힌 줄 앞의 둔덕
  const lumps = [
    { x: -1.3, y: spec.foot + span * 0.52, sx: 2.1, sy: 3.4, h: 0.62 },
    { x: 1.5, y: spec.foot + span * 0.7, sx: 1.5, sy: 2.2, h: 0.4 },
    { x: 0.4, y: spec.head - 1.1, sx: 2.6, sy: 0.9, h: 0.3 },
    { x: -2.6, y: spec.foot + span * 0.3, sx: 1.2, sy: 2.0, h: -0.12 },
  ];
  const noise = tileNoise(spec.seed + 3, 64, 64);
  const fine = tileNoise(spec.seed + 11, 64, 64);
  return {
    /** 윗면에서 법선 쪽으로 더할 높이 */
    top(x: number, y: number): number {
      let h = 0;
      for (const l of lumps) h += l.h * Math.exp(-(((x - l.x) / l.sx) ** 2) - ((y - l.y) / l.sy) ** 2);
      for (const c of creases) {
        const along = (x - c.x) * c.dx + (y - c.y) * c.dy;
        const across = -(x - c.x) * c.dy + (y - c.y) * c.dx;
        h += c.height * Math.exp(-((across / c.width) ** 2) - (along / c.length) ** 4);
      }
      return h + (noise(x * 0.9 + 32, y * 0.9 + 32) - 0.5) * 0.24 + (fine(x * 3.1 + 32, y * 3.1 + 32) - 0.5) * 0.05;
    },
    /** 옆자락에서 법선 쪽으로 더할 높이: 아래로 갈수록 깊은 세로 주름 (`side` −1 왼쪽, 1 오른쪽) */
    side(y: number, drop: number, side: number): number {
      const k = 1.4 + 0.9 * noise(y * 0.35 + side * 7 + 32, 5);
      const depth = 0.08 + 0.34 * smooth(0, 1.6, drop);
      // 바깥쪽으로만 부푼다 (안으로 파이면 옆 레일·매트리스에 박힌다)
      const wave = 0.5 + 0.5 * Math.sin(y * k + side * 1.7 + 2 * noise(y * 0.2 + 40, side * 3 + 20));
      return depth * wave * (0.5 + noise(y * 0.6 + 32, side * 9 + 32));
    },
    /** 아랫단 흔들림 (옆자락 길이에 더한다) */
    hem(y: number, side: number): number {
      return 0.28 * (noise(y * 0.45 + 32, side * 13 + 32) - 0.5) * 2 + 0.12 * Math.sin(y * 1.1 + side);
    },
  };
}

/** 접힌 줄 y (윗면 x에서) */
export const foldLine = (spec: DuvetSpec, x: number): number => spec.head + (spec.foldSlant * x) / spec.halfWidth;

/** 면이 끝나는 줄 y: 겹쳐 덮는 천은 `extent`, 아니면 접힌 줄 */
export const endLine = (spec: DuvetSpec, x: number): number => (spec.extent ? spec.extent.y + (spec.extent.slant * x) / spec.halfWidth : foldLine(spec, x));

/** 격자 면 (가로 `nu`+1 × 세로 `nv`+1 점)을 색인으로 잇는다 */
export function gridGeometry(nu: number, nv: number, point: (i: number, j: number) => { p: readonly number[]; uv: readonly number[] }): Geometry {
  const positions = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uvs = new Float32Array((nu + 1) * (nv + 1) * 2);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const k = j * (nu + 1) + i;
      const { p, uv } = point(i, j);
      positions.set(p, k * 3);
      uvs.set(uv, k * 2);
    }
  const index: number[] = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      index.push(a, b, d, a, d, c);
    }
  const geometry = new Geometry();
  geometry.setAttribute('position', positions, 3);
  geometry.setAttribute('uv', uvs, 2);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 가로 단면 길이 (옆자락 둘 포함) */
const profileLength = (spec: DuvetSpec, left: number, right: number) => left + right + Math.PI * spec.radius + 2 * (spec.halfWidth - spec.radius);

/** 왼쪽 아랫단에서 윗면 가운데까지 길이 (uv 가로 기준점: 줄무늬가 세로마다 어긋나지 않게) */
const toCenter = (spec: DuvetSpec, left: number) => left + (Math.PI * spec.radius) / 2 + (spec.halfWidth - spec.radius);

/** 구겨진 이불 (발치 → 접힌 줄) */
export function duvetGeometry(spec: DuvetSpec): Geometry {
  const shape = rumple(spec);
  const baseLeft = spec.top - spec.radius - spec.hem[0];
  const baseRight = spec.top - spec.radius - spec.hem[1];
  const nu = Math.ceil(profileLength(spec, baseLeft + 0.4, baseRight + 0.4) / STEP);
  const nv = Math.ceil((Math.max(endLine(spec, -spec.halfWidth), endLine(spec, spec.halfWidth)) - spec.foot) / STEP);
  const clampX = (x: number) => Math.max(-spec.halfWidth, Math.min(spec.halfWidth, x));
  const fold = spec.sideFold ?? [1, 1];
  return gridGeometry(nu, nv, (i, j) => {
    const s = i / nu;
    const t = j / nv;
    // 세로 자리는 발치에서 접힌 줄까지 (접힌 줄은 윗면 x에 따라 비스듬하다). 단면 위 x를 알아야 접힌 줄을 알므로 두 번 맞춘다
    let x0 = (s * 2 - 1) * spec.halfWidth;
    let y = spec.foot;
    let left = baseLeft;
    let right = baseRight;
    let a = 0;
    let p = profileAt(0, spec.halfWidth, spec.top, spec.radius, left, right);
    for (let pass = 0; pass < 2; pass++) {
      y = spec.foot + (endLine(spec, clampX(x0)) - spec.foot) * t;
      left = Math.max(0.3, baseLeft + shape.hem(y, -1));
      right = Math.max(0.3, baseRight + shape.hem(y, 1));
      a = s * profileLength(spec, left, right);
      p = profileAt(a, spec.halfWidth, spec.top, spec.radius, left, right, fold);
      x0 = p.x;
    }
    const side = p.x < 0 ? -1 : 1;
    let d = p.top * shape.top(clampX(p.x), y) + (1 - p.top) * shape.side(y, p.drop, side) * fold[side < 0 ? 0 : 1] + (spec.lift ?? 0);
    // 발치 끝은 매트리스 끝으로 둥글게 내려가고, 접힌 줄 바로 앞은 접혀 들어가 조금 낮다
    const footRoll = 1 - smooth(0, 0.7, y - spec.foot);
    d -= smooth(0.85, 1, t) * 0.12;
    const z = p.z + p.nz * d - footRoll * (0.32 + 0.25 * (1 - p.top));
    return { p: [p.x + p.nx * d, y, z], uv: [(a - toCenter(spec, left)) / spec.tile, y / spec.tile] };
  });
}

/** 머리 쪽에 접어 넘긴 자락 (안감이 위): 접힌 줄에서 발치 쪽으로 `foldDepth`만큼, 이불 위에 얹힌다 */
export function foldGeometry(spec: DuvetSpec): Geometry {
  const shape = rumple(spec);
  const thick = 0.2;
  const left = (spec.top - spec.radius - spec.hem[0]) * 0.45;
  const right = (spec.top - spec.radius - spec.hem[1]) * 0.45;
  const length = profileLength(spec, left, right);
  const nu = Math.ceil(length / STEP);
  const nv = Math.ceil(Math.max(...spec.foldDepth) / STEP) + 3;
  return gridGeometry(nu, nv, (i, j) => {
    const a = (i / nu) * length;
    const t = j / nv;
    const sf = spec.sideFold ?? [1, 1];
    const p = profileAt(a, spec.halfWidth, spec.top, spec.radius, left, right, sf);
    const wx = Math.max(-spec.halfWidth, Math.min(spec.halfWidth, p.x));
    const depth = spec.foldDepth[0] + ((spec.foldDepth[1] - spec.foldDepth[0]) * (wx / spec.halfWidth + 1)) / 2;
    const y = foldLine(spec, wx) + 0.08 - t * depth;
    // 접힌 가장자리(t = 0)는 이불 끝에서 둥글게 솟아 자락 위로 이어진다
    const roll = Math.sqrt(Math.max(0, 1 - ((t - 0.14) / 0.14) ** 2)) * 0.1;
    const rise = t < 0.14 ? thick * Math.sin((t / 0.14) * (Math.PI / 2)) + roll : thick;
    // 밑의 이불과 같은 주름을 따라 두께만큼 위에 얹힌다 (이불의 접힌 줄 앞 낮춤만큼은 빼지 않아 늘 떠 있다)
    const d = rise + p.top * shape.top(wx, y) + (1 - p.top) * shape.side(y, p.drop, p.x < 0 ? -1 : 1) * sf[p.x < 0 ? 0 : 1];
    return { p: [p.x + p.nx * d, y, p.z + p.nz * d], uv: [(a - toCenter(spec, left)) / spec.tile, y / spec.tile] };
  });
}

/** 베개 치수: 반폭·반깊이·반높이 (돌리기 전) */
export interface PillowSpec {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly halfHeight: number;
  readonly seed: number;
}

/** `|v|^e`에 부호를 붙인다 */
const signedPow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** 푹신한 베개: 둥근 상자꼴(초타원체)에서 가장자리·모서리가 얇아지고 가운데 윗면이 눌려 파였다. 원점은 베개 가운데 */
export function pillowGeometry(spec: PillowSpec): Geometry {
  const { halfWidth: a, halfDepth: b, halfHeight: c } = spec;
  const noise = tileNoise(spec.seed, 32, 32);
  const nu = 48;
  const nv = 20;
  return gridGeometry(nu, nv, (i, j) => {
    const phi = -Math.PI + (i / nu) * Math.PI * 2;
    const theta = -Math.PI / 2 + (j / nv) * Math.PI;
    const ct = signedPow(Math.cos(theta), 0.55);
    const x = a * ct * signedPow(Math.cos(phi), 0.3);
    const y = b * ct * signedPow(Math.sin(phi), 0.45);
    let z = c * signedPow(Math.sin(theta), 0.65);
    const u = Math.abs(x / a);
    const v = Math.abs(y / b);
    // 가장자리로 갈수록 얇아지고 네 모서리는 더 얇다
    z *= 1 - 0.38 * Math.max(u, v) ** 5 - 0.35 * (u * v) ** 4;
    // 머리가 눌렀던 자리 (윗면 가운데에서 조금 비켜)
    if (z > 0) z -= c * 0.42 * Math.exp(-(((x - 0.35 * a) / (0.45 * a)) ** 2) - (y / (0.6 * b)) ** 2) * (z / c);
    z += (noise(x * 1.3 + 16, y * 1.3 + 16) - 0.5) * 0.08 * Math.sign(z);
    return { p: [x, y, z], uv: [i / nu, j / nv] };
  });
}

/**
 * 이불 윗면 높이 (침대 좌표 x·y → z): 윗면 위에 물건을 얹을 때 쓴다 (`bedItems.ts`). 접힌 줄 앞 낮춤까지 `duvetGeometry`와 같은 셈이다.
 * 윗면 바깥(옆자락)은 다루지 않으므로 매트리스 위 자리에서만 부른다.
 */
export function duvetSurface(spec: DuvetSpec): (x: number, y: number) => number {
  const shape = rumple(spec);
  return (x, y) => {
    const cx = Math.max(-spec.halfWidth, Math.min(spec.halfWidth, x));
    const t = (y - spec.foot) / (foldLine(spec, cx) - spec.foot);
    return spec.top + shape.top(cx, y) - smooth(0.85, 1, t) * 0.12;
  };
}

/** 눕힌 가방 치수: 반길이·반폭, 가장자리(옆판) 높이, 윗면이 가장자리 위로 솟는 높이, 주름 씨앗 */
export interface BagSpec {
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly rim: number;
  readonly dome: number;
  readonly seed: number;
}

/** 둥근 네모 평면꼴의 지름 몫 (0 가운데 ~ 1 가장자리) */
const squircle = (x: number, y: number, a: number, b: number) => (Math.abs(x / a) ** 4 + Math.abs(y / b) ** 4) ** 0.25;

/**
 * 김이 빠진 가방 (2026-12-23 사용자 요청: "가방이 너무 빵빵해"): 바닥은 이불에 납작하게 닿고, 윗면은 낮게 솟되 빈 가운데가 꺼지고
 * 위쪽 끝(+x)은 더 얇게 처지며, 앞주머니 자리만 조금 도톰하고 끝이 있는 주름이 진다. `surface`는 윗면 높이 (지퍼·손잡이를 얹을 때)
 */
export function softBag(spec: BagSpec): { geometry: Geometry; surface: (x: number, y: number) => number } {
  const { halfLength: a, halfWidth: b, rim, dome } = spec;
  const rand = createRandom(spec.seed);
  const creases: Crease[] = [];
  for (let i = 0; i < 9; i++) {
    const angle = Math.PI / 2 + (rand() - 0.5) * 1.4;
    creases.push({ x: (rand() * 2 - 1) * a * 0.8, y: (rand() * 2 - 1) * b * 0.7, dx: Math.cos(angle), dy: Math.sin(angle), length: 0.6 + rand() * 1.2, width: 0.08 + rand() * 0.12, height: (0.04 + rand() * 0.07) * (rand() < 0.4 ? -1 : 1) });
  }
  const noise = tileNoise(spec.seed + 1, 32, 32);
  const lift = (x: number, y: number) => {
    // 빈 가운데가 꺼지고 위쪽 끝은 얇게, 앞주머니(아래쪽 절반) 자리는 도톰하게
    let h = dome * (1 - 0.45 * Math.exp(-(((x - 0.5) / 1.4) ** 2) - (y / (b * 0.7)) ** 2)) * (1 - 0.55 * smooth(a - 1.8, a, x));
    const pocket = smooth(-a + 0.3, -a + 0.8, x) * (1 - smooth(0.2, 0.6, x)) * (1 - smooth(b - 0.75, b - 0.3, Math.abs(y)));
    h += 0.22 * pocket;
    for (const c of creases) {
      const along = (x - c.x) * c.dx + (y - c.y) * c.dy;
      const across = -(x - c.x) * c.dy + (y - c.y) * c.dx;
      h += c.height * Math.exp(-((across / c.width) ** 2) - (along / c.length) ** 4);
    }
    return h + (noise(x * 1.4 + 16, y * 1.4 + 16) - 0.5) * 0.05;
  };
  const surface = (x: number, y: number) => {
    const r = Math.min(1, squircle(x, y, a, b));
    return rim + lift(x, y) * Math.sqrt(Math.max(0, 1 - r ** 6));
  };
  const ns = 16;
  const nt = 72;
  // 위·아래 두 장을 가장자리(s = 1)에서 잇는다. 아래 장은 거의 납작하고 가장자리에서 옆판 높이로 둥글게 오른다
  const sheet = (top: boolean) =>
    gridGeometry(nt, ns, (i, j) => {
      const theta = (i / nt) * Math.PI * 2;
      const s = j / ns;
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      const x = a * s * Math.sign(c) * Math.abs(c) ** 0.5;
      const y = b * s * Math.sign(sn) * Math.abs(sn) ** 0.5 * (top ? 1 : -1);
      const z = top ? surface(x, y) : rim * (1 - Math.sqrt(Math.max(0, 1 - s ** 8)));
      return { p: [x, y, z], uv: [(x / a + 1) / 2, (y / b + 1) / 2] };
    });
  return { geometry: mergeGeometries([sheet(true).toNonIndexed(), sheet(false).toNonIndexed()]), surface };
}

/** 가방 윗면을 따라가는 가는 띠 (지퍼 줄): 점들(x, y)을 잇고 `width`만큼 넓혀 윗면에서 조금 띄운다 */
export function seamStrip(points: readonly (readonly [number, number])[], width: number, surface: (x: number, y: number) => number): Geometry {
  return gridGeometry(points.length - 1, 1, (i, j) => {
    const [x, y] = points[i];
    const [nx, ny] = points[Math.min(points.length - 1, i + 1)];
    const [px, py] = points[Math.max(0, i - 1)];
    const dx = nx - px;
    const dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    const off = (j - 0.5) * width;
    const sx = x - (dy / len) * off;
    const sy = y + (dx / len) * off;
    return { p: [sx, sy, surface(sx, sy) + 0.04], uv: [i / (points.length - 1), j] };
  });
}
