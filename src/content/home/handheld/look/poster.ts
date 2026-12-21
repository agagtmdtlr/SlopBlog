import { planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { finishMaterial, textureOf } from './studentDesk';
import { createRandom as random } from '../../../../lib/math/random';
import { newCanvas } from '../../canvasArt';

/**
 * 모니터 뒤 벽에 붙인 영화 포스터 두 장 (2026-12-13 사용자 요청: 컴퓨터 뒤쪽 벽에 반지의 제왕이랑 슈퍼맨 영화 포스터).
 * 실제 포스터 그림·로고·배우 얼굴은 쓰지 않고, 그 영화를 떠올리게 하는 팬아트를 그림판에 직접 그린다:
 * - `rings`: 안개 낀 초록·금빛 골짜기, 햇무리 속 금반지, 능선을 걷는 망토 쓴 일행 아홉
 * - `hero`: 잿빛 폭풍 하늘과 연기 오르는 유리 빌딩 숲, 빛줄기를 끌며 날아오르는 빨간 망토 실루엣 (가슴 문장은 넣지 않는다)
 * 색과 분위기는 사용자가 보내 준 두 영화 포스터 사진에서 가져왔다 (2026-12-13). 구도·인물·글씨는 따라 하지 않는다.
 * 둘 다 흰 여백, 접었던 자국, 모서리 테이프, 바랜 종이 결, 읽히지 않는 제작진 글줄, 손글씨 `fan art` 서명을 함께 그린다. 리소스 없음.
 * 영화 제목 글자는 상표라 규칙(docs/rules.md "컨셉": 특정 회사의 이름·상표·로고는 넣지 않는다)대로 기본으로 넣지 않는다 (`POSTER.titles`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 포스터 가운데 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 벽 자리(`wall`)에 놓는다 (`deskLayout.ts`).
 * 메시 하나(그리기 호출 하나)이고 그림자는 받기만 한다.
 */
export const POSTER = {
  /** 약 36 × 53cm (옛 영화 포스터 비율 약 1 : 1.48) */
  width: 4,
  height: 5.9,
  /** 벽에서 띄운 거리 (벽면과 겹쳐 깜박이지 않게), 아래 모서리가 들뜬 만큼 */
  gap: 0.012,
  curl: 0.07,
  /** 면 나눔 (들뜸을 부드럽게) */
  segments: [6, 8] as const,
  /** 그림 크기 (px) */
  canvas: [512, 756] as const,
  /** 광택: 코팅 없는 종이 포스터 */
  roughness: 0.62,
  /** 방 빛 배율: 벽지(1.6)보다 조금 더 받아 저녁 방에서도 그림이 읽히게 */
  fill: 2,
  /** 손글씨 영화 제목을 그릴지. 제목은 상표라 사용자가 정하기 전까지 넣지 않는다 (docs/rules.md "컨셉") */
  titles: false as boolean,
} as const;

/** 포스터 그림 종류 */
export type PosterArt = 'rings' | 'hero';

/** 벽에 붙인 포스터 한 장 (scene 노드) */
export function posterNode(art: PosterArt): Node {
  const map = textureOf(art === 'rings' ? drawRingsPoster() : drawHeroPoster());
  const material = finishMaterial({ map, roughness: POSTER.roughness, surface: SURFACE_KINDS.paper, boost: 1, fill: POSTER.fill });
  const mesh = new Mesh(posterGeometry(), material);
  mesh.name = `${art}Poster`;
  mesh.receiveShadow = true;
  const group = new Node(`${art}Poster`);
  group.add(mesh);
  return group;
}

/** 포스터 판: 벽에서 `gap`만큼 뜨고, 아래 모서리 두 곳은 테이프가 들떠 `curl`만큼 더 들린다 */
export function posterGeometry(): Geometry {
  const { width, height, gap, curl, segments } = POSTER;
  const geometry = planeGeometry({ width, height, widthSegments: segments[0], heightSegments: segments[1] });
  const p = geometry.attribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.get(i, 0) / width + 0.5;
    const v = p.get(i, 1) / height + 0.5;
    const corner = (2 * Math.abs(u - 0.5)) ** 2;
    const bottom = (1 - v) ** 3;
    // 가운데 접힌 자국이 살짝 솟는다
    const fold = 0.008 * Math.max(0, 1 - Math.abs(u - 0.5) * 12);
    p.set(i, 2, gap + curl * corner * bottom + fold);
  }
  p.markChanged();
  geometry.computeVertexNormals();
  return geometry;
}

