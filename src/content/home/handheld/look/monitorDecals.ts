import { Geometry } from '../../../../lib/geometry';
import { Vector3 } from '../../../../lib/math';

/**
 * CRT 모니터 겉면의 스티커와 포스트잇 (2026-12-13 사용자 요청: 캐릭터·카피·로고 같은 여러 스티커, 앞면에 할 일·아이디·비밀번호·메일·연락처를 적은 포스트잇.
 * docs/content/home/crtMonitor.md "스티커·포스트잇"). 그림은 모두 지어낸 것이고 상표·실제 캐릭터는 없다. 포스트잇의 계정·번호도 지어낸 값이다.
 *
 * 이 파일은 그리기 없이 자리와 모양만 정한다 (테스트가 읽는다). 그림 한 장(`monitorDecalArt.ts`)을 모든 스티커가 함께 쓰고,
 * 모니터 한 대의 스티커·포스트잇은 메시 하나(그리기 하나)다.
 *
 * 좌표는 모니터 그룹 안 미터 (Blender 좌표: x 오른쪽, y 뒤, z 위, 앞면은 −y). `tools/blender/crtMonitor.py`의 치수와 맞춘다.
 */

/** 붙일 수 있는 면: 면 위 한 점, 면 안의 가로(u)·세로(v) 방향, 바깥 법선. 면 좌표 (a, b) → `origin + u·a + v·b` */
export interface DecalFace {
  readonly origin: readonly [number, number, number];
  readonly u: readonly [number, number, number];
  readonly v: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
  /** 면 좌표 (a, b)가 판판한 자리 안인지 (모서리 둥글림은 뺐다) */
  flat(a: number, b: number): boolean;
}

const norm = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** `crtMonitor.py`의 치수 (미터) */
export const CRT = {
  /** 앞 베젤: 앞면 y, 가로 반폭, 아래·위 높이, 모서리 둥글림 */
  bezel: { front: -0.0325, halfWidth: 0.2025, bottom: 0.075, top: 0.445, bevel: 0.012 },
  /** 화면 둘레 비탈의 바깥 끝 (앞면에서 이 안은 비탈과 유리다) */
  opening: { halfWidth: 0.1845, bottom: 0.145, top: 0.433 },
  /** 유리 (보이는 화면) */
  glass: { halfWidth: 0.1625, bottom: 0.167, top: 0.411 },
  /** 앞 아래 띠의 버튼·십자판 자리 (x 범위, z 범위) */
  controls: [
    { x: [-0.139, -0.078], z: [0.104, 0.116] },
    { x: [0.01, 0.12], z: [0.097, 0.123] },
    { x: [0.142, 0.168], z: [0.099, 0.121] },
  ],
  /** 뒤 몸통: 앞(y 0.116)과 뒤(y 0.4)의 반폭, 아래·위 높이, 모서리 둥글림 */
  tube: {
    front: { y: 0.116, halfWidth: 0.15, bottom: 0.14, top: 0.41 },
    back: { y: 0.4, halfWidth: 0.125, bottom: 0.18, top: 0.4 },
    bevel: 0.02,
  },
  /** 몸통 윗면의 환기구 (x 반폭, y 범위) */
  vents: { halfWidth: 0.09, y: [0.175, 0.32] },
} as const;

const { bezel, tube } = CRT;
const tubeLength = Math.hypot(tube.back.y - tube.front.y, tube.front.halfWidth - tube.back.halfWidth);

