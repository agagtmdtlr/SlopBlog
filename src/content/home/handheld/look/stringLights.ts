import { CatmullRomCurve3, cylinderGeometry, mergeGeometries, planeGeometry, sphereGeometry, tubeGeometry, type Geometry } from '../../../../lib/geometry';
import { Vector3 } from '../../../../lib/math';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { finishMaterial, textureOf } from './studentDesk';
import { createRandom as random } from '../../../../lib/math/random';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 창문 아래 벽의 꼬마전구 줄 (2026-12-14 사용자 요청: 세계 지도 주변이 심심하니 어울리는 요소도 배치).
 * 커튼 끝단 아래에 압정 셋으로 늘어뜨린 꼬마전구 줄, 그 줄에 나무 집게로 단 노을 사진 셋(바닷가, 산, 도시), 두 선반 사이 벽에 테이프로 붙인
 * 서울 → 뉴욕 비행기표 한 장. 2026-12-25 사용자 요청으로 지도를 빼면서 따로 놓는 소품이 됐다 (벽을 채운 액자·선반은 `windowWall.ts`).
 *
 * 좌표는 그룹의 것 (크기 곱하기 전): 원점은 줄 아래 약 22cm, x는 벽을 따라 오른쪽, y는 위, z는 벽에서 방 쪽. 월드 1 = 9cm.
 * 배치 자리가 지도와 같아, 배치 파일에 지도(`worldMap`)를 되돌리면 예전처럼 지도 위에 걸린다.
 * 비용 (모바일 30fps 목표): 메시 둘(그리기 호출 2, 그림자 없음). 사진·비행기표·집게·전선·소켓은 그림 한 장(`DECOR.atlas`)을 함께 쓰는 한 메시,
 * 전구는 스스로 빛나는 한 메시다. 그림은 장면을 만들 때 한 번만 그리고 프레임마다 아무것도 다시 그리지 않는다.
 */
export const DECOR = {
  /** 꼬마전구 줄을 거는 압정 자리 (x, y)와 두 마디의 처짐 */
  anchors: [
    [-3.35, 2.42],
    [0.1, 2.5],
    [3.4, 2.38],
  ] as const,
  sag: [0.42, 0.45] as const,
  /** 전선: 압정 자리의 벽 거리, 가운데로 갈수록 더 뜨는 만큼, 굵기 (반지름) */
  wire: { z: 0.02, lift: 0.05, radius: 0.012 },
  /** 전구: 마디마다 개수, 반지름, 세로로 늘린 몫, 전선에서 늘어진 길이, 소켓 반지름·길이 */
  bulb: { perSpan: 8, radius: 0.05, stretch: 1.45, drop: 0.07, socketRadius: 0.026, socketLength: 0.06 },
  /** 전구 유리 색 (sRGB)과 스스로 내는 빛 (선형 RGB, 따뜻한 호박색) */
  bulbColor: 0xffd59a,
  bulbGlow: [1.25, 0.66, 0.26] as const,
  /** 사진: 걸린 자리 x, 기울기, 크기 (폴라로이드 폭·높이), 집게에서 사진 윗끝까지, 벽 거리 */
  photos: [
    { x: -2.1, turn: 0.07, scene: 'beach' },
    { x: -0.75, turn: -0.05, scene: 'mountains' },
    // 액자 테 앞에 걸린다
    { x: 1.55, turn: 0.06, scene: 'city', z: 0.17 },
  ] as const,
  photo: { width: 0.64, height: 0.77, below: 0.04, z: 0.06 },
  /** 나무 집게 크기와 전선 위로 나온 몫 */
  clip: { width: 0.07, height: 0.18, above: 0.05 },
  /** 비행기표: 가운데, 기울기, 크기, 벽 거리 */
  ticket: { at: [-3.7, -1.5] as const, turn: -0.14, width: 0.92, height: 0.4, z: 0.034 },
  /** 그림 한 장 (px): 사진 셋, 비행기표, 집게, 전선 색 조각 */
  atlas: [1024, 640] as const,
  /** 재질: 종이 거칠기, 방 빛 배율 (포스터와 같다) */
  roughness: 0.78,
  fill: 1.9,
} as const;

