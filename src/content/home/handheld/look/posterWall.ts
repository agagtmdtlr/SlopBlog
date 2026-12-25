import { Geometry, mergeGeometries } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { finishMaterial, textureOf } from './studentDesk';

/**
 * 침대 쪽 벽에 덕지덕지 붙인 포스터 무더기 (2026-12-23 사용자 요청: "침대 쪽 벽에는 수십장의 포스터가 덕지덕지 붙어 있으면 좋겠어").
 * 크기가 제각각인 종이 포스터·전단 수십 장이 조금씩 기울어 서로 겹친다. 그림은 지어낸 것이다: 노을 줄무늬 해, 바우하우스풍 도형, 망점,
 * 지어낸 공연 이름을 큼직하게 쓴 공연 포스터, 픽셀 그림, 고리 행성, 레트로 바둑판 땅, 사진, 큰 숫자, 오려 붙인 도형, 색 견본, 야자수 실루엣.
 * 실제 밴드·영화·회사 이름이나 로고는 쓰지 않는다 (docs/rules.md "컨셉"). 리소스 없음.
 *
 * 그림은 한 장의 아틀라스(칸마다 포스터 하나)에 그리고, 모든 포스터를 한 메시로 합쳐 그리기 호출은 무더기마다 하나다. 그림자는 받기만 한다.
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 무더기 가운데 벽면, x 벽을 볼 때 오른쪽, y 위, z 벽에서 방 쪽 (`poster.ts`와 같다).
 * 무더기가 차지하는 넓이와 씨앗은 배치 이름으로 고른다 (`POSTER_WALLS`).
 */
export const POSTER_WALL = {
  /** 아틀라스: 칸 수(가로 × 세로), 칸 하나 크기(px, 세로가 긴 3 : 4) */
  grid: [8, 6] as const,
  cell: [256, 341] as const,
  /** 포스터 크기 (가로 × 세로, 월드): 전단, A4, A3, A2, 레코드 판 사각, 가로 A3. 뒤 수는 고를 무게 */
  sizes: [
    [1.7, 2.4, 0],
    [2.3, 3.3, 4],
    [3.3, 4.7, 4],
    [4.6, 6.4, 1.5],
    [3.4, 3.4, 1.5],
    [4.7, 3.3, 2],
  ] as const,
  /** 기본 무더기 칸 간격 (가로·세로, 월드). 포스터가 이보다 커서 겹친다 */
  pitch: [4.4, 5.4] as const,
  /** 기울기 한계 (rad), 벽에서 띄운 거리와 장마다 더 띄우는 거리 (겹친 순서대로 앞에 온다) */
  tilt: 0.04,
  gap: 0.012,
  layer: 0.0022,
  /** 들뜬 모서리 높이 한계 */
  curl: 0.09,
  /** 코팅 없는 종이의 거칠기, 방 빛 배율 (벽지보다 조금 더 받아 저녁 방에서도 그림이 읽히게) */
  roughness: 0.62,
  fill: 2,
  /** 아틀라스 그림 씨앗 (두 무더기가 한 장을 함께 쓴다) */
  atlasSeed: 1996,
} as const;

/** 배치 이름 → 무더기 넓이(가로·세로)와 씨앗. 없는 이름은 `default` */
export const POSTER_WALLS: Readonly<Record<string, { readonly width: number; readonly height: number; readonly seed: number; readonly space: 'wall' | 'rightWall' }>> = {
  posterWallSide: { width: 16.4, height: 15, seed: 501, space: 'rightWall' },
  /** 뒤 벽 선반 아래 (베개 위부터 선반 밑까지)와 선반 위 (테이프 위부터 천장 밑까지) */
  posterWallBackLow: { width: 5.2, height: 7.0, seed: 711, space: 'wall' },
  posterWallBackHigh: { width: 10.4, height: 5.0, seed: 919, space: 'wall' },
  default: { width: 9, height: 9, seed: 97, space: 'rightWall' },
};

