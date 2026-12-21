import { DECAL_ATLAS, NOTE_LINES, NOTES, STICKERS, cellRect, type NoteArt, type StickerArt } from './monitorDecals';
import { createRandom as seeded } from '../../../../lib/math/random';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 모니터 스티커·포스트잇 그림 한 장 (docs/content/home/crtMonitor.md "스티커·포스트잇"). 칸 자리는 `monitorDecals.ts`의 `cellRect`다.
 * 스티커는 그림 둘레를 흰 여백째 오려 낸 모양(칸 밖은 투명, 재질이 알파로 자른다)이고, 같은 모양을 흰 뒷면으로 칠한 칸이 하나 더 있다 (들뜬 귀 뒤쪽).
 * 모든 그림은 지어낸 것이다: 실제 상표·캐릭터·글자체 로고를 본뜨지 않는다.
 * 해진 느낌: 색이 조금 바래고, 잔긁힘·때가 묻고, 가장자리가 군데군데 뜯겼다.
 */

type Ctx = CanvasRenderingContext2D;

const FONTS = FONT_STACKS;

/** 스티커 한 종류: 그림 윤곽(`body`, 여백 안쪽)과 그 안의 그림 (칸 안 좌표, 0~w × 0~h) */
interface StickerDraw {
  /** 흰 여백 두께 (px) */
  readonly border: number;
  body(w: number, h: number, b: number): Path2D;
  paint(g: Ctx, w: number, h: number, b: number, rand: () => number): void;
}

function roundRect(x: number, y: number, w: number, h: number, r: number): Path2D {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
}

function circle(cx: number, cy: number, r: number): Path2D {
  const p = new Path2D();
  p.arc(cx, cy, r, 0, Math.PI * 2);
  return p;
}

/** 원호를 따라 쓴 글자. `top`이면 위쪽 호(왼쪽 → 오른쪽 시계 방향), 아니면 아래쪽 호(글자는 바로 선다) */
function arcText(g: Ctx, text: string, cx: number, cy: number, r: number, top: boolean): void {
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) / r;
  let angle = top ? -Math.PI / 2 - total / 2 : Math.PI / 2 + total / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    const step = widths[i] / r;
    const a = top ? angle + step / 2 : angle - step / 2;
    g.save();
    g.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    g.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
    angle += top ? step : -step;
  });
}

/** 가로 폭에 맞춰 글자 크기를 줄인다 */
function fitFont(g: Ctx, text: string, font: (size: number) => string, size: number, maxWidth: number): number {
  let s = size;
  g.font = font(s);
  while (s > 6 && g.measureText(text).width > maxWidth) {
    s -= 1;
    g.font = font(s);
  }
  return s;
}

function star(cx: number, cy: number, outer: number, inner: number, turn = -Math.PI / 2): Path2D {
  const p = new Path2D();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = turn + (i * Math.PI) / 5;
    if (i === 0) p.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    else p.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  p.closePath();
  return p;
}

function eye(g: Ctx, x: number, y: number, rx: number, ry: number): void {
  g.fillStyle = '#231d2b';
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(x - rx * 0.3, y - ry * 0.35, rx * 0.38, 0, Math.PI * 2);
  g.fill();
}

function blush(g: Ctx, x: number, y: number, r: number): void {
  g.fillStyle = 'rgba(255, 120, 150, 0.55)';
  g.beginPath();
  g.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2);
  g.fill();
}

// ---- 스티커 그림 ----

