import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, type PbrMaterial } from './pbr';
import { HOME_LIGHTS, ROOM_BOOST } from './materials';
import { wear } from './wear';
import { canvasTexture } from './canvasTexture';
import { createRandom as seeded } from '../../../../lib/math/random';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 나무 명함꽂이에 세운 내 명함 (2026-12-13 사용자 요청·결정: 마우스와 달력 사이, 아이보리 종이, 새로 그린 픽셀 노을 마크).
 * 명함에는 사이트 주인이 이미 공개한 것만 적는다: 이름, 사이트 소개 한 줄, 사이트 주소, GitHub 주소 (전화·이메일·집 주소는 넣지 않는다).
 *
 * 그림 한 장(`ATLAS`)에 명함 앞면·나뭇결·민색 칸을 모아 그리고 상자 면마다 그 칸의 uv를 찍어 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 * 리소스 없음, 상표·로고 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 받침 바닥 가운데, x는 명함 가로, y는 안쪽(+y가 뒤), z는 위다. 명함 앞면은 −y(돌림 0이면 책상 앞)를 본다.
 */
export const BUSINESS_CARD = {
  /** 명함: 9 × 5.5cm, 열 장쯤 겹친 두께 약 2.7mm */
  card: { width: 1.0, height: 0.611, thickness: 0.03 },
  /** 받침 나무토막: 10.4 × 4cm, 높이 1.1cm */
  base: { width: 1.16, depth: 0.44, height: 0.12 },
  /** 등받이 판: 두께 6mm, 높이 3.8cm, 뒤로 누운 각 (rad). 명함이 이 판에 기대 선다 */
  rest: { thickness: 0.07, height: 0.42, lean: (20 * Math.PI) / 180 },
  /** 등받이·명함이 서는 선: 받침 윗면에서 이 y가 등받이 앞면 밑동이다 */
  pivotY: 0.02,
  /** 앞 턱: 받침 위 앞쪽의 낮은 막대 (깊이, 높이, 앞면 y) */
  lip: { depth: 0.06, height: 0.05, front: -0.13 },
  /** 방 빛(환경 맵)을 더 받는 배율 (카세트테이프·필기도구와 같은 꾀) */
  roomBoost: ROOM_BOOST.businessCard,
  roughness: 0.62,
} as const;

/**
 * 명함에 적는 글 (2026-12-13 사용자 결정: 저장소에 이미 공개된 것만, 직함 없음. 같은 날 사용자 요청으로 모두 영문).
 * 이름은 커밋 작성자 이름의 영문 표기, 소개는 사이트 소개 문구(docs/overview.md)를 옮긴 것, 주소 둘은 배포 주소와 GitHub 주소다.
 */
export const CARD_TEXT = {
  brand: 'SLOP BLOG',
  name: 'Seungsik Park',
  line: 'Graphics work you can play, not just read',
  links: [
    { label: 'site', value: 'agagtmdtlr.github.io/SlopBlog' },
    { label: 'github', value: 'github.com/agagtmdtlr' },
  ],
} as const;

/** 그림 한 장의 칸 (캔버스 픽셀, 왼쪽 위 기준) */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS = { width: 1024, height: 1024 } as const;
/** 명함 앞면: 1cm = 100px */
const FRONT: Rect = { x: 0, y: 0, w: 900, h: 550 };
/** 나뭇결: 받침·등받이·턱의 모든 면이 함께 쓴다 */
const WOOD: Rect = { x: 0, y: 600, w: 1024, h: 256 };

/** 민색 칸: 16 × 16 픽셀, 아래 줄 (밉맵에서 옆 칸이 번지지 않게 가운데만 쓴다) */
const SOLIDS = {
  paper: '#efe5d1',
  paperEdge: '#e2d6bf',
  woodEnd: '#7a4a2c',
  felt: '#3b2f2a',
} as const;
type Solid = keyof typeof SOLIDS;
const SOLID_SIZE = 16;
const SOLID_ROW = 900;

function solidRect(name: Solid): Rect {
  const i = Object.keys(SOLIDS).indexOf(name);
  return { x: i * SOLID_SIZE * 2 + SOLID_SIZE / 2 - 2, y: SOLID_ROW + SOLID_SIZE / 2 - 2, w: 4, h: 4 };
}

const FONTS = FONT_STACKS;

const INK = { name: '#2b2233', line: '#6e5d70', link: '#3a3340', accent: '#e0733f' } as const;

/**
 * 픽셀 노을 마크 (새로 그린 것): 보라 네모 안에 노랑·주황 줄로 끊긴 해가 수평선 위에 떠 있고, 아래 물에 빛이 비친다.
 * 글자 하나가 한 칸: `.` 보라 바탕, `s` 해(노랑), `o` 해 아랫단(주황), `r` 수평선(분홍), `w` 물(짙은 보라), `l` 물에 비친 빛
 */