/**
 * 무더기가 붙는 벽 (배치 이름으로 고른다). 종류 표(`DESK_PLACES`)는 오른쪽 벽 하나만 알아 뒤 벽 무더기 둘이 오른쪽 벽의 침대 발치 쪽
 * (카메라 밖)에 붙어 있었다. 2026-12-23 사용자 요청(벽의 어색한 빈 곳)으로 뒤 벽에 제대로 붙인다.
 */
export const posterWallSpace = (id: string): 'wall' | 'rightWall' => (POSTER_WALLS[id] ?? POSTER_WALLS.default).space;

/** 포스터 한 장 자리: 가운데(무더기 좌표), 크기, 기울기, 아틀라스 칸, 칸을 가로로 눕혀 쓰는지, 들뜬 모서리(0~3)와 높이 */
export interface PosterSlot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly turn: number;
  readonly cell: number;
  readonly sideways: boolean;
  readonly corner: number;
  readonly curl: number;
}

/** 기운 사각형의 반폭·반높이 (축에 맞춘 상자) */
const reach = (w: number, h: number, turn: number): [number, number] => {
  const c = Math.abs(Math.cos(turn));
  const s = Math.abs(Math.sin(turn));
  return [(w * c + h * s) / 2, (w * s + h * c) / 2];
};

/**
 * 무더기 배치 (DOM 없음): 칸 간격마다 큰 포스터를 조금씩 비켜 놓고, 그 위에 작은 전단을 흩어 붙인다.
 * 모든 장은 무더기 넓이(`width` × `height`, 가운데가 원점) 안에 들어간다. 앞의 것이 먼저(뒤에) 붙는다.
 */
export function posterWallLayout(width: number, height: number, seed: number): PosterSlot[] {
  const rand = createRandom(seed);
  const { sizes, pitch, tilt } = POSTER_WALL;
  const cells = POSTER_WALL.grid[0] * POSTER_WALL.grid[1];
  const total = sizes.reduce((sum, s) => sum + s[2], 0);
  const pickSize = (smallOnly: boolean) => {
    if (smallOnly) return sizes[rand() < 0.6 ? 0 : 1];
    let r = rand() * total;
    for (const s of sizes) if ((r -= s[2]) <= 0) return s;
    return sizes[1];
  };
  const out: PosterSlot[] = [];
  let lastCell = -1;
  const add = (cx: number, cy: number, smallOnly: boolean) => {
    const [w0, h0] = pickSize(smallOnly);
    // 무더기보다 크면 줄인다
    const shrink = Math.min(1, (width * 0.9) / w0, (height * 0.9) / h0);
    const w = w0 * shrink;
    const h = h0 * shrink;
    const turn = (rand() * 2 - 1) * tilt * (rand() < 0.2 ? 1.6 : 1);
    const [rx, ry] = reach(w, h, turn);
    const x = Math.max(-width / 2 + rx, Math.min(width / 2 - rx, cx));
    const y = Math.max(-height / 2 + ry, Math.min(height / 2 - ry, cy));
    // 이웃한 장이 같은 그림이 되지 않게 고른다
    let cell = Math.floor(rand() * cells);
    if (cell === lastCell) cell = (cell + 1 + Math.floor(rand() * (cells - 1))) % cells;
    lastCell = cell;
    out.push({ x, y, width: w, height: h, turn, cell, sideways: w > h * 1.05, corner: Math.floor(rand() * 4), curl: rand() * POSTER_WALL.curl });
  };
  const cols = Math.max(1, Math.round(width / pitch[0]));
  const rows = Math.max(1, Math.round(height / pitch[1]));
  const order: [number, number][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) order.push([c, r]);
  // 붙인 차례를 섞어 겹침이 칸 차례를 따르지 않게
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const [c, r] of order) {
    const cx = -width / 2 + ((c + 0.5) / cols) * width + (rand() - 0.5) * pitch[0] * 0.5;
    const cy = -height / 2 + ((r + 0.5) / rows) * height + (rand() - 0.5) * pitch[1] * 0.4;
    add(cx, cy, false);
  }
  // 위에 덧붙인 전단·작은 포스터
  // 2026-12-25 사용자 요청(벽에 스티커가 너무 많다): 작은 전단을 덧붙이지 않는다
  const extra = 0;
  for (let i = 0; i < extra; i++) add((rand() - 0.5) * width, (rand() - 0.5) * height, true);
  return out;
}