/** 블로그 로고: 줄무늬 노을 해, 바다, 둘레 띠에 DUSK ROOM */
const duskRoom: StickerDraw = {
  border: 7,
  body: (w, h, b) => circle(w / 2, h / 2, Math.min(w, h) / 2 - b),
  paint(g, w, h, b) {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) / 2 - b;
    const ring = r * 0.2;
    const inner = r - ring;
    const horizon = cy + inner * 0.25;
    const sky = g.createLinearGradient(0, cy - inner, 0, horizon);
    sky.addColorStop(0, '#2c2150');
    sky.addColorStop(0.55, '#8a3a78');
    sky.addColorStop(1, '#f0707a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // 줄무늬 해
    const sunR = inner * 0.58;
    const sun = g.createLinearGradient(0, horizon - sunR, 0, horizon);
    sun.addColorStop(0, '#ffe07a');
    sun.addColorStop(1, '#ff7b54');
    g.save();
    g.beginPath();
    g.rect(0, 0, w, horizon);
    g.clip();
    g.fillStyle = sun;
    g.beginPath();
    g.arc(cx, horizon, sunR, 0, Math.PI * 2);
    g.fill();
    // 해 아래쪽을 가로로 자른 줄 (아래로 갈수록 굵다)
    g.fillStyle = '#c4517a';
    for (let i = 0; i < 4; i++) {
      const y = horizon - sunR * (0.48 - i * 0.13);
      g.fillRect(cx - sunR, y, sunR * 2, 2.5 + i * 2.2);
    }
    g.restore();
    // 바다와 해 그림자
    g.fillStyle = '#2a2755';
    g.fillRect(0, horizon, w, h - horizon);
    g.fillStyle = '#ff9a66';
    for (let i = 0; i < 5; i++) {
      const y = horizon + 6 + i * 9;
      const half = sunR * (0.9 - i * 0.16);
      g.fillRect(cx - half, y, half * 2, 3);
    }
    // 둘레 띠와 글자
    g.lineWidth = ring;
    g.strokeStyle = '#1f1838';
    g.beginPath();
    g.arc(cx, cy, r - ring / 2, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffe7c4';
    g.font = `900 ${ring * 0.78}px ${FONTS.heavy}`;
    arcText(g, 'DUSK ROOM', cx, cy, r - ring / 2, true);
    g.font = `700 ${ring * 0.5}px ${FONTS.round}`;
    g.fillStyle = '#f7a76c';
    arcText(g, '· PLAY · MAKE · REST ·', cx, cy, r - ring / 2, false);
    // 작은 별 둘
    g.fillStyle = '#ffe7c4';
    g.fill(star(cx - inner * 0.55, cy - inner * 0.45, 5, 2));
    g.fill(star(cx + inner * 0.5, cy - inner * 0.6, 4, 1.6));
  },
};

/** 터미널 카피: $ it works on / my machine_ */
const works: StickerDraw = {
  border: 6,
  body: (w, h, b) => roundRect(b, b, w - b * 2, h - b * 2, 10),
  paint(g, w, h, b) {
    g.fillStyle = '#17191f';
    g.fillRect(0, 0, w, h);
    // 창 단추 세 개
    ['#ff6159', '#ffbd2e', '#28c941'].forEach((color, i) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(b + 12 + i * 11, b + 10, 3.4, 0, Math.PI * 2);
      g.fill();
    });
    const size = (h - b * 2) * 0.3;
    g.font = `700 ${size}px ${FONTS.mono}`;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#7dffa1';
    const x = b + 12;
    g.fillText('$ it works on', x, b + (h - b * 2) * 0.55);
    g.fillText('  my machine', x, b + (h - b * 2) * 0.88);
    // 깜빡이는 커서 자리
    const end = x + g.measureText('  my machine').width + 3;
    g.fillRect(end, b + (h - b * 2) * 0.88 - size * 0.75, size * 0.55, size * 0.85);
    // 옅은 주사선
    g.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = b; y < h - b; y += 4) g.fillRect(0, y, w, 1.5);
  },
};

/** 도트 고양이 얼굴. k 테두리, o 주황, d 짙은 줄무늬, y 밝은 볼, p 분홍, e 눈, w 눈빛 */
const CAT_PIXELS = [
  '.kk......kk.',
  'kook....kook',
  'kopokkkkopok',
  'kooodoodoook',
  'koewooooewok',
  'koeeooooeeok',
  'kyyyoppoyyyk',
  'kyyykyykyyyk',
  '.kyyyyyyyyk.',
  '..kkkkkkkk..',
];
const CAT_COLORS: Record<string, string> = { k: '#3a2418', o: '#f29a3c', d: '#c96f26', y: '#ffd9a0', p: '#ff8fa3', e: '#2a2030', w: '#ffffff' };