// ---- 그림 ----

type Ctx = CanvasRenderingContext2D;

/** 그림판과 그림 자리 (흰 여백 안쪽) */
function sheet(): { canvas: HTMLCanvasElement; g: Ctx; W: number; H: number; art: { x: number; y: number; w: number; h: number } } {
  const [W, H] = POSTER.canvas;
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#efe6d2';
  g.fillRect(0, 0, W, H);
  const m = 16;
  return { canvas, g, W, H, art: { x: m, y: m, w: W - 2 * m, h: H - 2 * m } };
}

/** 손글씨처럼 글자마다 조금씩 기울고 오르내리는 한 줄 (가운데 맞춤, 너비에 맞춰 크기를 줄인다) */
function letters(
  g: Ctx,
  text: string,
  cx: number,
  y: number,
  size: number,
  maxWidth: number,
  font: (size: number) => string,
  rand: () => number,
  paint: (ch: string, x: number, y: number) => void,
): void {
  g.font = font(size);
  const spacing = size * 0.04;
  let width = [...text].reduce((sum, ch) => sum + g.measureText(ch).width + spacing, -spacing);
  if (width > maxWidth) {
    size *= maxWidth / width;
    g.font = font(size);
    width = [...text].reduce((sum, ch) => sum + g.measureText(ch).width + size * 0.04, -size * 0.04);
  }
  let x = cx - width / 2;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  for (const ch of text) {
    const advance = g.measureText(ch).width;
    g.save();
    g.translate(x + advance / 2, y + (rand() - 0.5) * size * 0.08);
    g.rotate((rand() - 0.5) * 0.09);
    paint(ch, -advance / 2, 0);
    g.restore();
    x += advance + size * 0.04;
  }
}

/** 아래 출연진·제작진 글줄 자리 (읽히지 않는 가는 줄) */
function billing(g: Ctx, art: { x: number; y: number; w: number; h: number }, color: string, rand: () => number): void {
  g.fillStyle = color;
  const top = art.y + art.h * 0.9;
  for (let row = 0; row < 3; row++) {
    const y = top + row * art.h * 0.018;
    const span = art.w * (row === 2 ? 0.5 : 0.78);
    let x = art.x + (art.w - span) / 2;
    while (x < art.x + (art.w + span) / 2) {
      const word = art.w * (0.02 + rand() * 0.05);
      g.fillRect(x, y, Math.min(word, art.x + (art.w + span) / 2 - x), art.h * 0.006);
      x += word + art.w * 0.012;
    }
  }
}

/** 오른쪽 아래 작은 손글씨 서명: 팬이 그린 포스터 */
function signature(g: Ctx, art: { x: number; y: number; w: number; h: number }, color: string): void {
  g.save();
  g.font = `italic ${art.w * 0.045}px "Segoe Print", "Comic Sans MS", cursive`;
  g.fillStyle = color;
  g.textAlign = 'right';
  g.translate(art.x + art.w * 0.96, art.y + art.h * 0.875);
  g.rotate(-0.06);
  g.fillText('fan art', 0, 0);
  g.restore();
}