/**
 * 아틀라스 한 장(2048²)을 입힌 종이 재질 (처음 쓸 때 그린다). 무더기들과 작은 액자(`frames.ts`)가 함께 쓴다.
 * 같은 그림이 여러 벽에 섞여 나와도 칸 고르기가 다르다
 */
let paper: Material | null = null;
export const posterPaper = (): Material =>
  (paper ??= finishMaterial({ map: textureOf(drawPosterAtlas(POSTER_WALL.atlasSeed)), roughness: POSTER_WALL.roughness, surface: SURFACE_KINDS.paper, boost: 1, fill: POSTER_WALL.fill }));

/** 무더기 하나 (scene 노드, 메시 하나). `id`는 배치 이름 (`POSTER_WALLS`에서 넓이·씨앗을 고른다) */
export function posterWallNode(id: string): Node {
  const area = POSTER_WALLS[id] ?? POSTER_WALLS.default;
  const slots = posterWallLayout(area.width, area.height, area.seed);
  const mesh = new Mesh(posterWallGeometry(slots), posterPaper());
  mesh.name = 'posterWall';
  mesh.receiveShadow = true;
  const group = new Node(id);
  group.add(mesh);
  return group;
}

/** 아틀라스 칸의 uv 범위 (u 왼쪽 → 오른쪽, v 아래 → 위) */
export function posterCellUv(cell: number): [number, number, number, number] {
  const [cols, rows] = POSTER_WALL.grid;
  const c = cell % cols;
  const r = Math.floor(cell / cols);
  // 칸 가장자리 한 줄은 이웃 칸이 번지지 않게 조금 안쪽부터
  const inset = 0.004;
  return [c / cols + inset, 1 - (r + 1) / rows + inset, (c + 1) / cols - inset, 1 - r / rows - inset];
}

/** 무더기 메시: 장마다 3 × 3 점 판, 겹친 차례대로 조금씩 앞으로, 한 모서리가 들떴다 */
export function posterWallGeometry(slots: readonly PosterSlot[]): Geometry {
  const parts = slots.map((slot, index) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const [u0, v0, u1, v1] = posterCellUv(slot.cell);
    const z0 = POSTER_WALL.gap + index * POSTER_WALL.layer;
    const cornerU = slot.corner % 2;
    const cornerV = slot.corner >> 1;
    const c = Math.cos(slot.turn);
    const s = Math.sin(slot.turn);
    for (let j = 0; j <= 2; j++)
      for (let i = 0; i <= 2; i++) {
        const fu = i / 2;
        const fv = j / 2;
        const lx = (fu - 0.5) * slot.width;
        const ly = (fv - 0.5) * slot.height;
        const lift = fu === cornerU && fv === cornerV ? slot.curl : 0;
        positions.push(slot.x + lx * c - ly * s, slot.y + lx * s + ly * c, z0 + lift);
        // 가로로 긴 장은 세로 칸을 눕혀 쓴다
        const [a, b] = slot.sideways ? [fv, 1 - fu] : [fu, fv];
        uvs.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
      }
    const index3: number[] = [];
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const a = j * 3 + i;
        index3.push(a, a + 1, a + 4, a, a + 4, a + 3);
      }
    const geometry = new Geometry();
    geometry.setAttribute('position', new Float32Array(positions), 3);
    geometry.setAttribute('uv', new Float32Array(uvs), 2);
    geometry.setIndex(index3);
    geometry.computeVertexNormals();
    return geometry.toNonIndexed();
  });
  return mergeGeometries(parts);
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 저녁 방에 어울리는 바랜 색 묶음 (바탕, 주색, 보조색, 강조, 글자) */
const PALETTES: readonly (readonly string[])[] = [
  ['#efe3c8', '#d9643a', '#2f5d6b', '#e8b04a', '#2a2622'],
  ['#1f2a44', '#f0a55a', '#e0624e', '#f3e2b8', '#f6efe0'],
  ['#e9d9bf', '#7a2e3a', '#c79238', '#3d6b5a', '#2b2320'],
  ['#2d3b33', '#e9c46a', '#f4a261', '#e76f51', '#f1e9d6'],
  ['#f2e8d5', '#3a6ea5', '#e94f37', '#f6c445', '#1d1d1d'],
  ['#3b2a3f', '#f28f6b', '#ffd88a', '#7fc8b8', '#fbeee0'],
  ['#d8c7a8', '#4b6b8a', '#a8553a', '#e7d08c', '#28251f'],
  ['#14213d', '#fca311', '#e5e5e5', '#9b2226', '#ffffff'],
];