const pixelCat: StickerDraw = {
  border: 8,
  body(w, h, b) {
    const cols = CAT_PIXELS[0].length;
    const rows = CAT_PIXELS.length;
    const px = Math.min((w - b * 2) / cols, (h - b * 2) / rows);
    const x0 = (w - px * cols) / 2;
    const y0 = (h - px * rows) / 2;
    const p = new Path2D();
    CAT_PIXELS.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && p.rect(x0 + i * px, y0 + j * px, px + 0.5, px + 0.5)));
    return p;
  },
  paint(g, w, h, b) {
    const cols = CAT_PIXELS[0].length;
    const rows = CAT_PIXELS.length;
    const px = Math.min((w - b * 2) / cols, (h - b * 2) / rows);
    const x0 = (w - px * cols) / 2;
    const y0 = (h - px * rows) / 2;
    CAT_PIXELS.forEach((row, j) =>
      [...row].forEach((c, i) => {
        if (c === '.') return;
        g.fillStyle = CAT_COLORS[c];
        g.fillRect(x0 + i * px, y0 + j * px, px + 0.5, px + 0.5);
      }),
    );
  },
};

/** 혀를 내민 꼬마 유령 */
const ghost: StickerDraw = {
  border: 8,
  body(w, h, b) {
    const left = b + 4;
    const right = w - b - 4;
    const r = (right - left) / 2;
    const cx = (left + right) / 2;
    const top = b + 4 + r;
    const bottom = h - b - 6;
    const p = new Path2D();
    p.moveTo(left, top);
    p.arc(cx, top, r, Math.PI, 0);
    p.lineTo(right, bottom - 10);
    // 물결 밑단 세 번
    const step = (right - left) / 3;
    for (let i = 0; i < 3; i++) {
      const x1 = right - step * i;
      const x2 = x1 - step;
      p.quadraticCurveTo(x1 - step / 2, bottom + 14, x2, bottom - 10);
    }
    p.closePath();
    return p;
  },
  paint(g, w, h, b) {
    const fill = g.createLinearGradient(0, b, 0, h - b);
    fill.addColorStop(0, '#fbf8ff');
    fill.addColorStop(1, '#cfc4f2');
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    const cx = w / 2;
    const ey = h * 0.4;
    eye(g, cx - w * 0.15, ey, w * 0.065, h * 0.075);
    eye(g, cx + w * 0.15, ey, w * 0.065, h * 0.075);
    blush(g, cx - w * 0.27, ey + h * 0.1, w * 0.07);
    blush(g, cx + w * 0.27, ey + h * 0.1, w * 0.07);
    // 입과 혀
    g.fillStyle = '#3a2a3e';
    g.beginPath();
    g.ellipse(cx, ey + h * 0.13, w * 0.07, h * 0.055, 0, 0, Math.PI);
    g.fill();
    g.fillStyle = '#ff7f9c';
    g.beginPath();
    g.ellipse(cx + w * 0.02, ey + h * 0.17, w * 0.04, h * 0.04, 0, 0, Math.PI * 2);
    g.fill();
    // 몸 한쪽 그늘
    g.fillStyle = 'rgba(120, 100, 190, 0.18)';
    g.beginPath();
    g.ellipse(w * 0.78, h * 0.62, w * 0.16, h * 0.3, 0, 0, Math.PI * 2);
    g.fill();
  },
};

