import { createRandom } from '../../lib/math/random';

/**
 * 메인 페이지 목록에 놓는 "작은 행성"(`?content=planet`)의 그린 미리 보기 (docs/content/home/drawnPreview.md).
 * 메인 페이지는 다른 콘텐츠를 가져오지 않으므로(결정 R5) 색은 작은 행성의 2026-12-21 튜닝 값을 sRGB로 옮겨 적었고
 * (`src/content/planet/tuning.json`), 땅 모양은 진짜 지형이 아니라 씨앗으로 그린 대륙 몇 개다. 수채화 행성처럼
 * 종이색 바탕에 바다 원, 모래톱·풀·숲 띠의 대륙, 나무 점, 작은 마을, 보랏빛 그늘, 구름 뭉게를 겹쳐 칠한다.
 * 그림은 다각형·원 목록이고 캔버스에 칠하는 일은 `drawnPreviews.ts`가 한다. DOM과 three.js를 쓰지 않는다 (테스트에서 그대로 돈다).
 */

type Rgb = readonly [number, number, number];
type Point = readonly [number, number];

/** 작은 행성의 보이는 값 (2026-12-21 `tuning.json`을 sRGB로, 수채화 채도 0.85만큼 차분하게) */
const LOOK = {
  paper: [0.93, 0.9, 0.84] as Rgb,
  seaLight: [0.55, 0.82, 0.8] as Rgb,
  seaDeep: [0.27, 0.45, 0.68] as Rgb,
  sand: [0.92, 0.86, 0.7] as Rgb,
  grass: [0.64, 0.79, 0.55] as Rgb,
  forest: [0.47, 0.65, 0.46] as Rgb,
  rock: [0.72, 0.67, 0.62] as Rgb,
  snow: [0.96, 0.96, 0.97] as Rgb,
  pine: [0.37, 0.6, 0.43] as Rgb,
  leaf: [0.56, 0.76, 0.49] as Rgb,
  wall: [0.95, 0.9, 0.81] as Rgb,
  roofs: [
    [0.85, 0.47, 0.37],
    [0.5, 0.61, 0.81],
    [0.56, 0.7, 0.48],
  ] as const satisfies readonly Rgb[],
  /** 수채화 그림자 물들임 색 */
  shade: [0.42, 0.4, 0.72] as Rgb,
  cloud: [0.99, 0.98, 0.96] as Rgb,
  rim: [0.36, 0.44, 0.6] as Rgb,
};

/** 대륙: 원판 위 자리(가운데에서의 몫 -1~1, 위가 -), 크기(반지름 몫), 모양 씨앗. 마을은 첫 대륙에 둔다 */
const CONTINENTS = [
  { x: -0.18, y: -0.22, size: 0.42, seed: 3, mountain: true },
  { x: 0.42, y: 0.28, size: 0.3, seed: 11, mountain: false },
  { x: -0.55, y: 0.45, size: 0.2, seed: 7, mountain: false },
  { x: 0.5, y: -0.55, size: 0.16, seed: 19, mountain: false },
] as const;

/** 구름 뭉게: 원판 몫 자리와 크기. 몇은 행성 가장자리에 걸친다 */
const CLOUDS = [
  { x: -0.95, y: -0.25, size: 0.16 },
  { x: 0.2, y: -0.72, size: 0.13 },
  { x: 0.86, y: 0.05, size: 0.15 },
  { x: -0.32, y: 0.66, size: 0.12 },
  { x: 0.55, y: 0.78, size: 0.1 },
] as const;

export interface PlanetPolygon {
  readonly points: readonly Point[];
  readonly color: Rgb;
}

export interface PlanetTree {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly kind: 'pine' | 'round';
}

export interface PlanetHouse {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly roof: Rgb;
}

export interface PlanetPuff {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

export interface PlanetPicture {
  readonly width: number;
  readonly height: number;
  readonly look: typeof LOOK;
  /** 행성 원 (캔버스 픽셀) */
  readonly planet: { readonly x: number; readonly y: number; readonly radius: number };
  /** 뒤에서 앞 순서로 칠하는 땅 띠 (원판 밖은 잘린다) */
  readonly lands: readonly PlanetPolygon[];
  readonly trees: readonly PlanetTree[];
  readonly houses: readonly PlanetHouse[];
  /** 구름 뭉게 (원판 밖까지 나올 수 있다) */
  readonly clouds: readonly (readonly PlanetPuff[])[];
}

/** 대륙 둘레: 반지름을 사인 몇 겹으로 흔든 닫힌 선. 원판 가장자리 쪽은 구처럼 납작하게 줄인다 */
function blob(cx: number, cy: number, radius: number, seed: number, scale: number, planetRadius: number): Point[] {
  const random = createRandom(seed);
  const waves = [2, 3, 5].map((k) => ({ k, phase: random() * Math.PI * 2, amount: 0.22 / k + random() * 0.08 }));
  const points: Point[] = [];
  const d = Math.hypot(cx, cy);
  const ux = d > 1e-6 ? cx / d : 1;
  const uy = d > 1e-6 ? cy / d : 0;
  // 정사영 구에서 가장자리 쪽은 반지름 방향으로 줄어든다
  const squash = Math.sqrt(Math.max(0.15, 1 - (d / planetRadius) ** 2));
  const count = 48;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = radius * scale * (1 + waves.reduce((sum, w) => sum + Math.sin(a * w.k + w.phase) * w.amount, 0));
    const ox = Math.cos(a) * r;
    const oy = Math.sin(a) * r;
    const along = ox * ux + oy * uy;
    const across = -ox * uy + oy * ux;
    const squashed = along * squash;
    points.push([cx + squashed * ux - across * uy, cy + squashed * uy + across * ux]);
  }
  return points;
}