/** 지어낸 공연·행사 이름 (실제 이름을 따라 하지 않는다) */
const GIG_WORDS: readonly (readonly [string, string])[] = [
  ['TAPE', 'HISS'],
  ['LOW TIDE', 'CLUB'],
  ['MOTH &', 'LAMP'],
  ['SLOW', 'SIGNAL'],
  ['DUSK', 'RADIO'],
  ['VELVET', 'STATIC'],
  ['ORANGE', 'HOUR'],
  ['QUIET', 'PALMS'],
  ['ROOF', 'PARTY'],
  ['SODA', 'SUMMER'],
  ['B-SIDE', 'NIGHT'],
  ['STAY', 'UP LATE'],
];
const BIG_MARKS: readonly string[] = ['96', '07', 'LP', 'B-SIDE', 'HI-FI', '33⅓', 'SIDE A', 'NO. 9'];

/** 포스터 아틀라스 한 장: 칸마다 그림 종류와 색을 바꿔 그린 뒤 바랜 종이 느낌과 테이프를 얹는다 */
export function drawPosterAtlas(seed: number): HTMLCanvasElement {
  const [cols, rows] = POSTER_WALL.grid;
  const [cw, ch] = POSTER_WALL.cell;
  const canvas = newCanvas(cols * cw, rows * ch);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const rand = createRandom(seed);
  const kinds = [sunsetSun, bauhaus, halftone, gig, pixelArt, planet, gridFloor, photo, bigMark, cutouts, swatches, palms];
  for (let cell = 0; cell < cols * rows; cell++) {
    const box: Box = { x: (cell % cols) * cw, y: Math.floor(cell / cols) * ch, w: cw, h: ch };
    const palette = PALETTES[Math.floor(rand() * PALETTES.length)];
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    // 흰 여백이 있는 것과 꽉 찬 것을 섞는다
    const margin = rand() < 0.45 ? Math.round(box.w * 0.06) : 0;
    g.fillStyle = '#efe6d2';
    g.fillRect(box.x, box.y, box.w, box.h);
    const art: Box = { x: box.x + margin, y: box.y + margin, w: box.w - 2 * margin, h: box.h - 2 * margin };
    g.save();
    g.beginPath();
    g.rect(art.x, art.y, art.w, art.h);
    g.clip();
    kinds[(cell + Math.floor(rand() * 3)) % kinds.length](g, art, palette, rand);
    g.restore();
    weather(g, box, rand);
    g.restore();
  }
  return canvas;
}

/** 노을 줄무늬 해: 위아래로 번지는 하늘, 가로로 잘린 해, 바다와 수평선 */
function sunsetSun(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  const sky = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  sky.addColorStop(0, p[0] === '#efe3c8' ? '#2b2d4f' : p[0]);
  sky.addColorStop(0.55, p[1]);
  sky.addColorStop(1, p[2]);
  g.fillStyle = sky;
  g.fillRect(b.x, b.y, b.w, b.h);
  const cx = b.x + b.w * (0.4 + rand() * 0.2);
  const cy = b.y + b.h * 0.5;
  const r = b.w * 0.3;
  g.fillStyle = p[3];
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = p[1];
  for (let i = 0; i < 6; i++) g.fillRect(b.x, cy + r * (0.1 + i * 0.16), b.w, 2 + i * 1.6);
  g.fillStyle = p[2];
  g.fillRect(b.x, b.y + b.h * 0.66, b.w, b.h * 0.34);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  for (let i = 0; i < 9; i++) g.fillRect(cx - r * (0.2 + rand() * 0.6), b.y + b.h * (0.69 + i * 0.03), r * (0.4 + rand() * 0.8), 2);
}

