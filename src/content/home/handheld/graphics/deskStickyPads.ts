import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, type PbrMaterial } from './pbr';
import { HOME_LIGHTS, ROOM_BOOST } from './materials';
import { wear } from './wear';
import { canvasTexture } from './canvasTexture';
import { createRandom as seeded } from '../../../../lib/math/random';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 책상 위 포스트잇 더미 (2026-12-13 사용자 요청: "책상위에 포스트잇 더미도 올려두자", docs/content/home/stickyPads.md).
 * 노랑·분홍 76mm 묶음과 초록 51mm 묶음을 비뚤게 쌓았다. 맨 위 초록 묶음에만 지어낸 낙서가 있다 (개인 정보 없음).
 * 그림 한 장에 묶음마다 윗면·옆면(종이 결) 칸을 모으고 메시 하나(그리기 하나, 그림자 하나)다. 리소스 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 맨 아래 묶음 바닥 가운데, x 오른쪽, y 뒤, z 위.
 */
export const STICKY_PADS = {
  /** 아래부터 쌓는 차례. size·height는 월드, at은 맨 아래 묶음 가운데에서 비킨 자리, turn은 돌림 (rad) */
  pads: [
    { color: 'yellow', size: 0.076 / 0.09, height: 0.014 / 0.09, at: [0, 0], turn: 0 },
    { color: 'pink', size: 0.076 / 0.09, height: 0.009 / 0.09, at: [0.05, 0.035], turn: 0.22 },
    { color: 'green', size: 0.051 / 0.09, height: 0.006 / 0.09, at: [-0.08, -0.03], turn: -0.2 },
  ],
  /** 방 빛(환경 맵)을 더 받는 배율 (명함·카세트테이프와 같은 꾀) */
  roomBoost: ROOM_BOOST.stickyPads,
  roughness: 0.7,
} as const;

type PadColor = (typeof STICKY_PADS.pads)[number]['color'];

const PAPER: Record<PadColor, { top: string; side: string; line: string }> = {
  yellow: { top: '#f8e36a', side: '#efd75b', line: 'rgba(150, 120, 20, 0.28)' },
  pink: { top: '#f6a6c1', side: '#ec97b4', line: 'rgba(150, 50, 90, 0.25)' },
  green: { top: '#bde7a2', side: '#aedb93', line: 'rgba(60, 110, 50, 0.25)' },
};

/** 맨 위 초록 묶음 윗장의 낙서 (지어낸 것) */
export const PAD_DOODLE = { title: 'ideas', lines: ['cat sticker v2', 'more lofi'] } as const;

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS = { width: 512, height: 256 } as const;
const COLORS: readonly PadColor[] = ['yellow', 'pink', 'green'];
/** 윗면 칸 (160 × 160)과 옆면 종이 결 칸 (160 × 48). 둘레 여백 8px은 밉맵이 옆 칸으로 번지지 않게 한다 */
const topRect = (color: PadColor): Rect => ({ x: 8 + COLORS.indexOf(color) * 168, y: 8, w: 160, h: 160 });
const sideRect = (color: PadColor): Rect => ({ x: 8 + COLORS.indexOf(color) * 168, y: 192, w: 160, h: 48 });

const HAND = FONT_STACKS.hand;