/** 붙일 수 있는 면 */
export const DECAL_FACES = {
  /** 앞 베젤 앞면: a = x, b = z */
  front: {
    origin: [0, bezel.front, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    normal: [0, -1, 0],
    flat: (a: number, b: number) => Math.abs(a) < bezel.halfWidth - bezel.bevel && b > bezel.bottom + bezel.bevel && b < bezel.top - bezel.bevel,
  },
  /** 뒤 몸통 오른쪽 옆면 (뒤로 갈수록 안으로 기운다): a = 앞 모서리에서 뒤로 잰 거리, b = z */
  tubeRight: {
    origin: [tube.front.halfWidth, tube.front.y, 0],
    u: norm(tube.back.halfWidth - tube.front.halfWidth, tube.back.y - tube.front.y, 0),
    v: [0, 0, 1],
    normal: norm(tube.back.y - tube.front.y, tube.front.halfWidth - tube.back.halfWidth, 0),
    flat: (a: number, b: number) => {
      const t = a / tubeLength;
      const bottom = tube.front.bottom + (tube.back.bottom - tube.front.bottom) * t + tube.bevel;
      const top = tube.front.top + (tube.back.top - tube.front.top) * t - tube.bevel;
      return a > tube.bevel && a < tubeLength - tube.bevel && b > bottom && b < top;
    },
  },
  /** 뒤 몸통 윗면 (뒤로 조금 낮아진다): a = x, b = 앞 모서리에서 뒤로 잰 거리 */
  tubeTop: {
    origin: [0, tube.front.y, tube.front.top],
    u: [1, 0, 0],
    v: norm(0, tube.back.y - tube.front.y, tube.back.top - tube.front.top),
    normal: norm(0, tube.front.top - tube.back.top, tube.back.y - tube.front.y),
    flat: (a: number, b: number) => {
      const half = tube.front.halfWidth + (tube.back.halfWidth - tube.front.halfWidth) * (b / tubeLength) - tube.bevel;
      return Math.abs(a) < half && b > tube.bevel && b < tubeLength - tube.bevel;
    },
  },
} as const satisfies Record<string, DecalFace>;

export type DecalFaceName = keyof typeof DECAL_FACES;

/** 그림 한 장의 칸 (가로 6 × 세로 4, 한 칸 256px) */
export const DECAL_ATLAS = { columns: 6, rows: 4, cell: 256, pad: 10 } as const;

/** 스티커 그림 (지어낸 것). `cell`은 앞면 그림 칸, `back`은 같은 모양을 흰 뒷면으로 칠한 칸. `size`는 미터 (가로, 세로) */
export const STICKERS = {
  duskRoom: { cell: 0, back: 10, size: [0.062, 0.062], label: '블로그 로고: 줄무늬 노을 해와 바다, 둘레에 DUSK ROOM' },
  works: { cell: 1, back: 11, size: [0.09, 0.03], label: '터미널 카피: $ it works on / my machine_' },
  pixelCat: { cell: 2, back: 12, size: [0.04, 0.04], label: '도트 고양이 얼굴 캐릭터' },
  ghost: { cell: 3, back: 13, size: [0.046, 0.052], label: '혀를 내민 꼬마 유령 캐릭터' },
  sleep404: { cell: 4, back: 14, size: [0.074, 0.032], label: '카피: 404 sleep not found' },
  pressStart: { cell: 5, back: 15, size: [0.064, 0.022], label: '오락실 카피: ▶ PRESS START' },
  slime: { cell: 6, back: 16, size: [0.04, 0.036], label: '웃는 초록 슬라임 캐릭터' },
  comet: { cell: 7, back: 17, size: [0.032, 0.032], label: '지어낸 게임 회사 로고: POCKET COMET' },
  mushroom: { cell: 8, back: 18, size: [0.036, 0.04], label: '졸린 얼굴의 버섯 캐릭터' },
  lowPoly: { cell: 9, back: 19, size: [0.044, 0.049], label: '육각 배지 로고: LOW POLY CLUB' },
} as const satisfies Record<string, { cell: number; back: number; size: readonly [number, number]; label: string }>;

export type StickerArt = keyof typeof STICKERS;

/** 포스트잇 (지어낸 내용). `size`는 정사각 한 변 (미터) */
export const NOTES = {
  todo: { cell: 20, size: 0.076, label: '노랑: 오늘 할 일' },
  login: { cell: 21, size: 0.076, label: '분홍: 아이디·비밀번호·메일 (지어낸 값)' },
  contacts: { cell: 22, size: 0.076, label: '하늘색: 연락처 (지어낸 번호)' },
  wifi: { cell: 23, size: 0.051, label: '연두 작은 것: 와이파이 이름·비밀번호 (지어낸 값)' },
} as const satisfies Record<string, { cell: number; size: number; label: string }>;

export type NoteArt = keyof typeof NOTES;

/**
 * 포스트잇 글씨 (손글씨, 위에서부터). 제목 한 줄 뒤에 줄마다 [글, 표시]: box 빈 네모, done 체크하고 그은 줄, heart 하트, 없으면 글만.
 * 계정·메일·번호는 모두 지어낸 값이다: 메일은 예시 도메인(example.com), 번호는 쓰지 않는 010-0000 대역이다 (공개 사이트라 진짜처럼 보이는 정보를 두지 않는다)
 */
export const NOTE_LINES: Readonly<Record<NoteArt, { title: string; lines: readonly (readonly [string, ('box' | 'done' | 'heart')?])[] }>> = {
  todo: {
    title: 'TODAY',
    lines: [
      ['feed the cat', 'done'],
      ['fix curtain bug', 'box'],
      ['reply to emails', 'box'],
      ['git push by 6pm', 'box'],
      ['buy coffee beans', 'done'],
    ],
  },
  login: {
    title: 'LOGIN',
    lines: [['id: dusk_player'], ['pw: 1q2w3e4r!'], ['mail:'], ['dusk.room@example.com']],
  },
  contacts: {
    title: 'CALL',
    lines: [['mom 010-0000-0101', 'heart'], ['pizza 010-0000-8282'], ['landlord 010-0000-1234']],
  },
  wifi: {
    title: 'WiFi',
    lines: [['lofi_room_5G'], ['pw: sunset2026']],
  },
};

/** 들뜬 모서리: 어느 귀(u·v 부호)가 얼마나(스티커 짧은 변에 대한 몫) 들렸는지, 말린 정도(라디안/미터) */
export interface Peel {
  readonly corner: readonly [-1 | 1, -1 | 1];
  readonly amount: number;
  readonly curl: number;
}

/** 스티커 하나의 자리: 면, 면 좌표의 가운데, 돌림(라디안, 면에서 반시계), 들뜬 모서리 */
export interface StickerSpot {
  readonly art: StickerArt;
  readonly face: DecalFaceName;
  readonly at: readonly [number, number];
  readonly turn: number;
  readonly peel?: Peel;
}

/**
 * 포스트잇 하나의 자리: 앞 베젤 앞면. 끈끈이 띠(위쪽 `stick` 미터)만 붙고 아래는 앞으로 말려 뜬다(`curl`).
 * `at`은 포스트잇 가운데 (면 좌표). 베젤 바깥으로 삐져나와 허공에 걸려도 된다 (화면 유리는 가리지 않는다)
 */
export interface NoteSpot {
  readonly art: NoteArt;
  readonly at: readonly [number, number];
  readonly turn: number;
  readonly stick: number;
  readonly curl: number;
}

/** 모니터 한 대의 스티커·포스트잇 */
export interface DecalSet {
  readonly stickers: readonly StickerSpot[];
  readonly notes: readonly NoteSpot[];
}

/**
 * 모니터별 자리 (배치 파일 id). 메인 카메라는 주인공 모니터를 오른쪽 앞 위에서 보므로(모니터 좌표로 약 (0.4, −0.83, 0.4) 쪽)
 * 앞면, 오른쪽 옆면, 윗면에 붙인다. 왼쪽 모니터는 화면 왼쪽 끝에 잘려 보이고 옆면은 주인공 모니터에 가린다.
 */
export const MONITOR_DECALS: Readonly<Record<string, DecalSet>> = {
  monitor: {
    stickers: [
      // 앞 아래 띠: 버튼 사이 빈자리와 왼쪽 귀
      { art: 'pressStart', face: 'front', at: [-0.035, 0.127], turn: 0.05, peel: { corner: [1, -1], amount: 0.5, curl: 70 } },
      { art: 'slime', face: 'front', at: [-0.164, 0.117], turn: -0.12 },
      // 오른쪽 옆면: 큰 로고와 카피, 캐릭터. 옆면 앞쪽 위는 메인 카메라에서 오른쪽 포스트잇에 가려 비운다 (테스트가 본다)
      { art: 'works', face: 'tubeRight', at: [0.11, 0.2], turn: -0.06, peel: { corner: [1, 1], amount: 0.45, curl: 55 } },
      { art: 'pixelCat', face: 'tubeRight', at: [0.1, 0.243], turn: 0.1 },
      { art: 'ghost', face: 'tubeRight', at: [0.236, 0.335], turn: -0.18 },
      { art: 'duskRoom', face: 'tubeRight', at: [0.218, 0.232], turn: 0.08 },
      // 윗면: 환기구 앞 띠
      { art: 'sleep404', face: 'tubeTop', at: [-0.045, 0.0395], turn: 0.03, peel: { corner: [-1, 1], amount: 0.3, curl: 45 } },
      { art: 'comet', face: 'tubeTop', at: [0.06, 0.039], turn: -0.15 },
    ],
    notes: [
      // 왼쪽 테두리: 오늘 할 일, 연락처, 작은 와이파이 쪽지. 왼쪽으로 삐져나온다 (오른쪽으로 내밀면 메인 카메라에서 오른쪽 옆면 스티커를 가린다)
      { art: 'todo', at: [-0.21, 0.385], turn: 0.07, stick: 0.017, curl: 4 },
      { art: 'contacts', at: [-0.214, 0.29], turn: -0.05, stick: 0.017, curl: 3 },
      { art: 'wifi', at: [-0.203, 0.207], turn: 0.08, stick: 0.013, curl: 5 },
      // 오른쪽 테두리 위: 계정
      { art: 'login', at: [0.212, 0.39], turn: -0.06, stick: 0.017, curl: 4.5 },
    ],
  },
  monitor2: {
    // 왼쪽 모니터의 옆면은 메인 카메라에서 주인공 모니터에 가려 앞 아래 띠에만 붙인다
    stickers: [
      { art: 'lowPoly', face: 'front', at: [-0.035, 0.116], turn: -0.08, peel: { corner: [-1, 1], amount: 0.3, curl: 60 } },
      { art: 'mushroom', face: 'front', at: [-0.166, 0.116], turn: 0.1 },
    ],
    notes: [],
  },
};

/** 스티커를 붙인 면에서 띄우는 거리 (미터). 깊이 싸움은 재질의 polygon offset이 함께 막는다 */
export const DECAL_LIFT = { sticker: 0.0004, note: 0.0007, back: 0.0001 } as const;

/** 칸 번호 → 그림 uv 사각형 (u0, v0, u1, v1). three.js uv는 아래가 0이다 (캔버스 위가 v = 1) */
export function cellUv(cell: number, aspect = 1): [number, number, number, number] {
  const { columns, rows, cell: size, pad } = DECAL_ATLAS;
  const col = cell % columns;
  const row = Math.floor(cell / columns);
  const inner = size - pad * 2;
  // 칸 안에서 가로세로 비를 맞춘 가운데 사각형 (긴 변이 칸을 채운다)
  const w = aspect >= 1 ? inner : inner * aspect;
  const h = aspect >= 1 ? inner / aspect : inner;
  const x0 = col * size + (size - w) / 2;
  const y0 = row * size + (size - h) / 2;
  const W = columns * size;
  const H = rows * size;
  return [x0 / W, 1 - (y0 + h) / H, (x0 + w) / W, 1 - y0 / H];
}

/** 칸 안에서 그림이 차지하는 사각형 (캔버스 px). 그리는 쪽(`monitorDecalArt.ts`)이 이 안에 그린다 */
export function cellRect(cell: number, aspect = 1): { x: number; y: number; w: number; h: number } {
  const { columns, rows, cell: size } = DECAL_ATLAS;
  const [u0, v0, u1, v1] = cellUv(cell, aspect);
  const W = columns * size;
  const H = rows * size;
  return { x: u0 * W, y: (1 - v1) * H, w: (u1 - u0) * W, h: (v1 - v0) * H };
}

const v3 = (a: readonly [number, number, number]) => new Vector3(a[0], a[1], a[2]);

/** 그물 한 장 (가로 nx × 세로 ny칸)의 꼭짓점: 스티커 좌표 (s, t) ∈ [−½, ½]² → 모니터 좌표. `place`가 자리와 들뜸을 정한다 */
interface Sheet {
  readonly positions: number[];
  readonly uvs: number[];
  readonly indices: number[];
}

function addGrid(out: Sheet, nx: number, ny: number, place: (s: number, t: number) => Vector3, uv: readonly [number, number, number, number], flip: boolean): void {
  const base = out.positions.length / 3;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const s = i / nx - 0.5;
      const t = j / ny - 0.5;
      const p = place(s, t);
      out.positions.push(p.x, p.y, p.z);
      out.uvs.push(uv[0] + (uv[2] - uv[0]) * (s + 0.5), uv[1] + (uv[3] - uv[1]) * (t + 0.5));
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (flip) out.indices.push(a, c, b, b, c, d);
      else out.indices.push(a, b, c, b, d, c);
    }
  }
}