/** 바우하우스풍: 큰 원, 반원, 막대 */
function bauhaus(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0];
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = p[1];
  g.beginPath();
  g.arc(b.x + b.w * (0.3 + rand() * 0.4), b.y + b.h * 0.35, b.w * 0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = p[2];
  g.beginPath();
  g.arc(b.x + b.w * 0.5, b.y + b.h * 0.75, b.w * 0.42, Math.PI, 0);
  g.fill();
  g.fillStyle = p[3];
  g.fillRect(b.x + b.w * 0.08, b.y + b.h * (0.55 + rand() * 0.1), b.w * 0.84, b.h * 0.05);
  g.fillStyle = p[4];
  g.fillRect(b.x + b.w * (0.1 + rand() * 0.6), b.y + b.h * 0.08, b.w * 0.06, b.h * 0.5);
  stripText(g, b, p[4], rand);
}

/** 망점: 가운데가 큰 점으로 이루어진 둥근 그러데이션 */
function halftone(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0];
  g.fillRect(b.x, b.y, b.w, b.h);
  const cx = b.x + b.w * (0.35 + rand() * 0.3);
  const cy = b.y + b.h * (0.35 + rand() * 0.3);
  const step = 10;
  g.fillStyle = p[1];
  for (let y = b.y; y < b.y + b.h; y += step)
    for (let x = b.x + ((y / step) % 2) * (step / 2); x < b.x + b.w; x += step) {
      const d = Math.hypot(x - cx, y - cy) / (b.w * 0.75);
      const r = Math.max(0, (1 - d) * step * 0.55);
      if (r < 0.4) continue;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  g.fillStyle = p[3];
  g.fillRect(b.x, b.y + b.h * 0.84, b.w, b.h * 0.16);
  stripText(g, { x: b.x, y: b.y + b.h * 0.84, w: b.w, h: b.h * 0.16 }, p[4], rand);
}

/** 공연 포스터: 지어낸 이름 두 줄을 큼직하게, 아래 날짜 자리와 색 띠 */
function gig(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[1];
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = p[2];
  g.fillRect(b.x, b.y + b.h * 0.62, b.w, b.h * 0.38);
  const [a, c] = GIG_WORDS[Math.floor(rand() * GIG_WORDS.length)];
  g.fillStyle = p[3];
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  fitText(g, a, b.x + b.w / 2, b.y + b.h * 0.3, b.w * 0.86, b.h * 0.2, '900', 'Impact, "Arial Black", sans-serif');
  g.fillStyle = p[4];
  fitText(g, c, b.x + b.w / 2, b.y + b.h * 0.55, b.w * 0.86, b.h * 0.2, '900', 'Impact, "Arial Black", sans-serif');
  g.fillStyle = p[0];
  g.font = `bold ${Math.round(b.h * 0.05)}px "Courier New", monospace`;
  g.fillText(`${['FRI', 'SAT', 'SUN'][Math.floor(rand() * 3)]} ${1 + Math.floor(rand() * 28)} · 8PM`, b.x + b.w / 2, b.y + b.h * 0.72);
  stripText(g, { x: b.x, y: b.y + b.h * 0.78, w: b.w, h: b.h * 0.18 }, p[0], rand);
}

