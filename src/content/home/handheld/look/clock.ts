import { Shape, extrudeGeometry, planeGeometry, roundedBoxGeometry, type Geometry } from '../../../../lib/geometry';
import { Matrix4, quatFromEuler, quatRotateVec3 } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { type ClockReading, SEGMENTS, type Segment, clockReading, digitSegments, sameReading } from '../clockFace';
import { canvasImage } from './canvasImage';
import { homeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { homeUnlitMaterial } from './homeUnlit';
import { ROOM_BOOST } from './roomBoost';

/**
 * 책상 위 디지털 탁상 시계 (2026-12-02 사용자 요청). 자리는 배치 파일 `layout.json`의 `clock`이고(편집기에서 옮긴다),
 * 보는 사람의 기기 시각을 보인다. 숫자 창은 피사계 심도가 선명하게 둔다 (`screenPasses.ts`의 `keepSharp`).
 * 80년대 LED 탁상 시계 꼴이다: 앞면이 뒤로 비스듬히 누운 번트 오렌지 쐐기꼴 몸체, 앞면 검은 광택 판 위 연기빛 아크릴 창 안에
 * 빨간 7세그먼트 숫자 넷(24시간 `HH:MM`)과 1초마다 깜빡이는 콜론, 위에 아이보리 알람 끄는 막대 버튼. 숫자 빛이 앞 책상에 붉게 번진다.
 * 몸체 색은 노을빛 나무 방 톤에 맞춘 번트 오렌지(2026-12-14 사용자 요청: 선셋 우드톤, 그전에는 청록), 버튼은 모니터·본체의 아이보리 케이스에 맞춘다 (2026-12-13 사용자 요청).
 * 특정 회사의 상표·로고는 넣지 않는다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비).
 * 자리: 그룹 원점은 시계 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤(사용자에게서 멀어지는 쪽), z는 위다.
 */
export const CLOCK = {
  /** 몸체 크기: 너비 8cm, 깊이 5cm, 높이 3.4cm */
  width: 0.89,
  depth: 0.56,
  height: 0.38,
  /** 앞면이 뒤로 누운 각 (rad) */
  lean: (22 * Math.PI) / 180,
  /** sRGB 색: 몸체(번트 오렌지), 앞면 판(숫자가 또렷하게 검정), 막대 버튼(아이보리), 연기빛 창 */
  colors: { body: 0xc0663a, face: 0x0e0c0c, snooze: 0xe6dcc6, glass: 0x2a1414 },
  /** 숫자 빛 (sRGB): 켜진 세그먼트, 빛 번짐, 꺼진 세그먼트(희미하게 비침) */
  led: { on: '#ff3a1c', core: '#ff9070', glow: '#ff2200', ghost: 'rgba(255, 50, 25, 0.07)' },
  /** 앞 책상에 번지는 붉은 빛의 세기 (더하기 섞기 불투명도) */
  spill: 0.32,
  /** 방 빛(환경 맵)을 더 받는 배율. 몸체가 노을 그늘에 묻히지 않게 한다 (`GAMEPAD.roomBoost`와 같은 값) */
  roomBoost: ROOM_BOOST.clock,
} as const;

/** 앞면 기울기에 따른 앞 윗가장자리의 뒤로 물러난 거리 */
const FACE_SETBACK = CLOCK.height * Math.tan(CLOCK.lean);
/** 앞면 비스듬한 길이 */
const FACE_LENGTH = CLOCK.height / Math.cos(CLOCK.lean);
/** 숫자 창 크기 (앞면 위, 월드) */
const DISPLAY = { width: CLOCK.width * 0.76, height: FACE_LENGTH * 0.56 };
/** 숫자 창 그림 크기 (px) */
const CANVAS = { width: 768, height: Math.round((768 * DISPLAY.height) / DISPLAY.width) };

function material(color: number, options: { surface?: number; roughness?: number; opacity?: number } = {}): Material {
  return homeSceneMaterial(
    homeMaterialSpec({ srgb: color, roughness: options.roughness ?? 0.5, surface: options.surface, opacity: options.opacity ?? 1, roomBoost: CLOCK.roomBoost }),
  );
}

/**
 * 쐐기꼴 몸체: 옆에서 본 사다리꼴(앞면이 뒤로 누움)을 x로 밀어 만들고 모서리를 둥글게 깎는다.
 * 원점은 앞쪽 바닥 가장자리 가운데다.
 */
function bodyGeometry(): Geometry {
  const { width, depth, height } = CLOCK;
  const bevel = 0.025;
  const r = 0.06;
  const s = FACE_SETBACK;
  // 옆 그림: x는 뒤쪽(y), y는 위(z). 밀기 모서리 둥글림(bevel)만큼 안쪽으로 줄여 그린다.
  const shape = new Shape();
  shape.moveTo(bevel, bevel);
  shape.lineTo(depth - bevel, bevel);
  shape.lineTo(depth - bevel, height - bevel - r);
  shape.quadraticCurveTo(depth - bevel, height - bevel, depth - bevel - r, height - bevel);
  shape.lineTo(s + bevel + r * 0.6, height - bevel);
  shape.quadraticCurveTo(s + bevel * 0.4, height - bevel, s + bevel * 0.2 - r * 0.25, height - bevel - r * 0.9);
  shape.lineTo(bevel, bevel);
  const geometry = extrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  // 그림 (x, y, 밀기 z) → 시계 (밀기 → x, 그림 x → y, 그림 y → z)
  geometry.applyMatrix4(new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  const box = geometry.boundingBox;
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -box.min.z);
  return geometry;
}

type Point = readonly [number, number];

/** 끝을 뾰족하게 깎은 세그먼트 한 줄 (육각형) */
function segmentPath(ctx: Pick<CanvasPath, 'moveTo' | 'lineTo' | 'closePath'>, from: Point, to: Point, thickness: number, gap: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const n: Point = [-u[1], u[0]];
  const half = thickness / 2;
  const a: Point = [from[0] + u[0] * gap, from[1] + u[1] * gap];
  const b: Point = [to[0] - u[0] * gap, to[1] - u[1] * gap];
  const at = (p: Point, along: number, across: number): Point => [p[0] + u[0] * along + n[0] * across, p[1] + u[1] * along + n[1] * across];
  const points = [a, at(a, half, half), at(b, -half, half), b, at(b, -half, -half), at(a, half, -half)];
  ctx.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
}

/** 숫자 칸 하나의 세그먼트 양 끝 (칸 왼쪽 위 x·y, 너비·높이, 굵기) */
function segmentEnds(x: number, y: number, w: number, h: number, t: number): Record<Segment, [Point, Point]> {
  const left = x + t / 2;
  const right = x + w - t / 2;
  const top = y + t / 2;
  const mid = y + h / 2;
  const bottom = y + h - t / 2;
  return {
    a: [
      [left, top],
      [right, top],
    ],
    b: [
      [right, top],
      [right, mid],
    ],
    c: [
      [right, mid],
      [right, bottom],
    ],
    d: [
      [left, bottom],
      [right, bottom],
    ],
    e: [
      [left, mid],
      [left, bottom],
    ],
    f: [
      [left, top],
      [left, mid],
    ],
    g: [
      [left, mid],
      [right, mid],
    ],
  };
}

/** 숫자 창 그림: 짙은 바탕에 꺼진 세그먼트가 희미하게 비치고, 켜진 세그먼트는 붉게 빛난다. */
export function drawClockDisplay(canvas: HTMLCanvasElement, reading: ClockReading): void {
  const { width: W, height: H } = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const back = ctx.createLinearGradient(0, 0, 0, H);
  back.addColorStop(0, '#1a0807');
  back.addColorStop(1, '#0c0404');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, W, H);

  // 숫자는 살짝 오른쪽으로 기운 꼴이다.
  const digitH = H * 0.72;
  const digitW = digitH * 0.52;
  const t = digitH * 0.13;
  const gap = t * 0.16;
  const space = digitW * 0.3;
  const colonW = digitW * 0.55;
  const total = digitW * 4 + space * 2 + colonW;
  const top = (H - digitH) / 2;
  let x = (W - total) / 2;
  const slant = 0.09;
  ctx.setTransform(1, 0, -slant, 1, slant * (H / 2), 0);

  const lit = new Path2D();
  const ghost = new Path2D();
  reading.digits.forEach((digit, i) => {
    const on = digitSegments(digit);
    const ends = segmentEnds(x, top, digitW, digitH, t);
    for (const segment of SEGMENTS) {
      const path = new Path2D();
      segmentPath(path, ends[segment][0], ends[segment][1], t, gap);
      (on.has(segment) ? lit : ghost).addPath(path);
    }
    x += digitW + (i === 1 ? space + colonW + space : space * 0.55);
  });
  // 콜론: 두 점 (2·3번째 숫자 사이)
  const colonX = (W - total) / 2 + digitW * 2 + space * 0.55 + space + colonW / 2;
  const dots = new Path2D();
  for (const k of [0.32, 0.68]) {
    const cy = top + digitH * k;
    dots.rect(colonX - t * 0.45, cy - t * 0.45, t * 0.9, t * 0.9);
  }

  ctx.fillStyle = CLOCK.led.ghost;
  ctx.fill(ghost);
  if (!reading.colon) ctx.fill(dots);
  if (reading.colon) lit.addPath(dots);

  // 빛 번짐 → 세그먼트 → 밝은 속
  ctx.save();
  ctx.shadowColor = CLOCK.led.glow;
  ctx.shadowBlur = t * 1.4;
  ctx.fillStyle = CLOCK.led.on;
  ctx.fill(lit);
  ctx.fill(lit);
  ctx.restore();
  ctx.save();
  ctx.clip(lit);
  ctx.strokeStyle = CLOCK.led.core;
  ctx.lineWidth = t * 0.28;
  ctx.globalAlpha = 0.55;
  ctx.stroke(lit);
  ctx.restore();

  // 창 위쪽에 아크릴 결: 아주 옅은 가로 줄
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
}

