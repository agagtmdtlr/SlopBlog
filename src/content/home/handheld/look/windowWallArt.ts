import { createRandom } from '../../../../lib/math/random';
import { FONT_STACKS, newCanvas } from '../../canvasArt';
import type { AtlasRect } from './atlasBox';

/**
 * 창문 아래 벽에 거는 그림 한 장 (2026-12-25 사용자 요청: "창문아래 벽쪽은 심심해서 해당 이미지처럼 꾸미는걸로 개선하고 싶어", 보내 준 이미지).
 * 70년대풍 공연 포스터, 즉석 사진, 레코드판과 재킷, 책등·책장·나뭇결을 아틀라스 한 장에 그린다. 벽 배치는 `windowWall.ts`.
 * 공연·밴드 이름은 모두 지어냈고, 사람은 누구도 닮지 않은 단순한 모습이며, 레퍼런스 이미지의 포스터를 옮기지 않았다 (docs/rules.md "컨셉"). 리소스 없음.
 *
 * 색은 "화면에 보일 색"으로 그리고 마지막에 `paleForRoom`이 한꺼번에 옅게 만든다. 방 빛이 어둡고 톤 매핑 채도가 2배라
 * 그대로 두면 주황이 빨강으로, 청록이 검정으로 뭉개진다 (docs/content/home/backWall.md "함정, 색").
 */
export const WALL_ART = { width: 2048, height: 1760, seed: 1974 } as const;

/** 공연 포스터 칸 (세로로 긴 256 × 352) */
export const POSTER_CELLS = [
  'moth', 'ladder', 'fish', 'mushroom', 'pajamas', 'guitarSun', 'cactus', 'van',
  'dancers', 'volcano', 'longHair', 'mandala', 'newsprint', 'owl', 'balladeer', 'bassist',
  'afro', 'accordion', 'whale', 'teapot',
] as const;
/** 정사각 칸 (256 × 256): 흑백 밴드 사진 재킷, 세 얼굴 재킷, 선반 재킷, 속지 둘 */
export const SQUARE_CELLS = ['band', 'faces', 'album', 'sleeveKraft', 'sleevePale'] as const;
/** 즉석 사진 칸 (160 × 192) */
export const PHOTO_CELLS = ['friends', 'toadstool', 'stage', 'hug', 'campfire', 'duskBeach', 'lake', 'redMoon', 'portrait', 'busker', 'cat', 'tent'] as const;
/** 레코드판 칸 (256 × 256): 라벨 빛깔 셋 */
export const RECORD_CELLS = ['recordRed', 'recordCream', 'recordOrange'] as const;
/** 세워 꽂은 책의 등 수 */
export const BOOK_COUNT = 11;

export type WallArtCell =
  | (typeof POSTER_CELLS)[number] | (typeof SQUARE_CELLS)[number] | (typeof PHOTO_CELLS)[number] | (typeof RECORD_CELLS)[number]
  | 'meadow' | 'clock' | 'pages' | 'magazineA' | 'magazineB' | 'cassette' | 'cassetteSide' | 'shelfWood' | 'frameWood' | 'mat' | 'tape' | 'tapeAmber' | 'photoBack' | 'clockCase'
  | `spine${number}` | `cover${number}`;

const row = (names: readonly string[], y: number, w: number, h: number, x0 = 0): [string, AtlasRect][] => names.map((name, i) => [name, { x: x0 + i * w, y, w, h }]);

/** 이름 → 그림 칸 (캔버스 픽셀, 왼쪽 위 기준). 칸끼리 겹치지 않는다 (`windowWall.test.ts`) */
export const WALL_ART_CELLS: Readonly<Record<WallArtCell, AtlasRect>> = Object.fromEntries([
  ...row(POSTER_CELLS.slice(0, 8), 0, 256, 352),
  ...row(POSTER_CELLS.slice(8, 16), 352, 256, 352),
  ...row(POSTER_CELLS.slice(16), 704, 256, 352),
  ...row(SQUARE_CELLS.slice(0, 4), 704, 256, 256, 1024),
  ...row(['magazineA', 'magazineB'], 960, 96, 96, 1024),
  ...row(['cassette'], 960, 144, 96, 1216),
  ...row(['cassetteSide'], 960, 96, 32, 1360),
  ...row(['tape', 'tapeAmber', 'mat', 'photoBack', 'clockCase'], 1008, 48, 48, 1376),
  ...row(PHOTO_CELLS, 1056, 160, 192),
  ...row([SQUARE_CELLS[4], ...RECORD_CELLS], 1248, 256, 256),
  ...row(['meadow'], 1248, 224, 176, 1024),
  ...row(['clock'], 1248, 160, 160, 1248),
  ...row(['shelfWood'], 1248, 512, 128, 1408),
  ...row(['frameWood'], 1392, 512, 32, 1408),
  ...row(['pages'], 1440, 128, 64, 1408),
  ...row(Array.from({ length: BOOK_COUNT }, (_, i) => `spine${i}`), 1504, 64, 256),
  ...row(Array.from({ length: BOOK_COUNT }, (_, i) => `cover${i}`), 1504, 32, 32, BOOK_COUNT * 64),
]) as unknown as Readonly<Record<WallArtCell, AtlasRect>>;

type Ctx = CanvasRenderingContext2D;
type Rand = () => number;
type Point = readonly [number, number];

/** 화면에 보일 색 */
const C = {
  cream: '#ecd9a8', paper: '#e6d3a6', white: '#f1e8d2', ink: '#1b1311', brown: '#4d2c1d', rust: '#b8441f', orange: '#e57b2a', amber: '#f0a63a', mustard: '#dda53b',
  teal: '#2e8580', deepTeal: '#1d5556', olive: '#74803a', leaf: '#4f7f42', plum: '#6d3150', pink: '#dd6b7c', wine: '#7e2430', sky: '#7fb3ad', night: '#232338', skin: '#d9a071', tan: '#a86c44',
} as const;
const FAT = '"Cooper Black", "Arial Black", "Arial Bold", "Helvetica Neue", Arial, sans-serif';
const TAU = Math.PI * 2;

/** 아틀라스 한 장을 그린다 (장면을 만들 때 한 번) */
export function drawWallArt(): HTMLCanvasElement {
  const canvas = newCanvas(WALL_ART.width, WALL_ART.height);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const rand = createRandom(WALL_ART.seed);
  /** 칸 안에서 왼쪽 위를 원점으로 그린다 (칸 밖은 자른다) */
  const cell = (name: WallArtCell, draw: (w: number, h: number) => void) => {
    const { x, y, w, h } = WALL_ART_CELLS[name];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  for (const name of POSTER_CELLS)
    cell(name, (w, h) => {
      POSTERS[name](g, w, h, rand);
      agePaper(g, w, h, rand);
    });
  for (const name of SQUARE_CELLS)
    cell(name, (w, h) => {
      SQUARES[name](g, w, h, rand);
      agePaper(g, w, h, rand);
    });
  PHOTO_CELLS.forEach((name) => cell(name, (w, h) => polaroid(g, w, h, rand, PHOTOS[name])));
  cell('recordRed', (w) => record(g, w, C.rust, C.cream));
  cell('recordCream', (w) => record(g, w, '#dcc27c', C.brown));
  cell('recordOrange', (w) => record(g, w, C.orange, C.ink));
  cell('meadow', (w, h) => meadow(g, w, h, rand));
  cell('clock', (w) => clockFace(g, w));
  cell('shelfWood', (w, h) => wood(g, w, h, rand, '#a4622f', 1));
  cell('frameWood', (w, h) => wood(g, w, h, rand, '#6e4026', 0.8));
  cell('pages', (w, h) => {
    fill(g, w, h, '#d9c194');
    for (let i = 0; i < 60; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(90, 60, 30, 0.22)' : 'rgba(255, 244, 214, 0.25)';
      g.fillRect(0, rand() * h, w, 1);
    }
  });
  cell('magazineA', (w, h) => magazine(g, w, h, rand, C.white));
  cell('magazineB', (w, h) => magazine(g, w, h, rand, C.mustard));
  cell('cassette', (w, h) => cassette(g, w, h));
  cell('cassetteSide', (w, h) => {
    fill(g, w, h, '#2b2521');
    g.fillStyle = C.cream;
    g.fillRect(6, 9, w - 12, 14);
    scribble(g, 12, 16, w - 40, 2, C.ink, rand);
  });
  cell('tape', (w, h) => fill(g, w, h, '#dcbf74'));
  cell('tapeAmber', (w, h) => fill(g, w, h, '#c99a3f'));
  cell('mat', (w, h) => fill(g, w, h, '#e4d7b8'));
  cell('photoBack', (w, h) => fill(g, w, h, '#cfc0a0'));
  cell('clockCase', (w, h) => fill(g, w, h, '#a8743a'));
  for (let i = 0; i < BOOK_COUNT; i++) {
    const [base, mark] = BOOKS[i];
    cell(`spine${i}`, (w, h) => spine(g, w, h, base, mark, rand));
    cell(`cover${i}`, (w, h) => fill(g, w, h, base));
  }
  paleForRoom(g, WALL_ART.width, WALL_ART.height);
  return canvas;
}

/**
 * 화면에 보일 색을 칠할 색으로: 채도를 반쯤 덜고(톤 매핑이 2배로 키운다) 밝힌다. 그리기 명령 셋이라 픽셀을 돌지 않는다.
 * 2026-12-25 클라우드에서 색 견본을 이 벽에 걸어 그린 값으로 맞췄다.
 */
function paleForRoom(g: Ctx, w: number, h: number): void {
  g.save();
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = 'rgba(128, 128, 128, 0.48)';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'color-dodge';
  g.fillStyle = 'rgb(62, 70, 58)';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'screen';
  g.fillStyle = 'rgb(46, 44, 46)';
  g.fillRect(0, 0, w, h);
  g.restore();
}

// ---- 붓 ----

function fill(g: Ctx, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
}

function gradient(g: Ctx, x: number, y: number, w: number, h: number, colors: readonly string[]): void {
  const down = g.createLinearGradient(0, y, 0, y + h);
  colors.forEach((c, i) => down.addColorStop(i / (colors.length - 1), c));
  g.fillStyle = down;
  g.fillRect(x, y, w, h);
}

function disc(g: Ctx, x: number, y: number, r: number, color: string, ry = r, turn = 0): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, r, ry, turn, 0, TAU);
  g.fill();
}