/** 픽셀 그림: 지어낸 작은 로켓·하트·고양이 얼굴 가운데 하나를 큰 픽셀로 */
function pixelArt(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0] === '#1f2a44' || p[0] === '#14213d' ? p[0] : '#1c1b22';
  g.fillRect(b.x, b.y, b.w, b.h);
  const sprites = [
    ['..1..', '.111.', '.121.', '.111.', '11111', '1.3.1', '..3..'],
    ['.1.1.', '11111', '11111', '.111.', '..1..'],
    ['1...1', '11111', '12121', '11111', '.131.', '.111.'],
  ];
  const sprite = sprites[Math.floor(rand() * sprites.length)];
  const px = Math.floor((b.w * 0.6) / sprite[0].length);
  const ox = b.x + (b.w - px * sprite[0].length) / 2;
  const oy = b.y + b.h * 0.42 - (px * sprite.length) / 2;
  const colors: Record<string, string> = { '1': p[1], '2': p[3], '3': p[2] };
  sprite.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      g.fillStyle = colors[ch];
      g.fillRect(ox + i * px, oy + j * px, px - 1, px - 1);
    }),
  );
  g.fillStyle = p[3];
  for (let i = 0; i < 40; i++) g.fillRect(b.x + rand() * b.w, b.y + rand() * b.h * 0.25, 2, 2);
  g.fillStyle = p[4];
  g.textAlign = 'center';
  g.font = `bold ${Math.round(b.h * 0.06)}px "Courier New", monospace`;
  g.fillText(rand() < 0.5 ? 'PRESS START' : 'INSERT COIN', b.x + b.w / 2, b.y + b.h * 0.86);
}

/** 고리 행성과 별 */
function planet(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  const space = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  space.addColorStop(0, '#0d1022');
  space.addColorStop(1, '#2a1f3d');
  g.fillStyle = space;
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = '#f6efe0';
  for (let i = 0; i < 70; i++) g.fillRect(b.x + rand() * b.w, b.y + rand() * b.h, rand() < 0.15 ? 2 : 1, rand() < 0.15 ? 2 : 1);
  const cx = b.x + b.w * 0.5;
  const cy = b.y + b.h * 0.45;
  const r = b.w * 0.24;
  const body = g.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
  body.addColorStop(0, p[3]);
  body.addColorStop(1, p[1]);
  g.fillStyle = body;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = p[2] === '#1d1d1d' ? p[3] : p[2];
  g.lineWidth = 6;
  g.beginPath();
  g.ellipse(cx, cy, r * 1.8, r * 0.45, -0.3, 0, Math.PI * 2);
  g.stroke();
}

/** 레트로 바둑판 땅과 해 */
function gridFloor(g: Ctx, b: Box, p: readonly string[]): void {
  const sky = g.createLinearGradient(0, b.y, 0, b.y + b.h * 0.6);
  sky.addColorStop(0, '#1b1530');
  sky.addColorStop(1, p[1]);
  g.fillStyle = sky;
  g.fillRect(b.x, b.y, b.w, b.h);
  const horizon = b.y + b.h * 0.58;
  g.fillStyle = p[3];
  g.beginPath();
  g.arc(b.x + b.w / 2, horizon, b.w * 0.26, Math.PI, 0);
  g.fill();
  g.fillStyle = '#16122a';
  g.fillRect(b.x, horizon, b.w, b.h - (horizon - b.y));
  g.strokeStyle = p[2] === '#1d1d1d' ? p[1] : p[2];
  g.lineWidth = 2;
  for (let i = 1; i < 9; i++) {
    const y = horizon + (b.h - (horizon - b.y)) * (i / 9) ** 1.8;
    g.beginPath();
    g.moveTo(b.x, y);
    g.lineTo(b.x + b.w, y);
    g.stroke();
  }
  for (let i = -6; i <= 6; i++) {
    g.beginPath();
    g.moveTo(b.x + b.w / 2 + i * 6, horizon);
    g.lineTo(b.x + b.w / 2 + i * b.w * 0.22, b.y + b.h);
    g.stroke();
  }
}