/**
 * 면 위의 판 한 장을 놓는 함수: 판 좌표 (x, y) 미터 (가운데 0) → 모니터 좌표. `lift(x, y)`는 [면 안에서 줄어든 거리, 면에서 뜬 높이]를
 * 접힘 방향(`dir`, 판 좌표 단위 벡터) 쪽 거리 `d`로 정한다: 접힘 선(`d = d0`) 너머는 말림 반지름 1/curl로 감긴다 (길이는 그대로).
 */
function curler(d0: number, curl: number): (d: number) => [number, number] {
  return (d) => {
    const over = d - d0;
    if (over <= 0 || curl <= 0) return [d, 0];
    return [d0 + Math.sin(over * curl) / curl, (1 - Math.cos(over * curl)) / curl];
  };
}

function framePoint(face: DecalFace, at: readonly [number, number], turn: number, lift: number) {
  const origin = v3(face.origin);
  const u = v3(face.u);
  const v = v3(face.v);
  const n = v3(face.normal);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  // 판 좌표 (x, y)와 뜬 높이 h → 모니터 좌표
  return (x: number, y: number, h: number) => {
    const a = at[0] + x * c - y * s;
    const b = at[1] + x * s + y * c;
    return origin
      .clone()
      .addScaledVector(u, a)
      .addScaledVector(v, b)
      .addScaledVector(n, lift + h);
  };
}

