import { CatmullRomCurve3, Geometry, Path, Shape, cylinderGeometry, extrudeGeometry, tubeGeometry } from '../../../../lib/geometry';
import { Color, Matrix4, Vector3, linearHex } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { ImageTexture } from '../../../../lib/texture';
import { newCanvas, FONT_STACKS } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeMaterialSpec, type WearKind } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { ROOM_BOOST } from './roomBoost';

/**
 * 게임기 왼쪽 책상에 놓인 옛 키보드 (2026-12-01 사용자 요청). 화면 가장자리에 걸쳐 일부만 보이는 소품이다.
 * 80년대 사무용 키보드처럼 누렇게 바랜 베이지 쐐기꼴 케이스에, 크림색 글자 키와 회갈색 기능 키를 얹었다.
 * 키캡은 위가 좁아지는 사다리꼴이고 맨 위 모서리를 깎았다. 글자는 키캡 왼쪽 위에 인쇄한 것처럼 그린다 (키마다 얼룩·바램이 조금씩 다르다).
 * 특정 회사의 상표·로고는 넣지 않는다. 오른쪽 위에 초록 표시등 셋, 뒤로 꼬불꼬불한 선이 나간다.
 * 모두 공용 PBR 재질이다: 케이스는 고운 결 무광 플라스틱(`plastic`), 키캡은 키 그림(`map`)에 같은 결을 곱한다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 키 한 칸(`unit`)은 19.05mm다.
 * 자리: 그룹 원점은 키보드 앞쪽 가장자리 가운데, x는 오른쪽, y는 뒤(사용자에게서 멀어지는 쪽), z는 위다.
 */
export const KEYBOARD = {
  /** 키 한 칸 (19.05mm) */
  unit: 0.01905 / 0.09,
  // 책상(바닥) 위 자리는 배치 파일 `layout.json`의 `keyboard` (`deskObjects.ts`가 놓는다)
  /** 케이스 둘레 여백 (키 칸 단위): 왼쪽·오른쪽, 앞, 뒤 */
  margin: { side: 0.55, front: 0.6, back: 1.25 },
  /** 아래 케이스 높이: 앞, 뒤 (뒤가 높은 쐐기꼴). 그 위에 윗 케이스 테두리(`topCase`)가 얹힌다 */
  frontHeight: 0.17,
  backHeight: 0.33,
  /**
   * 윗 케이스 (2026-12-06 사용자 요청): 키 배열 자리를 뚫은 테두리 판을 아래 케이스 윗면에 얹어, 키가 테두리 안쪽으로 한 단 내려앉아 보이게 한다.
   * `height`는 판 두께, `sink`는 아래 케이스에 묻히는 깊이(앞뒤 둥근 모서리 위로 판이 뜨지 않게), `inset`은 아래 케이스 둘레보다
   * 안으로 들인 폭(두 케이스 사이 이음선), `bevel`은 모서리 깎기, `pad`는 키 배열 둘레와 구멍 벽 사이 여백(키 칸 단위)이다.
   */
  topCase: { height: 0.09, sink: 0.015, inset: 0.02, bevel: 0.012, radius: 0.03, pad: 0.3 },
  /**
   * 키캡이 쉬는 높이 (키 밑 판 기준, 월드). 끝까지 눌러도(`press.travel`) 키캡 밑이 키 밑 판(두께 0.014) 위에 남는다.
   */
  capRest: 0.075,
  /** 키캡 높이 (키 칸 단위)와 위가 좁아지는 몫 */
  capHeight: 0.5,
  capTaper: 0.11,
  /** sRGB 색: 케이스, 키 밑 판, 크림색 글자 키, 회갈색 기능 키, 주황 Esc, 글자, 선 */
  colors: {
    case: 0xe3d7bb,
    deck: 0x4a443b,
    alpha: 0xf0e6cf,
    modifier: 0xbdb29b,
    accent: 0xc4573a,
    legend: 0x2e2a25,
    cable: 0x3a352f,
    led: 0x7cff6a,
  },
  /**
   * 방 빛(환경 맵)을 게임기보다 더 받는 배율 (2026-12-01). 키보드는 창 틈새 빛줄기 밖이라 방 빛만으로는
   * 노을 그늘에 묻혀 초콜릿색으로 보여, 바랜 베이지색이 드러나게 키운다 (책상의 `DESK.sunBoost`와 같은 꾀).
   */
  roomBoost: ROOM_BOOST.keyboard,
  /**
   * 누르기 (2026-12-03 사용자 요청): 키를 누르고 있는 동안 키캡이 `travel`(월드, 약 5mm. 실제 4mm보다 조금 과장해 멀리서도 보이게)만큼 내려가고, 떼면 올라온다.
   * 내려갈 때는 `downSpeed`, 올라올 때는 `upSpeed`(1/초)로 다가간다 (스프링이 밀어 올리는 듯 조금 느리게).
   */
  press: { travel: 0.056, downSpeed: 45, upSpeed: 22 },
  /** 무광 ABS 키캡의 거칠기 (결 무늬가 정하므로 참고 값) */
  roughness: 0.55,
} as const;