export type PhotoScene = (typeof DECOR.photos)[number]['scene'];

/** 그림 안 자리 (px): 왼쪽 위, 너비, 높이 */
interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 그림 한 장 안의 칸 */
export const DECOR_CELLS = {
  photos: [
    { x: 0, y: 0, w: 320, h: 384 },
    { x: 336, y: 0, w: 320, h: 384 },
    { x: 672, y: 0, w: 320, h: 384 },
  ] as readonly Cell[],
  ticket: { x: 0, y: 396, w: 584, h: 244 } as Cell,
  clip: { x: 600, y: 400, w: 48, h: 128 } as Cell,
  wire: { x: 680, y: 400, w: 32, h: 32 } as Cell,
} as const;

/** 마디 `span`(0, 1)의 t(0~1) 자리: 두 압정 사이를 잇고 가운데가 `sag`만큼 처진다. z는 가운데로 갈수록 벽에서 뜬다 */
export function wirePoint(span: number, t: number): Vector3 {
  const [x0, y0] = DECOR.anchors[span];
  const [x1, y1] = DECOR.anchors[span + 1];
  const bow = 4 * t * (1 - t);
  return new Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - DECOR.sag[span] * bow, DECOR.wire.z + DECOR.wire.lift * bow);
}

/** 전선 위에서 x 자리의 점 (사진 집게 자리) */
export function wireAt(x: number): Vector3 {
  const span = x < DECOR.anchors[1][0] ? 0 : 1;
  const [x0] = DECOR.anchors[span];
  const [x1] = DECOR.anchors[span + 1];
  return wirePoint(span, (x - x0) / (x1 - x0));
}

/** 사진의 네 귀퉁이 (포스터 좌표 x, y): 집게 아래에 매달려 `turn`만큼 기운다 */
export function photoCorners(index: number): [number, number][] {
  const { x, turn } = DECOR.photos[index];
  const { width, height, below } = DECOR.photo;
  const cy = wireAt(x).y - below - height / 2;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const dx = (sx * width) / 2;
    const dy = (sy * height) / 2;
    return [x + dx * c - dy * s, cy + dx * s + dy * c];
  });
}

/** 사진이 벽에서 떨어진 거리 */
export function photoZ(index: number): number {
  const photo = DECOR.photos[index];
  return 'z' in photo ? photo.z : DECOR.photo.z;
}

/** 꼬마전구 줄과 사진·비행기표 한 무리 (scene 노드) */
export function stringLightsNode(): Node {
  const group = new Node('stringLights');
  const paper = finishMaterial({
    map: textureOf(drawDecorAtlas()),
    roughness: DECOR.roughness,
    surface: SURFACE_KINDS.paper,
    boost: 1,
    fill: DECOR.fill,
    alphaTest: 0.5,
  });
  const props = new Mesh(decorGeometry(), paper);
  props.name = 'stringLightsProps';
  props.castShadow = false;
  group.add(props);

  const glow = finishMaterial({ color: DECOR.bulbColor, roughness: 0.25, surface: SURFACE_KINDS.glass, boost: 1, fill: 1, emissive: DECOR.bulbGlow });
  const bulbs = new Mesh(bulbGeometry(), glow);
  bulbs.name = 'stringLightsBulbs';
  bulbs.castShadow = false;
  group.add(bulbs);
  return group;
}

/** 칸 안 자리로 uv를 옮긴다 (판의 0~1 uv → 그림 칸) */
function fitUv(geometry: Geometry, cell: Cell): Geometry {
  const [W, H] = DECOR.atlas;
  const uv = geometry.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    {
      uv.set(i, 0, (cell.x + uv.get(i, 0) * cell.w) / W);
      uv.set(i, 1, 1 - (cell.y + (1 - uv.get(i, 1)) * cell.h) / H);
    }
  }
  return geometry;
}