/** 카피: 404 sleep not found */
const sleep404: StickerDraw = {
  border: 6,
  body: (w, h, b) => roundRect(b, b, w - b * 2, h - b * 2, 16),
  paint(g, w, h, b) {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#b4e2f2');
    bg.addColorStop(1, '#86c1e2');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const ih = h - b * 2;
    g.fillStyle = '#25305f';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = `900 ${ih * 0.62}px ${FONTS.heavy}`;
    g.fillText('404', b + 10, b + ih * 0.78);
    const x = b + 16 + g.measureText('404').width;
    g.font = `800 ${ih * 0.27}px ${FONTS.round}`;
    g.fillText('sleep', x, b + ih * 0.45);
    g.font = `700 ${ih * 0.21}px ${FONTS.round}`;
    g.fillText('not found', x, b + ih * 0.76);
    // 초승달과 zZ
    g.fillStyle = '#ffe58a';
    g.beginPath();
    g.arc(w - b - 20, b + 18, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#9fd2ec';
    g.beginPath();
    g.arc(w - b - 16, b + 15, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = `800 ${ih * 0.16}px ${FONTS.round}`;
    g.fillText('z', w - b - 40, b + ih * 0.42);
    g.font = `800 ${ih * 0.22}px ${FONTS.round}`;
    g.fillText('Z', w - b - 30, b + ih * 0.7);
  },
};

/** 오락실 카피: ▶ PRESS START */
const pressStart: StickerDraw = {
  border: 6,
  body: (w, h, b) => roundRect(b, b, w - b * 2, h - b * 2, (h - b * 2) / 2),
  paint(g, w, h, b) {
    const bg = g.createLinearGradient(0, b, 0, h - b);
    bg.addColorStop(0, '#f2576b');
    bg.addColorStop(1, '#c8324b');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const ih = h - b * 2;
    // 위쪽 광택 띠
    g.fillStyle = 'rgba(255, 255, 255, 0.18)';
    g.fillRect(0, b + ih * 0.12, w, ih * 0.14);
    g.fillStyle = '#fff6e6';
    const x = b + ih * 0.55;
    g.beginPath();
    g.moveTo(x, h / 2 - ih * 0.2);
    g.lineTo(x + ih * 0.32, h / 2);
    g.lineTo(x, h / 2 + ih * 0.2);
    g.closePath();
    g.fill();
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const left = x + ih * 0.5;
    fitFont(g, 'PRESS START', (s) => `900 ${s}px ${FONTS.heavy}`, ih * 0.46, w - b - ih * 0.4 - left);
    g.fillText('PRESS START', left, h / 2 + 1);
  },
};

/** 웃는 초록 슬라임 */
const slime: StickerDraw = {
  border: 8,
  body(w, h, b) {
    const left = b + 4;
    const right = w - b - 4;
    const bottom = h - b - 8;
    const top = b + 6;
    const cx = (left + right) / 2;
    const p = new Path2D();
    p.moveTo(left, bottom - 10);
    p.bezierCurveTo(left - 2, bottom - (bottom - top) * 0.6, cx - (right - left) * 0.3, top + 18, cx - 4, top + 6);
    // 꼭대기 말린 끝
    p.quadraticCurveTo(cx + 2, top - 6, cx + 12, top + 4);
    p.bezierCurveTo(cx + (right - left) * 0.3, top + 16, right + 2, bottom - (bottom - top) * 0.6, right, bottom - 10);
    p.quadraticCurveTo(right, bottom + 4, right - 18, bottom + 2);
    p.lineTo(left + 18, bottom + 2);
    p.quadraticCurveTo(left, bottom + 4, left, bottom - 10);
    p.closePath();
    return p;
  },
  paint(g, w, h) {
    const fill = g.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, '#9ff3b0');
    fill.addColorStop(1, '#2fb768');
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255, 255, 255, 0.6)';
    g.beginPath();
    g.ellipse(w * 0.32, h * 0.38, w * 0.07, h * 0.1, -0.5, 0, Math.PI * 2);
    g.fill();
    const ey = h * 0.6;
    eye(g, w * 0.38, ey, w * 0.06, h * 0.08);
    eye(g, w * 0.62, ey, w * 0.06, h * 0.08);
    blush(g, w * 0.26, ey + h * 0.1, w * 0.06);
    blush(g, w * 0.74, ey + h * 0.1, w * 0.06);
    g.strokeStyle = '#1f4a2c';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(w * 0.5, ey + h * 0.07, w * 0.07, 0.2, Math.PI - 0.2);
    g.stroke();
  },
};

