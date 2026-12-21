import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, NoColorSpace, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, type PbrMaterial } from './pbr';
import { HOME_LIGHTS, ROOM_BOOST } from './materials';
import { wear } from './wear';
import { canvasTexture } from './canvasTexture';
import { createRandom as seeded } from '../../../../lib/math/random';
import { newCanvas } from '../../canvasArt';

/**
 * 책상 위 포켓 다이어리 (2026-12-13 사용자 요청: "다이어리를 추가하자 그리고 그위에 연필과 지우개를 배치하자", docs/content/home/diary.md).
 * 자줏빛 천 양장 표지에 금박 노을 무늬와 해 숫자, 크림색 책장, 여는 쪽을 묶는 검은 고무줄, 앞으로 늘어진 겨자색 가름끈.
 * 그림 한 장(색, 거칠기·금속성)에 칸을 모으고 메시 하나(그리기 하나, 그림자 하나)다. 리소스 없음, 상표 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 바닥 가운데, x 오른쪽(책등이 −x, 여는 쪽이 +x), y 뒤(책 머리), z 위.
 */
export const DIARY = {
  /** 표지 가로(약 9cm)·세로(약 12.6cm) */
  width: 1.0,
  length: 1.4,
  /** 표지 판 두께, 책장 두께 (모두 합쳐 약 1.5cm) */
  board: 0.022,
  pages: 0.12,
  /** 책장이 표지 안으로 들어간 폭 (머리·밑·여는 쪽) */
  inset: 0.025,
  /** 고무줄: 여는 쪽 끝에서 가운데까지, 너비, 두께 */
  band: { fromEdge: 0.09, width: 0.05, thickness: 0.007 },
  /** 가름끈: 책장 밑에서 나와 앞으로 눕는 길이, 아래로 늘어지는 길이, 너비, 두께, 가운데 x */
  ribbon: { out: 0.09, drop: 0.3, width: 0.045, thickness: 0.004, x: 0.12 },
  /** 방 빛(환경 맵)을 더 받는 배율 (포스트잇·명함과 같은 꾀) */
  roomBoost: ROOM_BOOST.diary,
} as const;

/** 표지 위에 놓인 것(연필·지우개)이 앉는 높이: 바닥에서 윗 표지 윗면, 고무줄 두께까지 */
export function diaryTop(): number {
  return DIARY.board * 2 + DIARY.pages + DIARY.band.thickness;
}

/** 위에서 본 표지 네 귀퉁이 (그룹 좌표, 가름끈 제외) */
export function diaryCorners(): { x: number; y: number }[] {
  const w = DIARY.width / 2;
  const l = DIARY.length / 2;
  return [
    { x: -w, y: -l },
    { x: w, y: -l },
    { x: w, y: l },
    { x: -w, y: l },
  ];
}

// ---- 그림 ----

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS = { width: 512, height: 512 } as const;
/** 앞 표지 (표지 비율 1 : 1.4), 맨 천, 책장 옆면, 고무줄, 가름끈. 둘레 여백은 밉맵이 옆 칸으로 번지지 않게 한다 */
const COVER: Rect = { x: 8, y: 8, w: 280, h: 392 };
const CLOTH: Rect = { x: 304, y: 8, w: 96, h: 96 };
const PAGES: Rect = { x: 304, y: 120, w: 192, h: 64 };
const BAND: Rect = { x: 304, y: 200, w: 64, h: 32 };
const RIBBON: Rect = { x: 384, y: 200, w: 64, h: 32 };

/** 천·금박·책장 색 (sRGB) */
export const DIARY_COLORS = {
  cloth: '#6e3346',
  clothDark: '#542536',
  foil: '#d9ad5b',
  page: '#efe3c8',
  pageLine: 'rgba(150, 120, 80, 0.35)',
  band: '#1d1a1f',
  ribbon: '#d9a23a',
} as const;

/** 금박 해 숫자 (지어낸 표지 글자, 상표 없음) */
export const DIARY_YEAR = '2026';