type CapColor = 'alpha' | 'modifier' | 'accent';

/** 키 하나: 왼쪽 앞 모서리 자리(키 칸 단위, y는 뒤쪽), 너비·깊이(칸), 글자, 색 */
interface Key {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly legend: readonly string[];
  readonly color: CapColor;
}

/** 한 줄을 왼쪽부터 늘어놓는다: [글자, 너비, 색] 또는 빈칸 너비 */
function row(y: number, x0: number, items: readonly (readonly [string, number, CapColor?] | number)[]): Key[] {
  const keys: Key[] = [];
  let x = x0;
  for (const item of items) {
    if (typeof item === 'number') {
      x += item;
      continue;
    }
    const [label, w, color] = item;
    keys.push({ x, y, w, h: 1, legend: label ? label.split('\n') : [], color: color ?? (w > 1 ? 'modifier' : 'alpha') });
    x += w;
  }
  return keys;
}

const ones = (labels: string, color?: CapColor): [string, number, CapColor?][] => [...labels].map((c) => [c, 1, color]);

/** 101키 배열 (사무용 키보드 꼴). 맨 앞 줄이 y 0이다. */
export function keyboardLayout(): Key[] {
  const m: CapColor = 'modifier';
  const keys: Key[] = [
    // 맨 앞: Ctrl, 빈칸, Alt, Space, Alt, 빈칸, Ctrl
    ...row(0, 0, [['Ctrl', 1.5], 1, ['Alt', 1.5], ['', 7, 'alpha'], ['Alt', 1.5], 1, ['Ctrl', 1.5]]),
    ...row(1, 0, [['Shift', 2.25], ...ones('ZXCVBNM'), ['<\n,', 1], ['>\n.', 1], ['?\n/', 1], ['Shift', 2.75]]),
    ...row(2, 0, [['Caps\nLock', 1.75], ...ones('ASDFGHJKL'), [':\n;', 1], ['"\n\'', 1], ['Enter', 2.25]]),
    ...row(3, 0, [['Tab', 1.5], ...ones('QWERTYUIOP'), ['{\n[', 1], ['}\n]', 1], ['|\n\\', 1.5]]),
    ...row(4, 0, [
      ['~\n`', 1],
      ['!\n1', 1],
      ['@\n2', 1],
      ['#\n3', 1],
      ['$\n4', 1],
      ['%\n5', 1],
      ['^\n6', 1],
      ['&\n7', 1],
      ['*\n8', 1],
      ['(\n9', 1],
      [')\n0', 1],
      ['_\n-', 1],
      ['+\n=', 1],
      ['Back\nspace', 2],
    ]),
    // 기능 키 줄 (반 칸 띄움)
    ...row(5.5, 0, [
      ['Esc', 1, 'accent'],
      1,
      ['F1', 1, m],
      ['F2', 1, m],
      ['F3', 1, m],
      ['F4', 1, m],
      0.5,
      ['F5', 1, m],
      ['F6', 1, m],
      ['F7', 1, m],
      ['F8', 1, m],
      0.5,
      ['F9', 1, m],
      ['F10', 1, m],
      ['F11', 1, m],
      ['F12', 1, m],
      0.25,
      ['Print', 1, m],
      ['Scroll', 1, m],
      ['Pause', 1, m],
    ]),
    // 편집 키와 화살표
    ...row(4, 15.25, [
      ['Ins', 1, m],
      ['Home', 1, m],
      ['Pg\nUp', 1, m],
    ]),
    ...row(3, 15.25, [
      ['Del', 1, m],
      ['End', 1, m],
      ['Pg\nDn', 1, m],
    ]),
    ...row(1, 16.25, [['↑', 1, m]]),
    ...row(0, 15.25, [
      ['←', 1, m],
      ['↓', 1, m],
      ['→', 1, m],
    ]),
    // 숫자 키
    ...row(4, 18.5, [
      ['Num', 1, m],
      ['/', 1, m],
      ['*', 1, m],
      ['-', 1, m],
    ]),
    ...row(3, 18.5, ones('789')),
    ...row(2, 18.5, ones('456')),
    ...row(1, 18.5, ones('123')),
    ...row(0, 18.5, [
      ['0', 2, 'alpha'],
      ['.', 1, 'alpha'],
    ]),
  ];
  // 두 줄 높이 키: 숫자 키의 + 와 Enter
  keys.push({ x: 21.5, y: 2, w: 1, h: 2, legend: ['+'], color: 'modifier' });
  keys.push({ x: 21.5, y: 0, w: 1, h: 2, legend: ['Enter'], color: 'modifier' });
  return keys;
}