export const SUNSET_MARK = [
  '............',
  '....ssss....',
  '..ssssssss..',
  '.ssssssssss.',
  '.ssssssssss.',
  '............',
  'oooooooooooo',
  '............',
  'rrrrrrrrrrrr',
  'wwwllllllwww',
  'wwwwwwwwwwww',
  'wwwwwllwwwww',
] as const;
const MARK_COLORS: Record<string, string> = { '.': '#4a2f6b', s: '#ffd27a', o: '#f38a4c', r: '#d9587a', w: '#2f2148', l: '#f6b46a' };

/** 글자 사이를 벌려 쓴다 (작은 대문자 머리글) */
function spacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number): void {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

/** 명함 앞면: 아이보리 종이 결, 왼쪽 위 픽셀 노을 마크와 머리글, 이름, 소개 한 줄, 주황 짧은 줄, 주소 둘 */
function drawFront(ctx: CanvasRenderingContext2D, r: Rect): void {
  ctx.fillStyle = SOLIDS.paper;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  // 종이 섬유: 옅은 점과 짧은 결
  const rand = seeded(7);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(120, 96, 70, 0.07)' : 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(r.x + rand() * r.w, r.y + rand() * r.h, 1 + rand() * 3, 1);
  }

  // 픽셀 노을 마크
  const cell = 9;
  const mark = { x: r.x + 64, y: r.y + 58 };
  SUNSET_MARK.forEach((row, j) =>
    [...row].forEach((c, i) => {
      ctx.fillStyle = MARK_COLORS[c];
      ctx.fillRect(mark.x + i * cell, mark.y + j * cell, cell, cell);
    }),
  );
  const markSize = SUNSET_MARK[0].length * cell;

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.line;
  ctx.font = `bold 24px ${FONTS.mono}`;
  spacedText(ctx, CARD_TEXT.brand, mark.x + markSize + 22, mark.y + markSize / 2 + 9, 6);

  ctx.fillStyle = INK.name;
  ctx.font = `bold 80px ${FONTS.serif}`;
  ctx.fillText(CARD_TEXT.name, r.x + 62, r.y + 300);

  ctx.fillStyle = INK.line;
  ctx.font = `italic 32px ${FONTS.serif}`;
  ctx.fillText(CARD_TEXT.line, r.x + 64, r.y + 352);

  ctx.fillStyle = INK.accent;
  ctx.fillRect(r.x + 64, r.y + 384, 90, 6);

  CARD_TEXT.links.forEach((link, i) => {
    const y = r.y + 444 + i * 46;
    ctx.fillStyle = INK.accent;
    ctx.font = `bold 22px ${FONTS.mono}`;
    ctx.fillText(link.label, r.x + 64, y);
    ctx.fillStyle = INK.link;
    ctx.font = `bold 30px ${FONTS.mono}`;
    ctx.fillText(link.value, r.x + 180, y);
  });
}