/** 칸을 둘레 여백까지 한 색으로 칠한다 */
function fill(ctx: CanvasRenderingContext2D, r: Rect, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
}

/** 천 결: 가로·세로 가는 실 자국 */
function weave(ctx: CanvasRenderingContext2D, r: Rect, rand: () => number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
  ctx.clip();
  for (let y = r.y - 6; y < r.y + r.h + 6; y += 2) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '255,220,230' : '30,5,15'}, ${0.04 + rand() * 0.05})`;
    ctx.fillRect(r.x - 6, y, r.w + 12, 1);
  }
  for (let x = r.x - 6; x < r.x + r.w + 6; x += 2) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '255,220,230' : '30,5,15'}, ${0.03 + rand() * 0.04})`;
    ctx.fillRect(x, r.y - 6, 1, r.h + 12);
  }
  ctx.restore();
}

/** 앞 표지의 금박 무늬: 가는 테두리, 줄무늬로 잠기는 노을 해, 해 숫자. `ink`로 칠한다 (색 그림은 금색, 거칠기 그림은 금속 값) */
function foilArt(ctx: CanvasRenderingContext2D, ink: string): void {
  const r = COVER;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  // 가는 테두리 (표지 안쪽으로 조금 들어와 눌렀다)
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, r.w - 44, r.h - 44);
  // 노을 해: 위 반원에 수평선 아래로 잠기며 가늘어지는 줄
  const cx = r.w / 2;
  const cy = r.h * 0.42;
  const radius = 62;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const y = cy + 10 + i * 15;
    const h = 8 - i * 1.6;
    const dy = y + h / 2 - cy;
    const half = Math.sqrt(Math.max(radius * radius - dy * dy, 0));
    ctx.fillRect(cx - half, y, half * 2, h);
  }
  // 수평선
  ctx.fillRect(cx - radius - 30, cy + 2, (radius + 30) * 2, 3);
  // 해 숫자
  ctx.font = '600 34px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(DIARY_YEAR, cx, r.h - 62);
  ctx.restore();
}

/** 색 그림 한 장: 앞 표지(천 결과 금박), 맨 천, 책장 옆면, 고무줄, 가름끈 */
export function drawDiaryAtlas(ctx: CanvasRenderingContext2D): void {
  const rand = seeded(5123);
  fill(ctx, COVER, DIARY_COLORS.cloth);
  weave(ctx, COVER, rand);
  // 손 닿는 아래 모서리가 조금 짙게 닳았다
  const shade = ctx.createLinearGradient(0, COVER.y + COVER.h, 0, COVER.y + COVER.h * 0.6);
  shade.addColorStop(0, 'rgba(40, 8, 20, 0.25)');
  shade.addColorStop(1, 'rgba(40, 8, 20, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(COVER.x, COVER.y, COVER.w, COVER.h);
  foilArt(ctx, DIARY_COLORS.foil);

  fill(ctx, CLOTH, DIARY_COLORS.clothDark);
  weave(ctx, CLOTH, rand);

  // 책장 옆면: 크림색에 종이 장 사이 가는 선 (조금씩 흔들린다)
  fill(ctx, PAGES, DIARY_COLORS.page);
  for (let y = PAGES.y + 1; y < PAGES.y + PAGES.h; y += 1.6 + rand() * 1.4) {
    ctx.strokeStyle = DIARY_COLORS.pageLine;
    ctx.lineWidth = 0.5 + rand() * 0.6;
    ctx.beginPath();
    ctx.moveTo(PAGES.x - 6, y);
    ctx.lineTo(PAGES.x + PAGES.w + 6, y + (rand() - 0.5) * 0.8);
    ctx.stroke();
  }

  fill(ctx, BAND, DIARY_COLORS.band);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let x = BAND.x; x < BAND.x + BAND.w; x += 4) ctx.fillRect(x, BAND.y - 6, 1, BAND.h + 12);

  fill(ctx, RIBBON, DIARY_COLORS.ribbon);
  ctx.fillStyle = 'rgba(255, 245, 210, 0.25)';
  for (let x = RIBBON.x; x < RIBBON.x + RIBBON.w; x += 3) ctx.fillRect(x, RIBBON.y - 6, 1, RIBBON.h + 12);
}