/** 지어낸 게임 회사 로고: POCKET COMET */
const comet: StickerDraw = {
  border: 7,
  body: (w, h, b) => circle(w / 2, h / 2, Math.min(w, h) / 2 - b),
  paint(g, w, h, b) {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) / 2 - b;
    g.fillStyle = '#f6c945';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1d2b5a';
    g.lineWidth = r * 0.07;
    g.beginPath();
    g.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
    g.stroke();
    // 꼬리 세 줄과 별
    g.lineCap = 'round';
    const head: [number, number] = [cx + r * 0.22, cy - r * 0.12];
    [
      [r * 0.12, r * 0.1],
      [r * 0.0, r * 0.08],
      [-r * 0.12, r * 0.06],
    ].forEach(([off, width], i) => {
      const tail = g.createLinearGradient(head[0], head[1], head[0] - r * 0.75, head[1] + r * 0.55);
      tail.addColorStop(0, '#1d2b5a');
      tail.addColorStop(1, 'rgba(29, 43, 90, 0)');
      g.strokeStyle = tail;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(head[0] - off * 0.3, head[1] + off);
      g.lineTo(head[0] - r * (0.7 - i * 0.08), head[1] + r * 0.5 + off);
      g.stroke();
    });
    g.fillStyle = '#1d2b5a';
    g.fill(star(head[0], head[1], r * 0.26, r * 0.11, -Math.PI / 2 + 0.2));
    g.fillStyle = '#1d2b5a';
    g.font = `900 ${r * 0.2}px ${FONTS.heavy}`;
    arcText(g, 'POCKET COMET', cx, cy, r * 0.74, true);
    g.font = `800 ${r * 0.15}px ${FONTS.round}`;
    arcText(g, 'GAMES', cx, cy, r * 0.76, false);
  },
};

/** 졸린 얼굴의 버섯 (갓에 얼굴) */
const mushroom: StickerDraw = {
  border: 8,
  body(w, h, b) {
    const left = b + 4;
    const right = w - b - 4;
    const cx = w / 2;
    const capTop = b + 6;
    const capBottom = h * 0.62;
    const stemW = (right - left) * 0.34;
    const p = new Path2D();
    p.moveTo(left, capBottom);
    p.bezierCurveTo(left, capTop - 4, right, capTop - 4, right, capBottom);
    p.quadraticCurveTo(cx, capBottom + 16, left, capBottom);
    p.closePath();
    p.roundRect(cx - stemW / 2, capBottom - 6, stemW, h - b - 6 - (capBottom - 6), 12);
    return p;
  },
  paint(g, w, h, b) {
    const capBottom = h * 0.62;
    g.fillStyle = '#f6ead2';
    g.fillRect(0, capBottom - 8, w, h);
    const cap = g.createLinearGradient(0, b, 0, capBottom);
    cap.addColorStop(0, '#f7b84a');
    cap.addColorStop(1, '#de8a2c');
    g.fillStyle = cap;
    g.fillRect(0, 0, w, capBottom + 4);
    // 갓 무늬
    g.fillStyle = '#fff4dc';
    [
      [0.3, 0.28, 0.07],
      [0.62, 0.2, 0.05],
      [0.75, 0.38, 0.06],
      [0.2, 0.47, 0.045],
    ].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(w * x, h * y, w * r, 0, Math.PI * 2);
      g.fill();
    });
    // 감은 눈과 입 (갓 아래쪽)
    g.strokeStyle = '#4a2a14';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (const x of [0.4, 0.6]) {
      g.beginPath();
      g.arc(w * x, h * 0.48, w * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    }
    blush(g, w * 0.3, h * 0.53, w * 0.05);
    blush(g, w * 0.7, h * 0.53, w * 0.05);
    // 줄기의 세로 결
    g.strokeStyle = 'rgba(180, 150, 110, 0.4)';
    g.lineWidth = 2;
    for (const x of [0.46, 0.54]) {
      g.beginPath();
      g.moveTo(w * x, capBottom + 10);
      g.lineTo(w * x, h - b - 14);
      g.stroke();
    }
  },
};