/** 키 배열이 차지하는 너비·깊이 (칸) */
export const KEY_AREA = { width: 22.5, depth: 6.5 } as const;

/** 케이스 바깥 크기 (월드) */
export function keyboardSize(): { width: number; depth: number } {
  const { unit, margin } = KEYBOARD;
  return {
    width: (KEY_AREA.width + margin.side * 2) * unit,
    depth: (KEY_AREA.depth + margin.front + margin.back) * unit,
  };
}

/** 되풀이되는 작은 난수 (키마다 얼룩을 조금씩 다르게) */
function random(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0;
    s = Math.imul(s ^ (s >>> 13), 3266489917);
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
  };
}

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

/** 키 그림 한 칸의 자리 (캔버스 px) */
interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 키 칸 하나가 키 그림에서 차지하는 px */
const CELL = 72;

/**
 * 키캡 그림: 키마다 한 칸을 선반 쌓기로 늘어놓는다. 칸에는 키캡 색(바랜 정도·때가 조금씩 다름), 가장자리 손때, 왼쪽 위 인쇄 글자를 그린다.
 * 옆면은 칸 가장자리의 한 점 색을 쓴다.
 */
export function drawKeycaps(keys: readonly Key[]): { canvas: HTMLCanvasElement; cells: Cell[] } {
  const width = 2048;
  const pad = 4;
  const cells: Cell[] = [];
  let x = pad;
  let y = pad;
  let shelf = 0;
  for (const key of keys) {
    const w = Math.round(key.w * CELL);
    const h = Math.round(key.h * CELL);
    if (x + w + pad > width) {
      x = pad;
      y += shelf + pad;
      shelf = 0;
    }
    cells.push({ x, y, w, h });
    x += w + pad;
    shelf = Math.max(shelf, h);
  }
  const height = 2 ** Math.ceil(Math.log2(y + shelf + pad));
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, cells };

  const rand = random(1987);
  keys.forEach((key, i) => {
    const cell = cells[i];
    const base = new Color(KEYBOARD.colors[key.color]);
    // 바램: 키마다 조금 더 누렇거나 덜 누렇다.
    const yellow = (rand() - 0.35) * 0.06;
    base.r = Math.min(1, base.r + yellow * 0.4);
    base.b = Math.max(0, base.b - yellow);
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(cell.x - pad / 2, cell.y - pad / 2, cell.w + pad, cell.h + pad);

    // 가장자리 손때: 둘레가 살짝 어둡다.
    const edge = ctx.createRadialGradient(
      cell.x + cell.w / 2,
      cell.y + cell.h / 2,
      Math.min(cell.w, cell.h) * 0.25,
      cell.x + cell.w / 2,
      cell.y + cell.h / 2,
      Math.hypot(cell.w, cell.h) * 0.6,
    );
    edge.addColorStop(0, 'rgba(60, 45, 20, 0)');
    edge.addColorStop(1, 'rgba(60, 45, 20, 0.16)');
    ctx.fillStyle = edge;
    ctx.fillRect(cell.x, cell.y, cell.w, cell.h);

    // 잔 얼룩
    for (let s = 0; s < 26; s++) {
      ctx.fillStyle = `rgba(70, 55, 30, ${0.03 + rand() * 0.05})`;
      const r = 0.6 + rand() * 1.8;
      ctx.beginPath();
      ctx.arc(cell.x + rand() * cell.w, cell.y + rand() * cell.h, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 인쇄 글자: 한 글자 키는 크게, 두 줄(위·아래 기호)이나 이름은 작게 왼쪽 위에
    if (key.legend.length) {
      const ink = key.color === 'accent' ? '#f3e8d2' : css(KEYBOARD.colors.legend);
      ctx.fillStyle = ink;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      const single = key.legend.length === 1 && key.legend[0].length === 1;
      const two = key.legend.length === 2 && key.legend.every((l) => l.length === 1);
      const left = cell.x + CELL * 0.17;
      const top = cell.y + CELL * 0.15;
      if (single) {
        ctx.font = `600 ${CELL * 0.34}px ${FONT_STACKS.helvetica}`;
        ctx.fillText(key.legend[0], left, top);
      } else if (two) {
        ctx.font = `600 ${CELL * 0.26}px ${FONT_STACKS.helvetica}`;
        ctx.fillText(key.legend[0], left, top - CELL * 0.02);
        ctx.fillText(key.legend[1], left, top + CELL * 0.3);
      } else {
        ctx.font = `600 ${CELL * 0.18}px ${FONT_STACKS.helvetica}`;
        key.legend.forEach((line, l) => ctx.fillText(line, left, top + l * CELL * 0.22));
      }
      // 닳은 글자: 군데군데 바탕색 점으로 지운다.
      ctx.fillStyle = `#${base.getHexString()}`;
      for (let s = 0; s < 14; s++) {
        ctx.globalAlpha = 0.25 + rand() * 0.35;
        ctx.fillRect(left + rand() * CELL * 0.45, top + rand() * CELL * 0.5, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
    }
  });
  return { canvas, cells };
}

/**
 * 키캡 하나의 삼각형들(위치·uv)을 배열에 더한다. 바닥에서 어깨까지 옆면, 어깨에서 윗면까지 깎은 모서리, 윗면.
 * 윗면 uv는 칸 전체, 옆면은 칸 가장자리 한 점을 쓴다.
 */
function pushKeycap(positions: number[], uvs: number[], key: Key, cell: Cell, canvasSize: { width: number; height: number }): void {
  const { unit, capHeight, capTaper } = KEYBOARD;
  const gap = 0.06;
  const x0 = (key.x + gap) * unit;
  const x1 = (key.x + key.w - gap) * unit;
  const y0 = (key.y + gap) * unit;
  const y1 = (key.y + key.h - gap) * unit;
  const taper = capTaper * unit;
  const chamfer = 0.05 * unit;
  const h = capHeight * unit;
  // 윗면은 뒤쪽으로 조금 치우친다 (손가락 쪽이 비스듬하다).
  const lean = 0.03 * unit;
  const rings = [
    { inset: 0, z: 0, lean: 0 },
    { inset: taper, z: h - chamfer, lean },
    { inset: taper + chamfer, z: h, lean },
  ].map(({ inset, z, lean: l }) => [
    [x0 + inset, y0 + inset + l, z],
    [x1 - inset, y0 + inset + l, z],
    [x1 - inset, y1 - inset + l, z],
    [x0 + inset, y1 - inset + l, z],
  ]);

  const u = (px: number) => px / canvasSize.width;
  const v = (py: number) => 1 - py / canvasSize.height;
  const side: [number, number] = [u(cell.x + 2), v(cell.y + cell.h / 2)];
  const quad = (a: number[], b: number[], c: number[], d: number[], ua: number[], ub: number[], uc: number[], ud: number[]) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  };
  for (let band = 0; band < 2; band++) {
    const lower = rings[band];
    const upper = rings[band + 1];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(lower[i], lower[j], upper[j], upper[i], side, side, side, side);
    }
  }
  const top = rings[2];
  // 윗면: 왼쪽 앞(0) → 오른쪽 앞(1) → 오른쪽 뒤(2) → 왼쪽 뒤(3). 그림의 위쪽이 키의 뒤쪽이다.
  const inset = (KEYBOARD.capTaper + 0.05 + gap) * CELL * 0.6;
  const uvTop = [
    [u(cell.x + inset), v(cell.y + cell.h - inset)],
    [u(cell.x + cell.w - inset), v(cell.y + cell.h - inset)],
    [u(cell.x + cell.w - inset), v(cell.y + inset)],
    [u(cell.x + inset), v(cell.y + inset)],
  ];
  quad(top[0], top[1], top[2], top[3], uvTop[0], uvTop[1], uvTop[2], uvTop[3]);
}

/** 키캡 하나의 모양 (키 칸 단위 자리를 월드로, 바닥 z 0). 키마다 따로 메시를 두어 하나씩 눌린다. */
export function keycapGeometry(key: Key, cell: Cell, canvasSize: { width: number; height: number }): Geometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  pushKeycap(positions, uvs, key, cell, canvasSize);
  const geometry = new Geometry();
  geometry.setAttribute('position', Float32Array.from(positions), 3);
  geometry.setAttribute('uv', Float32Array.from(uvs), 2);
  geometry.computeVertexNormals();
  return geometry;
}