/** 거칠기·금속성 그림 (glTF 규약: 초록 거칠기, 파랑 금속성): 천은 거칠고, 금박은 매끈한 금속, 가름끈은 조금 윤이 난다 */
export function drawDiaryRoughness(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = 'rgb(0, 222, 0)';
  ctx.fillRect(0, 0, ATLAS.width, ATLAS.height);
  foilArt(ctx, 'rgb(0, 90, 210)');
  fill(ctx, PAGES, 'rgb(0, 235, 0)');
  fill(ctx, BAND, 'rgb(0, 150, 0)');
  fill(ctx, RIBBON, 'rgb(0, 120, 0)');
}

// ---- 모양 ----

/** 판 하나: origin에서 right·up 방향 네모. 그림 칸의 왼쪽 아래가 origin, 위가 up 쪽. 바깥은 right × up */
function face(origin: Vector3, right: Vector3, up: Vector3, rect: Rect): BufferGeometry {
  const b = origin.clone().add(right);
  const c = b.clone().add(up);
  const d = origin.clone().add(up);
  const u0 = rect.x / ATLAS.width;
  const u1 = (rect.x + rect.w) / ATLAS.width;
  const vTop = 1 - rect.y / ATLAS.height;
  const vBottom = 1 - (rect.y + rect.h) / ATLAS.height;
  const n = right.clone().cross(up).normalize();
  const corners = [origin, b, c, origin, c, d];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(() => [n.x, n.y, n.z]), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([u0, vBottom, u1, vBottom, u1, vTop, u0, vBottom, u1, vTop, u0, vTop], 2));
  return geometry;
}

/** 축 정렬 상자. 면마다 그림 칸 (없으면 그 면을 만들지 않는다) */
interface BoxFaces {
  readonly top?: Rect;
  readonly bottom?: Rect;
  readonly front?: Rect;
  readonly back?: Rect;
  readonly left?: Rect;
  readonly right?: Rect;
}

function box([x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], [z0, z1]: readonly [number, number], faces: BoxFaces): BufferGeometry[] {
  const X = (v: number) => new Vector3(v, 0, 0);
  const Y = (v: number) => new Vector3(0, v, 0);
  const Z = (v: number) => new Vector3(0, 0, v);
  const w = x1 - x0;
  const d = y1 - y0;
  const h = z1 - z0;
  const out: BufferGeometry[] = [];
  if (faces.top) out.push(face(new Vector3(x0, y0, z1), X(w), Y(d), faces.top));
  if (faces.bottom) out.push(face(new Vector3(x0, y1, z0), X(w), Y(-d), faces.bottom));
  if (faces.front) out.push(face(new Vector3(x0, y0, z0), X(w), Z(h), faces.front));
  if (faces.back) out.push(face(new Vector3(x1, y1, z0), X(-w), Z(h), faces.back));
  if (faces.left) out.push(face(new Vector3(x0, y1, z0), Y(-d), Z(h), faces.left));
  if (faces.right) out.push(face(new Vector3(x1, y0, z0), Y(d), Z(h), faces.right));
  return out;
}