/** 점이 다각형 안인가 (짝홀 규칙) */
export function insidePolygon([x, y]: Point, points: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 640 × 480 같은 캔버스 크기의 그림. 행성은 가운데에서 조금 왼쪽 위 (오른쪽 아래는 플레이 버튼 자리) */
export function planetPicture(width: number, height: number): PlanetPicture {
  const radius = height * 0.36;
  const planet = { x: width * 0.47, y: height * 0.48, radius };
  const lands: PlanetPolygon[] = [];
  const trees: PlanetTree[] = [];
  const houses: PlanetHouse[] = [];
  const random = createRandom(505);
  for (const c of CONTINENTS) {
    const cx = planet.x + c.x * radius;
    const cy = planet.y + c.y * radius;
    const size = c.size * radius;
    const local = { x: cx - planet.x, y: cy - planet.y };
    const shape = (scale: number) => blob(local.x, local.y, size, c.seed, scale, radius).map(([x, y]) => [x + planet.x, y + planet.y] as Point);
    const grass = shape(0.84);
    lands.push({ points: shape(1), color: LOOK.sand }, { points: grass, color: LOOK.grass }, { points: shape(0.5), color: LOOK.forest });
    const mountain = c.mountain ? blob(local.x + size * 0.25, local.y - size * 0.15, size * 0.34, c.seed + 1, 1, radius).map(([x, y]) => [x + planet.x, y + planet.y] as Point) : null;
    if (mountain) {
      lands.push({ points: mountain, color: LOOK.rock });
      lands.push({ points: blob(local.x + size * 0.27, local.y - size * 0.18, size * 0.12, c.seed + 2, 1, radius).map(([x, y]) => [x + planet.x, y + planet.y] as Point), color: LOOK.snow });
    }
    // 풀 띠 안쪽에 나무를 흩는다 (마을 자리는 비운다)
    const village = c.mountain ? { x: cx - size * 0.35, y: cy + size * 0.25 } : null;
    const want = Math.round(c.size * 90);
    let placed = 0;
    for (let tries = 0; placed < want && tries < want * 6; tries++) {
      const x = cx + (random() * 2 - 1) * size;
      const y = cy + (random() * 2 - 1) * size;
      if (!insidePolygon([x, y], grass)) continue;
      if (mountain && insidePolygon([x, y], mountain)) continue;
      if (village && Math.hypot(x - village.x, y - village.y) < size * 0.32) continue;
      if (Math.hypot(x - planet.x, y - planet.y) > radius * 0.96) continue;
      trees.push({ x, y, size: radius * (0.022 + random() * 0.012), kind: random() < 0.4 ? 'pine' : 'round' });
      placed++;
    }
    if (village) {
      for (const [dx, dy, s] of [
        [0, 0, 1],
        [0.16, 0.08, 0.85],
        [-0.12, 0.13, 0.9],
      ] as const) {
        houses.push({ x: village.x + dx * size, y: village.y + dy * size, size: radius * 0.075 * s, roof: LOOK.roofs[houses.length % LOOK.roofs.length] });
      }
    }
  }
  // 위에서 아래로 칠하면 앞 나무가 뒤 나무를 가린다
  trees.sort((a, b) => a.y - b.y);
  const clouds = CLOUDS.map((c) => {
    const x = planet.x + c.x * radius;
    const y = planet.y + c.y * radius;
    const s = c.size * radius;
    return [
      { x: x - s * 0.7, y: y + s * 0.15, rx: s * 0.55, ry: s * 0.38 },
      { x, y: y - s * 0.1, rx: s * 0.75, ry: s * 0.52 },
      { x: x + s * 0.75, y: y + s * 0.12, rx: s * 0.5, ry: s * 0.34 },
    ];
  });
  return { width, height, look: LOOK, planet, lands, trees, houses, clouds };
}