/** 바랜 종이: 따뜻한 바램, 얼룩·티, 접었던 자국(가로·세로 가운데), 가장자리 그늘, 네 모서리 테이프 */
function age(g: Ctx, W: number, H: number, rand: () => number): void {
  g.fillStyle = 'rgba(255, 214, 160, 0.1)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const light = rand() < 0.5;
    g.fillStyle = light ? `rgba(255, 248, 230, ${0.04 + rand() * 0.06})` : `rgba(60, 40, 20, ${0.03 + rand() * 0.05})`;
    const r = 0.5 + rand() * 1.6;
    g.fillRect(rand() * W, rand() * H, r, r);
  }
  for (let i = 0; i < 6; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 20 + rand() * 60;
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, 'rgba(150, 110, 60, 0.06)');
    blot.addColorStop(1, 'rgba(150, 110, 60, 0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // 접었던 자국: 밝은 줄과 그 곁 그늘
  const crease = (x0: number, y0: number, x1: number, y1: number, dx: number, dy: number) => {
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(255, 250, 235, 0.28)';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = 'rgba(40, 25, 10, 0.16)';
    g.beginPath();
    g.moveTo(x0 + dx, y0 + dy);
    g.lineTo(x1 + dx, y1 + dy);
    g.stroke();
  };
  crease(W / 2, 0, W / 2, H, 2, 0);
  crease(0, H / 2, W, H / 2, 0, 2);
  const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  edge.addColorStop(0, 'rgba(80, 50, 20, 0)');
  edge.addColorStop(1, 'rgba(80, 50, 20, 0.22)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  // 모서리 테이프 (반투명 누런 셀로판)
  for (const [x, y, turn] of [
    [0, 0, -1],
    [W, 0, 1],
    [0, H, 1],
    [W, H, -1],
  ] as const) {
    g.save();
    g.translate(x - Math.sign(x - W / 2) * 22, y - Math.sign(y - H / 2) * 22);
    g.rotate((turn * Math.PI) / 4 + (rand() - 0.5) * 0.2);
    g.fillStyle = 'rgba(244, 232, 190, 0.6)';
    g.fillRect(-34, -11, 68, 22);
    g.fillStyle = 'rgba(255, 255, 245, 0.25)';
    g.fillRect(-34, -11, 68, 4);
    g.restore();
  }
}

/**
 * 반지의 제왕을 떠올리는 포스터: 안개 낀 초록·금빛 골짜기. 겹겹의 산등성이와 전나무, 금빛 햇무리 속에 뜬 금반지,
 * 가까운 능선 위를 한 줄로 걷는 망토 쓴 일행 아홉 (제목은 `POSTER.titles`일 때 금빛 손글씨)
 */
export function drawRingsPoster(): HTMLCanvasElement {
  const { canvas, g, W, H, art } = sheet();
  const rand = random(1954);
  const { x, y, w, h } = art;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // 하늘: 위는 짙은 올리브, 가운데로 금빛 안개, 아래는 초록 잿빛
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#1b2015');
  sky.addColorStop(0.3, '#4a4a2c');
  sky.addColorStop(0.5, '#b8975a');
  sky.addColorStop(0.68, '#8a8458');
  sky.addColorStop(1, '#2c3020');
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);

  // 금빛 햇무리
  const sun = { x: x + w * 0.5, y: y + h * 0.4 };
  const glow = g.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, w * 0.6);
  glow.addColorStop(0, 'rgba(255, 228, 160, 0.75)');
  glow.addColorStop(0.35, 'rgba(230, 190, 110, 0.3)');
  glow.addColorStop(1, 'rgba(230, 190, 110, 0)');
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);

  // 산등성이 네 겹: 멀수록 안개에 묻혀 밝고 흐리다. 가까운 두 겹에는 전나무
  const ridge = (base: number, rough: number, color: string, trees: number) => {
    const points: [number, number][] = [];
    for (let i = 0; i <= 20; i++) {
      const px = x + (i / 20) * w;
      points.push([px, y + h * base + (rand() - 0.5) * rough + Math.sin(i * 0.9 + base * 10) * rough * 0.6]);
    }
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + h);
    for (const [px, py] of points) g.lineTo(px, py);
    g.lineTo(x + w, y + h);
    g.closePath();
    g.fill();
    for (let t = 0; t < trees; t++) {
      const u = rand();
      const i = Math.min(19, Math.floor(u * 20));
      const f = u * 20 - i;
      const tx = points[i][0] + (points[i + 1][0] - points[i][0]) * f;
      const ty = points[i][1] + (points[i + 1][1] - points[i][1]) * f + 2;
      const th = h * (0.025 + rand() * 0.035);
      g.beginPath();
      g.moveTo(tx, ty - th);
      g.lineTo(tx - th * 0.22, ty);
      g.lineTo(tx + th * 0.22, ty);
      g.closePath();
      g.fill();
    }
    return points;
  };
  const mist = (top: number, alpha: number) => {
    g.save();
    g.filter = 'blur(10px)';
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(226, 222, 186, ${alpha * (0.6 + rand() * 0.4)})`;
      g.beginPath();
      g.ellipse(x + rand() * w, y + h * (top + rand() * 0.04), w * (0.2 + rand() * 0.2), h * 0.02, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  ridge(0.55, h * 0.05, '#8d8a62', 0);
  mist(0.57, 0.5);
  ridge(0.62, h * 0.05, '#666a48', 6);
  mist(0.64, 0.45);
  const walk = ridge(0.71, h * 0.025, '#3f4630', 10);
  mist(0.74, 0.35);
  ridge(0.82, h * 0.04, '#1c2116', 14);

  // 능선 위를 한 줄로 걷는 일행: 망토 쓴 작은 실루엣 아홉, 몇은 지팡이
  g.fillStyle = '#252a1c';
  for (let k = 0; k < 9; k++) {
    const u = 0.28 + k * 0.05;
    const i = Math.min(19, Math.floor(u * 20));
    const f = u * 20 - i;
    const px = walk[i][0] + (walk[i + 1][0] - walk[i][0]) * f;
    const py = walk[i][1] + (walk[i + 1][1] - walk[i][1]) * f + 1;
    const ph = h * (k === 0 || k === 8 ? 0.022 : k % 3 === 1 ? 0.016 : 0.02);
    g.beginPath();
    g.moveTo(px, py - ph);
    g.quadraticCurveTo(px + ph * 0.32, py - ph * 0.7, px + ph * 0.24, py);
    g.lineTo(px - ph * 0.26, py);
    g.quadraticCurveTo(px - ph * 0.3, py - ph * 0.7, px, py - ph);
    g.fill();
    if (k % 4 === 0) g.fillRect(px + ph * 0.28, py - ph * 1.15, 1.2, ph * 1.15);
  }

  // 금반지: 햇무리 가운데 비스듬히 뜬 두꺼운 고리
  const ring = { x: sun.x, y: sun.y, rx: w * 0.13, ry: w * 0.075 };
  const gold = g.createLinearGradient(ring.x - ring.rx, ring.y - ring.ry, ring.x + ring.rx, ring.y + ring.ry);
  gold.addColorStop(0, '#6e4a10');
  gold.addColorStop(0.3, '#f6d27a');
  gold.addColorStop(0.55, '#b8862b');
  gold.addColorStop(0.75, '#fff1b8');
  gold.addColorStop(1, '#7e5616');
  g.save();
  g.shadowColor = 'rgba(255, 214, 120, 0.95)';
  g.shadowBlur = 22;
  g.lineWidth = w * 0.04;
  g.strokeStyle = gold;
  g.beginPath();
  g.ellipse(ring.x, ring.y, ring.rx, ring.ry, -0.2, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  g.lineWidth = w * 0.009;
  g.strokeStyle = 'rgba(70, 40, 10, 0.55)';
  g.beginPath();
  g.ellipse(ring.x, ring.y + w * 0.009, ring.rx - w * 0.018, ring.ry - w * 0.017, -0.2, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  g.strokeStyle = 'rgba(255, 252, 230, 0.85)';
  g.lineWidth = w * 0.006;
  g.beginPath();
  g.ellipse(ring.x, ring.y - w * 0.007, ring.rx + w * 0.009, ring.ry + w * 0.007, -0.2, Math.PI * 1.15, Math.PI * 1.5);
  g.stroke();

  // 전체에 초록·금빛 바랜 색조
  g.fillStyle = 'rgba(120, 110, 50, 0.12)';
  g.fillRect(x, y, w, h);

  // 제목: 금빛 손글씨 세리프 두 줄 (`POSTER.titles`일 때만)
  if (POSTER.titles) ringsTitle(g, art, rand);

  billing(g, art, 'rgba(232, 214, 160, 0.55)', rand);
  signature(g, art, 'rgba(240, 224, 170, 0.7)');
  g.restore();
  age(g, W, H, rand);
  return canvas;
}

function ringsTitle(g: Ctx, { x, y, w, h }: { x: number; y: number; w: number; h: number }, rand: () => number): void {
  const serif = (size: number) => `700 ${size}px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
  const paintGold = (ch: string, px: number, py: number) => {
    g.fillStyle = 'rgba(20, 10, 6, 0.6)';
    g.fillText(ch, px + 2, py + 2);
    g.fillStyle = '#e8c56a';
    g.fillText(ch, px, py);
  };
  letters(g, 'THE LORD OF', x + w / 2, y + h * 0.1, w * 0.09, w * 0.7, serif, rand, paintGold);
  letters(g, 'THE RINGS', x + w / 2, y + h * 0.19, w * 0.15, w * 0.88, serif, rand, paintGold);
}