/** 다이어리 한 지오메트리. 원점은 바닥 가운데 */
export function diaryGeometry(): BufferGeometry {
  const { width, length, board, pages, inset, band, ribbon } = DIARY;
  const xl = -width / 2;
  const xr = width / 2;
  const yf = -length / 2;
  const yb = length / 2;
  const pageTop = board + pages;
  const top = pageTop + board;
  const allCloth = { top: CLOTH, bottom: CLOTH, front: CLOTH, back: CLOTH, left: CLOTH, right: CLOTH };
  const parts: BufferGeometry[] = [
    // 밑 표지, 윗 표지 (윗면에 앞 표지 그림), 책등
    ...box([xl, xr], [yf, yb], [0, board], allCloth),
    ...box([xl, xr], [yf, yb], [pageTop, top], { ...allCloth, top: COVER }),
    ...box([xl, xl + board], [yf, yb], [board, pageTop], { left: CLOTH, front: CLOTH, back: CLOTH }),
    // 책장 (머리·밑·여는 쪽에 종이 장 선)
    ...box([xl + board, xr - inset], [yf + inset, yb - inset], [board, pageTop], { front: PAGES, back: PAGES, right: PAGES }),
  ];
  // 고무줄: 여는 쪽 가까이 책을 세로로 감는다 (윗면 띠, 머리·밑 쪽 세운 띠. 밑면은 보이지 않아 뺀다)
  const bx = xr - band.fromEdge;
  const bw: readonly [number, number] = [bx - band.width / 2, bx + band.width / 2];
  const t = band.thickness;
  parts.push(
    ...box(bw, [yf - t, yb + t], [top, top + t], { top: BAND, front: BAND, back: BAND, left: BAND, right: BAND }),
    ...box(bw, [yf - t, yf], [0, top], { front: BAND, left: BAND, right: BAND }),
    ...box(bw, [yb, yb + t], [0, top], { back: BAND, left: BAND, right: BAND }),
  );
  // 가름끈: 책장 밑(앞쪽) 가운데에서 나와 윗 표지 아래로 앞으로 눕고, 표지 끝을 넘어 아래로 늘어진다
  const rw: readonly [number, number] = [ribbon.x - ribbon.width / 2, ribbon.x + ribbon.width / 2];
  const rz = board + pages * 0.55;
  const tip = yf - ribbon.out;
  parts.push(
    ...box(rw, [tip, yf + inset], [rz, rz + ribbon.thickness], { top: RIBBON, bottom: RIBBON, left: RIBBON, right: RIBBON }),
    ...box(rw, [tip - ribbon.thickness, tip], [rz + ribbon.thickness - ribbon.drop, rz + ribbon.thickness], { front: RIBBON, back: RIBBON, left: RIBBON, right: RIBBON }),
  );
  // 가름끈은 책상 앞 끝 밖으로 늘어지므로 바닥(z 0)보다 내려간다
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 재질 ----

function atlasTexture(draw: (ctx: CanvasRenderingContext2D) => void, colorSpace: typeof SRGBColorSpace | typeof NoColorSpace): CanvasTexture {
  const canvas = newCanvas(ATLAS.width, ATLAS.height);
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = canvasTexture(canvas, { colorSpace, anisotropy: 8 });
  return texture;
}

let atlas: { map: CanvasTexture; metalRoughMap: CanvasTexture } | null = null;

/** 그림은 함께 쓰고 재질은 소품마다 만든다 (추상화 보기가 재질을 갈아 끼우고 버린다) */
function diaryMaterial(): PbrMaterial {
  atlas ??= { map: atlasTexture(drawDiaryAtlas, SRGBColorSpace), metalRoughMap: atlasTexture(drawDiaryRoughness, NoColorSpace) };
  return pbr({
    baseColor: [1, 1, 1],
    roughness: 1,
    metallic: 1,
    lights: HOME_LIGHTS,
    metersPerUnit: 0.09,
    map: atlas.map,
    metalRoughMap: atlas.metalRoughMap,
    wear: wear('fabric'),
    roomBoost: DIARY.roomBoost,
  });
}

export interface DeskDiary {
  readonly group: Group;
}

/** 포켓 다이어리. 원점은 바닥 가운데, 돌림 0이면 책등이 왼쪽(−x)이고 머리가 뒤(+y) */
export function createDeskDiary(): DeskDiary {
  const group = new Group();
  group.name = 'diary';
  const mesh = new Mesh(diaryGeometry(), diaryMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}
