/**
 * 장패드 인쇄 그림 (2026-12-13 사용자 요청: 장패드 그림을 지금 테마에 어울리는 일러스트로). 남의 그림 대신 코드로 그린 노을 풍경이다.
 * 창밖 노을(`../../sunsetSky.ts`)과 같은 색으로, 오른쪽 마우스 자리에 줄무늬 진 낮은 해와 바다 물빛, 왼쪽에 겹친 언덕과 불 켜진 지붕들,
 * 왼쪽 끝 전봇대에서 뻗은 전선과 그 위 새 셋, 앞쪽 기와지붕 위에 웅크린 고양이를 둔다.
 *
 * 캔버스 좌표: 위가 장패드 뒤(모니터 쪽), 아래가 앞(앉은 사람 쪽)이다. 키보드가 가운데 왼쪽(가로 0.12~0.72)을 덮고
 * 머그·스마트폰·게임기가 앞 띠(가로 0.35·0.54·0.72)에 놓이므로, 볼거리는 키보드 밖 오른쪽(해·고양이)과 뒤 띠(전선·새)에 둔다.
 * 그림은 칠할 목록(`deskMatArt`, 순수 자료)과 그것을 캔버스에 칠하는 `paintDeskMatArt`로 나눠, 테스트가 자리를 본다.
 * three.js를 가져오지 않는다.
 */

/** 색 하나, 또는 캔버스 절대 좌표의 그러데이션 */
export type ArtFill =
  | string
  | { readonly linear: readonly [number, number, number, number]; readonly stops: readonly (readonly [number, string])[] }
  | { readonly radial: readonly [number, number, number]; readonly stops: readonly (readonly [number, string])[] };

/** 칠할 것 하나 */
export type ArtShape =
  | { readonly kind: 'rect'; readonly name: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly fill: ArtFill }
  | { readonly kind: 'poly'; readonly name: string; readonly points: readonly number[]; readonly fill: ArtFill }
  | { readonly kind: 'ellipse'; readonly name: string; readonly x: number; readonly y: number; readonly rx: number; readonly ry: number; readonly fill: ArtFill }
  | { readonly kind: 'line'; readonly name: string; readonly points: readonly number[]; readonly width: number; readonly color: string };

/** 그림 구도 (가로·세로 0~1 몫) */
export const DESK_MAT_ART = {
  /** 지평선 높이 */
  horizon: 0.56,
  /** 해 가운데(가로)와 반지름(세로 몫). 마우스 자리 */
  sun: { u: 0.84, lift: 0.07, radius: 0.21 },
  /** 앞 지붕 윗선 높이 (왼쪽, 오른쪽) */
  roof: [0.85, 0.8] as const,
  /** 전봇대 자리 (가로) */
  pole: 0.065,
  /** 고양이 자리 (가로) */
  cat: 0.9,
  /** 전선 위 새 자리 (가로) */
  birds: [0.43, 0.475, 0.57] as const,
} as const;

/** 창밖 노을 하늘과 같은 색 단계 (`sunsetSky.ts`) */
const SKY_STOPS: readonly (readonly [number, string])[] = [
  [0, '#4b4a8c'],
  [0.4, '#a26a8e'],
  [0.72, '#d9746a'],
  [0.92, '#ffaa5c'],
  [1, '#ffd08a'],
];

const INK = '#22141d';

/** 되풀이되는 작은 난수 */
function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** 앞 지붕 윗선 높이 (픽셀) */
function roofTop(x: number, width: number, height: number): number {
  const [left, right] = DESK_MAT_ART.roof;
  return height * (left + (right - left) * (x / width));
}

/** 처진 전선: 두 끝 사이를 포물선으로 늘어뜨린다 */
function wire(x0: number, y0: number, x1: number, y1: number, sag: number): (x: number) => number {
  return (x) => {
    const t = (x - x0) / (x1 - x0);
    return y0 + (y1 - y0) * t + sag * 4 * t * (1 - t);
  };
}

