import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, type PbrMaterial } from './pbr';
import { HOME_LIGHTS, ROOM_BOOST } from './materials';
import { wear } from './wear';
import { canvasTexture } from './canvasTexture';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 카세트테이프 더미 둘 (2026-12-13 사용자 요청·결정): 라디오 위 화분 옆(`radio`)과 컴퓨터 본체 윗면 큰 모니터 받침 옆(`case`).
 * 케이스에 든 테이프를 조금씩 비뚤게 쌓고 맨 위에 알맹이 테이프 하나를 얹었다. 케이스 등에는 손글씨 제목을 적은 속지가, 윗면에는 속지 앞 그림이,
 * 알맹이 테이프 윗면에는 손글씨 라벨과 릴 창이 보인다. 그림은 모두 캔버스에 그린 것이고 상표·로고는 없다. 리소스 없음.
 *
 * 그림 한 장(`ATLAS`)에 등·속지·라벨·민색 칸을 모아 그리고 상자 면마다 그 칸의 uv를 찍어 더미마다 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 * 그림과 재질은 두 더미가 함께 쓴다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 맨 아래 상자 바닥 가운데, x는 테이프 긴 쪽, y는 짧은 쪽(+y가 케이스 등), z는 위다.
 */
export const CASSETTES = {
  /** 케이스: 길이 11cm, 폭 7cm, 두께 1.7cm */
  box: { length: 1.21, width: 0.78, height: 0.19 },
  /** 알맹이 테이프: 길이 10cm, 폭 6.4cm, 두께 1.2cm */
  tape: { length: 1.115, width: 0.71, height: 0.133 },
  /** 방 빛(환경 맵)을 더 받는 배율 (필기도구·화분과 같은 꾀) */
  roomBoost: ROOM_BOOST.cassettes,
  roughness: 0.38,
} as const;

type CaseArt = 'sunset' | 'teal' | 'road' | 'pixel';
type TapeArt = 'nightRadio' | 'studyBeats';
export type CassetteItem =
  | { readonly kind: 'box'; readonly art: CaseArt; readonly x: number; readonly y: number; readonly turn: number }
  | { readonly kind: 'tape'; readonly art: TapeArt; readonly x: number; readonly y: number; readonly turn: number };

/** 더미마다 아래에서부터 쌓인 상자 (x, y 밀림, 돌린 각) */
export const CASSETTE_STACKS = {
  /** 라디오 위 화분 옆: 윗면 평평한 곳이 좁아(책상 x로 약 7.7cm) 비뚤어진 각이 작다 */
  radio: [
    { kind: 'box', art: 'teal', x: 0, y: 0, turn: -0.02 },
    { kind: 'box', art: 'sunset', x: 0.03, y: 0, turn: 0.03 },
    { kind: 'tape', art: 'nightRadio', x: -0.03, y: 0, turn: 0.1 },
  ],
  /** 본체 윗면, 큰 모니터 받침 오른쪽 뒤 빈자리: 받침과 본체 옆 가장자리 사이가 좁아 역시 각이 작다 (2026-12-13 옮김) */
  case: [
    { kind: 'box', art: 'road', x: 0, y: 0, turn: 0.02 },
    { kind: 'box', art: 'pixel', x: -0.04, y: 0.01, turn: -0.035 },
    { kind: 'tape', art: 'studyBeats', x: 0.05, y: 0, turn: -0.09 },
  ],
} as const satisfies Record<string, readonly CassetteItem[]>;
export type CassetteStack = keyof typeof CASSETTE_STACKS;

/** 그림 한 장의 칸 (캔버스 픽셀, 왼쪽 위 기준) */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS = { width: 512, height: 512 } as const;
const SPINE = { w: 320, h: 50, gap: 4 } as const;
const COVER = { w: 160, h: 100, gap: 4, y: 216 } as const;
const CASE_ARTS = ['sunset', 'teal', 'road', 'pixel'] as const satisfies readonly CaseArt[];
const TAPE_ARTS = ['nightRadio', 'studyBeats'] as const satisfies readonly TapeArt[];