/**
 * 슈퍼맨을 떠올리는 포스터: 잿빛 폭풍 하늘과 연기 오르는 유리 빌딩 숲, 흩날리는 파편 사이로 빛줄기를 끌며 날아오르는
 * 빨간 망토 실루엣 (가슴 문장은 없다. 제목은 `POSTER.titles`일 때 빨강·노랑 손글씨)
 */
export function drawHeroPoster(): HTMLCanvasElement {
  const { canvas, g, W, H, art } = sheet();
  const rand = random(1978);
  const { x, y, w, h } = art;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // 하늘: 짙은 잿빛 폭풍, 아래로 누런 잿빛 연무
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#22262b');
  sky.addColorStop(0.4, '#4c5258');
  sky.addColorStop(0.72, '#7d7c72');
  sky.addColorStop(1, '#3a3a36');
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);

  // 날아오르는 사람이 지나간 빛줄기: 아래 왼쪽에서 위 오른쪽으로 밝게 갈라진 구름
  const hero = { x: x + w * 0.6, y: y + h * 0.3 };
  g.save();
  g.filter = 'blur(14px)';
  const beam = g.createLinearGradient(x + w * 0.1, y + h * 0.75, hero.x, hero.y);
  beam.addColorStop(0, 'rgba(255, 240, 210, 0)');
  beam.addColorStop(1, 'rgba(255, 244, 220, 0.65)');
  g.strokeStyle = beam;
  g.lineWidth = w * 0.12;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x + w * 0.1, y + h * 0.75);
  g.lineTo(hero.x, hero.y);
  g.stroke();
  g.restore();

  // 뒤쪽 빌딩 숲: 흐린 잿빛 덩이
  const ground = y + h * 0.88;
  let bx = x - 4;
  while (bx < x + w) {
    const bw = w * (0.05 + rand() * 0.07);
    const bh = h * (0.18 + rand() * 0.22);
    g.fillStyle = `rgba(70, 76, 82, ${0.65 + rand() * 0.2})`;
    g.fillRect(bx, ground - bh, bw, y + h - (ground - bh));
    bx += bw + 2;
  }

  // 연기: 빌딩 사이에서 피어오르는 흐린 검은 기둥
  g.save();
  g.filter = 'blur(9px)';
  for (let p = 0; p < 4; p++) {
    let sx = x + w * (0.1 + rand() * 0.8);
    let sy = ground - h * 0.12;
    for (let k = 0; k < 9; k++) {
      g.fillStyle = `rgba(30, 30, 32, ${0.4 - k * 0.03})`;
      g.beginPath();
      g.ellipse(sx, sy, w * (0.03 + k * 0.012), h * (0.02 + k * 0.006), 0, 0, Math.PI * 2);
      g.fill();
      sx += (rand() - 0.3) * w * 0.03;
      sy -= h * 0.035;
    }
  }
  g.restore();

  // 앞 유리 빌딩 셋: 푸른 잿빛 판에 창 격자, 꼭대기 쪽 하늘 반사
  const tower = (left: number, width: number, top: number, tone: string) => {
    const tx = x + w * left;
    const tw = w * width;
    const ty = y + h * top;
    g.fillStyle = tone;
    g.fillRect(tx, ty, tw, y + h - ty);
    const shine = g.createLinearGradient(tx, ty, tx + tw, ty + h * 0.3);
    shine.addColorStop(0, 'rgba(200, 210, 215, 0.22)');
    shine.addColorStop(1, 'rgba(200, 210, 215, 0)');
    g.fillStyle = shine;
    g.fillRect(tx, ty, tw, y + h - ty);
    g.fillStyle = 'rgba(20, 24, 28, 0.55)';
    for (let gx = tx + tw / 7; gx < tx + tw - 1; gx += tw / 7) g.fillRect(gx, ty, 1, y + h - ty);
    for (let gy = ty + 6; gy < y + h; gy += 7) g.fillRect(tx, gy, tw, 1);
    // 깨진 창 몇 곳
    for (let k = 0; k < 6; k++) {
      g.fillStyle = 'rgba(15, 15, 18, 0.8)';
      g.fillRect(tx + rand() * (tw - 8), ty + rand() * (h * 0.5), 6 + rand() * 6, 5 + rand() * 5);
    }
  };
  tower(0.02, 0.24, 0.36, '#3e4a54');
  tower(0.74, 0.22, 0.48, '#35414a');
  tower(0.34, 0.14, 0.62, '#2e383f');

  // 흩날리는 파편: 비스듬한 작은 검은 조각
  for (let k = 0; k < 40; k++) {
    g.save();
    g.translate(x + rand() * w, y + h * (0.2 + rand() * 0.65));
    g.rotate(rand() * Math.PI);
    g.fillStyle = `rgba(22, 22, 24, ${0.5 + rand() * 0.4})`;
    const s = 1.5 + rand() * 5;
    g.fillRect(-s, -s * 0.4, s * 2, s * 0.8);
    g.restore();
  }

  // 날아오르는 사람: 위 오른쪽으로 비스듬히, 어두운 몸과 펄럭이는 빨간 망토 (빛줄기 끝)
  g.save();
  g.translate(hero.x, hero.y);
  g.rotate(-0.55);
  const s = w * 0.0085;
  g.fillStyle = '#b8222a';
  g.beginPath();
  g.moveTo(-4 * s, -9 * s);
  g.bezierCurveTo(-14 * s, 6 * s, -10 * s, 22 * s, -22 * s, 38 * s);
  g.bezierCurveTo(-10 * s, 34 * s, -2 * s, 42 * s, 6 * s, 35 * s);
  g.bezierCurveTo(10 * s, 31 * s, 14 * s, 38 * s, 21 * s, 32 * s);
  g.bezierCurveTo(10 * s, 18 * s, 9 * s, 2 * s, 5 * s, -9 * s);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(60, 6, 12, 0.4)';
  g.beginPath();
  g.moveTo(-2 * s, -4 * s);
  g.bezierCurveTo(-6 * s, 12 * s, -2 * s, 24 * s, -6 * s, 34 * s);
  g.lineTo(-1 * s, 35 * s);
  g.bezierCurveTo(2 * s, 22 * s, 1 * s, 10 * s, 1 * s, -4 * s);
  g.fill();
  g.fillStyle = '#1b2230';
  g.beginPath();
  g.roundRect(-3.6 * s, 6 * s, 3.2 * s, 16 * s, 1.4 * s);
  g.roundRect(0.4 * s, 6 * s, 3.2 * s, 15 * s, 1.4 * s);
  g.roundRect(-4.5 * s, -9 * s, 9 * s, 17 * s, 3.5 * s);
  g.roundRect(-1.6 * s, -24 * s, 3.4 * s, 17 * s, 1.6 * s);
  g.fill();
  g.beginPath();
  g.arc(0.1 * s, -24.5 * s, 2 * s, 0, Math.PI * 2);
  g.arc(-3.4 * s, -11.5 * s, 3.2 * s, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 전체를 차갑고 바랜 잿빛으로
  g.fillStyle = 'rgba(90, 100, 110, 0.12)';
  g.fillRect(x, y, w, h);

  // 제목: 빨강에 노란 테두리, 굵은 손글씨 (`POSTER.titles`일 때만)
  if (POSTER.titles) heroTitle(g, art, rand);

  billing(g, art, 'rgba(220, 224, 226, 0.55)', rand);
  signature(g, art, 'rgba(230, 232, 234, 0.7)');
  g.restore();
  age(g, W, H, rand);
  return canvas;
}

function heroTitle(g: Ctx, { x, y, w, h }: { x: number; y: number; w: number; h: number }, rand: () => number): void {
  const bold = (size: number) => `900 ${size}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`;
  letters(g, 'SUPERMAN', x + w / 2, y + h * 0.16, w * 0.16, w * 0.9, bold, rand, (ch, px, py) => {
    g.lineJoin = 'round';
    g.lineWidth = w * 0.022;
    g.strokeStyle = '#13235a';
    g.strokeText(ch, px + 3, py + 3);
    g.strokeStyle = '#f6c945';
    g.strokeText(ch, px, py);
    g.fillStyle = '#d8262b';
    g.fillText(ch, px, py);
  });
}
