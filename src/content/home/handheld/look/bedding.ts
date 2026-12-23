import { Geometry, mergeGeometries } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { smooth, tileNoise } from '../deskPaint';

/**
 * 침대 위 물건용 천 모양 (이불·담요·베개는 Blender 천 시뮬레이션으로 구운 모델, `beddingModel.ts`).
 * 여기는 가방 몸통(`softBag`)과 지퍼 줄(`seamStrip`)을 짓는다. 정해진 식으로 짓고 (매번 같은 모양, 불러올 리소스 없음) three·DOM 없음.
 */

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