/** 스티커 한 장: 앞면(그림)과 바로 뒤의 뒷면(흰 종이, 들뜬 귀에서만 보인다) */
function addSticker(out: Sheet, spot: StickerSpot): void {
  const face: DecalFace = DECAL_FACES[spot.face];
  const art = STICKERS[spot.art];
  const [w, h] = art.size;
  const peel = spot.peel;
  // 접힘 방향: 들뜬 귀 쪽 대각선. d는 그 방향으로 잰 거리, d0 너머가 들뜬다
  const dir = peel ? [peel.corner[0] * w, peel.corner[1] * h] : [1, 0];
  const len = Math.hypot(dir[0], dir[1]);
  const [dx, dy] = [dir[0] / len, dir[1] / len];
  const reach = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  const d0 = peel ? reach - Math.min(w, h) * peel.amount : Infinity;
  const roll = curler(d0, peel?.curl ?? 0);
  const at = (lift: number) => {
    const point = framePoint(face, spot.at, spot.turn, lift);
    return (s: number, t: number) => {
      const x = s * w;
      const y = t * h;
      const d = x * dx + y * dy;
      const [d2, up] = roll(d);
      return point(x + (d2 - d) * dx, y + (d2 - d) * dy, up);
    };
  };
  const nx = peel ? 8 : 1;
  const ny = peel ? 8 : 1;
  addGrid(out, nx, ny, at(DECAL_LIFT.sticker), cellUv(art.cell, w / h), false);
  if (peel) addGrid(out, nx, ny, at(DECAL_LIFT.sticker - DECAL_LIFT.back), cellUv(art.back, w / h), true);
}