function drawTop(ctx: CanvasRenderingContext2D, color: PadColor, rand: () => number): void {
  const r = topRect(color);
  const paper = PAPER[color];
  ctx.save();
  // 칸 둘레까지 칠해 밉맵 가장자리가 어둡게 번지지 않게 한다
  ctx.fillStyle = paper.top;
  ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
  ctx.translate(r.x, r.y);
  // 끈끈이 띠 (윗장 위쪽, 조금 짙다)
  ctx.fillStyle = 'rgba(120, 90, 40, 0.08)';
  ctx.fillRect(0, 0, r.w, r.h * 0.2);
  // 종이 결
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '110,90,50'}, ${0.04 + rand() * 0.06})`;
    ctx.fillRect(rand() * r.w, rand() * r.h, 1 + rand() * 4, 1);
  }
  if (color === 'green') {
    // 지어낸 낙서: 제목, 두 줄, 별
    ctx.fillStyle = '#21402a';
    ctx.strokeStyle = '#21402a';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 30px ${HAND}`;
    ctx.save();
    ctx.translate(16, 46);
    ctx.rotate(-0.05);
    ctx.fillText(PAD_DOODLE.title, 0, 0);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(ctx.measureText(PAD_DOODLE.title).width + 6, 5);
    ctx.stroke();
    ctx.restore();
    ctx.font = `19px ${HAND}`;
    PAD_DOODLE.lines.forEach((line, i) => {
      ctx.fillText(`- ${line}`, 16, 90 + i * 30);
    });
    ctx.fillStyle = '#d8384f';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? 13 : 5.5;
      const x = 128 + rr * Math.cos(a);
      const y = 40 + rr * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    // 윗장에 눌려 남은 옅은 글씨 자국
    ctx.strokeStyle = 'rgba(90, 70, 40, 0.1)';
    ctx.lineWidth = 1.5;
    for (let row = 0; row < 4; row++) {
      ctx.beginPath();
      const y = 50 + row * 26;
      ctx.moveTo(16, y);
      for (let x = 16; x < 100 + rand() * 40; x += 6) ctx.lineTo(x, y + Math.sin(x * 0.7 + row) * 3);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSide(ctx: CanvasRenderingContext2D, color: PadColor, rand: () => number): void {
  const r = sideRect(color);
  const paper = PAPER[color];
  ctx.save();
  ctx.fillStyle = paper.side;
  ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
  ctx.translate(r.x, r.y);
  // 종이 장 사이 가는 선 (조금씩 흔들린다)
  for (let y = 1.5; y < r.h; y += 2 + rand() * 1.5) {
    ctx.strokeStyle = paper.line;
    ctx.lineWidth = 0.6 + rand() * 0.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(r.w, y + (rand() - 0.5) * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

/** 그림 한 장: 묶음마다 윗면·옆면 */
export function drawStickyPadsAtlas(ctx: CanvasRenderingContext2D): void {
  const rand = seeded(7621);
  for (const color of COLORS) {
    drawTop(ctx, color, rand);
    drawSide(ctx, color, rand);
  }
}

/** 판 하나: origin에서 right·up 방향 네모. 그림 칸의 왼쪽 아래가 origin, 위가 up 쪽. 바깥은 right × up */
function face(origin: Vector3, right: Vector3, up: Vector3, rect: Rect): BufferGeometry {
  const a = origin;
  const b = origin.clone().add(right);
  const c = b.clone().add(up);
  const d = origin.clone().add(up);
  const u0 = rect.x / ATLAS.width;
  const u1 = (rect.x + rect.w) / ATLAS.width;
  const vTop = 1 - rect.y / ATLAS.height;
  const vBottom = 1 - (rect.y + rect.h) / ATLAS.height;
  const n = right.clone().cross(up).normalize();
  const corners = [a, b, c, a, c, d];
  const uvs = [u0, vBottom, u1, vBottom, u1, vTop, u0, vBottom, u1, vTop, u0, vTop];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(() => [n.x, n.y, n.z]), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** 묶음 하나: 한 변 s, 바닥 z0, 높이 h인 상자. 윗면은 그림 위가 +y(뒤, 끈끈이 띠 쪽) */
function pad(s: number, z0: number, h: number, top: Rect, side: Rect): BufferGeometry {
  const half = s / 2;
  const X = (v: number) => new Vector3(v, 0, 0);
  const Y = (v: number) => new Vector3(0, v, 0);
  const Z = (v: number) => new Vector3(0, 0, v);
  const parts = [
    face(new Vector3(-half, -half, z0 + h), X(s), Y(s), top),
    face(new Vector3(-half, half, z0), X(s), Y(-s), top),
    face(new Vector3(-half, -half, z0), X(s), Z(h), side),
    face(new Vector3(half, half, z0), X(-s), Z(h), side),
    face(new Vector3(-half, half, z0), Y(-s), Z(h), side),
    face(new Vector3(half, -half, z0), Y(s), Z(h), side),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 쌓인 묶음마다 위에서 본 네 귀퉁이 (그룹 좌표)와 바닥·윗면 높이 */
export function stickyPadLayers(): { corners: { x: number; y: number }[]; bottom: number; top: number }[] {
  let z = 0;
  return STICKY_PADS.pads.map(({ size, height, at, turn }) => {
    const half = size / 2;
    const corners = [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ].map(([x, y]) => ({ x: at[0] + Math.cos(turn) * x - Math.sin(turn) * y, y: at[1] + Math.sin(turn) * x + Math.cos(turn) * y }));
    const layer = { corners, bottom: z, top: z + height };
    z += height;
    return layer;
  });
}

/** 포스트잇 더미 한 지오메트리. 원점은 맨 아래 묶음 바닥 가운데 */
export function stickyPadsGeometry(): BufferGeometry {
  let z = 0;
  const parts = STICKY_PADS.pads.map(({ color, size, height, at, turn }) => {
    const g = pad(size, z, height, topRect(color), sideRect(color))
      .rotateZ(turn)
      .translate(at[0], at[1], 0);
    z += height;
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 재질 ----

function atlasTexture(): CanvasTexture {
  const canvas = newCanvas(ATLAS.width, ATLAS.height);
  const ctx = canvas.getContext('2d');
  if (ctx) drawStickyPadsAtlas(ctx);
  const texture = canvasTexture(canvas, { anisotropy: 8 });
  return texture;
}

function stickyPadsMaterial(): PbrMaterial {
  return pbr({
    baseColor: [1, 1, 1],
    roughness: STICKY_PADS.roughness,
    metallic: 0,
    lights: HOME_LIGHTS,
    metersPerUnit: 0.09,
    map: atlasTexture(),
    wear: wear('paper'),
    roomBoost: STICKY_PADS.roomBoost,
  });
}

export interface DeskStickyPads {
  readonly group: Group;
}

/** 포스트잇 더미. 원점은 맨 아래 묶음 바닥 가운데 */
export function createDeskStickyPads(): DeskStickyPads {
  const group = new Group();
  group.name = 'stickyPads';
  const mesh = new Mesh(stickyPadsGeometry(), stickyPadsMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}