/** 육각 배지 로고: LOW POLY CLUB (면을 나눈 보석) */
const lowPoly: StickerDraw = {
  border: 7,
  body(w, h, b) {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w / Math.sqrt(3), h / 2) - b;
    const p = new Path2D();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      if (i === 0) p.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
      else p.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    p.closePath();
    return p;
  },
  paint(g, w, h, b, rand) {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w / Math.sqrt(3), h / 2) - b;
    const corner = (i: number, k = 1): [number, number] => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      return [cx + r * k * Math.cos(a), cy + r * k * Math.sin(a)];
    };
    const palette = ['#3b2d6b', '#5a3f94', '#7c59c2', '#2f8f9d', '#46b6b0', '#9b7be0'];
    const mid: [number, number] = [cx + r * 0.08, cy - r * 0.12];
    for (let i = 0; i < 6; i++) {
      const a = corner(i);
      const c = corner(i + 1);
      const m = corner(i + 0.5, 0.82);
      for (const tri of [
        [mid, a, m],
        [mid, m, c],
      ]) {
        g.fillStyle = palette[Math.floor(rand() * palette.length)];
        g.beginPath();
        g.moveTo(...tri[0]);
        g.lineTo(...tri[1]);
        g.lineTo(...tri[2]);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    // 글자 띠
    const bandY = cy + r * 0.18;
    const bandH = r * 0.5;
    g.fillStyle = '#1b1630';
    g.fillRect(0, bandY, w, bandH);
    g.fillStyle = '#ffe9a8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    fitFont(g, 'LOW POLY', (s) => `900 ${s}px ${FONTS.heavy}`, bandH * 0.46, r * 1.5);
    g.fillText('LOW POLY', cx, bandY + bandH * 0.36);
    g.font = `800 ${bandH * 0.28}px ${FONTS.round}`;
    g.fillStyle = '#8fe3dc';
    g.fillText('· CLUB ·', cx, bandY + bandH * 0.76);
  },
};

const STICKER_DRAWS: Record<StickerArt, StickerDraw> = { duskRoom, works, pixelCat, ghost, sleep404, pressStart, slime, comet, mushroom, lowPoly };

/** 스티커 오려 낸 윤곽 (그림 윤곽 + 흰 여백). 칸 안 좌표 */
function cutStroke(g: Ctx, body: Path2D, border: number): void {
  g.lineJoin = 'round';
  g.lineWidth = border * 2;
  g.stroke(body);
  g.fill(body);
}