function material(options: { color: number; map?: ImageTexture; surface?: number; roughness?: number; glow?: number; wear?: WearKind }): Material {
  const glow = options.glow ? linearHex(KEYBOARD.colors.led).map((v) => v * options.glow!) : [0, 0, 0];
  return homeSceneMaterial(
    homeMaterialSpec({
      srgb: options.color,
      roughness: options.roughness ?? KEYBOARD.roughness,
      emissive: glow as [number, number, number],
      surface: options.surface,
      wear: options.wear,
      map: options.map,
      roomBoost: KEYBOARD.roomBoost,
      slotted: true,
    }),
  );
}

/**
 * 쐐기꼴 케이스: 옆에서 본 사다리꼴(앞이 낮고 뒤가 높음)을 x로 밀어 만들고 모서리를 둥글게 깎는다.
 * 원점은 앞쪽 가장자리 가운데 바닥이다.
 */
function caseGeometry(width: number, depth: number): Geometry {
  const { frontHeight, backHeight } = KEYBOARD;
  const bevel = 0.03;
  const r = 0.05;
  // 옆 그림: x는 뒤쪽(y), y는 위(z)
  const shape = new Shape();
  shape.moveTo(bevel, 0);
  shape.lineTo(depth - bevel, 0);
  shape.lineTo(depth - bevel, backHeight - bevel - r);
  shape.quadraticCurveTo(depth - bevel, backHeight - bevel, depth - bevel - r, backHeight - bevel);
  shape.lineTo(bevel + r, frontHeight - bevel);
  shape.quadraticCurveTo(bevel, frontHeight - bevel, bevel, frontHeight - bevel - r);
  shape.lineTo(bevel, 0);
  const geometry = extrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  // 그림 (x, y, 밀기 z) → 키보드 (밀기 → x, 그림 x → y, 그림 y → z)
  geometry.applyMatrix4(new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  const box = geometry.boundingBox;
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -box.min.z);
  return geometry;
}