/** 지붕 실루엣 한 줄: 높낮이가 다른 집들, 반은 세모 지붕. 창 불빛 자리도 돌려준다 */
function rooftops(name: string, color: string, from: number, to: number, base: number, low: number, high: number, narrow: number, wide: number, seed: number, height: number, windows: ArtShape[]): ArtShape {
  const rnd = random(seed);
  const points: number[] = [from, height];
  for (let x = from; x < to; ) {
    const w = Math.min(narrow + rnd() * (wide - narrow), to - x);
    const top = base - (low + rnd() * (high - low));
    points.push(x, top);
    if (rnd() < 0.5) points.push(x + w / 2, top - w * 0.28);
    points.push(x + w, top);
    // 불 켜진 창 몇 개
    for (let i = 0; i < 3; i++) {
      if (rnd() < 0.45) {
        const wx = x + 8 + rnd() * Math.max(0, w - 26);
        const wy = top + 10 + rnd() * Math.max(0, base - top - 16);
        windows.push({ kind: 'rect', name: `${name}-window`, x: wx, y: wy, w: 10, h: 12, fill: rnd() < 0.7 ? '#ffc878' : '#ff9a62' });
      }
    }
    x += w;
  }
  points.push(to, height);
  return { kind: 'poly', name, points, fill: color };
}