/** 앞 책상에 번지는 붉은 빛 그림 (가운데가 밝은 타원) */
function drawSpill(): HTMLCanvasElement {
  const canvas = newCanvas(256, 128);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.setTransform(1, 0, 0, 0.5, 0, 0);
  const glow = ctx.createRadialGradient(128, 256, 0, 128, 256, 128);
  glow.addColorStop(0, 'rgba(255, 60, 30, 1)');
  glow.addColorStop(0.35, 'rgba(255, 40, 20, 0.45)');
  glow.addColorStop(1, 'rgba(255, 30, 10, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

/** 시계 scene 노드: 몸·앞면 판·숫자 창(`display`, 빛 안 받는 그림)·창·버튼·번짐, 시각으로 숫자 창을 다시 그리는 `update` */
export interface ClockNodes {
  readonly group: Node;
  /** 숫자 창 (피사계 심도가 이 자리를 선명하게 둔다) */
  readonly display: Mesh;
  /** 이 시각으로 숫자 창을 맞춘다. 보이는 것이 바뀌었으면 참이다 (그때만 다시 그리면 된다). `blink`가 거짓이면 콜론이 깜빡이지 않는다. */
  update(time: Date, blink: boolean): boolean;
}

/** 책상 위 디지털 탁상 시계 (scene 노드). 바닥 판 위(눕힌 판 좌표, z 위)에 놓고, 자리는 부르는 쪽이 정한다 (`placeOnDesk`). */
export function clockNodes(floorZ: number): ClockNodes {
  const { width, depth, height, lean, colors } = CLOCK;
  const group = new Node('clock').setPosition(0, 0, floorZ);

  const body = new Mesh(bodyGeometry(), material(colors.body, { surface: SURFACE_KINDS.plastic }));
  body.castShadow = true;
  group.add(body);

  // 앞면: 누운 면 가운데에 붙인 판들. 판의 +z가 앞면 바깥, +y가 앞면 위쪽이다. 판 바깥(제 z축)으로 조금 띄운다
  const tilt = quatFromEuler(Math.PI / 2 - lean, 0, 0);
  const out = quatRotateVec3(tilt, [0, 0, 1]);
  const face = new Node().setQuaternion(tilt).setPosition(out[0] * 0.002, FACE_SETBACK / 2 + out[1] * 0.002, height / 2 + out[2] * 0.002);
  group.add(face);

  const plate = new Mesh(
    roundedBoxGeometry({ width: width - 0.09, height: FACE_LENGTH - 0.09, depth: 0.012, segments: 3, radius: 0.02 }),
    material(colors.face, { surface: SURFACE_KINDS.glossyPlastic, roughness: 0.25 }),
  );
  face.add(plate);

  const canvas = newCanvas(CANVAS.width, CANVAS.height);
  const texture = canvasImage(canvas, { anisotropy: 8 });
  const display = new Mesh(
    planeGeometry({ width: DISPLAY.width, height: DISPLAY.height }),
    homeUnlitMaterial({ color: [1, 1, 1], map: texture, toneMapped: false, label: 'clock-display' }),
  );
  display.name = 'clockDisplay';
  display.setPosition(0, 0, 0.0065);
  face.add(display);

  // 연기빛 아크릴 창: 숫자 위를 덮어 방과 창빛이 비친다.
  const glass = new Mesh(
    roundedBoxGeometry({ width: DISPLAY.width + 0.04, height: DISPLAY.height + 0.04, depth: 0.008, segments: 2, radius: 0.006 }),
    material(colors.glass, { surface: SURFACE_KINDS.glass, roughness: 0.08, opacity: 0.18 }),
  );
  glass.setPosition(0, 0, 0.012);
  face.add(glass);

  // 위의 알람 끄는 막대 버튼
  const snooze = new Mesh(
    roundedBoxGeometry({ width: width * 0.5, height: 0.11, depth: 0.04, segments: 3, radius: 0.015 }),
    material(colors.snooze, { surface: SURFACE_KINDS.plastic, roughness: 0.6 }),
  );
  snooze.setPosition(0, FACE_SETBACK + (depth - FACE_SETBACK) * 0.42, height + 0.005);
  snooze.castShadow = true;
  group.add(snooze);

  // 숫자 빛이 앞 책상에 붉게 번진다 (더하기 섞기).
  const spill = new Mesh(
    planeGeometry({ width: width * 1.5, height: 0.75 }),
    homeUnlitMaterial({
      color: [1, 1, 1],
      map: canvasImage(drawSpill()),
      transparent: true,
      opacity: CLOCK.spill,
      blending: 'additive',
      depthWrite: false,
      toneMapped: false,
      label: 'clock-spill',
    }),
  );
  // 그림의 아래 가장자리(가장 밝은 곳)가 시계 앞 가장자리에 온다.
  spill.setPosition(0, -0.75 / 2 + 0.02, 0.003).setRotation(0, 0, Math.PI);
  group.add(spill);

  let shown: ClockReading | null = null;
  const update = (time: Date, blink: boolean): boolean => {
    const reading = clockReading(time, blink);
    if (sameReading(shown, reading)) return false;
    shown = reading;
    drawClockDisplay(canvas, reading);
    texture.needsUpdate();
    return true;
  };
  update(new Date(), true);

  return { group, display, update };
}