/** 케이스 윗면의 높이 (앞 가장자리에서 뒤로 `y`만큼 들어간 곳) */
function topHeight(y: number, depth: number): number {
  const { frontHeight, backHeight } = KEYBOARD;
  return frontHeight + ((backHeight - frontHeight) * y) / depth;
}

/** 키보드 scene 노드: 몸·윗 케이스(`body`·`frame`, 재질 슬롯 `keyboardCase`)·키캡(`caps`, 슬롯 `keyboardKeys`)·표시등·선, 키 누르기 */
export interface KeyboardNodes {
  readonly group: Node;
  readonly caseMaterial: Material;
  readonly capMaterial: Material;
  /** 누를 수 있는 키캡 메시. `userData.key`에 키가 있다. */
  readonly caps: readonly Mesh[];
  /** 키캡을 누르고 있는지 정한다. 움직임은 `update`가 따라간다. */
  hold(cap: Mesh, held: boolean): void;
  /** 키 움직임을 한 프레임 나아간다. 움직인 키캡을 `moved`에 넣고, 아직 움직이는 중이면 true */
  update(dt: number, moved?: (cap: Mesh) => void): boolean;
}

/** 책상 위 옛 키보드 (scene 노드). 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다. */
export function keyboardNodes(): KeyboardNodes {
  const { unit, margin, colors } = KEYBOARD;
  const { width, depth } = keyboardSize();
  const group = new Node('keyboard');

  const caseMaterial = material({ color: colors.case, surface: SURFACE_KINDS.plastic });
  const body = new Mesh(caseGeometry(width, depth), caseMaterial);
  body.castShadow = true;
  group.add(body);

  // 키를 얹는 기운 판: 케이스 윗면과 같은 기울기
  const slope = Math.atan2(KEYBOARD.backHeight - KEYBOARD.frontHeight, depth);
  const deck = new Node().setPosition(-width / 2 + margin.side * unit, margin.front * unit, topHeight(margin.front * unit, depth) - 0.012).setRotation(slope, 0, 0);
  group.add(deck);

  // 윗 케이스: 아래 케이스와 같은 재질(같은 재질 슬롯)의 뚫린 테두리 판. 판 좌표의 y는 윗면 기울기를 따라 뒤로 간다.
  const topCase = new Node().setPosition(0, 0, KEYBOARD.frontHeight - KEYBOARD.topCase.sink).setRotation(slope, 0, 0);
  const frame = new Mesh(topCaseGeometry(width, depth / Math.cos(slope), slope), caseMaterial);
  frame.castShadow = true;
  topCase.add(frame);
  group.add(topCase);

  // 키 밑 판: 키 사이로 보이는 짙은 바닥. 케이스 윗면과 거의 같은 높이다.
  const well = new Mesh(extrudeGeometry(wellShape(), { depth: 0.014, bevelEnabled: false }), material({ color: colors.deck, surface: SURFACE_KINDS.plastic }));
  deck.add(well);

  const keys = keyboardLayout();
  const { canvas, cells } = drawKeycaps(keys);
  const capMaterial = material({ color: 0xffffff, map: canvasImage(canvas, { anisotropy: 8 }), surface: SURFACE_KINDS.glossyPlastic });
  const CAP_REST = KEYBOARD.capRest;
  const caps = keys.map((key, i) => {
    const cap = new Mesh(keycapGeometry(key, cells[i], canvas), capMaterial);
    cap.name = `key:${key.legend.join(' ') || 'space'}`;
    cap.userData.key = key;
    cap.setPosition(0, 0, CAP_REST);
    cap.castShadow = true;
    deck.add(cap);
    return cap;
  });

  // 오른쪽 위 표시등 셋 (기능 키 줄 오른쪽, 숫자 키 위)
  const ledGeometry = cylinderGeometry({ radiusTop: 0.018, radiusBottom: 0.018, height: 0.01, radialSegments: 16 }).rotateX(Math.PI / 2);
  [0, 1, 2].forEach((i) => {
    const on = i !== 2;
    const led = new Mesh(ledGeometry, material({ color: on ? colors.led : 0x3c4a36, roughness: 0.2, glow: on ? 1.6 : 0 })).setPosition((19 + i * 1.1) * unit, 6.05 * unit, 0.02);
    deck.add(led);
  });

  // 뒤로 나가는 꼬불꼬불한 선: 뒷면 왼쪽에서 나와 책상 위를 지나 화면 밖으로
  const start = new Vector3(-width * 0.3, depth, 0.05);
  const points = [
    start,
    new Vector3(start.x, depth + 0.15, 0.035),
    new Vector3(start.x - 0.25, depth + 0.4, 0.02),
    new Vector3(start.x - 0.1, depth + 0.75, 0.02),
    new Vector3(start.x + 0.35, depth + 1.0, 0.02),
    new Vector3(start.x + 0.2, depth + 1.6, 0.02),
    new Vector3(start.x - 0.4, depth + 2.4, 0.02),
  ];
  const cable = new Mesh(
    tubeGeometry(new CatmullRomCurve3(points), { tubularSegments: 80, radius: 0.02, radialSegments: 10 }),
    material({ color: colors.cable, roughness: 0.6, wear: 'rubber' }),
  );
  cable.castShadow = true;
  group.add(cable);

  const held = new Set<Mesh>();
  const { travel, downSpeed, upSpeed } = KEYBOARD.press;
  return {
    group,
    caseMaterial,
    capMaterial,
    caps,
    hold(cap, isHeld) {
      if (isHeld) held.add(cap);
      else held.delete(cap);
    },
    update(dt, moved) {
      let moving = false;
      for (const cap of caps) {
        const down = held.has(cap);
        const target = down ? CAP_REST - travel : CAP_REST;
        const z = cap.position[2];
        if (z === target) continue;
        const k = 1 - Math.exp(-dt * (down ? downSpeed : upSpeed));
        const next = z + (target - z) * k;
        const settled = Math.abs(target - next) < 1e-4 ? target : next;
        cap.setPosition(0, 0, settled);
        moved?.(cap);
        if (settled !== target) moving = true;
      }
      return moving;
    },
  };
}