/** 장패드 그림의 칠할 목록 (뒤에서 앞 순서) */
export function deskMatArt(width: number, height: number): ArtShape[] {
  const art = DESK_MAT_ART;
  const W = width;
  const H = height;
  const horizon = H * art.horizon;
  const shapes: ArtShape[] = [];
  const sky: ArtFill = { linear: [0, 0, 0, horizon], stops: SKY_STOPS };

  // 하늘과 위쪽의 옅은 별
  shapes.push({ kind: 'rect', name: 'sky', x: 0, y: 0, w: W, h: horizon, fill: sky });
  const starRnd = random(11);
  for (let i = 0; i < 26; i++) {
    const r = 1.5 + starRnd() * 2;
    shapes.push({ kind: 'ellipse', name: 'star', x: starRnd() * W * 0.72 + W * 0.1, y: starRnd() * H * 0.2 + 6, rx: r, ry: r, fill: 'rgba(255,236,220,0.75)' });
  }

  // 해: 번짐, 노란빛에서 분홍으로 내려가는 원, 아랫부분을 하늘색 줄로 끊는다
  const sunX = W * art.sun.u;
  const sunY = horizon - H * art.sun.lift;
  const sunR = H * art.sun.radius;
  shapes.push({
    kind: 'ellipse',
    name: 'sun-glow',
    x: sunX,
    y: sunY,
    rx: sunR * 2.6,
    ry: sunR * 2.6,
    fill: { radial: [sunX, sunY, sunR * 2.6], stops: [[0, 'rgba(255,214,140,0.6)'], [0.35, 'rgba(255,160,110,0.25)'], [1, 'rgba(255,130,100,0)']] },
  });
  shapes.push({ kind: 'ellipse', name: 'sun', x: sunX, y: sunY, rx: sunR, ry: sunR, fill: { linear: [0, sunY - sunR, 0, sunY + sunR], stops: [[0, '#ffe7a6'], [0.5, '#ffb26c'], [1, '#f2777a']] } });
  const stripeTop = sunY - sunR * 0.35;
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const y = stripeTop + (horizon - 14 - stripeTop) * t;
    const h = 4 + 8 * t;
    // 원 밖으로 삐져나가지 않게 줄의 위·아래 끝 중 해 가운데에서 먼 쪽의 현 너비로 자른다
    const far = Math.max(Math.abs(y - sunY), Math.abs(y + h - sunY));
    const half = Math.sqrt(Math.max(0, sunR * sunR - far * far));
    shapes.push({ kind: 'rect', name: 'sun-stripe', x: sunX - half, y, w: half * 2, h, fill: '#c76a78' });
  }

  // 길게 누운 구름 몇 줄 (끝이 둥근 막대)
  const clouds: [number, number, number, number, string][] = [
    [0.58, 0.3, 0.2, 16, 'rgba(240,150,140,0.85)'],
    [0.7, 0.4, 0.24, 12, 'rgba(255,190,150,0.8)'],
    [0.2, 0.26, 0.18, 14, 'rgba(196,120,150,0.8)'],
    [0.36, 0.44, 0.14, 10, 'rgba(232,140,130,0.75)'],
  ];
  for (const [u, v, len, thick, color] of clouds) {
    const x = W * u;
    const y = H * v;
    const w = W * len;
    shapes.push({ kind: 'rect', name: 'cloud', x, y: y - thick / 2, w, h: thick, fill: color });
    shapes.push({ kind: 'ellipse', name: 'cloud', x, y, rx: thick / 2, ry: thick / 2, fill: color });
    shapes.push({ kind: 'ellipse', name: 'cloud', x: x + w, y, rx: thick / 2, ry: thick / 2, fill: color });
  }

  // 먼 언덕: 왼쪽이 높고 바다 쪽으로 낮아진다
  const hills: number[] = [0, horizon + 2];
  for (let x = 0; x <= W * 0.66; x += 16) {
    const fade = 1 - x / (W * 0.66);
    hills.push(x, horizon - H * fade * (0.07 + 0.035 * Math.sin(x / 140) + 0.02 * Math.sin(x / 47)));
  }
  hills.push(W * 0.66, horizon + 2);
  shapes.push({ kind: 'poly', name: 'hills', points: hills, fill: '#9a5a62' });

  // 바다와 해 아래 물빛 줄
  shapes.push({ kind: 'rect', name: 'sea', x: 0, y: horizon, w: W, h: H - horizon, fill: { linear: [0, horizon, 0, H], stops: [[0, '#b0687e'], [0.35, '#6f4a78'], [1, '#3b2a4c']] } });
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const w = sunR * (1.6 - 1.2 * t) * (i % 2 ? 0.7 : 1);
    shapes.push({ kind: 'rect', name: 'glitter', x: sunX - w / 2 + (i % 3) * 6 - 6, y: horizon + 8 + t * H * 0.22, w, h: 6 - 2 * t, fill: 'rgba(255,206,140,0.85)' });
  }

  // 마을: 먼 지붕 줄과 가까운 지붕 줄, 불 켜진 창
  const windows: ArtShape[] = [];
  shapes.push(rooftops('town-far', '#6a3a4c', 0, W * 0.6, horizon + H * 0.1, H * 0.02, H * 0.08, 40, 90, 5, H, windows));
  shapes.push(rooftops('town-near', '#4a2838', 0, W * 0.48, horizon + H * 0.22, H * 0.03, H * 0.1, 60, 130, 9, H, windows));
  shapes.push(...windows);

  // 앞 기와지붕: 노을빛 받은 용마루 선과 기와 줄
  const roof: number[] = [0, H];
  for (let x = 0; x <= W; x += 64) roof.push(x, roofTop(x, W, H));
  roof.push(W, H);
  shapes.push({ kind: 'poly', name: 'roof', points: roof, fill: '#2e1c28' });
  for (let row = 1; row < 8; row++) {
    const dy = row * 26;
    shapes.push({ kind: 'line', name: 'roof-tiles', points: [0, roofTop(0, W, H) + dy, W, roofTop(W, W, H) + dy], width: 3, color: '#3d2634' });
  }
  shapes.push({ kind: 'line', name: 'roof-ridge', points: [0, roofTop(0, W, H), W, roofTop(W, W, H)], width: 6, color: '#b0606a' });

  // 전봇대와 처진 전선, 전선 위 새
  const poleX = W * art.pole;
  const poleTop = roofTop(poleX, W, H);
  shapes.push({ kind: 'rect', name: 'pole', x: poleX - 11, y: 0, w: 22, h: poleTop + 4, fill: INK });
  const arms = [H * 0.08, H * 0.15];
  for (const y of arms) shapes.push({ kind: 'rect', name: 'pole-arm', x: poleX - 80, y, w: 160, h: 9, fill: INK });
  const wires = [
    wire(poleX + 70, H * 0.08, W, H * 0.02, H * 0.16),
    wire(poleX - 70, H * 0.08, W, H * 0.06, H * 0.2),
    wire(poleX + 70, H * 0.15, W, H * 0.12, H * 0.18),
  ];
  for (const [i, y] of wires.entries()) {
    const x0 = i === 1 ? poleX - 70 : poleX + 70;
    const points: number[] = [];
    for (let x = x0; x <= W; x += 32) points.push(x, y(x));
    points.push(W, y(W));
    shapes.push({ kind: 'line', name: 'wire', points, width: 3, color: INK });
  }
  for (const u of art.birds) {
    const x = W * u;
    const y = wires[0](x) - 13;
    shapes.push({ kind: 'ellipse', name: 'bird', x, y, rx: 13, ry: 10, fill: INK });
    shapes.push({ kind: 'ellipse', name: 'bird', x: x + 12, y: y - 9, rx: 7, ry: 7, fill: INK });
    shapes.push({ kind: 'poly', name: 'bird', points: [x - 10, y - 2, x - 26, y + 4, x - 10, y + 6], fill: INK });
  }

  // 지붕 위에 웅크린 고양이 (등에 노을빛 테두리)
  const catX = W * art.cat;
  const catBase = roofTop(catX, W, H);
  const body = { x: catX, y: catBase - 34, rx: 72, ry: 38 };
  const head = { x: catX - 62, y: catBase - 52, r: 30 };
  // 꼬리는 몸 오른쪽 끝에서 위로 휘어 올라간다 (몸보다 먼저 칠해 뿌리를 덮는다)
  const tail: number[] = [];
  const bezier = [
    [66, 6],
    [124, 2],
    [122, -62],
    [94, -74],
  ];
  for (let t = 0; t <= 1.0001; t += 1 / 16) {
    const k = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
    tail.push(body.x + k.reduce((sum, w, n) => sum + w * bezier[n][0], 0), body.y + k.reduce((sum, w, n) => sum + w * bezier[n][1], 0));
  }
  shapes.push({ kind: 'line', name: 'cat-tail-rim', points: tail.map((v, n) => v + (n % 2 ? -3 : 2)), width: 16, color: '#e08a6a' });
  shapes.push({ kind: 'line', name: 'cat-tail', points: tail, width: 16, color: INK });
  shapes.push({ kind: 'ellipse', name: 'cat-rim', x: body.x + 3, y: body.y - 4, rx: body.rx, ry: body.ry, fill: '#e08a6a' });
  shapes.push({ kind: 'ellipse', name: 'cat-rim', x: head.x + 2, y: head.y - 4, rx: head.r, ry: head.r, fill: '#e08a6a' });
  shapes.push({ kind: 'ellipse', name: 'cat', x: body.x, y: body.y, rx: body.rx, ry: body.ry, fill: INK });
  shapes.push({ kind: 'ellipse', name: 'cat', x: head.x, y: head.y, rx: head.r, ry: head.r, fill: INK });
  shapes.push({ kind: 'poly', name: 'cat', points: [head.x - 26, head.y - 10, head.x - 22, head.y - 46, head.x - 4, head.y - 26], fill: INK });
  shapes.push({ kind: 'poly', name: 'cat', points: [head.x + 4, head.y - 28, head.x + 22, head.y - 44, head.x + 26, head.y - 8], fill: INK });
  return shapes;
}