/** 바램·잔긁힘·때를 그림 위에 얹는다 (오려 낸 윤곽 안) */
function weather(g: Ctx, w: number, h: number, rand: () => number): void {
  g.fillStyle = 'rgba(236, 224, 200, 0.12)';
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const a = rand() * Math.PI;
    const l = 6 + rand() * 26;
    g.strokeStyle = `rgba(255, 255, 255, ${0.12 + rand() * 0.2})`;
    g.lineWidth = 0.6 + rand() * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(70, 55, 40, ${0.05 + rand() * 0.1})`;
    g.beginPath();
    g.arc(rand() * w, rand() * h, 0.6 + rand() * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  // 손이 닿아 조금 더 바랜 한쪽 귀퉁이
  const fade = g.createRadialGradient(w * 0.9, h * 0.9, 0, w * 0.9, h * 0.9, Math.max(w, h) * 0.5);
  fade.addColorStop(0, 'rgba(245, 236, 215, 0.22)');
  fade.addColorStop(1, 'rgba(245, 236, 215, 0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
}

/** 가장자리 군데군데 뜯긴 자국: 바깥 테두리 띠 위의 점을 골라 지운다. `isPointIn*`는 변환 전 캔버스 좌표를 받으니 칸 자리(ox, oy)를 더한다 */
function nicks(g: Ctx, body: Path2D, border: number, ox: number, oy: number, w: number, h: number, rand: () => number): void {
  g.lineJoin = 'round';
  let made = 0;
  for (let tries = 0; tries < 4000 && made < 9; tries++) {
    const x = rand() * w;
    const y = rand() * h;
    g.lineWidth = border * 2;
    if (!g.isPointInStroke(body, ox + x, oy + y) || g.isPointInPath(body, ox + x, oy + y)) continue;
    g.lineWidth = border * 2 - 5;
    if (g.isPointInStroke(body, ox + x, oy + y)) continue;
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(x, y, 1.5 + rand() * 2.8, 0, Math.PI * 2);
    g.fill();
    g.restore();
    made++;
  }
}

function drawSticker(g: Ctx, art: StickerArt): void {
  const info = STICKERS[art];
  const draw = STICKER_DRAWS[art];
  const aspect = info.size[0] / info.size[1];
  const rand = seeded(art.length * 977 + info.cell * 131);
  for (const [cell, back] of [
    [info.cell, false],
    [info.back, true],
  ] as const) {
    const { x, y, w, h } = cellRect(cell, aspect);
    const b = draw.border;
    g.save();
    g.translate(x, y);
    // 긁힘 선이 옆 칸으로 넘어가지 않게 칸 안으로 자른다
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    const body = draw.body(w, h, b);
    // 오려 낸 흰 여백 (뒷면은 누런 흰 종이)
    g.fillStyle = back ? '#e9e3d6' : '#fbf8f1';
    g.strokeStyle = g.fillStyle;
    cutStroke(g, body, b);
    if (!back) {
      g.save();
      g.clip(body);
      draw.paint(g, w, h, b, rand);
      g.restore();
      // 여백까지 바래고 긁힌다
      g.save();
      g.globalCompositeOperation = 'source-atop';
      weather(g, w, h, rand);
      g.restore();
    } else {
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(150, 135, 110, 0.12)';
      for (let i = 0; i < 40; i++) g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1);
      g.restore();
    }
    nicks(g, body, b, x, y, w, h, seeded(art.length * 31 + info.cell));
    g.restore();
  }
}

// ---- 포스트잇 ----

const NOTE_COLORS: Record<NoteArt, { paper: string; edge: string; ink: string; title: string }> = {
  todo: { paper: '#f8e46c', edge: '#e6cc4f', ink: '#22337a', title: '#c2263b' },
  login: { paper: '#f7a9c4', edge: '#e88aab', ink: '#1f2a5c', title: '#1f2a5c' },
  contacts: { paper: '#a6d9f2', edge: '#86c2e2', ink: '#1d2b55', title: '#b3233a' },
  wifi: { paper: '#bfe8a4', edge: '#9fd384', ink: '#203a24', title: '#203a24' },
};

/** 손으로 그은 듯 조금 흔들리는 선 */
function wobbleLine(g: Ctx, x0: number, y0: number, x1: number, y1: number, rand: () => number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    g.lineTo(x0 + (x1 - x0) * t + (rand() - 0.5) * 1.5, y0 + (y1 - y0) * t + (rand() - 0.5) * 2);
  }
  g.stroke();
}

function heart(g: Ctx, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x - s * 0.9, y - s * 0.3, x - s * 0.35, y - s * 0.9, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.35, y - s * 0.9, x + s * 0.9, y - s * 0.3, x, y + s * 0.35);
  g.fill();
}

function drawNote(g: Ctx, art: NoteArt): void {
  const { x, y, w, h } = cellRect(NOTES[art].cell);
  const colors = NOTE_COLORS[art];
  const content = NOTE_LINES[art];
  const rand = seeded(art.length * 7919);
  g.save();
  g.translate(x, y);
  // 종이: 가운데가 밝고 아래(말려 뜬 쪽)가 조금 짙다
  const paper = g.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, colors.paper);
  paper.addColorStop(0.75, colors.paper);
  paper.addColorStop(1, colors.edge);
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);
  // 종이 결
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '120,100,60'}, ${0.04 + rand() * 0.06})`;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 4, 1);
  }
  const left = w * 0.09;
  const maxWidth = w * 0.84;
  // 제목 (굵은 펜)과 밑줄
  g.fillStyle = colors.title;
  g.strokeStyle = colors.title;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const titleSize = fitFont(g, content.title, (s) => `700 ${s}px ${FONTS.hand}`, h * 0.15, maxWidth);
  g.save();
  g.translate(left, h * 0.19);
  g.rotate(-0.03);
  g.fillText(content.title, 0, 0);
  g.lineWidth = 3;
  g.lineCap = 'round';
  wobbleLine(g, 0, titleSize * 0.22, g.measureText(content.title).width + 8, titleSize * 0.18, rand);
  g.restore();
  // 줄 (볼펜)
  const lines = content.lines;
  const rowH = Math.min(h * 0.14, (h * 0.66) / lines.length);
  g.fillStyle = colors.ink;
  g.strokeStyle = colors.ink;
  g.lineWidth = 2;
  lines.forEach(([text, mark], i) => {
    const baseline = h * 0.33 + rowH * (i + 0.75);
    const tilt = (rand() - 0.5) * 0.04;
    g.save();
    g.translate(left + (rand() - 0.5) * 3, baseline);
    g.rotate(tilt);
    let textX = 0;
    if (mark === 'box' || mark === 'done') {
      const s = rowH * 0.5;
      g.lineWidth = 2;
      g.strokeRect(0, -s, s, s);
      if (mark === 'done') {
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(s * 0.1, -s * 0.55);
        g.lineTo(s * 0.45, -s * 0.1);
        g.lineTo(s * 1.15, -s * 1.15);
        g.stroke();
      }
      textX = s * 1.5;
    }
    const size = fitFont(g, text, (s) => `${s}px ${FONTS.hand}`, rowH * 0.62, maxWidth - textX - (mark === 'heart' ? rowH * 0.6 : 0));
    g.fillText(text, textX, 0);
    const width = g.measureText(text).width;
    if (mark === 'done') {
      g.lineWidth = 1.8;
      wobbleLine(g, textX - 2, -size * 0.3, textX + width + 2, -size * 0.34, rand);
    }
    if (mark === 'heart') {
      g.fillStyle = '#d8264a';
      heart(g, textX + width + rowH * 0.3, -size * 0.32, rowH * 0.32);
      g.fillStyle = colors.ink;
    }
    g.restore();
  });
  // 커피 자국 (할 일 쪽지만): 옅은 반쪽 고리
  if (art === 'todo') {
    g.strokeStyle = 'rgba(120, 72, 30, 0.16)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(w * 0.86, h * 0.12, w * 0.2, Math.PI * 0.45, Math.PI * 1.1);
    g.stroke();
  }
  // 끈끈이 띠 아래 접힌 자국
  g.fillStyle = 'rgba(255, 255, 255, 0.12)';
  g.fillRect(0, h * 0.22, w, 2);
  // 오른쪽 아래 귀퉁이는 글씨 없이 비운다: 말린 쪽지 뒷면이 이 조각을 늘려 쓴다 (monitorDecals.ts addNote)
  g.fillStyle = colors.edge;
  g.fillRect(w * 0.92, h * 0.92, w * 0.08, h * 0.08);
  g.restore();
}

/** 그림 한 장을 그린다 (스티커 10종 + 뒷면, 포스트잇 4장). 문서가 없으면(테스트) null */
export function drawMonitorDecalAtlas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const { columns, rows, cell } = DECAL_ATLAS;
  const canvas = newCanvas(columns * cell, rows * cell);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  for (const art of Object.keys(STICKERS) as StickerArt[]) drawSticker(g, art);
  for (const art of Object.keys(NOTES) as NoteArt[]) drawNote(g, art);
  return canvas;
}