/** 키 밑 판 윤곽 (윗 케이스 구멍보다 조금 넓어 구멍 바닥을 다 덮는 사각형, 기운 판 좌표) */
function wellShape(): Shape {
  const { unit } = KEYBOARD;
  const pad = (KEYBOARD.topCase.pad + 0.1) * unit;
  const shape = new Shape();
  shape.moveTo(-pad, -pad);
  shape.lineTo(KEY_AREA.width * unit + pad, -pad);
  shape.lineTo(KEY_AREA.width * unit + pad, KEY_AREA.depth * unit + pad);
  shape.lineTo(-pad, KEY_AREA.depth * unit + pad);
  shape.closePath();
  return shape;
}

/** 모서리가 둥근 사각형을 경로에 그린다 (시계 반대 방향) */
function traceRect(path: Path, x0: number, y0: number, x1: number, y1: number, r: number): Path {
  path.moveTo(x0 + r, y0);
  path.lineTo(x1 - r, y0);
  path.quadraticCurveTo(x1, y0, x1, y0 + r);
  path.lineTo(x1, y1 - r);
  path.quadraticCurveTo(x1, y1, x1 - r, y1);
  path.lineTo(x0 + r, y1);
  path.quadraticCurveTo(x0, y1, x0, y1 - r);
  path.lineTo(x0, y0 + r);
  path.quadraticCurveTo(x0, y0, x0 + r, y0);
  return path;
}