/** 포스트잇 한 장: 앞면(글씨)과 뒷면(같은 종이색, 말린 아래쪽에서 보인다). 위 끈끈이 띠만 붙고 아래로 갈수록 앞으로 말린다 */
function addNote(out: Sheet, spot: NoteSpot): void {
  const face: DecalFace = DECAL_FACES.front;
  const note = NOTES[spot.art];
  const size = note.size;
  // 위 끝에서 아래로 잰 거리 d, 끈끈이 띠(stick) 아래가 말린다
  const roll = curler(spot.stick, spot.curl);
  const at = (lift: number) => {
    const point = framePoint(face, spot.at, spot.turn, lift);
    return (s: number, t: number) => {
      const d = (0.5 - t) * size;
      const [d2, up] = roll(d);
      return point(s * size, size / 2 - d2, up);
    };
  };
  const uv = cellUv(note.cell);
  addGrid(out, 2, 8, at(DECAL_LIFT.note), uv, false);
  // 뒷면: 글씨 없는 오른쪽 아래 귀퉁이 종이를 늘려 쓴다
  const blank: [number, number, number, number] = [uv[2] - (uv[2] - uv[0]) * 0.06, uv[1], uv[2], uv[1] + (uv[3] - uv[1]) * 0.06];
  addGrid(out, 2, 8, at(DECAL_LIFT.note - DECAL_LIFT.back), blank, true);
}