/** 이어진 곡선으로 닫은 덩어리 (점 사이 가운데를 지나는 이차 곡선) */
function blob(g: Ctx, points: readonly Point[], color: string): void {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = points.length;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(...mid(points[n - 1], points[0]));
  points.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, points[(i + 1) % n])));
  g.closePath();
  g.fill();
}

function polygon(g: Ctx, points: readonly Point[], color: string): void {
  g.fillStyle = color;
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.closePath();
  g.fill();
}

function line(g: Ctx, points: readonly Point[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.stroke();
}

/** 가운데에서 퍼지는 빛살 */
function rays(g: Ctx, x: number, y: number, r: number, count: number, color: string, share = 0.5): void {
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const b = a + (TAU / count) * share;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r);
    g.fill();
  }
}

/** 겹겹이 출렁이는 띠 (가운데 둘레의 사이키델릭 물결) */
function ripples(g: Ctx, x: number, y: number, from: number, step: number, colors: readonly string[], count: number, lobes: number, wobble: number): void {
  for (let k = count - 1; k >= 0; k--) {
    const r = from + k * step;
    g.fillStyle = colors[k % colors.length];
    g.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * TAU;
      const rr = r * (1 + wobble * Math.sin(a * lobes + k * 0.55) + wobble * 0.5 * Math.sin(a * (lobes + 2) - k * 0.4));
      if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.fill();
  }
}

/** 꽃 한 송이 */
function flower(g: Ctx, x: number, y: number, r: number, petals: number, color: string, heart: string, turn = 0): void {
  for (let i = 0; i < petals; i++) {
    const a = turn + (i / petals) * TAU;
    disc(g, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.44, color, r * (1.15 / petals) * 1.5, a);
  }
  disc(g, x, y, r * 0.3, heart);
}

/** 종이 둘레 무늬 띠: 바탕 띠, 가는 줄, 점과 물결 */
function border(g: Ctx, w: number, h: number, size: number, base: string, accent: string, dots: string): void {
  g.lineWidth = size;
  g.strokeStyle = base;
  g.strokeRect(size / 2, size / 2, w - size, h - size);
  const step = size * 1.15;
  const mark = (x: number, y: number, i: number) => (i % 2 ? disc(g, x, y, size * 0.2, dots) : disc(g, x, y, size * 0.36, accent, size * 0.22, i));
  const cols = Math.round((w - size) / step);
  const rows = Math.round((h - size) / step);
  for (let i = 0; i <= cols; i++) for (const y of [size / 2, h - size / 2]) mark(size / 2 + ((w - size) * i) / cols, y, i);
  for (let i = 1; i < rows; i++) for (const x of [size / 2, w - size / 2]) mark(x, size / 2 + ((h - size) * i) / rows, i);
  g.lineWidth = 2;
  g.strokeStyle = accent;
  g.strokeRect(size + 1, size + 1, w - 2 * size - 2, h - 2 * size - 2);
}

/**
 * 60~70년대 공연 포스터처럼 자리에 맞춰 늘리고 휜 글자. 글자를 따로 그려 세로 줄마다 `top(t)`~`bottom(t)`(0 왼쪽 ~ 1 오른쪽) 사이로 늘려 옮긴다
 */
function warped(g: Ctx, text: string, x: number, w: number, top: (t: number) => number, bottom: (t: number) => number, color: string, edge?: string): void {
  const size = 72;
  const source = newCanvas(Math.max(8, Math.round(w * 2)), size);
  const s = source.getContext('2d');
  if (!s) return;
  s.font = `900 ${size}px ${FAT}`;
  const m = s.measureText(text);
  const width = m.width || 1;
  const up = m.actualBoundingBoxAscent || size * 0.74;
  const down = m.actualBoundingBoxDescent || 0;
  s.setTransform((source.width - 8) / width, 0, 0, (size - 8) / (up + down), 4, 4);
  const put = (style: string, spread: number) => {
    if (spread) {
      s.strokeStyle = style;
      s.lineWidth = spread;
      s.lineJoin = 'round';
      s.strokeText(text, 0, up);
    } else {
      s.fillStyle = style;
      s.fillText(text, 0, up);
    }
  };
  // 테를 두른 뒤 같은 색으로 한 번 덧그려 획을 굵게 한다
  if (edge) put(edge, 13);
  put(color, 4);
  put(color, 0);
  const steps = Math.round(w / 1.5);
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const y0 = top(t);
    g.drawImage(source, (i / steps) * source.width, 0, source.width / steps, size, x + (i / steps) * w, y0, w / steps + 0.6, bottom(t) - y0);
  }
}
const arch = (y: number, rise: number) => (t: number) => y - rise * Math.sin(Math.PI * t);
const flat = (y: number) => () => y;