function toStyle(g: CanvasRenderingContext2D, fill: ArtFill): string | CanvasGradient {
  if (typeof fill === 'string') return fill;
  const gradient = 'linear' in fill ? g.createLinearGradient(...fill.linear) : g.createRadialGradient(fill.radial[0], fill.radial[1], 0, ...fill.radial);
  for (const [offset, color] of fill.stops) gradient.addColorStop(offset, color);
  return gradient;
}

/** 칠할 목록을 캔버스에 칠한다 */
export function paintDeskMatArt(g: CanvasRenderingContext2D, width: number, height: number): void {
  for (const shape of deskMatArt(width, height)) {
    if (shape.kind === 'line') {
      g.strokeStyle = shape.color;
      g.lineWidth = shape.width;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < shape.points.length; i += 2) g.lineTo(shape.points[i], shape.points[i + 1]);
      g.stroke();
      continue;
    }
    g.fillStyle = toStyle(g, shape.fill);
    if (shape.kind === 'rect') {
      g.fillRect(shape.x, shape.y, shape.w, shape.h);
    } else if (shape.kind === 'ellipse') {
      g.beginPath();
      g.ellipse(shape.x, shape.y, shape.rx, shape.ry, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      for (let i = 0; i < shape.points.length; i += 2) g.lineTo(shape.points[i], shape.points[i + 1]);
      g.closePath();
      g.fill();
    }
  }
}