const spineRect = (art: CaseArt): Rect => ({ x: 0, y: CASE_ARTS.indexOf(art) * (SPINE.h + SPINE.gap), w: SPINE.w, h: SPINE.h });
/** 속지 앞 넷과 라벨 둘: 160 × 100 칸 셋씩 두 줄 */
const coverRect = (i: number): Rect => ({ x: (i % 3) * (COVER.w + COVER.gap), y: COVER.y + Math.floor(i / 3) * (COVER.h + COVER.gap), w: COVER.w, h: COVER.h });
const caseCoverRect = (art: CaseArt): Rect => coverRect(CASE_ARTS.indexOf(art));
const labelRect = (art: TapeArt): Rect => coverRect(CASE_ARTS.length + TAPE_ARTS.indexOf(art));
const TAPE_EDGE: Rect = { x: 328, y: 0, w: 176, h: 22 };

/** 케이스 속지: 바탕, 띠, 글씨 색과 손글씨 제목 (등과 앞), 케이스 끝(짧은 옆면)에 비치는 색 */
const CASE_STYLES: Record<CaseArt, { base: string; band: string; ink: string; spine: string; cover: string; edge: string }> = {
  sunset: { base: '#f2d9b0', band: '#d8734a', ink: '#5a2a1a', spine: "sunset mix '97", cover: 'sunset mix', edge: '#d8734a' },
  teal: { base: '#cfe3dc', band: '#2f7f80', ink: '#1d3c40', spine: 'rainy day b-sides', cover: 'rainy day', edge: '#2f7f80' },
  road: { base: '#f4e6c4', band: '#3f6fb0', ink: '#22355a', spine: "road trip '99", cover: 'road trip', edge: '#3f6fb0' },
  pixel: { base: '#e6d9f2', band: '#7a4fb0', ink: '#3a2357', spine: '8-bit beats vol.2', cover: '8-bit beats', edge: '#7a4fb0' },
};

/** 알맹이 테이프 라벨: 손글씨, 면, 띠 색 */
const TAPE_STYLES: Record<TapeArt, { title: string; side: string; band: string }> = {
  nightRadio: { title: 'late night radio', side: 'A', band: '#d0533e' },
  studyBeats: { title: 'study beats', side: 'B', band: '#3f8f6a' },
};

/** 민색 칸: 16 × 16 픽셀, 아래 줄 (밉맵에서 옆 칸이 번지지 않게 가운데만 쓴다) */
const SOLIDS = {
  caseClear: '#5d5f66',
  caseBack: '#4a4c52',
  shell: '#2a2a2e',
  shellUnder: '#1f1f22',
  ...Object.fromEntries(CASE_ARTS.map((art) => [`${art}Edge`, CASE_STYLES[art].edge])),
} as Record<string, string>;
const SOLID_SIZE = 16;
const SOLID_ROW = 448;

function solidRect(name: string): Rect {
  const i = Object.keys(SOLIDS).indexOf(name);
  return { x: i * SOLID_SIZE * 2 + SOLID_SIZE / 2 - 2, y: SOLID_ROW + SOLID_SIZE / 2 - 2, w: 4, h: 4 };
}

const HANDWRITING = FONT_STACKS.marker;