/** 나뭇결: 밝은 호두색 바탕에 가로 결 줄과 옹이 하나 */
function drawWood(ctx: CanvasRenderingContext2D, r: Rect): void {
  const base = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  base.addColorStop(0, '#9a6640');
  base.addColorStop(1, '#8a5735');
  ctx.fillStyle = base;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const rand = seeded(19);
  for (let i = 0; i < 46; i++) {
    const y0 = r.y + rand() * r.h;
    const amp = 2 + rand() * 5;
    const freq = 0.004 + rand() * 0.01;
    ctx.strokeStyle = rand() < 0.6 ? 'rgba(70, 38, 20, 0.28)' : 'rgba(200, 150, 100, 0.22)';
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    for (let x = 0; x <= r.w; x += 16) {
      const y = y0 + Math.sin(x * freq + i) * amp;
      if (x === 0) ctx.moveTo(r.x + x, y);
      else ctx.lineTo(r.x + x, y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(60, 30, 15, 0.35)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.ellipse(r.x + r.w * 0.68, r.y + r.h * 0.45, 10 + k * 9, 4 + k * 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 그림 한 장: 명함 앞면, 나뭇결, 민색 칸 */
export function drawBusinessCardAtlas(ctx: CanvasRenderingContext2D): void {
  drawFront(ctx, FRONT);
  drawWood(ctx, WOOD);
  Object.values(SOLIDS).forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(i * SOLID_SIZE * 2, SOLID_ROW, SOLID_SIZE, SOLID_SIZE);
  });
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
  const uvs = [
    [u0, vBottom],
    [u1, vBottom],
    [u1, vTop],
    [u0, vBottom],
    [u1, vTop],
    [u0, vTop],
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(() => [n.x, n.y, n.z]), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs.flat(), 2));
  return geometry;
}

/**
 * 상자 여섯 면: x [x0, x1], y [y0, y1], z [z0, z1]. 면마다 그림 칸.
 * 앞(−y)과 뒤(+y)·옆면은 그림 위가 +z, 윗면·밑면은 그림 위가 +y(뒤)다. 앞면은 앞에서 보면 오른쪽이 +x다.
 */
function box(
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
  rects: { front: Rect; back: Rect; top: Rect; bottom: Rect; left: Rect; right: Rect },
): BufferGeometry {
  const w = x1 - x0;
  const d = y1 - y0;
  const h = z1 - z0;
  const X = (s: number) => new Vector3(s, 0, 0);
  const Y = (s: number) => new Vector3(0, s, 0);
  const Z = (s: number) => new Vector3(0, 0, s);
  const parts = [
    face(new Vector3(x0, y0, z0), X(w), Z(h), rects.front),
    face(new Vector3(x1, y1, z0), X(-w), Z(h), rects.back),
    face(new Vector3(x0, y0, z1), X(w), Y(d), rects.top),
    face(new Vector3(x0, y1, z0), X(w), Y(-d), rects.bottom),
    face(new Vector3(x0, y1, z0), Y(-d), Z(h), rects.left),
    face(new Vector3(x1, y0, z0), Y(d), Z(h), rects.right),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

const allFaces = (rect: Rect) => ({ front: rect, back: rect, top: rect, bottom: rect, left: rect, right: rect });

/** 명함꽂이와 명함 한 지오메트리. 원점은 받침 바닥 가운데 */
export function businessCardGeometry(): BufferGeometry {
  const { card, base, rest, pivotY, lip } = BUSINESS_CARD;
  const wood = allFaces(WOOD);
  const woodBox = (x: number, y: readonly [number, number], z: readonly [number, number]) =>
    box([-x / 2, x / 2], y, z, { ...wood, left: solidRect('woodEnd'), right: solidRect('woodEnd'), bottom: solidRect('felt') });

  const baseBox = woodBox(base.width, [-base.depth / 2, base.depth / 2], [0, base.height]);
  const lipBox = woodBox(base.width, [lip.front, lip.front + lip.depth], [base.height, base.height + lip.height]);

  // 등받이와 명함은 받침 윗면의 선 (y = pivotY) 둘레로 뒤로 누인다: 등받이는 앞면이, 명함 묶음은 뒷면이 그 선에 닿는다
  const lean = (g: BufferGeometry) => g.rotateX(-rest.lean).translate(0, pivotY, base.height);
  const restBox = lean(woodBox(base.width, [0, rest.thickness], [0, rest.height]));
  const paperEdge = solidRect('paperEdge');
  const cardBox = lean(
    box([-card.width / 2, card.width / 2], [-card.thickness, 0], [0.004, 0.004 + card.height], {
      front: FRONT,
      back: solidRect('paper'),
      top: paperEdge,
      bottom: paperEdge,
      left: paperEdge,
      right: paperEdge,
    }),
  );

  const parts = [baseBox, lipBox, restBox, cardBox];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 위에서 본 바닥 네 귀퉁이 (그룹 좌표): 받침이 가장 넓고, 누운 등받이 윗끝이 받침 뒤로 조금 나온다 */
export function businessCardFootprint(): { x: number; y: number }[] {
  const { base, rest, pivotY, card } = BUSINESS_CARD;
  const back = Math.max(base.depth / 2, pivotY + rest.thickness * Math.cos(rest.lean) + Math.max(rest.height, card.height) * Math.sin(rest.lean));
  const halfX = Math.max(base.width, card.width) / 2;
  return [
    { x: -halfX, y: -base.depth / 2 },
    { x: halfX, y: -base.depth / 2 },
    { x: halfX, y: back },
    { x: -halfX, y: back },
  ];
}

// ---- 재질 ----

function atlasTexture(): CanvasTexture {
  const canvas = newCanvas(ATLAS.width, ATLAS.height);
  const ctx = canvas.getContext('2d');
  if (ctx) drawBusinessCardAtlas(ctx);
  const texture = canvasTexture(canvas, { anisotropy: 8 });
  return texture;
}

function businessCardMaterial(): PbrMaterial {
  return pbr({
    baseColor: [1, 1, 1],
    roughness: BUSINESS_CARD.roughness,
    metallic: 0,
    lights: HOME_LIGHTS,
    metersPerUnit: 0.09,
    map: atlasTexture(),
    wear: wear('paper'),
    roomBoost: BUSINESS_CARD.roomBoost,
  });
}

export interface DeskBusinessCard {
  readonly group: Group;
}

/** 명함꽂이에 세운 명함. 원점은 받침 바닥 가운데, 명함 앞면이 −y를 본다 */
export function createDeskBusinessCard(): DeskBusinessCard {
  const group = new Group();
  group.name = 'businessCard';
  const mesh = new Mesh(businessCardGeometry(), businessCardMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}