/** 흰 테 사진 (풍경 그러데이션과 언덕) */
function photo(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = '#f4f0e6';
  g.fillRect(b.x, b.y, b.w, b.h);
  const m = b.w * 0.08;
  const pic: Box = { x: b.x + m, y: b.y + m, w: b.w - 2 * m, h: b.h * 0.72 };
  const sky = g.createLinearGradient(0, pic.y, 0, pic.y + pic.h);
  sky.addColorStop(0, p[2]);
  sky.addColorStop(0.6, p[3]);
  sky.addColorStop(1, p[1]);
  g.fillStyle = sky;
  g.fillRect(pic.x, pic.y, pic.w, pic.h);
  g.fillStyle = 'rgba(30, 24, 20, 0.75)';
  g.beginPath();
  g.moveTo(pic.x, pic.y + pic.h);
  for (let i = 0; i <= 8; i++) g.lineTo(pic.x + (pic.w * i) / 8, pic.y + pic.h * (0.7 + rand() * 0.15));
  g.lineTo(pic.x + pic.w, pic.y + pic.h);
  g.fill();
  g.fillStyle = '#3a3a3a';
  g.font = `italic ${Math.round(b.h * 0.05)}px "Segoe Print", "Comic Sans MS", cursive`;
  g.textAlign = 'center';
  g.fillText(['summer', 'road trip', 'us ♥', 'the lake', 'last day'][Math.floor(rand() * 5)], b.x + b.w / 2, b.y + b.h * 0.9);
}

/** 큰 글자 하나 (숫자·짧은 말) */
function bigMark(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0];
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = p[1];
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  fitText(g, BIG_MARKS[Math.floor(rand() * BIG_MARKS.length)], b.x + b.w / 2, b.y + b.h * 0.6, b.w * 0.9, b.h * 0.45, '900', 'Georgia, "Times New Roman", serif');
  g.fillStyle = p[2];
  g.fillRect(b.x + b.w * 0.1, b.y + b.h * 0.68, b.w * 0.8, 4);
  stripText(g, { x: b.x, y: b.y + b.h * 0.72, w: b.w, h: b.h * 0.2 }, p[4], rand);
}

/** 오려 붙인 도형 (잎·물방울 같은 둥근 덩어리) */
function cutouts(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0];
  g.fillRect(b.x, b.y, b.w, b.h);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = p[1 + (i % 3)];
    const cx = b.x + rand() * b.w;
    const cy = b.y + rand() * b.h;
    const r = b.w * (0.1 + rand() * 0.16);
    g.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const rr = r * (0.7 + 0.5 * Math.sin(a * 3 + i) * rand());
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr * 1.3;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.fill();
  }
}

/** 색 견본 칸들 */
function swatches(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  g.fillStyle = p[0];
  g.fillRect(b.x, b.y, b.w, b.h);
  const n = 3;
  const s = (b.w * 0.8) / n;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < n; i++) {
      g.fillStyle = p[1 + Math.floor(rand() * 4)];
      g.fillRect(b.x + b.w * 0.1 + i * s + 2, b.y + b.h * 0.08 + j * s + 2, s - 4, s - 4);
    }
  stripText(g, { x: b.x, y: b.y + b.h * 0.8, w: b.w, h: b.h * 0.15 }, p[4], rand);
}

/** 노을 속 야자수 실루엣 */
function palms(g: Ctx, b: Box, p: readonly string[], rand: () => number): void {
  const sky = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  sky.addColorStop(0, p[2]);
  sky.addColorStop(0.5, p[1]);
  sky.addColorStop(1, p[3]);
  g.fillStyle = sky;
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = 'rgba(255, 240, 200, 0.8)';
  g.beginPath();
  g.arc(b.x + b.w * 0.6, b.y + b.h * 0.62, b.w * 0.18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1e1a1f';
  for (let t = 0; t < 2; t++) {
    const baseX = b.x + b.w * (0.2 + t * 0.5 + rand() * 0.1);
    const topX = baseX + b.w * (0.08 - t * 0.12);
    const topY = b.y + b.h * (0.25 + rand() * 0.1);
    g.beginPath();
    g.moveTo(baseX - 4, b.y + b.h);
    g.quadraticCurveTo((baseX + topX) / 2 + 8, (b.y + b.h + topY) / 2, topX, topY);
    g.lineTo(topX + 4, topY);
    g.quadraticCurveTo((baseX + topX) / 2 + 12, (b.y + b.h + topY) / 2, baseX + 4, b.y + b.h);
    g.fill();
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI + (k / 6) * Math.PI;
      g.beginPath();
      g.moveTo(topX, topY);
      g.quadraticCurveTo(topX + Math.cos(a) * b.w * 0.15, topY + Math.sin(a) * b.w * 0.1 - 10, topX + Math.cos(a) * b.w * 0.25, topY + Math.abs(Math.sin(a)) * 4 + 14);
      g.lineTo(topX + Math.cos(a) * b.w * 0.2, topY + 6);
      g.fill();
    }
  }
  g.fillRect(b.x, b.y + b.h * 0.9, b.w, b.h * 0.1);
}