/** 속지 앞 그림: 노을 해와 줄무늬, 청록 물결, 파란 하늘 길, 보라 픽셀 하트 */
function drawCover(ctx: CanvasRenderingContext2D, art: CaseArt, r: Rect): void {
  const style = CASE_STYLES[art];
  if (art === 'sunset') {
    const sky = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    sky.addColorStop(0, '#f7c77e');
    sky.addColorStop(1, '#e46a5a');
    ctx.fillStyle = sky;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#fbe6a6';
    ctx.beginPath();
    ctx.arc(r.x + r.w * 0.62, r.y + r.h * 0.58, 24, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#b8476a';
    for (let i = 0; i < 4; i++) ctx.fillRect(r.x, r.y + r.h * 0.6 + i * 9, r.w, 4);
  } else if (art === 'teal') {
    ctx.fillStyle = '#2f7f80';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#a9d6cf';
    ctx.lineWidth = 3;
    for (let row = 0; row < 4; row++) {
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const x = r.x + (r.w * i) / 32;
        const y = r.y + 40 + row * 14 + Math.sin(i * 0.8 + row) * 3;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (art === 'road') {
    // 파란 하늘, 노란 들, 가운데로 좁아지는 길
    ctx.fillStyle = '#8fc0e8';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#e8c860';
    ctx.fillRect(r.x, r.y + r.h * 0.55, r.w, r.h * 0.45);
    ctx.fillStyle = '#4a4a52';
    ctx.beginPath();
    ctx.moveTo(r.x + r.w * 0.25, r.y + r.h);
    ctx.lineTo(r.x + r.w * 0.48, r.y + r.h * 0.55);
    ctx.lineTo(r.x + r.w * 0.52, r.y + r.h * 0.55);
    ctx.lineTo(r.x + r.w * 0.75, r.y + r.h);
    ctx.fill();
    ctx.fillStyle = '#f4f0e0';
    for (let i = 0; i < 3; i++) ctx.fillRect(r.x + r.w * 0.495, r.y + r.h * (0.62 + i * 0.13), 2 + i, 6 + i * 2);
  } else {
    // 보라 바탕에 픽셀 하트와 점들
    ctx.fillStyle = '#4b2f72';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const heart = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
    const cell = 7;
    const ox = r.x + r.w * 0.55;
    const oy = r.y + r.h * 0.4;
    ctx.fillStyle = '#ff7aa8';
    heart.forEach((row, j) => [...row].forEach((c, i) => c === 'X' && ctx.fillRect(ox + i * cell, oy + j * cell, cell - 1, cell - 1)));
    ctx.fillStyle = '#c9b6f0';
    for (let i = 0; i < 9; i++) ctx.fillRect(r.x + ((i * 37) % 150) + 5, r.y + 34 + ((i * 23) % 60), 4, 4);
  }
  ctx.fillStyle = art === 'teal' || art === 'pixel' ? '#f1efe4' : style.ink;
  ctx.font = `bold 15px ${HANDWRITING}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(style.cover, r.x + 10, r.y + 24);
}

/** 알맹이 테이프 윗면: 검은 몸통 위 크림색 라벨(색 띠, 손글씨, 줄), 가운데 릴 창과 흰 릴 둘 */
function drawLabel(ctx: CanvasRenderingContext2D, art: TapeArt, l: Rect): void {
  const style = TAPE_STYLES[art];
  ctx.fillStyle = SOLIDS.shell;
  ctx.fillRect(l.x, l.y, l.w, l.h);
  const pad = { x: 8, y: 7 };
  ctx.fillStyle = '#efe6cf';
  ctx.fillRect(l.x + pad.x, l.y + pad.y, l.w - pad.x * 2, l.h * 0.68);
  ctx.fillStyle = style.band;
  ctx.fillRect(l.x + pad.x, l.y + pad.y + l.h * 0.42, l.w - pad.x * 2, 7);
  ctx.strokeStyle = '#b9b09a';
  ctx.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(l.x + pad.x + 6, l.y + pad.y + 22 + i * 12);
    ctx.lineTo(l.x + l.w - pad.x - 6, l.y + pad.y + 22 + i * 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#2b2a6a';
  ctx.font = `bold 15px ${HANDWRITING}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(style.title, l.x + pad.x + 6, l.y + pad.y + 19);
  ctx.font = `bold 13px ${HANDWRITING}`;
  ctx.fillText(style.side, l.x + l.w - pad.x - 16, l.y + pad.y + 33);
  // 릴 창 (라벨 아래쪽 띠 위를 가로지른다)
  const win = { x: l.x + l.w * 0.3, y: l.y + l.h * 0.47, w: l.w * 0.4, h: l.h * 0.17 };
  ctx.fillStyle = '#121214';
  ctx.fillRect(win.x, win.y, win.w, win.h);
  ctx.fillStyle = '#4a3226';
  ctx.fillRect(win.x + win.w * 0.18, win.y + 3, win.w * 0.64, win.h - 6);
  ctx.fillStyle = '#e8e4da';
  for (const fx of [0.2, 0.8]) {
    ctx.beginPath();
    ctx.arc(l.x + l.w * (0.5 + (fx - 0.5) * 0.62), win.y + win.h / 2, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // 아래 사다리꼴 테이프 길 자리
  ctx.fillStyle = '#1b1b1e';
  ctx.beginPath();
  ctx.moveTo(l.x + l.w * 0.2, l.y + l.h);
  ctx.lineTo(l.x + l.w * 0.26, l.y + l.h * 0.82);
  ctx.lineTo(l.x + l.w * 0.74, l.y + l.h * 0.82);
  ctx.lineTo(l.x + l.w * 0.8, l.y + l.h);
  ctx.fill();
}

/** 그림 한 장: 케이스 등 넷, 속지 앞 넷, 라벨 둘, 테이프 옆면, 민색 칸 */
export function drawCassetteAtlas(ctx: CanvasRenderingContext2D): void {
  for (const art of CASE_ARTS) {
    // 등: 바탕색, 위아래 가는 띠, 손글씨 제목
    const r = spineRect(art);
    const style = CASE_STYLES[art];
    ctx.fillStyle = style.base;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = style.band;
    ctx.fillRect(r.x, r.y + 3, r.w, 4);
    ctx.fillRect(r.x, r.y + r.h - 7, r.w, 4);
    ctx.fillStyle = style.ink;
    ctx.font = `bold 24px ${HANDWRITING}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(style.spine, r.x + 16, r.y + r.h / 2 + 1);
    drawCover(ctx, art, caseCoverRect(art));
  }
  for (const art of TAPE_ARTS) drawLabel(ctx, art, labelRect(art));

  // 테이프 옆면: 검은 몸통에 가는 이음 줄
  ctx.fillStyle = SOLIDS.shell;
  ctx.fillRect(TAPE_EDGE.x, TAPE_EDGE.y, TAPE_EDGE.w, TAPE_EDGE.h);
  ctx.fillStyle = '#3a3a40';
  ctx.fillRect(TAPE_EDGE.x, TAPE_EDGE.y + TAPE_EDGE.h / 2 - 1, TAPE_EDGE.w, 2);

  // 민색 칸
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

/** 상자 여섯 면. 바닥 가운데가 원점, x 길이, y 폭, z 높이. 면마다 그림 칸 (그림 위는 윗면에서 −y로 등 쪽에서 읽히고, 옆면에서 +z) */
function boxGeometry(
  size: { length: number; width: number; height: number },
  rects: { top: Rect; bottom: Rect; front: Rect; back: Rect; left: Rect; right: Rect },
): BufferGeometry {
  const lx = size.length / 2;
  const wy = size.width / 2;
  const h = size.height;
  const X = (s: number) => new Vector3(s, 0, 0);
  const Y = (s: number) => new Vector3(0, s, 0);
  const Z = (s: number) => new Vector3(0, 0, s);
  const parts = [
    // 윗면: 등(+y) 쪽에서 읽히게 그림 위가 −y, 오른쪽이 −x
    face(new Vector3(lx, wy, h), X(-size.length), Y(-size.width), rects.top),
    face(new Vector3(-lx, wy, 0), X(size.length), Y(-size.width), rects.bottom),
    // 등 (+y): 바깥에서 보면 오른쪽이 −x
    face(new Vector3(lx, wy, 0), X(-size.length), Z(h), rects.back),
    face(new Vector3(-lx, -wy, 0), X(size.length), Z(h), rects.front),
    face(new Vector3(lx, -wy, 0), Y(size.width), Z(h), rects.right),
    face(new Vector3(-lx, wy, 0), Y(-size.width), Z(h), rects.left),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 쌓인 하나의 상자 (돌리고 밀어 놓기 전) */
function itemGeometry(item: CassetteItem): BufferGeometry {
  if (item.kind === 'tape') {
    const shell = solidRect('shell');
    return boxGeometry(CASSETTES.tape, {
      top: labelRect(item.art),
      bottom: solidRect('shellUnder'),
      front: TAPE_EDGE,
      back: TAPE_EDGE,
      left: shell,
      right: shell,
    });
  }
  const edge = solidRect(`${item.art}Edge`);
  return boxGeometry(CASSETTES.box, {
    top: caseCoverRect(item.art),
    bottom: solidRect('caseBack'),
    back: spineRect(item.art),
    front: solidRect('caseClear'),
    left: edge,
    right: edge,
  });
}

/** 쌓인 상자들의 바닥 높이 */
export function stackBases(stack: CassetteStack = 'radio'): number[] {
  let z = 0;
  return CASSETTE_STACKS[stack].map((item) => {
    const base = z;
    z += CASSETTES[item.kind].height;
    return base;
  });
}

/** 더미 전체 높이 */
export const stackHeight = (stack: CassetteStack = 'radio'): number =>
  (CASSETTE_STACKS[stack] as readonly CassetteItem[]).reduce((sum, item) => sum + CASSETTES[item.kind].height, 0);

/** 쌓인 상자들의 바닥 네 귀퉁이 (그룹 좌표, 맨 아래 상자 바닥 가운데가 원점) */
export function stackCorners(stack: CassetteStack = 'radio'): { x: number; y: number }[][] {
  return CASSETTE_STACKS[stack].map((item) => {
    const { length, width } = CASSETTES[item.kind];
    const c = Math.cos(item.turn);
    const s = Math.sin(item.turn);
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => {
      const x = (sx * length) / 2;
      const y = (sy * width) / 2;
      return { x: item.x + c * x - s * y, y: item.y + s * x + c * y };
    });
  });
}

/** 한 더미를 한 지오메트리로 */
export function cassettesGeometry(stack: CassetteStack = 'radio'): BufferGeometry {
  const bases = stackBases(stack);
  const parts = (CASSETTE_STACKS[stack] as readonly CassetteItem[]).map((item, i) => {
    const g = itemGeometry(item);
    g.rotateZ(item.turn);
    g.translate(item.x, item.y, bases[i]);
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
  if (ctx) drawCassetteAtlas(ctx);
  const texture = canvasTexture(canvas, { anisotropy: 4 });
  return texture;
}

let shared: PbrMaterial | undefined;

/** 두 더미가 함께 쓰는 재질 (그림 한 장) */
function cassettesMaterial(): PbrMaterial {
  shared ??= pbr({
    baseColor: [1, 1, 1],
    roughness: CASSETTES.roughness,
    metallic: 0,
    lights: HOME_LIGHTS,
    metersPerUnit: 0.09,
    map: atlasTexture(),
    wear: wear('plasticGlossy'),
    roomBoost: CASSETTES.roomBoost,
  });
  return shared;
}

export interface DeskCassettes {
  readonly group: Group;
}

/** 카세트테이프 더미 하나. 원점은 맨 아래 상자 바닥 가운데 */
export function createDeskCassettes(stack: CassetteStack = 'radio'): DeskCassettes {
  const group = new Group();
  group.name = stack === 'radio' ? 'cassettes' : `cassettes-${stack}`;
  const mesh = new Mesh(cassettesGeometry(stack), cassettesMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}