/** 모니터 한 대의 스티커·포스트잇 모양 (모니터 그룹 안 미터 좌표, 그룹이 월드로 키운다) */
export function buildDecalGeometry(set: DecalSet): Geometry {
  const sheet: Sheet = { positions: [], uvs: [], indices: [] };
  for (const spot of set.stickers) addSticker(sheet, spot);
  for (const spot of set.notes) addNote(sheet, spot);
  const geometry = new Geometry();
  geometry.setAttribute('position', new Float32Array(sheet.positions), 3);
  geometry.setAttribute('uv', new Float32Array(sheet.uvs), 2);
  geometry.setIndex(sheet.indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 돌린 사각형의 네 귀 (면 좌표): 가운데, 돌림, 가로·세로 */
function rectCorners(at: readonly [number, number], turn: number, w: number, h: number): [number, number][] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const x = (sx * w) / 2;
    const y = (sy * h) / 2;
    return [at[0] + x * c - y * s, at[1] + x * s + y * c];
  });
}

/** 스티커 네 귀 (평평하게 붙었을 때, 면 좌표 a·b). 테스트가 판판한 자리 안인지 본다 */
export function stickerCorners(spot: StickerSpot): [number, number][] {
  const [w, h] = STICKERS[spot.art].size;
  return rectCorners(spot.at, spot.turn, w, h);
}

/** 포스트잇 네 귀 (앞면 좌표 x·z, 평평할 때) */
export function noteCorners(spot: NoteSpot): [number, number][] {
  const size = NOTES[spot.art].size;
  return rectCorners(spot.at, spot.turn, size, size);
}
