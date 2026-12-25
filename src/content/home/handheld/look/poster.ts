import { planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { FRAME, frameGeometry, frameMesh } from './frames';
import { finishMaterial, textureOf } from './studentDesk';
import { createRandom as random } from '../../../../lib/math/random';
import { newCanvas } from '../../canvasArt';

/**
 * 모니터 뒤 벽에 건 옛 공상 과학 영화풍 액자 포스터 큰 것 두 장과 작은 것 한 장 (2026-12-25 사용자 요청: 밋밋한 모니터 뒤 벽을 보내 준 이미지처럼).
 * 모두 지어낸 그림과 제목이다 (docs/rules.md "컨셉": 실제 영화·회사의 이름·상표·로고는 넣지 않는다). 리소스 없음:
 * - `ring`: 노을빛 외계 분화구 땅 위에 뜬 빛나는 고리, 비행접시 둘, 유리 돔 마을. 제목 `ORANGE ORBIT`
 * - `launch`: 커다란 주황 달을 배경으로 날아오르는 은빛 로켓과 빨간 날개, 바둑판 땅과 산. 제목 `LATE NIGHT LAUNCH`
 * - `snack`: 청록 하늘을 가로지르는 로켓과 고리 행성 (작은 포스터, 같은 날 두 번째 레퍼런스). 제목 `MOON SNACK RUN`
 * 2026-12-13~24에는 테이프로 붙인 영화 팬아트 두 장(금반지 골짜기, 빨간 망토)이었다. 배치 이름(`ringsPoster`·`heroPoster`)은 그대로 쓴다.
 * 방 빛이 붉고 톤 매핑 대비가 세어 푸른 그림은 검게 묻힌다. 그래서 그림은 주황·크림·빨강을 밝게 쓴다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 액자 가운데 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 벽 자리(`wall`)에 놓는다 (`deskLayout.ts`).
 * 그림 판과 액자(`frames.ts`) 메시 둘이고 그림자는 받기만 한다.
 */
export const POSTER = {
  /** 그림 크기: 약 36 × 53cm (옛 영화 포스터 비율 약 1 : 1.48). 액자는 이 둘레에 더 붙는다 (`frameSize`) */
  width: 4,
  height: 5.9,
  /** 그림 크기 (px) */
  canvas: [512, 756] as const,
  /** 에어컨 오른쪽 위에 거는 작은 포스터 (약 17 × 25cm)와 그 그림 크기 */
  small: { width: 1.9, height: 2.8 },
  smallCanvas: [320, 472] as const,
  /** 광택: 코팅 없는 종이 포스터 */
  roughness: 0.62,
  /**
   * 그림에 곱하는 색과 방 빛 배율: 붉은 방 빛에 주황·크림이 모두 빨강으로 뭉개지지 않게 붉은 몫을 덜고,
   * 그만큼 방 빛을 더 받는다 (벽은 1.6)
   */
  tint: 0xdcebff,
  /** 밝은 주황의 초록·파랑을 키우는 색 (`brightenOranges`) */
  dodge: 'rgb(0, 62, 26)',
  fill: 3.4,
} as const;

/** 포스터 그림 종류 */
export type PosterArt = 'ring' | 'launch' | 'snack';

const DRAW: Readonly<Record<PosterArt, () => HTMLCanvasElement>> = { ring: drawRingPoster, launch: drawLaunchPoster, snack: drawSnackPoster };

/** 그림 크기 (월드): 작은 포스터만 따로 */
export const posterSize = (art: PosterArt): { readonly width: number; readonly height: number } => (art === 'snack' ? POSTER.small : POSTER);

/** 액자에 넣은 포스터 한 장 (scene 노드) */
export function posterNode(art: PosterArt): Node {
  const { width, height } = posterSize(art);
  const map = textureOf(DRAW[art]());
  const material = finishMaterial({ map, color: POSTER.tint, roughness: POSTER.roughness, surface: SURFACE_KINDS.paper, boost: 1, fill: POSTER.fill });
  const mesh = new Mesh(posterGeometry(width, height), material);
  mesh.name = `${art}Poster`;
  mesh.receiveShadow = true;
  const group = new Node(`${art}Poster`);
  group.add(mesh, frameMesh(frameGeometry(width, height)));
  return group;
}

/** 포스터 판: 액자 대지 바로 앞의 평평한 종이 */
export function posterGeometry(width: number = POSTER.width, height: number = POSTER.height): Geometry {
  const geometry = planeGeometry({ width, height });
  geometry.translate(0, 0, FRAME.art);
  return geometry;
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;
type Stops = readonly (readonly [number, string])[];

const HEAVY = 'Impact, "Arial Black", "Arial Bold", sans-serif';

/** 그림판과 위에서 아래로 번지는 하늘 */
function sheet(sky: Stops, [W, H]: readonly [number, number] = POSTER.canvas): { canvas: HTMLCanvasElement; g: Ctx; W: number; H: number } {
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d')!;
  g.fillStyle = vertical(g, 0, H, sky);
  g.fillRect(0, 0, W, H);
  return { canvas, g, W, H };
}

function vertical(g: Ctx, from: number, to: number, stops: Stops): CanvasGradient {
  const gradient = g.createLinearGradient(0, from, 0, to);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

function dot(g: Ctx, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  g.fill();
}

function polygon(g: Ctx, points: readonly (readonly [number, number])[]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}

/** 별: 위쪽 `depth`까지 흩뿌린 점과 십자로 빛나는 큰 별 몇 */
function stars(g: Ctx, W: number, depth: number, count: number, rand: () => number): void {
  for (let i = 0; i < count; i++) {
    g.fillStyle = `rgba(255, 236, 200, ${0.35 + rand() * 0.65})`;
    dot(g, rand() * W, rand() * depth, 0.6 + rand() * 1.2);
  }
  g.fillStyle = '#fff2d2';
  for (let i = 0; i < 6; i++) {
    const [x, y, r] = [rand() * W, rand() * depth, 5 + rand() * 5];
    g.fillRect(x - r, y - 0.7, 2 * r, 1.4);
    g.fillRect(x - 0.7, y - r, 1.4, 2 * r);
  }
}

/** 삐죽삐죽한 산등성이: 바닥 높이 `base`에서 `rough`만큼 오르내린다 */
function ridge(g: Ctx, W: number, H: number, base: number, rough: number, steps: number, color: string, rand: () => number): void {
  const points: [number, number][] = [[0, H]];
  for (let i = 0; i <= steps; i++) points.push([(i / steps) * W, base - (i % 2 ? rough : rough * 0.25) * (0.5 + rand() * 0.5)]);
  points.push([W, H]);
  g.fillStyle = color;
  polygon(g, points);
}

/** 한 줄 제목: 너비 `width`에 맞춰 가로로 늘이고, 짙은 그림자를 깐다 */
function title(g: Ctx, text: string, cx: number, y: number, size: number, width: number, color: string): void {
  g.save();
  g.font = `italic 900 ${size}px ${HEAVY}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.translate(cx, y);
  g.scale(width / Math.max(1, g.measureText(text).width), 1);
  g.fillStyle = 'rgba(40, 8, 12, 0.85)';
  g.fillText(text, 4, 5);
  g.fillStyle = color;
  g.fillText(text, 0, 0);
  g.restore();
}

/** 작은 글 한 줄 (자간을 벌린 고딕) */
function caption(g: Ctx, text: string, cx: number, y: number, size: number, color: string): void {
  g.font = `700 ${size}px "Trebuchet MS", Verdana, Arial, sans-serif`;
  g.textAlign = 'center';
  g.fillStyle = color;
  g.fillText([...text].join('\u200a'), cx, y);
}

/** 로켓: (`x`, `y`)에서 `turn`만큼 오른쪽으로 기울고, 뒤로 불꽃 꼬리를 끈다 */
function rocket(g: Ctx, x: number, y: number, turn: number, size: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(size, size);
  const flame = vertical(g, 78, 230, [
    [0, 'rgba(255, 248, 214, 1)'],
    [0.3, 'rgba(255, 176, 70, 0.9)'],
    [1, 'rgba(230, 70, 40, 0)'],
  ]);
  g.fillStyle = flame;
  polygon(g, [
    [-15, 78],
    [15, 78],
    [44, 230],
    [0, 206],
    [-44, 230],
  ]);
  // 넓게 뻗은 빨간 날개
  g.fillStyle = '#d8301f';
  polygon(g, [
    [-14, 10],
    [-74, 92],
    [-58, 98],
    [-16, 78],
  ]);
  g.fillStyle = '#a81c1a';
  polygon(g, [
    [14, 10],
    [74, 92],
    [58, 98],
    [16, 78],
  ]);
  // 몸통: 은빛, 빨간 코와 둥근 창 둘
  const hull = g.createLinearGradient(-20, 0, 20, 0);
  hull.addColorStop(0, '#fff2da');
  hull.addColorStop(0.45, '#e6c9a4');
  hull.addColorStop(1, '#8c5a4a');
  g.fillStyle = hull;
  g.beginPath();
  g.moveTo(0, -104);
  g.bezierCurveTo(26, -58, 24, 30, 15, 80);
  g.lineTo(-15, 80);
  g.bezierCurveTo(-24, 30, -26, -58, 0, -104);
  g.fill();
  g.fillStyle = '#e8402a';
  g.beginPath();
  g.moveTo(0, -104);
  g.bezierCurveTo(10, -86, 15, -72, 17, -58);
  g.lineTo(-17, -58);
  g.bezierCurveTo(-15, -72, -10, -86, 0, -104);
  g.fill();
  polygon(g, [
    [0, 34],
    [6, 96],
    [-6, 96],
  ]);
  for (const y of [-28, 4]) {
    g.fillStyle = '#7a2c24';
    dot(g, 0, y, 9);
    g.fillStyle = '#ffe08a';
    dot(g, 0, y, 6);
  }
  g.restore();
}

/** 맨 아래 제작진 글줄 자리 (읽히지 않는 가는 줄) */
function billing(g: Ctx, W: number, top: number, color: string, rand: () => number): void {
  g.fillStyle = color;
  for (let row = 0; row < 3; row++) {
    const span = W * (row === 2 ? 0.42 : 0.74);
    let x = (W - span) / 2;
    while (x < (W + span) / 2) {
      const word = W * (0.02 + rand() * 0.05);
      g.fillRect(x, top + row * 11, Math.min(word, (W + span) / 2 - x), 4);
      x += word + W * 0.012;
    }
  }
}

/** 오래 걸어 둔 종이: 따뜻한 바램, 잔티, 가장자리 그늘 */
function age(g: Ctx, W: number, H: number, rand: () => number): void {
  g.fillStyle = 'rgba(255, 206, 140, 0.07)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rand() < 0.5 ? `rgba(255, 246, 224, ${0.04 + rand() * 0.07})` : `rgba(50, 28, 14, ${0.04 + rand() * 0.06})`;
    const r = 0.6 + rand() * 1.6;
    g.fillRect(rand() * W, rand() * H, r, r);
  }
  const edge = g.createRadialGradient(W / 2, H / 2, W * 0.5, W / 2, H / 2, Math.hypot(W, H) * 0.56);
  edge.addColorStop(0, 'rgba(50, 20, 10, 0)');
  edge.addColorStop(1, 'rgba(50, 20, 10, 0.3)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
}

/**
 * 붉은 방 빛에서 주황이 빨강으로 뭉개지므로, 밝은 곳일수록 초록·파랑 몫을 크게 키운다 (방에서 보면 다시 주황으로 보인다).
 * 크림색 글자·로켓은 초록 기가 돌므로 이것을 부른 뒤에 그린다
 */
function brightenOranges(g: Ctx, W: number, H: number): void {
  g.save();
  g.globalCompositeOperation = 'color-dodge';
  g.fillStyle = POSTER.dodge;
  g.fillRect(0, 0, W, H);
  g.restore();
}

/** `ORANGE ORBIT`: 노을빛 외계 땅 위에 뜬 빛나는 고리와 비행접시 */
export function drawRingPoster(): HTMLCanvasElement {
  const { canvas, g, W, H } = sheet([
    [0, '#3a1430'],
    [0.22, '#7c2434'],
    [0.42, '#cf4a26'],
    [0.58, '#f79a3a'],
    [0.66, '#ffd07a'],
    [1, '#a03a20'],
  ]);
  const rand = random(2125);
  stars(g, W, H * 0.42, 120, rand);

  // 멀리 뜬 작은 달 둘
  g.fillStyle = '#ffc98a';
  dot(g, W * 0.84, H * 0.3, 22);
  g.fillStyle = 'rgba(150, 50, 34, 0.55)';
  dot(g, W * 0.86, H * 0.293, 19);
  g.fillStyle = '#ffb46a';
  dot(g, W * 0.13, H * 0.36, 9);

  // 빛나는 고리: 번지는 빛, 두꺼운 유리 고리, 안쪽 그늘과 윗면 광
  const ring = { x: W * 0.48, y: H * 0.39, rx: W * 0.25, ry: W * 0.2 };
  const halo = g.createRadialGradient(ring.x, ring.y, ring.rx * 0.5, ring.x, ring.y, ring.rx * 1.9);
  halo.addColorStop(0, 'rgba(255, 214, 140, 0.55)');
  halo.addColorStop(1, 'rgba(255, 170, 90, 0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);
  const stroke = (color: string | CanvasGradient, width: number, from = 0, to = Math.PI * 2, grow = 0) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    g.ellipse(ring.x, ring.y, ring.rx + grow, ring.ry + grow, -0.32, from, to);
    g.stroke();
  };
  const glass = g.createLinearGradient(ring.x - ring.rx, ring.y - ring.ry, ring.x + ring.rx, ring.y + ring.ry);
  glass.addColorStop(0, '#ffe9b0');
  glass.addColorStop(0.35, '#ff8a3c');
  glass.addColorStop(0.65, '#b8301e');
  glass.addColorStop(1, '#ffc46a');
  stroke('rgba(90, 16, 20, 0.6)', 46, 0, Math.PI * 2, 3);
  stroke(glass, 38);
  stroke('rgba(255, 246, 214, 0.95)', 6, Math.PI * 0.95, Math.PI * 1.55, 9);
  stroke('rgba(255, 224, 160, 0.7)', 4, Math.PI * 0.05, Math.PI * 0.6, -12);

  // 산과 분화구 땅
  ridge(g, W, H, H * 0.665, 58, 15, '#b5432a', rand);
  ridge(g, W, H, H * 0.7, 40, 21, '#8a2a22', rand);
  g.fillStyle = vertical(g, H * 0.69, H, [
    [0, '#e2703a'],
    [0.4, '#b23f26'],
    [1, '#4a1420'],
  ]);
  g.fillRect(0, H * 0.7, W, H * 0.3);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const [x, y, r] = [rand() * W, H * (0.72 + 0.17 * t), 10 + 34 * t];
    g.fillStyle = 'rgba(80, 20, 24, 0.75)';
    dot(g, x, y, r, r * 0.3);
    g.fillStyle = 'rgba(255, 176, 100, 0.55)';
    dot(g, x, y + r * 0.12, r * 0.86, r * 0.2);
  }

  // 유리 돔 마을: 불 켜진 돔 셋과 탑
  const dome = (x: number, r: number) => {
    const y = H * 0.755;
    g.fillStyle = '#5a1a24';
    g.fillRect(x - r * 1.1, y, r * 2.2, r * 0.3);
    const shell = g.createRadialGradient(x - r * 0.3, y - r * 0.5, r * 0.1, x, y, r);
    shell.addColorStop(0, '#fff0c0');
    shell.addColorStop(1, '#f08a3e');
    g.fillStyle = shell;
    g.beginPath();
    g.arc(x, y, r, Math.PI, 0);
    g.fill();
  };
  g.fillStyle = '#5a1a24';
  g.fillRect(W * 0.55, H * 0.68, 7, H * 0.08);
  g.fillRect(W * 0.44, H * 0.7, 5, H * 0.06);
  dome(W * 0.42, 24);
  dome(W * 0.58, 30);
  dome(W * 0.5, 40);

  // 비행접시 둘: 아래로 빛기둥
  const saucer = (x: number, y: number, r: number) => {
    const beam = vertical(g, y, H * 0.77, [
      [0, 'rgba(255, 240, 190, 0.7)'],
      [1, 'rgba(255, 220, 150, 0)'],
    ]);
    g.fillStyle = beam;
    polygon(g, [
      [x - r * 0.3, y],
      [x + r * 0.3, y],
      [x + r * 1.1, H * 0.77],
      [x - r * 1.1, H * 0.77],
    ]);
    g.fillStyle = '#ffe2a0';
    dot(g, x, y - r * 0.2, r * 0.42, r * 0.34);
    g.fillStyle = '#5c1c26';
    dot(g, x, y, r, r * 0.24);
    g.fillStyle = '#e8784a';
    dot(g, x, y - r * 0.06, r * 0.94, r * 0.15);
    g.fillStyle = '#fff0c4';
    for (let k = -2; k <= 2; k++) dot(g, x + k * r * 0.34, y + r * 0.08, r * 0.055);
  };
  saucer(W * 0.2, H * 0.575, 52);
  saucer(W * 0.8, H * 0.55, 40);

  brightenOranges(g, W, H);
  title(g, 'ORANGE', W / 2, H * 0.115, 84, W * 0.8, '#ffe7b4');
  title(g, 'ORBIT', W / 2, H * 0.205, 72, W * 0.56, '#ffb878');
  caption(g, 'A TALE FROM THE FAR SIDE OF THE DESK', W / 2, H * 0.905, 15, '#ffdca4');
  billing(g, W, H * 0.925, 'rgba(255, 214, 160, 0.7)', rand);
  age(g, W, H, rand);
  return canvas;
}

/** `LATE NIGHT LAUNCH`: 주황 달 앞을 가로질러 오르는 빨간 날개 로켓과 바둑판 땅 */
export function drawLaunchPoster(): HTMLCanvasElement {
  const { canvas, g, W, H } = sheet([
    [0, '#241a3e'],
    [0.3, '#57224a'],
    [0.52, '#b43a3c'],
    [0.66, '#ff9a48'],
    [1, '#30142c'],
  ]);
  const rand = random(1987);
  stars(g, W, H * 0.5, 170, rand);

  // 큰 달: 왼쪽 위로 밝고 구덩이가 몇
  const moon = { x: W * 0.4, y: H * 0.36, r: W * 0.33 };
  const face = g.createRadialGradient(moon.x - moon.r * 0.35, moon.y - moon.r * 0.4, moon.r * 0.1, moon.x, moon.y, moon.r);
  face.addColorStop(0, '#fff0c2');
  face.addColorStop(0.45, '#ffb556');
  face.addColorStop(1, '#d9502c');
  g.fillStyle = face;
  dot(g, moon.x, moon.y, moon.r);
  g.fillStyle = 'rgba(190, 70, 36, 0.35)';
  for (const [u, v, r] of [
    [-0.45, -0.1, 0.16],
    [0.05, 0.45, 0.2],
    [-0.2, -0.55, 0.1],
    [0.5, 0.3, 0.12],
    [-0.5, 0.4, 0.09],
  ])
    dot(g, moon.x + u * moon.r, moon.y + v * moon.r, r * moon.r);

  // 산 두 겹과 바둑판 땅
  ridge(g, W, H, H * 0.7, 66, 13, '#8c2c3a', rand);
  ridge(g, W, H, H * 0.71, 38, 19, '#4e1a34', rand);
  const horizon = H * 0.7;
  g.fillStyle = vertical(g, horizon, H, [
    [0, '#7a2038'],
    [1, '#1e1028'],
  ]);
  g.fillRect(0, horizon, W, H - horizon);
  g.strokeStyle = '#ffa04e';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const y = horizon + (H - horizon) * (i / 10) ** 2;
    g.moveTo(0, y);
    g.lineTo(W, y);
  }
  for (let i = -9; i <= 9; i++) {
    g.moveTo(W / 2 + i * 16, horizon);
    g.lineTo(W / 2 + i * W * 0.24, H);
  }
  g.stroke();

  brightenOranges(g, W, H);
  rocket(g, W * 0.58, H * 0.36, 0.62, 1.5);

  title(g, 'LATE NIGHT', W / 2, H * 0.845, 66, W * 0.72, '#ffe7b4');
  title(g, 'LAUNCH', W / 2, H * 0.925, 70, W * 0.62, '#ffb070');
  billing(g, W, H * 0.945, 'rgba(255, 214, 160, 0.7)', rand);
  caption(g, 'NO SIGNAL. NO SLEEP. ONE MORE TRY.', W / 2, H * 0.055, 16, '#ffdca4');
  age(g, W, H, rand);
  return canvas;
}

/** `MOON SNACK RUN`: 청록 하늘을 가로지르는 로켓, 고리 행성, 뾰족한 바위 (작은 포스터) */
export function drawSnackPoster(): HTMLCanvasElement {
  // 붉은 방 빛에서 청록이 검어지지 않게 옅게 칠한다
  const { canvas, g, W, H } = sheet(
    [
      [0, '#4f8f8c'],
      [0.45, '#8fc2ac'],
      [0.72, '#ffe2a8'],
      [1, '#e8925a'],
    ],
    POSTER.smallCanvas,
  );
  const rand = random(1959);
  stars(g, W, H * 0.6, 60, rand);
  g.fillStyle = '#f2a05a';
  dot(g, W * 0.24, H * 0.36, 34);
  g.fillStyle = 'rgba(150, 60, 34, 0.45)';
  dot(g, W * 0.28, H * 0.375, 27);
  g.strokeStyle = '#fff0cc';
  g.lineWidth = 6;
  g.beginPath();
  g.ellipse(W * 0.24, H * 0.36, 58, 14, -0.35, 0, Math.PI * 2);
  g.stroke();
  ridge(g, W, H, H * 0.84, 70, 9, '#c4683c', rand);
  ridge(g, W, H, H * 0.9, 44, 13, '#7a3428', rand);
  rocket(g, W * 0.6, H * 0.5, 0.7, 0.98);
  title(g, 'MOON SNACK', W / 2, H * 0.115, 46, W * 0.86, '#fff0cc');
  title(g, 'RUN', W / 2, H * 0.215, 50, W * 0.34, '#ffb878');
  caption(g, 'BACK BEFORE THE LOADING ENDS', W / 2, H * 0.955, 11, '#ffe2b4');
  age(g, W, H, rand);
  return canvas;
}