/** 한 줄 글 (폭에 맞춰 줄인다) */
function label(g: Ctx, text: string, x: number, y: number, size: number, maxWidth: number, color: string, family: string = FONT_STACKS.serif): void {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${size}px ${family}`;
  const width = g.measureText(text).width || 1;
  if (width > maxWidth) g.font = `bold ${(size * maxWidth) / width}px ${family}`;
  g.fillText(text, x, y);
}

/** 읽히지 않는 작은 글줄 */
function scribble(g: Ctx, x: number, y: number, w: number, thick: number, color: string, rand: Rand): void {
  g.fillStyle = color;
  let at = x;
  while (at < x + w) {
    const word = Math.min(4 + rand() * 14, x + w - at);
    g.fillRect(at, y, word, thick);
    at += word + 4;
  }
}

/** 바랜 종이: 얼룩, 가장자리 그늘, 접은 자국 */
function agePaper(g: Ctx, w: number, h: number, rand: Rand): void {
  for (let i = 0; i < 150; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(255, 240, 205, 0.12)' : 'rgba(70, 40, 16, 0.12)';
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
  const edge = g.createRadialGradient(w / 2, h / 2, w * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.55);
  edge.addColorStop(0, 'rgba(90, 52, 20, 0)');
  edge.addColorStop(1, 'rgba(90, 52, 20, 0.28)');
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
  if (rand() < 0.4) {
    g.fillStyle = 'rgba(255, 240, 210, 0.22)';
    g.fillRect(0, h * 0.5, w, 1.5);
  }
}

// ---- 사람 (누구도 닮지 않은 단순한 모습) ----

interface Bust {
  readonly hair: 'long' | 'afro' | 'bob' | 'cap';
  readonly tone?: string;
  readonly skin?: string;
  readonly shirt?: string;
  readonly glasses?: boolean;
  readonly beard?: boolean;
}

/** 어깨 위 사람: 뒷머리, 어깨, 얼굴, 앞머리, 눈·코·입 그늘. `s`는 얼굴 반폭 */
function bust(g: Ctx, x: number, y: number, s: number, { hair, tone = C.ink, skin = C.skin, shirt = C.brown, glasses, beard }: Bust): void {
  if (hair === 'long') blob(g, [[x - s * 1.5, y - s * 0.6], [x, y - s * 2.1], [x + s * 1.5, y - s * 0.6], [x + s * 1.75, y + s * 1.8], [x + s * 1.2, y + s * 3], [x - s * 1.2, y + s * 3], [x - s * 1.75, y + s * 1.8]], tone);
  if (hair === 'afro') for (let i = 0; i < 13; i++) disc(g, x + Math.cos((i / 13) * TAU) * s * 1.05, y - s * 0.55 + Math.sin((i / 13) * TAU) * s * 0.95, s * 0.85, tone);
  if (hair === 'bob') disc(g, x, y - s * 0.1, s * 1.35, tone, s * 1.5);
  // 목과 어깨
  g.fillStyle = skin;
  g.fillRect(x - s * 0.36, y + s * 0.8, s * 0.72, s * 0.9);
  blob(g, [[x - s * 0.7, y + s * 1.45], [x + s * 0.7, y + s * 1.45], [x + s * 2.2, y + s * 2.1], [x + s * 2.5, y + s * 4.2], [x - s * 2.5, y + s * 4.2], [x - s * 2.2, y + s * 2.1]], shirt);
  disc(g, x, y, s * 0.92, skin, s * 1.18);
  // 앞머리
  if (hair === 'cap') {
    disc(g, x, y - s * 0.75, s * 1.05, tone, s * 0.62);
    g.fillRect(x - s * 1.45, y - s * 0.62, s * 2.9, s * 0.2);
  } else {
    g.fillStyle = tone;
    g.beginPath();
    g.ellipse(x, y - s * 0.42, s * 0.98, s * 0.9, 0, Math.PI, 0);
    g.quadraticCurveTo(x + s * 0.3, y - s * 0.75, x, y - s * 0.85);
    g.quadraticCurveTo(x - s * 0.4, y - s * 0.7, x - s * 0.98, y - s * 0.42);
    g.fill();
  }
  if (beard) blob(g, [[x - s * 0.8, y + s * 0.25], [x, y + s * 0.55], [x + s * 0.8, y + s * 0.25], [x + s * 0.55, y + s * 1.35], [x, y + s * 1.6], [x - s * 0.55, y + s * 1.35]], tone);
  const shade = 'rgba(50, 22, 12, 0.75)';
  for (const side of [-1, 1]) {
    if (glasses) disc(g, x + side * s * 0.4, y - s * 0.02, s * 0.3, C.ink);
    else disc(g, x + side * s * 0.38, y, s * 0.17, shade, s * 0.09);
  }
  if (glasses) line(g, [[x - s * 0.2, y - s * 0.04], [x + s * 0.2, y - s * 0.04]], C.ink, s * 0.1);
  disc(g, x + s * 0.06, y + s * 0.34, s * 0.08, 'rgba(90, 40, 20, 0.5)', s * 0.14);
  disc(g, x, y + s * 0.66, s * 0.26, 'rgba(130, 40, 30, 0.8)', s * 0.09);
}

/** 통기타: 몸통 가운데 (x, y), 크기 `s`, 목이 `turn` 쪽 (0 = 위) */
function guitar(g: Ctx, x: number, y: number, s: number, turn: number, body: string, dark: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = dark;
  g.fillRect(-s * 0.09, -s * 2.5, s * 0.18, s * 2.2);
  g.fillRect(-s * 0.17, -s * 2.8, s * 0.34, s * 0.42);
  disc(g, 0, s * 0.35, s * 0.8, body, s * 0.68);
  disc(g, 0, -s * 0.42, s * 0.58, body, s * 0.52);
  disc(g, 0, -s * 0.12, s * 0.24, dark);
  g.fillStyle = dark;
  g.fillRect(-s * 0.28, s * 0.5, s * 0.56, s * 0.1);
  g.restore();
}

/** 서서 연주하는 사람의 모습 (챙 모자, 긴 웃옷, 나팔바지) */
function player(g: Ctx, x: number, y: number, s: number, coat: string, pants: string, skin: string, hat: string): void {
  polygon(g, [[x - s * 0.42, y], [x + s * 0.42, y], [x + s * 0.7, y + s * 2.2], [x + s * 0.18, y + s * 2.2], [x, y + s * 0.6], [x - s * 0.22, y + s * 2.2], [x - s * 0.76, y + s * 2.2]], pants);
  blob(g, [[x - s * 0.35, y - s * 1.6], [x + s * 0.35, y - s * 1.6], [x + s * 0.75, y - s * 1.1], [x + s * 0.55, y + s * 0.3], [x - s * 0.55, y + s * 0.3], [x - s * 0.75, y - s * 1.1]], coat);
  line(g, [[x + s * 0.6, y - s * 1.1], [x + s * 0.95, y - s * 0.4], [x + s * 0.35, y - s * 0.25]], coat, s * 0.3);
  line(g, [[x - s * 0.6, y - s * 1.1], [x - s * 0.95, y - s * 0.7], [x - s * 0.75, y - s * 1.25]], coat, s * 0.28);
  disc(g, x, y - s * 1.95, s * 0.34, skin, s * 0.42);
  disc(g, x, y - s * 2.2, s * 0.85, hat, s * 0.13);
  disc(g, x, y - s * 2.38, s * 0.38, hat, s * 0.3);
}

// ---- 공연 포스터 ----

/** 하늘 빛깔 띠와 언덕 */
function hills(g: Ctx, w: number, y: number, h: number, colors: readonly string[], seed: number): void {
  colors.forEach((color, k) => {
    const base = y + (h * k) / colors.length;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, y + h * 3);
    for (let i = 0; i <= 24; i++) g.lineTo((w * i) / 24, base - Math.sin((i / 24) * Math.PI * (1.4 + k * 0.7) + seed + k * 2) * h * 0.22);
    g.lineTo(w, y + h * 3);
    g.fill();
  });
}

const POSTERS: Readonly<Record<(typeof POSTER_CELLS)[number], (g: Ctx, w: number, h: number, rand: Rand) => void>> = {
  /** 초록 물결 속 큰 나방 */
  moth(g, w, h, rand) {
    fill(g, w, h, C.cream);
    g.save();
    g.beginPath();
    g.rect(10, 10, w - 20, h - 20);
    g.clip();
    ripples(g, w / 2, h * 0.5, 40, 17, [C.olive, C.deepTeal, C.mustard, C.leaf, C.rust], 14, 5, 0.09);
    for (const s of [-1, 1]) {
      blob(g, [[w / 2, h * 0.42], [w / 2 + s * 88, h * 0.26], [w / 2 + s * 104, h * 0.42], [w / 2 + s * 52, h * 0.54], [w / 2 + s * 66, h * 0.7], [w / 2 + s * 20, h * 0.66]], C.amber);
      disc(g, w / 2 + s * 60, h * 0.4, 17, C.rust);
      disc(g, w / 2 + s * 60, h * 0.4, 8, C.cream);
      disc(g, w / 2 + s * 34, h * 0.59, 9, C.teal);
      line(g, [[w / 2, h * 0.35], [w / 2 + s * 16, h * 0.27], [w / 2 + s * 30, h * 0.255]], C.ink, 3);
    }
    disc(g, w / 2, h * 0.48, 9, C.brown, 46);
    g.restore();
    warped(g, 'MOSSY', 24, w - 48, arch(56, 32), arch(92, 18), C.cream, C.ink);
    warped(g, 'ANTENNA', 24, w - 48, arch(h - 74, -14), arch(h - 36, -10), C.amber, C.ink);
    label(g, 'TWO NIGHTS · BRING A LAMP', w / 2, h - 18, 11, w - 40, C.ink);
    void rand;
  },
  /** 달걀꼴 창 속 해로 올라가는 사다리, 양옆 덩굴 */
  ladder(g, w, h, rand) {
    fill(g, w, h, C.deepTeal);
    border(g, w, h, 16, C.brown, C.mustard, C.pink);
    for (let i = 0; i < 26; i++) flower(g, 26 + (i % 2 ? w - 52 : 0) + (rand() - 0.5) * 12, 70 + i * 9, 9 + rand() * 5, 6, i % 3 ? C.rust : C.teal, C.amber, rand());
    disc(g, w / 2, h * 0.5, 92, C.mustard, 112);
    disc(g, w / 2, h * 0.5, 85, C.teal, 104);
    g.save();
    g.beginPath();
    g.ellipse(w / 2, h * 0.5, 85, 104, 0, 0, TAU);
    g.clip();
    rays(g, w / 2, h * 0.34, 260, 22, '#5fa79a');
    disc(g, w / 2, h * 0.34, 36, C.orange);
    disc(g, w / 2, h * 0.34, 27, C.amber);
    hills(g, w, h * 0.66, 50, [C.olive, C.leaf, C.brown], 1);
    for (const s of [-1, 1]) line(g, [[w / 2 + s * 24, h * 0.82], [w / 2 + s * 9, h * 0.37]], C.cream, 5);
    for (let i = 0; i < 9; i++) line(g, [[w / 2 - 23 + i * 1.6, h * 0.79 - i * 17], [w / 2 + 23 - i * 1.6, h * 0.79 - i * 17]], C.cream, 4);
    g.restore();
    warped(g, 'TANGERINE', 26, w - 52, arch(58, 28), arch(84, 34), C.amber, C.ink);
    g.fillStyle = C.mustard;
    g.fillRect(30, h - 68, w - 60, 44);
    warped(g, 'LADDER', 40, w - 80, flat(h - 64), flat(h - 40), C.brown);
    scribble(g, 44, h - 34, w - 88, 3, C.brown, rand);
  },
  /** 청록 바다에서 뛰어오르는 산호색 물고기 */
  fish(g, w, h, rand) {
    fill(g, w, h, C.white);
    gradient(g, 12, 12, w - 24, h - 24, ['#4aa39c', '#7cc0b0', C.cream]);
    disc(g, w * 0.64, h * 0.36, 44, C.orange);
    for (let k = 0; k < 6; k++) {
      g.fillStyle = [C.teal, C.pink, C.white, C.teal, C.rust, C.deepTeal][k];
      g.beginPath();
      g.moveTo(12, h - 12);
      for (let i = 0; i <= 30; i++) g.lineTo(12 + ((w - 24) * i) / 30, h * (0.6 + k * 0.055) + Math.sin(i * 0.8 + k * 1.7) * 9);
      g.lineTo(w - 12, h - 12);
      g.fill();
    }
    g.save();
    g.translate(w * 0.45, h * 0.44);
    g.rotate(-0.55);
    blob(g, [[-70, 0], [-20, -34], [50, -24], [74, 0], [50, 22], [-20, 30]], C.rust);
    polygon(g, [[-52, 0], [-98, -32], [-84, 0], [-98, 32]], C.pink);
    for (let i = 0; i < 5; i++) line(g, [[-20 + i * 14, -18], [-14 + i * 14, 0], [-20 + i * 14, 16]], C.amber, 3);
    disc(g, 50, -6, 7, C.white);
    disc(g, 51, -6, 3.5, C.ink);
    g.restore();
    warped(g, 'SALT PARADE', 22, w - 44, (t) => 30 + Math.sin(t * 7) * 7, (t) => 66 + Math.sin(t * 7 + 0.6) * 7, C.rust, C.white);
    label(g, 'ON THE PIER · ALL TIDES', w / 2, h - 27, 13, w - 60, C.white);
    void rand;
  },
  /** 무늬 산 위의 버섯 */
  mushroom(g, w, h, rand) {
    fill(g, w, h, C.cream);
    border(g, w, h, 14, C.olive, C.rust, C.cream);
    rays(g, w / 2, h * 0.42, 190, 28, '#d9b973');
    fillFrame(g, w, h, 14);
    polygon(g, [[24, h * 0.8], [w * 0.5, h * 0.34], [w - 24, h * 0.8]], C.rust);
    for (let j = 0; j < 7; j++) for (let i = 0; i <= j; i++) disc(g, w / 2 + (i - j / 2) * 24, h * 0.44 + j * 17, 8, [C.orange, C.wine, C.mustard][(i + j) % 3], 6);
    g.fillStyle = C.white;
    g.fillRect(w / 2 - 13, h * 0.3, 26, 56);
    blob(g, [[w / 2 - 66, h * 0.34], [w / 2 - 40, h * 0.16], [w / 2 + 40, h * 0.16], [w / 2 + 66, h * 0.34], [w / 2, h * 0.31]], C.plum);
    for (const [dx, dy, r] of [[-26, 0.24, 7], [2, 0.21, 9], [28, 0.25, 6], [-4, 0.28, 4]]) disc(g, w / 2 + dx, h * dy, r, C.pink);
    warped(g, 'PLUM', 40, w - 80, arch(54, 26), arch(78, 30), C.teal);
    warped(g, 'THUNDER', 28, w - 56, flat(h - 72), arch(h - 38, 8), C.brown);
    scribble(g, 46, h - 30, w - 92, 3, C.rust, rand);
  },
  /** 주황 바탕의 네 사람 */
  pajamas(g, w, h, rand) {
    fill(g, w, h, C.orange);
    rays(g, w / 2, h * 0.52, 260, 18, '#ee9640');
    disc(g, w / 2, h * 0.56, 96, C.cream);
    bust(g, w * 0.33, h * 0.5, 19, { hair: 'afro', shirt: C.teal, tone: C.brown });
    bust(g, w * 0.68, h * 0.5, 19, { hair: 'long', shirt: C.wine, tone: C.ink });
    bust(g, w * 0.5, h * 0.56, 22, { hair: 'bob', shirt: C.olive, tone: C.rust, glasses: true });
    g.fillStyle = C.orange;
    g.fillRect(0, h * 0.75, w, h * 0.25);
    for (let i = 0; i < 4; i++) flower(g, 34 + i * 63, 28, 15, 7, C.cream, C.rust, i);
    warped(g, 'THE TIN', 30, w - 60, arch(78, 10), arch(112, 14), C.brown);
    warped(g, 'PAJAMAS', 18, w - 36, arch(h - 82, -12), flat(h - 32), C.brown);
    scribble(g, 40, h - 20, w - 80, 4, C.brown, rand);
  },
  /** 무지개 아치 해 앞의 기타, 양옆 들꽃 */
  guitarSun(g, w, h, rand) {
    fill(g, w, h, C.orange);
    border(g, w, h, 14, C.rust, C.amber, C.cream);
    g.save();
    g.beginPath();
    g.rect(16, 16, w - 32, h - 32);
    g.clip();
    fill(g, w, h, C.mustard);
    [C.rust, C.orange, C.cream, C.teal, C.amber].forEach((color, i) => disc(g, w / 2, h * 0.56, 118 - i * 15, color));
    rays(g, w / 2, h * 0.56, 58, 20, C.orange);
    hills(g, w, h * 0.62, 50, [C.olive, C.leaf, C.rust, C.brown], 2);
    guitar(g, w / 2, h * 0.6, 38, 0.32, C.rust, C.ink);
    for (let i = 0; i < 12; i++) flower(g, 28 + ((i * 53) % (w - 56)), h * (0.76 + (i % 3) * 0.04), 11, 6, [C.cream, C.pink, C.amber][i % 3], C.brown, i);
    g.restore();
    warped(g, 'HONEY', 34, w - 68, arch(70, 36), arch(104, 44), C.brown, C.cream);
    g.fillStyle = C.brown;
    g.fillRect(16, h - 60, w - 32, 44);
    warped(g, 'GRAVEL', 34, w - 68, flat(h - 56), flat(h - 32), C.amber);
    scribble(g, 40, h - 27, w - 80, 3, C.cream, rand);
  },
  /** 붉은 하늘과 선인장 셋 */
  cactus(g, w, h, rand) {
    fill(g, w, h, C.cream);
    gradient(g, 10, 10, w - 20, h - 20, [C.rust, C.orange, C.amber]);
    disc(g, w * 0.34, h * 0.46, 54, C.cream);
    hills(g, w, h * 0.6, 60, [C.pink, C.teal, C.mustard, C.rust], 0.4);
    for (const [x, y, s] of [[0.66, 0.78, 1.25], [0.22, 0.86, 0.8], [0.86, 0.9, 0.62]]) {
      line(g, [[w * x, h * y], [w * x, h * y - 130 * s]], C.deepTeal, 27 * s);
      line(g, [[w * x, h * y - 50 * s], [w * x - 38 * s, h * y - 56 * s], [w * x - 38 * s, h * y - 92 * s]], C.deepTeal, 17 * s);
      line(g, [[w * x, h * y - 66 * s], [w * x + 36 * s, h * y - 72 * s], [w * x + 36 * s, h * y - 112 * s]], C.deepTeal, 17 * s);
    }
    fillFrame(g, w, h, 10, C.cream);
    warped(g, 'CACTUS', 24, w - 48, flat(26), arch(66, 6), C.cream);
    warped(g, 'MAILBOX', 24, w - 48, (t) => 70 - 6 * Math.sin(Math.PI * t), flat(98), C.wine);
    label(g, 'OPEN AIR · SUNDOWN', w / 2, h - 28, 14, w - 50, C.brown);
    void rand;
  },
  /** 해를 향해 달리는 승합차 */
  van(g, w, h, rand) {
    gradient(g, 0, 0, w, h, [C.wine, C.rust, C.orange]);
    disc(g, w / 2, h * 0.42, 70, C.amber);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = C.rust;
      g.fillRect(0, h * (0.43 + i * 0.028), w, 2 + i);
    }
    hills(g, w, h * 0.55, 40, [C.wine, C.brown], 2.6);
    polygon(g, [[w * 0.46, h * 0.56], [w * 0.54, h * 0.56], [w * 0.92, h], [w * 0.08, h]], C.ink);
    for (let i = 0; i < 5; i++) {
      const y = h * (0.6 + 0.075 * i + 0.012 * i * i);
      g.fillStyle = C.amber;
      g.fillRect(w / 2 - 1 - i, y, 2 + i * 2, 9 + i * 3);
    }
    // 뒤에서 본 승합차
    g.fillStyle = C.cream;
    g.beginPath();
    g.roundRect(w / 2 - 42, h * 0.5, 84, 78, 16);
    g.fill();
    g.fillStyle = C.teal;
    g.fillRect(w / 2 - 42, h * 0.5 + 38, 84, 32);
    g.fillStyle = C.night;
    g.beginPath();
    g.roundRect(w / 2 - 30, h * 0.5 + 9, 60, 24, 6);
    g.fill();
    flower(g, w / 2, h * 0.5 + 54, 13, 7, C.amber, C.rust);
    for (const s of [-1, 1]) {
      disc(g, w / 2 + s * 34, h * 0.5 + 48, 5, C.rust);
      g.fillStyle = C.ink;
      g.fillRect(w / 2 + s * 28 - 8, h * 0.5 + 76, 16, 12);
    }
    warped(g, 'SUNDAY', 30, w - 60, arch(38, 8), arch(74, 12), C.amber);
    warped(g, 'MILEAGE', 22, w - 44, arch(82, 12), flat(110), C.cream);
    label(g, 'THREE CHORDS, ONE TANK', w / 2, h - 18, 13, w - 40, C.amber);
    void rand;
  },
  /** 주황 바탕의 춤추는 두 사람 */
  dancers(g, w, h, rand) {
    fill(g, w, h, C.amber);
    disc(g, w * 0.36, h * 0.62, 118, C.orange);
    disc(g, w * 0.36, h * 0.62, 84, C.mustard);
    const dancer = (x: number, y: number, s: number, lean: number, dress: string, hair: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(lean);
      line(g, [[-2 * s, 62 * s], [-20 * s, 96 * s], [-14 * s, 128 * s]], C.tan, 11 * s);
      line(g, [[4 * s, 62 * s], [28 * s, 86 * s], [24 * s, 126 * s]], C.tan, 11 * s);
      line(g, [[-12 * s, 6 * s], [-44 * s, -16 * s], [-36 * s, -58 * s]], C.tan, 9 * s);
      line(g, [[12 * s, 6 * s], [44 * s, 12 * s], [66 * s, -14 * s]], C.tan, 9 * s);
      polygon(g, [[-15 * s, 0], [15 * s, 0], [12 * s, 28 * s], [42 * s, 72 * s], [-40 * s, 72 * s], [-12 * s, 28 * s]], dress);
      for (let i = 0; i < 11; i++) disc(g, Math.cos(i) * 13 * s, -24 * s + Math.sin(i) * 12 * s, 11 * s, hair);
      disc(g, 2 * s, -19 * s, 10 * s, C.tan, 13 * s);
      g.restore();
    };
    dancer(w * 0.34, h * 0.42, 1.05, -0.14, C.wine, C.ink);
    dancer(w * 0.68, h * 0.6, 0.9, 0.18, C.teal, C.brown);
    warped(g, 'BUTTER', w * 0.42, w * 0.54, flat(20), (t) => 56 + 8 * t, C.wine);
    warped(g, 'DISCO', w * 0.5, w * 0.46, (t) => 66 + 8 * t, (t) => 100 + 12 * t, C.brown);
    disc(g, w * 0.82, h * 0.92, 32, C.brown, 19);
    label(g, 'ALL NIGHT', w * 0.82, h * 0.92, 12, 50, C.amber);
    scribble(g, 18, h - 30, w * 0.5, 4, C.brown, rand);
    scribble(g, 18, h - 20, w * 0.4, 4, C.brown, rand);
  },
  /** 큰 해를 뱉는 화산 */
  volcano(g, w, h, rand) {
    fill(g, w, h, C.rust);
    ripples(g, w / 2, h * 0.36, 60, 20, [C.orange, C.rust, C.amber, C.wine, C.leaf], 9, 7, 0.07);
    disc(g, w / 2, h * 0.36, 64, C.amber);
    disc(g, w / 2 - 10, h * 0.34, 46, '#f7c25a');
    polygon(g, [[-10, h * 0.78], [w * 0.4, h * 0.48], [w * 0.6, h * 0.48], [w + 10, h * 0.78]], C.brown);
    for (const [x0, x1] of [[0.42, 0.2], [0.5, 0.46], [0.57, 0.74]]) line(g, [[w * x0, h * 0.48], [w * (x0 + x1) * 0.5, h * 0.6], [w * x1, h * 0.78]], C.orange, 9);
    polygon(g, [[w * 0.4, h * 0.48], [w * 0.6, h * 0.48], [w * 0.57, h * 0.52], [w * 0.43, h * 0.52]], C.cream);
    g.fillStyle = C.cream;
    g.fillRect(0, h * 0.78, w, h * 0.22);
    warped(g, 'LAVA BISCUIT', 16, w - 32, (t) => h * 0.8 + 6 * Math.sin(t * Math.PI * 2), flat(h * 0.9), C.ink);
    scribble(g, 24, h * 0.925, w - 48, 4, C.brown, rand);
    scribble(g, 50, h * 0.955, w - 100, 4, C.brown, rand);
    label(g, 'HOT TICKETS', w / 2, 22, 17, w - 60, C.amber, FAT);
  },
  /** 자홍·초록 물결 속 긴 머리 */
  longHair(g, w, h, rand) {
    fill(g, w, h, C.plum);
    ripples(g, w / 2, h * 0.52, 36, 15, [C.pink, C.leaf, C.plum, C.teal, C.mustard, C.wine], 19, 4, 0.11);
    disc(g, w / 2, h * 0.48, 66, C.amber, 74);
    rays(g, w / 2, h * 0.48, 72, 24, C.orange);
    blob(g, [[w / 2 - 44, h * 0.4], [w / 2, h * 0.27], [w / 2 + 44, h * 0.4], [w / 2 + 58, h * 0.58], [w / 2 + 84, h * 0.72], [w / 2 + 30, h * 0.8], [w / 2 - 34, h * 0.8], [w / 2 - 86, h * 0.72], [w / 2 - 56, h * 0.58]], C.ink);
    for (let i = 0; i < 6; i++) line(g, [[w / 2 - 38 + i * 15, h * 0.44], [w / 2 - 60 + i * 24, h * 0.62], [w / 2 - 56 + i * 22, h * 0.76]], i % 2 ? C.teal : C.pink, 3);
    disc(g, w / 2, h * 0.47, 25, C.skin, 33);
    for (const s of [-1, 1]) disc(g, w / 2 + s * 10, h * 0.462, 5, C.ink, 2);
    disc(g, w / 2, h * 0.525, 7, C.rust, 3);
    flower(g, w / 2 + 27, h * 0.375, 14, 6, C.cream, C.orange);
    warped(g, 'VELVET', 20, w - 40, arch(62, 40), arch(88, 32), C.mustard, C.ink);
    warped(g, 'TURNIP', 20, w - 40, arch(h - 66, -16), arch(h - 26, -8), C.amber, C.ink);
    void rand;
  },
  /** 크림 바탕의 둥근 꽃무늬 */
  mandala(g, w, h, rand) {
    fill(g, w, h, C.cream);
    border(g, w, h, 18, C.leaf, C.cream, C.pink);
    disc(g, w / 2, h * 0.5, 92, C.teal);
    disc(g, w / 2, h * 0.5, 84, C.cream);
    flower(g, w / 2, h * 0.5, 94, 14, C.leaf, C.cream);
    flower(g, w / 2, h * 0.5, 74, 11, C.pink, C.cream, 0.2);
    flower(g, w / 2, h * 0.5, 54, 9, C.wine, C.cream, 0.1);
    flower(g, w / 2, h * 0.5, 34, 7, C.orange, C.mustard);
    warped(g, 'GIRAFFE', 32, w - 64, arch(52, 18), arch(76, 22), C.brown);
    warped(g, 'WEATHER', 32, w - 64, flat(h - 62), arch(h - 34, -4), C.rust);
    void rand;
  },
  /** 검은 잉크 한 색으로 찍은 전단 */
  newsprint(g, w, h, rand) {
    fill(g, w, h, C.paper);
    warped(g, 'ECHO', 18, w - 36, arch(26, 6), arch(70, 10), C.ink);
    warped(g, 'NOODLE', 18, w - 36, arch(76, 10), flat(112), C.ink);
    g.fillStyle = C.ink;
    g.beginPath();
    g.roundRect(20, 124, w - 40, 134, 10);
    g.fill();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = C.paper;
      g.fillRect(34 + i * 66, 140, 56, 72);
      g.fillStyle = C.ink;
      g.fillRect(38 + i * 66, 144, 48, 12);
      disc(g, 62 + i * 66, 184, 21, C.ink);
      disc(g, 62 + i * 66, 184, 8, C.paper);
    }
    line(g, Array.from({ length: 60 }, (_, i): Point => [28 + i * 3.4, 236 + Math.sin(i * 0.7) * 11 * Math.sin((i / 60) * Math.PI)]), C.paper, 4);
    warped(g, '9.30', w * 0.42, w * 0.5, flat(272), flat(306), C.ink);
    g.fillStyle = C.ink;
    g.fillRect(20, 272, 62, 62);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = C.paper;
      g.fillRect(25 + (i % 6) * 9, 277 + Math.floor(i / 6) * 11, 5 + rand() * 4, 5);
    }
    scribble(g, w * 0.42, 316, w * 0.5, 4, C.ink, rand);
    scribble(g, w * 0.42, 328, w * 0.4, 4, C.ink, rand);
  },
  /** 빛살 앞의 부엉이 */
  owl(g, w, h, rand) {
    fill(g, w, h, C.deepTeal);
    rays(g, w / 2, h * 0.42, 240, 26, C.rust);
    disc(g, w / 2, h * 0.42, 62, C.orange);
    blob(g, [[w / 2 - 50, h * 0.3], [w / 2 - 30, h * 0.24], [w / 2, h * 0.29], [w / 2 + 30, h * 0.24], [w / 2 + 50, h * 0.3], [w / 2 + 62, h * 0.55], [w / 2 + 34, h * 0.76], [w / 2 - 34, h * 0.76], [w / 2 - 62, h * 0.55]], C.ink);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - (j % 2); i++) disc(g, w / 2 - 28 + (j % 2) * 7 + i * 14, h * 0.54 + j * 15, 7, j % 2 ? C.mustard : C.tan, 5);
    for (const s of [-1, 1]) {
      disc(g, w / 2 + s * 22, h * 0.385, 20, C.cream);
      disc(g, w / 2 + s * 22, h * 0.385, 13, C.amber);
      disc(g, w / 2 + s * 22, h * 0.385, 7, C.ink);
    }
    polygon(g, [[w / 2 - 7, h * 0.41], [w / 2 + 7, h * 0.41], [w / 2, h * 0.46]], C.orange);
    hills(g, w, h * 0.79, 26, [C.leaf, C.brown], 1.2);
    border(g, w, h, 12, C.brown, C.mustard, C.teal);
    warped(g, 'OWL CANTEEN', 24, w - 48, arch(h - 62, 10), arch(h - 34, 4), C.amber);
    label(g, 'LATE SOUP · LATER SONGS', w / 2, h - 24, 11, w - 50, C.cream);
    void rand;
  },
  /** 청록·분홍 들판에 앉아 기타 치는 사람 */
  balladeer(g, w, h, rand) {
    fill(g, w, h, C.cream);
    g.save();
    g.beginPath();
    g.rect(14, 60, w - 28, h - 110);
    g.clip();
    gradient(g, 0, 60, w, h - 110, [C.pink, C.amber]);
    disc(g, w * 0.72, h * 0.34, 36, C.cream);
    hills(g, w, h * 0.42, 70, [C.teal, C.mustard, C.deepTeal], 3);
    bust(g, w * 0.46, h * 0.38, 24, { hair: 'cap', tone: C.brown, shirt: C.deepTeal, beard: true });
    blob(g, [[w * 0.2, h * 0.66], [w * 0.5, h * 0.58], [w * 0.82, h * 0.66], [w * 0.9, h * 0.84], [w * 0.5, h * 0.9], [w * 0.1, h * 0.84]], C.rust);
    guitar(g, w * 0.44, h * 0.63, 34, 1.15, C.mustard, C.ink);
    g.restore();
    line(g, [[14, 60], [w - 14, 60], [w - 14, h - 50], [14, h - 50], [14, 60]], C.wine, 3);
    warped(g, 'DUSTY MANGO', 16, w - 32, flat(18), arch(52, 4), C.wine);
    warped(g, 'PORCH SONGS', 30, w - 60, flat(h - 42), flat(h - 18), C.deepTeal);
    void rand;
  },
  /** 아치 창 속에 선 사람과 콘트라베이스 */
  bassist(g, w, h, rand) {
    fill(g, w, h, C.teal);
    border(g, w, h, 20, C.rust, C.cream, C.mustard);
    g.save();
    g.beginPath();
    g.moveTo(44, h - 56);
    g.lineTo(44, h * 0.42);
    g.arc(w / 2, h * 0.42, w / 2 - 44, Math.PI, 0);
    g.lineTo(w - 44, h - 56);
    g.closePath();
    g.clip();
    gradient(g, 0, h * 0.18, w, h * 0.7, [C.amber, C.orange, C.rust]);
    disc(g, w * 0.6, h * 0.42, 34, C.cream);
    hills(g, w, h * 0.68, 40, [C.wine, C.brown], 0.8);
    player(g, w * 0.42, h * 0.62, 34, C.deepTeal, C.night, C.skin, C.brown);
    guitar(g, w * 0.6, h * 0.66, 32, 0.1, C.rust, C.ink);
    g.restore();
    g.lineWidth = 5;
    g.strokeStyle = C.cream;
    g.beginPath();
    g.moveTo(44, h - 56);
    g.lineTo(44, h * 0.42);
    g.arc(w / 2, h * 0.42, w / 2 - 44, Math.PI, 0);
    g.lineTo(w - 44, h - 56);
    g.closePath();
    g.stroke();
    warped(g, 'PICKLE MOON', 28, w - 56, arch(84, 54), arch(108, 58), C.cream, C.wine);
    label(g, 'SLOW BASS · FAST FRIENDS', w / 2, h - 38, 13, w - 60, C.cream);
    void rand;
  },
  /** 주황 바탕, 큰 머리의 옆모습 */
  afro(g, w, h, rand) {
    fill(g, w, h, C.cream);
    g.fillStyle = C.orange;
    g.fillRect(12, 12, w - 24, h - 24);
    for (let i = 0; i < 16; i++) disc(g, w * 0.5 + Math.cos((i / 16) * TAU) * 56, h * 0.4 + Math.sin((i / 16) * TAU) * 52, 34, C.ink);
    disc(g, w * 0.5, h * 0.4, 60, C.ink);
    blob(g, [[w * 0.42, h * 0.36], [w * 0.62, h * 0.35], [w * 0.7, h * 0.45], [w * 0.735, h * 0.505], [w * 0.68, h * 0.53], [w * 0.68, h * 0.6], [w * 0.55, h * 0.64], [w * 0.56, h * 0.76], [w * 0.3, h * 0.78], [w * 0.38, h * 0.6]], C.tan);
    disc(g, w * 0.44, h * 0.56, 12, C.amber);
    disc(g, w * 0.44, h * 0.56, 6, C.orange);
    disc(g, w * 0.625, h * 0.455, 7, C.ink, 3);
    for (let i = 0; i < 7; i++) flower(g, w * 0.3 + i * 17, h * (0.25 + 0.035 * Math.abs(i - 3)), 11, 6, [C.pink, C.amber, C.teal][i % 3], C.cream, i);
    warped(g, 'ORANGE HOUR', 24, w - 48, flat(24), arch(52, 4), C.brown);
    warped(g, 'SOUL CLUB', 34, w - 68, arch(h - 70, 6), flat(h - 38), C.brown);
    scribble(g, 40, h - 30, w - 80, 4, C.brown, rand);
  },
  /** 꽃밭의 아코디언 */
  accordion(g, w, h, rand) {
    fill(g, w, h, C.cream);
    fillInner(g, w, h, 10, C.deepTeal);
    for (let i = 0; i < 34; i++) flower(g, 20 + rand() * (w - 40), h * 0.3 + rand() * h * 0.62, 12 + rand() * 12, 6 + (i % 3), [C.pink, C.rust, C.mustard, C.leaf][i % 4], C.cream, rand() * 3);
    g.save();
    g.translate(w / 2, h * 0.58);
    g.rotate(-0.14);
    for (let i = 0; i < 9; i++) polygon(g, [[-46 + i * 10, -44 - (i % 2) * 5], [-36 + i * 10, -44 - ((i + 1) % 2) * 5], [-36 + i * 10, 44 + ((i + 1) % 2) * 5], [-46 + i * 10, 44 + (i % 2) * 5]], i % 2 ? C.wine : C.rust);
    g.fillStyle = C.cream;
    g.fillRect(-78, -50, 34, 100);
    g.fillRect(44, -50, 34, 100);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = C.ink;
      g.fillRect(-78, -44 + i * 12, 18, 5);
      disc(g, 56 + (i % 2) * 11, -38 + i * 11, 4, C.wine);
    }
    g.restore();
    g.fillStyle = C.orange;
    g.beginPath();
    g.moveTo(10, 100);
    g.quadraticCurveTo(w / 2, 42, w - 10, 100);
    g.lineTo(w - 10, 10);
    g.lineTo(10, 10);
    g.fill();
    warped(g, 'FOGGY', 26, w - 52, arch(44, 22), arch(86, 26), C.cream, C.brown);
    warped(g, 'ACCORDION', 18, w - 36, arch(h - 58, -10), flat(h - 20), C.amber, C.ink);
  },
  /** 구름 위를 헤엄치는 고래 */
  whale(g, w, h, rand) {
    gradient(g, 0, 0, w, h, [C.night, C.plum, C.pink, C.amber]);
    for (let i = 0; i < 50; i++) disc(g, rand() * w, rand() * h * 0.5, 0.8 + rand() * 1.4, C.cream);
    disc(g, w * 0.74, h * 0.24, 26, C.cream);
    blob(g, [[w * 0.12, h * 0.46], [w * 0.36, h * 0.35], [w * 0.68, h * 0.4], [w * 0.86, h * 0.34], [w * 0.98, h * 0.26], [w * 0.92, h * 0.44], [w * 0.62, h * 0.58], [w * 0.24, h * 0.58]], C.deepTeal);
    blob(g, [[w * 0.14, h * 0.5], [w * 0.4, h * 0.52], [w * 0.56, h * 0.54], [w * 0.36, h * 0.59], [w * 0.2, h * 0.57]], C.cream);
    disc(g, w * 0.28, h * 0.46, 4, C.cream);
    for (let i = 0; i < 11; i++) disc(g, (w * i) / 10, h * 0.78 + (i % 3) * 8, 30, i % 2 ? C.cream : '#e9b8a0', 22);
    g.fillStyle = C.cream;
    g.fillRect(0, h * 0.84, w, h * 0.16);
    warped(g, 'CLOUD LEDGER', 18, w - 36, arch(h * 0.87, 4), flat(h * 0.95), C.plum);
  },
  /** 김 오르는 주전자 */
  teapot(g, w, h, rand) {
    fill(g, w, h, C.mustard);
    fillInner(g, w, h, 12, C.wine);
    rays(g, w / 2, h * 0.56, 230, 20, '#8f3338');
    fillFrame(g, w, h, 12, C.mustard);
    blob(g, [[w * 0.26, h * 0.5], [w * 0.5, h * 0.42], [w * 0.74, h * 0.5], [w * 0.78, h * 0.66], [w * 0.62, h * 0.76], [w * 0.38, h * 0.76], [w * 0.22, h * 0.66]], C.orange);
    polygon(g, [[w * 0.72, h * 0.62], [w * 0.9, h * 0.5], [w * 0.92, h * 0.53], [w * 0.75, h * 0.7]], C.orange);
    g.lineWidth = 9;
    g.strokeStyle = C.orange;
    g.beginPath();
    g.arc(w * 0.22, h * 0.59, 24, Math.PI * 0.5, Math.PI * 1.55);
    g.stroke();
    disc(g, w / 2, h * 0.455, 28, C.amber, 7);
    disc(g, w / 2, h * 0.43, 7, C.amber);
    for (let i = 0; i < 3; i++) line(g, Array.from({ length: 14 }, (_, k): Point => [w * (0.42 + i * 0.09) + Math.sin(k * 0.8 + i) * 7, h * 0.4 - k * 5]), C.cream, 4);
    warped(g, 'COPPER', 28, w - 56, flat(28), arch(66, 8), C.cream);
    warped(g, 'KETTLE', 28, w - 56, arch(h - 66, 8), flat(h - 28), C.amber);
    void rand;
  },
};

/** 안쪽만 칠한다 (둘레 `edge` px은 남긴다) */
function fillInner(g: Ctx, w: number, h: number, edge: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(edge, edge, w - 2 * edge, h - 2 * edge);
}

/** 넘친 그림을 덮는 둘레 띠 */
function fillFrame(g: Ctx, w: number, h: number, edge: number, color: string = C.olive): void {
  g.strokeStyle = color;
  g.lineWidth = edge;
  g.strokeRect(edge / 2, edge / 2, w - edge, h - edge);
}

// ---- 재킷 ----

const SQUARES: Readonly<Record<(typeof SQUARE_CELLS)[number], (g: Ctx, w: number, h: number, rand: Rand) => void>> = {
  /** 위에 이름, 아래에 바랜 흑백 밴드 사진 */
  band(g, w, h, rand) {
    fill(g, w, h, C.paper);
    warped(g, 'KAZOO', 14, w * 0.56, flat(12), flat(38), C.ink);
    warped(g, 'THUNDER', 14, w * 0.6, flat(42), flat(66), C.ink);
    for (let i = 0; i < 4; i++) scribble(g, w * 0.68, 16 + i * 12, w * 0.26, 5, C.ink, rand);
    gradient(g, 0, 78, w, h - 78, ['#a89c80', '#6d614c', '#3f3629']);
    for (let i = 0; i < 9; i++) disc(g, rand() * w, 90 + rand() * 40, 26, 'rgba(50, 44, 34, 0.5)');
    const grey = { skin: '#c9b896', tone: '#1c1712' };
    bust(g, 40, 134, 17, { hair: 'long', shirt: '#4a4234', ...grey });
    bust(g, 214, 130, 17, { hair: 'afro', shirt: '#574c3a', ...grey });
    bust(g, 98, 142, 19, { hair: 'bob', shirt: '#231e18', ...grey, glasses: true });
    bust(g, 158, 138, 19, { hair: 'cap', shirt: '#7d7058', ...grey, beard: true });
    gradient(g, 0, h - 34, w, 34, ['rgba(20, 16, 10, 0)', 'rgba(20, 16, 10, 0.7)']);
  },
  /** 주황 바탕의 얼굴 셋 */
  faces(g, w, h, rand) {
    fill(g, w, h, C.orange);
    disc(g, w * 0.5, h * 0.62, 118, C.amber);
    const inkOnOrange = { skin: '#e0903f', tone: C.brown, shirt: C.brown };
    bust(g, w * 0.78, h * 0.42, 27, { hair: 'long', ...inkOnOrange });
    bust(g, w * 0.5, h * 0.5, 29, { hair: 'afro', ...inkOnOrange });
    bust(g, w * 0.24, h * 0.58, 30, { hair: 'bob', ...inkOnOrange, glasses: true });
    g.fillStyle = C.orange;
    g.fillRect(0, h * 0.86, w, h * 0.14);
    warped(g, 'SODA CHOIR', 22, w - 44, (t) => h * 0.82 - 10 * Math.sin(t * Math.PI), flat(h * 0.95), C.wine);
    scribble(g, 14, 16, w * 0.55, 5, C.brown, rand);
    scribble(g, 14, 27, w * 0.45, 5, C.brown, rand);
  },
  /** 선반에 세운 재킷: 크림 바탕, 사진 두 칸 */
  album(g, w, h, rand) {
    fill(g, w, h, C.cream);
    warped(g, 'QUIET PALMS', 14, w - 28, flat(14), flat(42), C.orange);
    scribble(g, 16, 52, w * 0.4, 4, C.brown, rand);
    g.save();
    g.beginPath();
    g.rect(24, 76, 104, 158);
    g.clip();
    gradient(g, 24, 76, 104, 158, ['#b8a878', '#7d8a58']);
    bust(g, 76, 142, 24, { hair: 'long', shirt: C.wine, tone: C.brown });
    flower(g, 104, 214, 14, 7, C.amber, C.rust);
    g.restore();
    g.save();
    g.beginPath();
    g.rect(138, 60, 98, 174);
    g.clip();
    gradient(g, 138, 60, 98, 174, ['#6a4a34', '#3a2a20']);
    disc(g, 186, 110, 26, C.amber);
    hills(g, w, 176, 44, [C.olive, C.brown], 1.6);
    g.restore();
    disc(g, w * 0.62, 58, 10, C.rust, 7);
  },
  sleeveKraft: (g, w, h, rand) => innerSleeve(g, w, h, '#c3a175', C.ink, rand),
  sleevePale: (g, w, h, rand) => {
    innerSleeve(g, w, h, '#d8c8a0', '#cba95e', rand);
    label(g, 'moonlit side', w * 0.42, 34, 21, w * 0.6, C.brown, FONT_STACKS.marker);
  },
};

/** 가운데가 뚫려 레코드 라벨이 보이는 종이 속지 */
function innerSleeve(g: Ctx, w: number, h: number, paper: string, inside: string, rand: Rand): void {
  fill(g, w, h, paper);
  for (let i = 0; i < 40; i++) disc(g, rand() * w, rand() * h, 6 + rand() * 26, rand() < 0.5 ? 'rgba(110, 70, 30, 0.05)' : 'rgba(255, 240, 210, 0.06)');
  // 속에 든 판이 눌러 생긴 둥근 자국
  g.strokeStyle = 'rgba(90, 58, 26, 0.35)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(w / 2, h / 2, w * 0.45, 0, TAU);
  g.stroke();
  disc(g, w / 2, h / 2, w * 0.19, 'rgba(60, 36, 16, 0.5)');
  disc(g, w / 2, h / 2, w * 0.18, inside === C.ink ? C.ink : inside);
  for (let i = 0; i < 5; i++) scribble(g, w * 0.39, h * (0.42 + i * 0.035), w * 0.22, 3, inside === C.ink ? '#5a4a3a' : C.brown, rand);
  disc(g, w / 2, h / 2, w * 0.02, inside === C.ink ? C.cream : C.ink);
  // 해진 모서리
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) polygon(g, [[x, y], [x + (x ? -26 : 26), y], [x, y + (y ? -20 : 20)]], 'rgba(120, 78, 36, 0.4)');
}

/** 레코드판 위에서 본 그림: 홈의 결, 빛줄기, 라벨 */
function record(g: Ctx, s: number, color: string, ink: string): void {
  fill(g, s, s, '#0f0d0d');
  const c = s / 2;
  for (let r = s * 0.2; r < s * 0.49; r += 2.4) {
    g.strokeStyle = Math.round(r) % 5 === 0 ? 'rgba(130, 118, 108, 0.3)' : 'rgba(90, 80, 74, 0.22)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(c, c, r, 0, TAU);
    g.stroke();
  }
  // 마주 보는 두 빛줄기
  for (const a of [-0.9, -0.9 + Math.PI]) {
    for (let k = 0; k < 5; k++) {
      g.fillStyle = 'rgba(200, 185, 165, 0.05)';
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, s * 0.49, a - 0.09 * (k + 1), a + 0.09 * (k + 1));
      g.fill();
    }
  }
  disc(g, c, c, s * 0.18, color);
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(c, c, s * 0.155, 0, TAU);
  g.stroke();
  label(g, 'SIDE B', c, c - s * 0.085, s * 0.05, s * 0.2, ink, FAT);
  g.fillStyle = ink;
  for (let i = 0; i < 3; i++) g.fillRect(c - s * (0.09 - i * 0.015), c + s * (0.05 + i * 0.025), s * (0.18 - i * 0.03), 2);
  disc(g, c, c, s * 0.016, '#0f0d0d');
}

// ---- 사진 ----

type PhotoDraw = (g: Ctx, w: number, h: number, rand: Rand) => void;

/** 즉석 사진: 흰 테, 그림, 가장자리 어둠 */
function polaroid(g: Ctx, w: number, h: number, rand: Rand, draw: PhotoDraw): void {
  fill(g, w, h, C.white);
  const m = 10;
  const pw = w - 2 * m;
  const ph = h - m - 38;
  g.save();
  g.beginPath();
  g.rect(m, m, pw, ph);
  g.clip();
  g.translate(m, m);
  draw(g, pw, ph, rand);
  const dark = g.createRadialGradient(pw / 2, ph / 2, pw * 0.3, pw / 2, ph / 2, pw * 0.8);
  dark.addColorStop(0, 'rgba(20, 10, 14, 0)');
  dark.addColorStop(1, 'rgba(20, 10, 14, 0.35)');
  g.fillStyle = dark;
  g.fillRect(0, 0, pw, ph);
  g.restore();
}

const PHOTOS: Readonly<Record<(typeof PHOTO_CELLS)[number], PhotoDraw>> = {
  friends(g, w, h) {
    gradient(g, 0, 0, w, h, ['#1c1720', '#46302a']);
    bust(g, w * 0.24, h * 0.42, 14, { hair: 'long', shirt: C.teal, tone: C.brown });
    bust(g, w * 0.78, h * 0.4, 14, { hair: 'cap', shirt: C.mustard });
    bust(g, w * 0.5, h * 0.5, 16, { hair: 'bob', shirt: C.wine });
  },
  toadstool(g, w, h, rand) {
    fill(g, w, h, C.teal);
    ripples(g, w / 2, h * 0.5, 16, 11, [C.amber, C.rust, C.cream, C.leaf], 9, 5, 0.12);
    g.fillStyle = C.cream;
    g.fillRect(w / 2 - 10, h * 0.5, 20, 44);
    blob(g, [[w / 2 - 48, h * 0.56], [w / 2 - 28, h * 0.22], [w / 2 + 28, h * 0.22], [w / 2 + 48, h * 0.56], [w / 2, h * 0.5]], C.rust);
    for (let i = 0; i < 6; i++) disc(g, w / 2 - 26 + rand() * 52, h * (0.3 + rand() * 0.16), 5, C.white);
  },
  stage(g, w, h) {
    fill(g, w, h, '#120d14');
    for (const [x, color] of [[0.2, 'rgba(240, 120, 40, 0.45)'], [0.5, 'rgba(250, 190, 90, 0.4)'], [0.82, 'rgba(210, 60, 60, 0.45)']] as const) polygon(g, [[w * x - 4, 0], [w * x + 4, 0], [w * (0.3 + x * 0.6), h], [w * (x * 0.6), h]], color);
    player(g, w * 0.36, h * 0.66, 17, C.ink, C.ink, C.ink, C.ink);
    guitar(g, w * 0.42, h * 0.62, 12, 1.1, C.ink, C.ink);
    player(g, w * 0.68, h * 0.7, 15, C.ink, C.ink, C.ink, C.ink);
    for (let i = 0; i < 12; i++) disc(g, (w * i) / 11, h * 0.98, 9, '#050407', 13);
  },
  hug(g, w, h) {
    gradient(g, 0, 0, w, h, ['#b9a27a', '#6c5a44']);
    g.fillStyle = '#d8c79c';
    g.fillRect(w * 0.58, 6, w * 0.32, h * 0.44);
    bust(g, w * 0.36, h * 0.46, 18, { hair: 'afro', shirt: C.rust, skin: C.tan });
    bust(g, w * 0.64, h * 0.5, 17, { hair: 'long', shirt: C.deepTeal, tone: C.brown });
  },
  campfire(g, w, h, rand) {
    gradient(g, 0, 0, w, h, ['#0f0c12', '#24140f']);
    const glow = g.createRadialGradient(w / 2, h * 0.66, 4, w / 2, h * 0.66, w * 0.6);
    glow.addColorStop(0, 'rgba(255, 170, 60, 0.9)');
    glow.addColorStop(1, 'rgba(160, 50, 10, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    blob(g, [[w * 0.36, h * 0.8], [w * 0.4, h * 0.5], [w * 0.5, h * 0.28], [w * 0.6, h * 0.52], [w * 0.64, h * 0.8]], C.orange);
    blob(g, [[w * 0.42, h * 0.8], [w * 0.46, h * 0.58], [w * 0.53, h * 0.46], [w * 0.58, h * 0.8]], C.amber);
    for (const s of [-1, 1]) line(g, [[w / 2 - s * 32, h * 0.86], [w / 2 + s * 30, h * 0.78]], C.brown, 9);
    for (let i = 0; i < 16; i++) disc(g, w * (0.2 + rand() * 0.6), rand() * h * 0.5, 1.2, C.amber);
  },
  duskBeach(g, w, h) {
    gradient(g, 0, 0, w, h * 0.6, [C.plum, C.rust, C.orange]);
    gradient(g, 0, h * 0.6, w, h * 0.4, [C.rust, C.deepTeal]);
    disc(g, w * 0.4, h * 0.58, 17, C.amber);
    for (const [x, s] of [[0.66, 1], [0.76, 0.85]]) {
      line(g, [[w * x, h * 0.9], [w * x, h * 0.66]], C.ink, 9 * s);
      disc(g, w * x, h * 0.59, 6 * s, C.ink);
    }
  },
  lake(g, w, h) {
    gradient(g, 0, 0, w, h * 0.55, [C.rust, C.pink, C.amber]);
    polygon(g, [[0, h * 0.56], [w * 0.26, h * 0.22], [w * 0.46, h * 0.46], [w * 0.7, h * 0.16], [w, h * 0.5], [w, h * 0.56]], C.deepTeal);
    gradient(g, 0, h * 0.55, w, h * 0.45, [C.teal, C.deepTeal]);
    blob(g, [[w * 0.3, h * 0.72], [w * 0.7, h * 0.72], [w * 0.62, h * 0.8], [w * 0.38, h * 0.8]], C.rust);
    for (let i = 0; i < 5; i++) line(g, [[w * 0.15, h * (0.62 + i * 0.08)], [w * 0.5, h * (0.62 + i * 0.08)]], 'rgba(250, 200, 130, 0.35)', 2);
  },
  redMoon(g, w, h) {
    gradient(g, 0, 0, w, h, [C.leaf, C.rust]);
    disc(g, w * 0.5, h * 0.44, 36, C.amber);
    hills(g, w, h * 0.7, 26, [C.deepTeal, C.ink], 0.6);
    line(g, [[w * 0.5, h * 0.78], [w * 0.5, h * 0.44], [w * 0.4, h * 0.32]], C.ink, 5);
    for (let i = 0; i < 7; i++) disc(g, w * 0.5 + Math.cos(i) * 20, h * 0.34 + Math.sin(i) * 12, 11, C.ink);
  },
  portrait(g, w, h) {
    gradient(g, 0, 0, w, h, ['#3f4a4a', '#22201f']);
    bust(g, w * 0.52, h * 0.44, 25, { hair: 'afro', shirt: C.brown, tone: '#3a2016', beard: true });
  },
  busker(g, w, h) {
    gradient(g, 0, 0, w, h, ['#8d8778', '#35312b']);
    bust(g, w * 0.5, h * 0.36, 19, { hair: 'cap', shirt: '#d5cdb9', skin: '#bdb39d', tone: '#1c1a18' });
    guitar(g, w * 0.46, h * 0.76, 22, 1.2, '#9a917f', '#1c1a18');
  },
  cat(g, w, h) {
    gradient(g, 0, 0, w, h, [C.mustard, C.rust]);
    disc(g, w / 2, h * 0.86, 46, C.ink, 40);
    disc(g, w / 2, h * 0.48, 29, C.ink, 25);
    for (const s of [-1, 1]) {
      polygon(g, [[w / 2 + s * 27, h * 0.42], [w / 2 + s * 25, h * 0.14], [w / 2 + s * 6, h * 0.32]], C.ink);
      disc(g, w / 2 + s * 11, h * 0.46, 6, C.amber);
      disc(g, w / 2 + s * 11, h * 0.46, 2, C.ink, 5);
    }
  },
  tent(g, w, h, rand) {
    gradient(g, 0, 0, w, h, [C.night, C.deepTeal]);
    for (let i = 0; i < 24; i++) disc(g, rand() * w, rand() * h * 0.5, 1, C.cream);
    for (let i = 0; i < 6; i++) polygon(g, [[w * (i / 5) - 16, h * 0.74], [w * (i / 5), h * (0.3 + (i % 2) * 0.12)], [w * (i / 5) + 16, h * 0.74]], '#10201f');
    fillBand(g, w, h * 0.74, h * 0.26, C.brown);
    polygon(g, [[w * 0.2, h * 0.86], [w * 0.5, h * 0.44], [w * 0.8, h * 0.86]], C.orange);
    polygon(g, [[w * 0.42, h * 0.86], [w * 0.5, h * 0.52], [w * 0.58, h * 0.86]], C.amber);
  },
};

function fillBand(g: Ctx, w: number, y: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, y, w, h);
}

/** 들판에 선 세 사람 (가로 사진) */
function meadow(g: Ctx, w: number, h: number, rand: Rand): void {
  fill(g, w, h, C.white);
  g.save();
  g.beginPath();
  g.rect(9, 9, w - 18, h - 18);
  g.clip();
  gradient(g, 0, 0, w, h * 0.55, ['#8fa9a0', '#d9c79a']);
  hills(g, w, h * 0.46, 50, [C.olive, C.mustard, C.tan], 2.2);
  for (const [x, s, hair] of [[0.26, 13, 'long'], [0.5, 14, 'cap'], [0.76, 13, 'afro']] as const) {
    bust(g, w * x, h * 0.44, s, { hair, shirt: [C.cream, C.rust, C.deepTeal][Math.round(x * 3) - 1] ?? C.brown, tone: C.brown });
  }
  for (let i = 0; i < 60; i++) line(g, [[rand() * w, h - 8], [rand() * w * 0.04 + (i / 60) * w, h * 0.86]], 'rgba(90, 80, 30, 0.6)', 1.5);
  g.restore();
}

// ---- 선반 물건 ----

/** 탁상시계 숫자판 (바늘은 따로 움직인다) */
function clockFace(g: Ctx, s: number): void {
  fill(g, s, s, '#b98645');
  g.fillStyle = '#ecdcb0';
  g.beginPath();
  g.roundRect(12, 12, s - 24, s - 24, 26);
  g.fill();
  for (let i = 0; i < 12; i++) {
    g.save();
    g.translate(s / 2, s / 2);
    g.rotate((i / 12) * TAU);
    g.fillStyle = C.ink;
    g.fillRect(-2, -s * 0.38, i % 3 ? 4 : 7, i % 3 ? 11 : 17);
    g.restore();
  }
}

/** 나뭇결 (가로로 긴 판) */
function wood(g: Ctx, w: number, h: number, rand: Rand, base: string, strength: number): void {
  fill(g, w, h, base);
  for (let i = 0; i < h * 1.6; i++) {
    g.fillStyle = rand() < 0.55 ? `rgba(38, 14, 6, ${(0.05 + rand() * 0.16) * strength})` : `rgba(236, 160, 96, ${(0.04 + rand() * 0.12) * strength})`;
    g.fillRect(rand() * w - 60, rand() * h, w * (0.15 + rand() * 0.6), 0.8 + rand() * 1.6);
  }
  for (let i = 0; i < 3; i++) {
    const [x, y] = [rand() * w, rand() * h];
    for (let r = 9; r > 0; r -= 2.5) disc(g, x, y, r * 2.4, `rgba(40, 14, 6, ${0.1 * strength})`, r * 0.6);
  }
}

/** 책 표지 색과 등의 글·띠 색 (바랜 천 장정) */
const BOOKS: readonly (readonly [string, string])[] = [
  ['#2f6a62', C.amber], ['#4c4238', C.cream], ['#a6342a', C.amber], ['#d98536', C.wine], ['#dfa844', C.wine], ['#7f9a5a', C.cream],
  ['#e2d2a4', C.wine], ['#a83a2c', C.cream], ['#d9c79c', C.deepTeal], ['#e0a63a', C.rust], ['#cfc6a8', C.brown],
];

/** 책등: 위아래 띠와 세로로 쓴 읽히지 않는 제목 */
function spine(g: Ctx, w: number, h: number, base: string, mark: string, rand: Rand): void {
  fill(g, w, h, base);
  const shade = g.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, 'rgba(20, 8, 4, 0.4)');
  shade.addColorStop(0.35, 'rgba(255, 230, 190, 0.14)');
  shade.addColorStop(1, 'rgba(20, 8, 4, 0.4)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  g.fillStyle = mark;
  for (const y of [14, 24, h - 44, h - 34]) g.fillRect(4, y, w - 8, y === 24 || y === h - 44 ? 3 : 7);
  // 세로 제목: 글자 덩어리
  let y = 44;
  while (y < h * 0.7) {
    const letter = 7 + rand() * 7;
    g.fillRect(w * 0.27, y, w * 0.46, letter);
    y += letter + 4;
  }
  disc(g, w / 2, h - 18, 8, mark);
  for (let i = 0; i < 30; i++) {
    g.fillStyle = 'rgba(255, 236, 200, 0.14)';
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 3);
  }
}

/** 눕혀 쌓은 잡지 표지 */
function magazine(g: Ctx, w: number, h: number, rand: Rand, base: string): void {
  fill(g, w, h, base);
  warped(g, 'TAPE HISS', 6, w - 12, flat(6), flat(24), C.wine);
  gradient(g, 8, 30, w * 0.44, h - 40, [C.sky, C.leaf]);
  gradient(g, w * 0.56, 30, w * 0.36, h * 0.4, [C.amber, C.rust]);
  disc(g, w * 0.3, h * 0.6, 12, C.skin);
  for (let i = 0; i < 3; i++) scribble(g, w * 0.56, h * (0.78 + i * 0.07), w * 0.34, 3, C.brown, rand);
}

/** 카세트 케이스 윗면 */
function cassette(g: Ctx, w: number, h: number): void {
  fill(g, w, h, '#3a322c');
  g.fillStyle = '#d8c9a4';
  g.beginPath();
  g.roundRect(10, 10, w - 20, h - 34, 8);
  g.fill();
  g.fillStyle = C.rust;
  g.fillRect(10, 26, w - 20, 7);
  g.fillStyle = '#241d19';
  g.beginPath();
  g.roundRect(34, 38, w - 68, 24, 10);
  g.fill();
  for (const x of [50, w - 50]) disc(g, x, 50, 8, C.cream);
}