/** 모든 uv를 한 칸 가운데로 (전선·소켓처럼 한 빛깔인 것) */
function solidUv(geometry: Geometry, cell: Cell): Geometry {
  const [W, H] = DECOR.atlas;
  const uv = geometry.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.set(i, 0, (cell.x + cell.w / 2) / W);
    uv.set(i, 1, 1 - (cell.y + cell.h / 2) / H);
  }
  return geometry;
}

/** 판 하나를 (x, y, z)에 `turn`만큼 기울여 놓는다 */
function card(width: number, height: number, x: number, y: number, z: number, turn: number, cell: Cell): Geometry {
  const geometry = fitUv(planeGeometry({ width, height }), cell);
  geometry.rotateZ(turn);
  geometry.translate(x, y, z);
  return geometry;
}

/** 사진·비행기표·집게·전선·소켓을 이은 모양 (그림 한 장을 함께 쓴다) */
export function decorGeometry(): Geometry {
  const parts: Geometry[] = [];
  const { photo, clip, bulb } = DECOR;

  // 전선: 마디마다 처진 곡선을 따라 가는 관
  for (const span of [0, 1]) {
    const points = Array.from({ length: 17 }, (_, i) => wirePoint(span, i / 16));
    parts.push(solidUv(tubeGeometry(new CatmullRomCurve3(points), { tubularSegments: 40, radius: DECOR.wire.radius, radialSegments: 5, closed: false }), DECOR_CELLS.wire));
  }
  // 압정 셋 (전선 끝을 누르는 짧은 원기둥, 벽 쪽으로 눕힘)
  for (const [x, y] of DECOR.anchors) {
    const tack = cylinderGeometry({ radiusTop: 0.045, radiusBottom: 0.045, height: 0.03, radialSegments: 10 });
    tack.rotateX(Math.PI / 2);
    tack.translate(x, y, DECOR.wire.z + 0.01);
    parts.push(solidUv(tack, DECOR_CELLS.wire));
  }
  // 전구 소켓
  for (const at of bulbSpots()) {
    const socket = cylinderGeometry({ radiusTop: bulb.socketRadius, radiusBottom: bulb.socketRadius * 0.85, height: bulb.socketLength, radialSegments: 6 });
    socket.translate(at.x, at.y + bulb.radius * bulb.stretch + bulb.socketLength / 2 - 0.01, at.z);
    parts.push(solidUv(socket, DECOR_CELLS.wire));
  }
  // 사진과 집게
  DECOR.photos.forEach((p, i) => {
    const hook = wireAt(p.x);
    const cy = hook.y - photo.below - photo.height / 2;
    const z = photoZ(i);
    parts.push(card(photo.width, photo.height, p.x, cy, z, p.turn, DECOR_CELLS.photos[i]));
    parts.push(card(clip.width, clip.height, p.x, hook.y + clip.above - clip.height / 2, z + 0.014, p.turn * 0.5, DECOR_CELLS.clip));
  });
  // 비행기표
  const { ticket } = DECOR;
  parts.push(card(ticket.width, ticket.height, ticket.at[0], ticket.at[1], ticket.z, ticket.turn, DECOR_CELLS.ticket));

  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** 전구 자리 (가운데): 마디마다 고르게, 전선에서 `drop`만큼 늘어진다 */
export function bulbSpots(): Vector3[] {
  const spots: Vector3[] = [];
  const { perSpan, drop } = DECOR.bulb;
  for (const span of [0, 1]) {
    for (let k = 0; k < perSpan; k++) {
      const p = wirePoint(span, (k + 0.5) / perSpan);
      spots.push(new Vector3(p.x, p.y - drop, p.z + 0.035));
    }
  }
  return spots;
}

/** 전구 알들 (세로로 늘린 낮은 다각 구) */
export function bulbGeometry(): Geometry {
  const { radius, stretch } = DECOR.bulb;
  const parts = bulbSpots().map((at, i) => {
    const g = sphereGeometry({ radius, widthSegments: 8, heightSegments: 6 });
    g.scale(1, stretch, 1);
    g.rotateZ(((i % 3) - 1) * 0.12);
    g.translate(at.x, at.y, at.z);
    return g.toNonIndexed();
  });
  return mergeGeometries(parts);
}

// ---- 그림 ----

/** 손글씨 글꼴 (포스터의 한국 낙서와 같다) */
const HANDWRITING = FONT_STACKS.marker;
const INK = '#3a2b26';

/** 그림 한 장: 사진 셋, 비행기표, 집게, 전선 색. 빈 곳은 투명이다 (알파 자르기) */
export function drawDecorAtlas(): HTMLCanvasElement {
  const [W, H] = DECOR.atlas;
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  DECOR.photos.forEach((p, i) => drawPolaroid(g, DECOR_CELLS.photos[i], p.scene, i));
  drawTicket(g, DECOR_CELLS.ticket);
  drawClip(g, DECOR_CELLS.clip);
  const { wire } = DECOR_CELLS;
  g.fillStyle = '#2f3527';
  g.fillRect(wire.x, wire.y, wire.w, wire.h);
  return canvas;
}

const CAPTIONS: Readonly<Record<PhotoScene, string>> = {
  beach: "summer '98",
  mountains: 'road trip',
  city: 'city lights',
};

/** 폴라로이드: 아이보리 테, 노을 장면, 아래 여백에 손글씨 이름, 바랜 빛 */
function drawPolaroid(g: CanvasRenderingContext2D, cell: Cell, scene: PhotoScene, index: number): void {
  const { x, y, w, h } = cell;
  const side = 18;
  const bottom = 78;
  g.save();
  g.fillStyle = '#f3ecdc';
  g.fillRect(x, y, w, h);
  const ix = x + side;
  const iy = y + side;
  const iw = w - 2 * side;
  const ih = h - side - bottom;
  g.beginPath();
  g.rect(ix, iy, iw, ih);
  g.clip();
  const rand = random(40 + index);
  if (scene === 'beach') drawBeach(g, ix, iy, iw, ih);
  else if (scene === 'mountains') drawMountains(g, ix, iy, iw, ih, rand);
  else drawCity(g, ix, iy, iw, ih, rand);
  // 바랜 사진: 따뜻한 빛을 얇게 덮고 가장자리를 어둡게
  g.fillStyle = 'rgba(255, 200, 140, 0.1)';
  g.fillRect(ix, iy, iw, ih);
  const vignette = g.createRadialGradient(ix + iw / 2, iy + ih / 2, ih * 0.3, ix + iw / 2, iy + ih / 2, ih * 0.8);
  vignette.addColorStop(0, 'rgba(40, 20, 30, 0)');
  vignette.addColorStop(1, 'rgba(40, 20, 30, 0.35)');
  g.fillStyle = vignette;
  g.fillRect(ix, iy, iw, ih);
  g.restore();

  // 테 그늘과 손글씨
  g.strokeStyle = 'rgba(120, 100, 70, 0.35)';
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.save();
  g.translate(x + w / 2, y + h - bottom / 2 + 4);
  g.rotate(-0.04 + index * 0.03);
  g.fillStyle = 'rgba(52, 44, 70, 0.85)';
  g.font = `bold 30px ${HANDWRITING}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(CAPTIONS[scene], 0, 0);
  g.restore();
}

/** 하늘: 위에서 아래로 네 빛깔 */
function sky(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colors: readonly string[]): void {
  const gradient = g.createLinearGradient(0, y, 0, y + h);
  colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
  g.fillStyle = gradient;
  g.fillRect(x, y, w, h);
}

/** 바닷가 노을: 보랏빛에서 살구빛으로 지는 하늘, 수평선에 걸린 해, 해 그림자 줄, 야자수 그림자 */
function drawBeach(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const horizon = y + h * 0.62;
  sky(g, x, y, w, horizon - y, ['#4d3f6e', '#a5577a', '#e58a6c', '#f6c37a']);
  g.fillStyle = '#ffe0a0';
  g.beginPath();
  g.arc(x + w * 0.58, horizon, w * 0.16, Math.PI, 0);
  g.fill();
  sky(g, x, horizon, w, y + h - horizon, ['#c7707a', '#5b4f78', '#2f2c4e']);
  g.fillStyle = 'rgba(255, 214, 150, 0.75)';
  for (let i = 0; i < 7; i++) {
    const half = w * (0.12 - i * 0.012);
    g.fillRect(x + w * 0.58 - half, horizon + 6 + i * 11, half * 2, 3);
  }
  // 야자수: 휜 줄기와 잎 다섯
  g.strokeStyle = '#231a2b';
  g.fillStyle = '#231a2b';
  g.lineWidth = 7;
  g.lineCap = 'round';
  const baseX = x + w * 0.16;
  const baseY = y + h;
  const topX = x + w * 0.27;
  const topY = y + h * 0.3;
  g.beginPath();
  g.moveTo(baseX, baseY);
  g.quadraticCurveTo(x + w * 0.1, y + h * 0.6, topX, topY);
  g.stroke();
  for (const a of [-2.8, -2.3, -1.6, -0.9, -0.35, 0.15]) {
    // 잎: 휘어 늘어지는 잎줄기 양쪽으로 부푼 잎 모양
    const ex = topX + Math.cos(a) * w * 0.27;
    const ey = topY + Math.sin(a) * h * 0.1 + h * 0.1;
    const mx = topX + Math.cos(a) * w * 0.15;
    const my = topY + Math.sin(a) * h * 0.13 - 10;
    g.beginPath();
    g.moveTo(topX, topY);
    g.quadraticCurveTo(mx, my - 9, ex, ey);
    g.quadraticCurveTo(mx, my + 9, topX, topY);
    g.fill();
  }
}

/** 산길 드라이브: 산 너머로 지는 해, 겹겹이 짙어지는 산등성이, 지평선으로 모이는 길과 겨자색 가운데 선, 별 몇 개 */
function drawMountains(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rand: () => number): void {
  const horizon = y + h * 0.66;
  sky(g, x, y, w, horizon - y, ['#2c3b58', '#7a5878', '#e08a6e', '#f6c47e']);
  g.fillStyle = 'rgba(255, 245, 220, 0.85)';
  for (let i = 0; i < 9; i++) g.fillRect(x + rand() * w, y + rand() * h * 0.25, 2, 2);
  g.fillStyle = '#ffe2a4';
  g.beginPath();
  g.arc(x + w * 0.5, horizon - h * 0.08, w * 0.11, 0, Math.PI * 2);
  g.fill();
  const layers = [
    { base: 0.62, height: 0.2, color: '#9a6479', step: 5 },
    { base: 0.66, height: 0.14, color: '#6a4866', step: 9 },
  ];
  for (const layer of layers) {
    g.fillStyle = layer.color;
    g.beginPath();
    g.moveTo(x, horizon + 2);
    for (let i = 0; i <= layer.step; i++) {
      const px = x + (w * i) / layer.step + (rand() - 0.5) * 12;
      const peak = i % 2 === 0 ? 0.2 + rand() * 0.3 : 0.65 + rand() * 0.35;
      g.lineTo(px, y + h * layer.base - h * layer.height * peak);
    }
    g.lineTo(x + w, horizon + 2);
    g.closePath();
    g.fill();
  }
  // 땅과 길
  g.fillStyle = '#3a2a3f';
  g.fillRect(x, horizon, w, y + h - horizon);
  g.fillStyle = '#56465a';
  g.beginPath();
  g.moveTo(x + w * 0.47, horizon);
  g.lineTo(x + w * 0.53, horizon);
  g.lineTo(x + w * 0.86, y + h);
  g.lineTo(x + w * 0.14, y + h);
  g.closePath();
  g.fill();
  g.fillStyle = '#e9b54a';
  for (let i = 0; i < 5; i++) {
    const t0 = 0.08 + i * 0.2;
    const t1 = t0 + 0.1;
    const yy = (t: number) => horizon + (y + h - horizon) * t * t;
    const half = (t: number) => 1 + 3 * t * t;
    g.beginPath();
    g.moveTo(x + w / 2 - half(t0), yy(t0));
    g.lineTo(x + w / 2 + half(t0), yy(t0));
    g.lineTo(x + w / 2 + half(t1), yy(t1));
    g.lineTo(x + w / 2 - half(t1), yy(t1));
    g.closePath();
    g.fill();
  }
}

/** 노을 지는 도시: 남빛에서 주황으로 지는 하늘, 빌딩 그림자와 켜진 창 */
function drawCity(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rand: () => number): void {
  sky(g, x, y, w, h, ['#232b48', '#704b6c', '#d9805f', '#f2b06c']);
  g.fillStyle = '#fbd28c';
  g.beginPath();
  g.arc(x + w * 0.3, y + h * 0.72, w * 0.12, 0, Math.PI * 2);
  g.fill();
  let cursor = x - 4;
  while (cursor < x + w) {
    const bw = 22 + rand() * 30;
    const bh = h * (0.22 + rand() * 0.45);
    const top = y + h - bh;
    g.fillStyle = rand() < 0.5 ? '#2a2236' : '#352a40';
    g.fillRect(cursor, top, bw, bh);
    if (rand() < 0.3) g.fillRect(cursor + bw / 2 - 1.5, top - 14, 3, 14);
    g.fillStyle = 'rgba(248, 206, 120, 0.85)';
    for (let wy = top + 8; wy < y + h - 6; wy += 11) {
      for (let wx = cursor + 4; wx < cursor + bw - 5; wx += 8) if (rand() < 0.3) g.fillRect(wx, wy, 3.5, 5);
    }
    cursor += bw + 2;
  }
}

/** 비행기표: 아이보리 종이, 청록 띠, SEL → JFK, 뜯는 점선과 바코드 꼬리, 겨자색 테이프 한 조각 */
function drawTicket(g: CanvasRenderingContext2D, cell: Cell): void {
  const margin = 30;
  const x = cell.x + margin;
  const y = cell.y + margin;
  const w = cell.w - 2 * margin;
  const h = cell.h - 2 * margin;
  const stubX = x + w * 0.72;
  g.save();
  g.fillStyle = '#efe5cd';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#3f6c68';
  g.fillRect(x, y, w, 38);
  g.fillStyle = '#e9b54a';
  g.fillRect(x, y + 38, w, 5);
  g.fillStyle = '#f3ead4';
  g.font = 'bold 22px Georgia, "Times New Roman", serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('B O A R D I N G   P A S S', x + 18, y + 20);
  g.font = 'bold 16px Georgia, "Times New Roman", serif';
  g.fillText('ECONOMY', stubX + 16, y + 20);

  // 출발 → 도착
  g.fillStyle = INK;
  g.font = 'bold 54px Georgia, "Times New Roman", serif';
  g.fillText('SEL', x + 20, y + 92);
  g.fillText('JFK', x + 228, y + 92);
  drawPlane(g, x + 170, y + 90, 26);
  g.font = '15px Georgia, "Times New Roman", serif';
  g.fillStyle = 'rgba(58, 43, 38, 0.8)';
  g.fillText('SEOUL', x + 22, y + 128);
  g.fillText('NEW YORK', x + 230, y + 128);
  const fields = [
    ['FLIGHT', 'GB 1996'],
    ['DATE', '14 DEC'],
    ['GATE', '7'],
    ['SEAT', '23A'],
  ] as const;
  fields.forEach(([label, value], i) => {
    const fx = x + 20 + i * 92;
    g.font = '12px Georgia, "Times New Roman", serif';
    g.fillStyle = 'rgba(58, 43, 38, 0.7)';
    g.fillText(label, fx, y + 154);
    g.font = 'bold 18px Georgia, "Times New Roman", serif';
    g.fillStyle = INK;
    g.fillText(value, fx, y + 174);
  });

  // 뜯는 점선과 꼬리: 바코드, 좌석
  g.strokeStyle = 'rgba(58, 43, 38, 0.6)';
  g.lineWidth = 2;
  g.setLineDash([5, 6]);
  g.beginPath();
  g.moveTo(stubX, y + 44);
  g.lineTo(stubX, y + h);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = INK;
  g.font = 'bold 20px Georgia, "Times New Roman", serif';
  g.fillText('SEL  JFK', stubX + 16, y + 70);
  g.font = 'bold 16px Georgia, "Times New Roman", serif';
  g.fillText('SEAT 23A', stubX + 16, y + 96);
  const rand = random(77);
  for (let bx = stubX + 16; bx < x + w - 14; bx += 3) {
    const bw = rand() < 0.4 ? 2.5 : 1.2;
    g.fillRect(bx, y + 118, bw, 52);
  }
  // 닳은 테두리
  g.strokeStyle = 'rgba(120, 95, 60, 0.4)';
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.restore();

  // 테이프 (왼쪽 위 귀퉁이와 오른쪽 아래, 종이 밖으로 조금 나간다)
  for (const [tx, ty, a] of [
    [x + 14, y + 8, -0.5],
    [x + w - 16, y + h - 8, -0.45],
  ] as const) {
    g.save();
    g.translate(tx, ty);
    g.rotate(a);
    g.fillStyle = 'rgba(236, 208, 140, 0.9)';
    g.fillRect(-36, -12, 72, 24);
    g.restore();
  }
}

/** 작은 비행기 그림 (오른쪽을 본다) */
function drawPlane(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  g.save();
  g.translate(x, y - 16);
  g.fillStyle = '#c9563f';
  g.beginPath();
  g.moveTo(-size, -2);
  g.lineTo(size * 0.8, -3);
  g.quadraticCurveTo(size * 1.1, 0, size * 0.8, 3);
  g.lineTo(-size, 2);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-2, 0);
  g.lineTo(-size * 0.5, -size * 0.8);
  g.lineTo(-size * 0.25, -size * 0.8);
  g.lineTo(size * 0.35, 0);
  g.lineTo(-size * 0.25, size * 0.8);
  g.lineTo(-size * 0.5, size * 0.8);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-size * 0.8, 0);
  g.lineTo(-size, -size * 0.4);
  g.lineTo(-size * 0.9, 0);
  g.closePath();
  g.fill();
  g.restore();
}

/** 나무 빨래집게 (세로로 서서 사진 윗끝을 문다): 나무 두 쪽, 가운데 쇠 용수철 */
function drawClip(g: CanvasRenderingContext2D, cell: Cell): void {
  const w = 32;
  const x = cell.x + (cell.w - w) / 2;
  const y = cell.y + 6;
  const h = cell.h - 12;
  g.fillStyle = '#c6965d';
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(90, 55, 25, 0.55)';
  g.fillRect(x + w / 2 - 1, y, 2, h);
  g.fillStyle = 'rgba(255, 230, 190, 0.35)';
  g.fillRect(x + 3, y, 4, h);
  g.fillStyle = '#8f8a80';
  g.fillRect(x - 2, y + h * 0.42, w + 4, 9);
  g.fillStyle = '#5e5a54';
  g.fillRect(x - 2, y + h * 0.42 + 6, w + 4, 3);
}