/** 너비·높이에 맞춰 크기를 줄인 한 줄 글 (가운데 맞춤은 부르는 쪽이 `textAlign`으로) */
function fitText(g: Ctx, text: string, x: number, y: number, maxWidth: number, size: number, weight: string, family: string): void {
  g.font = `${weight} ${Math.round(size)}px ${family}`;
  const width = g.measureText(text).width || 1;
  if (width > maxWidth) g.font = `${weight} ${Math.round((size * maxWidth) / width)}px ${family}`;
  g.fillText(text, x, y);
}

/** 읽히지 않는 가는 글줄 (작은 글자 자리) */
function stripText(g: Ctx, b: Box, color: string, rand: () => number): void {
  g.fillStyle = color;
  for (let row = 0; row < 3; row++) {
    const y = b.y + b.h * (0.3 + row * 0.2);
    let x = b.x + b.w * 0.15;
    const end = b.x + b.w * (row === 2 ? 0.6 : 0.85);
    while (x < end) {
      const word = b.w * (0.03 + rand() * 0.07);
      g.fillRect(x, y, Math.min(word, end - x), Math.max(1, b.h * 0.035));
      x += word + b.w * 0.02;
    }
  }
}

/** 바랜 종이: 따뜻한 바램, 티끌, 가장자리 그늘, 가끔 접은 자국, 위 두 모서리(때로 넷) 테이프 */
function weather(g: Ctx, b: Box, rand: () => number): void {
  g.fillStyle = `rgba(255, 214, 160, ${0.08 + rand() * 0.1})`;
  g.fillRect(b.x, b.y, b.w, b.h);
  for (let i = 0; i < 120; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(255, 248, 230, 0.07)' : 'rgba(60, 40, 20, 0.06)';
    g.fillRect(b.x + rand() * b.w, b.y + rand() * b.h, 1.5, 1.5);
  }
  const edge = g.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, b.w * 0.35, b.x + b.w / 2, b.y + b.h / 2, Math.hypot(b.w, b.h) * 0.55);
  edge.addColorStop(0, 'rgba(80, 50, 20, 0)');
  edge.addColorStop(1, 'rgba(80, 50, 20, 0.25)');
  g.fillStyle = edge;
  g.fillRect(b.x, b.y, b.w, b.h);
  if (rand() < 0.4) {
    g.fillStyle = 'rgba(255, 250, 235, 0.25)';
    g.fillRect(b.x, b.y + b.h / 2, b.w, 1.5);
    g.fillStyle = 'rgba(40, 25, 10, 0.14)';
    g.fillRect(b.x, b.y + b.h / 2 + 1.5, b.w, 1.5);
  }
  const corners: [number, number, number][] = [
    [b.x + 12, b.y + 12, -1],
    [b.x + b.w - 12, b.y + 12, 1],
  ];
  if (rand() < 0.35) corners.push([b.x + 12, b.y + b.h - 12, 1], [b.x + b.w - 12, b.y + b.h - 12, -1]);
  for (const [x, y, turn] of corners) {
    g.save();
    g.translate(x, y);
    g.rotate((turn * Math.PI) / 4 + (rand() - 0.5) * 0.3);
    g.fillStyle = 'rgba(244, 232, 190, 0.6)';
    g.fillRect(-20, -7, 40, 14);
    g.restore();
  }
}