/** 윗 케이스 구멍 (판 좌표, 모서리 깎기 전): 키 배열 둘레에 `pad`만큼 여백을 둔 사각형 */
export function topCaseOpening(width: number, slope: number): { x0: number; x1: number; y0: number; y1: number } {
  const { unit, margin, topCase } = KEYBOARD;
  const pad = topCase.pad * unit;
  const left = -width / 2 + margin.side * unit;
  const front = (margin.front * unit) / Math.cos(slope);
  return {
    x0: left - pad,
    x1: left + KEY_AREA.width * unit + pad,
    y0: front - pad,
    y1: front + KEY_AREA.depth * unit + pad,
  };
}

/**
 * 윗 케이스 판: 아래 케이스보다 `inset`만큼 작은 둥근 사각형에 키 배열 구멍을 뚫어 두께만큼 밀어 낸다. 밑면이 z 0이다.
 * 밀기의 모서리 깎기는 바깥 윤곽을 `bevel`만큼 넓히고 구멍을 그만큼 좁히므로, 윤곽을 미리 그만큼 반대로 잡는다.
 */
function topCaseGeometry(width: number, length: number, slope: number): Geometry {
  const { height, inset, bevel, radius } = KEYBOARD.topCase;
  const outer = inset + bevel;
  const shape = traceRect(new Shape(), -width / 2 + outer, outer, width / 2 - outer, length - outer, radius) as Shape;
  const hole = topCaseOpening(width, slope);
  shape.holes.push(traceRect(new Path(), hole.x0 - bevel, hole.y0 - bevel, hole.x1 + bevel, hole.y1 + bevel, 0.012));
  const geometry = extrudeGeometry(shape, {
    depth: height - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geometry.translate(0, 0, bevel);
  return geometry;
}
