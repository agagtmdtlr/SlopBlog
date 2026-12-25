import { CatmullRomCurve3, boxGeometry, cylinderGeometry, mergeGeometries, sphereGeometry, torusGeometry, tubeGeometry, type Geometry } from '../../../../lib/geometry';
import { Matrix4, Vector3, quatFromUnitVectors } from '../../../../lib/math';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';
import { finishMaterial, textureOf } from './studentDesk';

/**
 * 왼쪽 모니터 위 벽에 건 나무 타공판 (2026-12-25 사용자 요청: 밋밋한 모니터 뒤 벽을 보내 준 이미지처럼).
 * 헤드폰(말린 줄), 둥글게 감은 케이블, 드라이버 셋이 쇠 고리에 걸려 있고 왼쪽 아래 흰 선반에 플로피 디스크가 꽂혀 있다. 상표·글자 없음, 리소스 없음.
 * 메인 카메라에서 판 위쪽 절반은 제목 글자 뒤, 아래 끝은 왼쪽 모니터 뒤라 걸린 물건이 그 사이 띠에 오게 놓는다 (`backWall.test.ts`).
 *
 * 판은 구멍 그림 한 장을 입힌 메시, 걸린 것은 팔레트 그림을 쓰는 메시 하나다 (그리기 둘, 그림자 둘).
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 판 가운데 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 뒤 벽 자리(`wall`)에 놓는다.
 */
export const PEGBOARD = {
  /** 판: 약 38 × 39cm, 두께, 벽에서 띄운 거리 */
  width: 4.2,
  height: 4.3,
  thickness: 0.09,
  gap: 0.09,
  /** 구멍 간격(약 2.5cm)과 반지름, 그림 픽셀 (월드 1당) */
  pitch: 0.28,
  hole: 0.045,
  pixels: 128,
  /** 헤드폰: 고리 자리, 머리띠 반지름, 귀덮개 반지름 */
  headphones: { x: -1.0, y: 1.72, band: 0.66, cup: 0.42 },
  /** 창 벽에 따로 건 헤드폰의 크기 (이 판의 헤드폰에 대한 몫) */
  wallHeadphones: 0.56,
  /** 감은 케이블: 고리 자리, 감은 반지름 */
  cable: { x: 0.98, y: 1.72, radius: 0.6 },
  /** 플로피 선반: 왼쪽 아래, 폭·깊이·앞 턱 높이 */
  tray: { x: -0.72, y: -1.78, width: 2.45, depth: 0.7, lip: 0.36 },
  /** 플로피 디스크 (3.5인치: 9 × 9.4cm, 두께) */
  floppy: [1.0, 1.04, 0.04] as const,
  /** 드라이버: 첫 자리와 간격 */
  drivers: { x: 1.02, y: -0.95, step: 0.36 },
  /** 방 빛 배율 */
  fill: 3,
} as const;

const ATLAS = paletteAtlas(
  {
    black: { color: 0x26231f, roughness: 0.5, metal: 0 },
    cushion: { color: 0x3a302a, roughness: 0.8, metal: 0 },
    chrome: { color: 0xd8d2c6, roughness: 0.25, metal: 0.8 },
    tan: { color: 0xd8c39a, roughness: 0.45, metal: 0 },
    white: { color: 0xeee6d6, roughness: 0.4, metal: 0 },
    label: { color: 0xf6eedc, roughness: 0.8, metal: 0 },
    red: { color: 0xd23c2a, roughness: 0.35, metal: 0 },
    mustard: { color: 0xe3a32c, roughness: 0.35, metal: 0 },
    blue: { color: 0x54749c, roughness: 0.45, metal: 0 },
    teal: { color: 0x4f9a90, roughness: 0.45, metal: 0 },
    grey: { color: 0x7d766c, roughness: 0.5, metal: 0 },
  },
  4,
);
type Tone = Parameters<typeof ATLAS.uv>[0];
type Point = readonly [number, number, number];

/** 판 앞면이 벽에서 나온 거리 */
export const pegboardFront = (): number => PEGBOARD.gap + PEGBOARD.thickness;

/** 걸린 물건 재질. 창 벽에 건 헤드폰(`windowWall.ts`)도 함께 쓴다 */
let items: Material | null = null;
const itemMaterial = (): Material => (items ??= paletteSceneMaterial(ATLAS.maps(), 'plasticMatte', PEGBOARD.fill));

/** 벽에 따로 건 헤드폰: 타공판의 헤드폰과 같은 모양을 `scale`배로, 원점은 고리 자리의 벽면 */
export function wallHeadphonesGeometry(scale: number): Geometry {
  const { x, y } = PEGBOARD.headphones;
  // 비스듬히 내려다보여도 귀덮개 옆모습이 보이게 바깥으로 더 돌린다
  const geometry = mergeGeometries(headphones(0.94, 0.34));
  geometry.translate(-x, -y, -pegboardFront());
  geometry.scale(scale, scale, scale);
  // 바깥으로 돌린 귀덮개 뒤쪽이 벽에 묻히지 않게 조금 띄운다
  geometry.translate(0, 0, 0.075);
  return geometry;
}

/** 벽에 따로 건 헤드폰 메시 (노드와 벽 그늘은 `windowWall.ts`) */
export function wallHeadphonesMesh(): Mesh {
  return new Mesh(wallHeadphonesGeometry(PEGBOARD.wallHeadphones), itemMaterial(), 'wall headphones');
}

/** 타공판 하나 (scene 노드) */
export function pegboardNode(): Node {
  const { width, height, thickness, gap, fill } = PEGBOARD;
  const wood = finishMaterial({ map: textureOf(drawPegboard()), roughness: 0.6, surface: SURFACE_KINDS.wood, boost: 1, fill });
  const box = boxGeometry({ width, height, depth: thickness });
  box.translate(0, 0, gap + thickness / 2);
  const board = new Mesh(box, wood, 'pegboard');
  board.castShadow = board.receiveShadow = true;
  const tools = new Mesh(pegboardItems(), itemMaterial(), 'pegboard items');
  tools.castShadow = tools.receiveShadow = true;
  const group = new Node('pegboard');
  group.add(board, tools);
  return group;
}

/** 판 앞면 그림: 결 있는 합판, 고르게 뚫린 구멍(위쪽 그늘, 아래쪽 밝은 테), 네 모서리 나사 */
export function drawPegboard(): HTMLCanvasElement {
  const { width, height, pitch, hole, pixels } = PEGBOARD;
  const W = Math.round(width * pixels);
  const H = Math.round(height * pixels);
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const rand = createRandom(404);
  g.fillStyle = '#dcd3b6';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rand() < 0.5 ? `rgba(120, 90, 54, ${0.04 + rand() * 0.07})` : `rgba(255, 236, 200, ${0.04 + rand() * 0.07})`;
    g.fillRect(rand() * W, rand() * H, W * (0.1 + rand() * 0.5), 1 + rand() * 2.5);
  }
  const step = pitch * pixels;
  const r = hole * pixels;
  const cols = Math.floor((W - step) / step);
  const rows = Math.floor((H - step) / step);
  const circle = (x: number, y: number, radius: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  };
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const x = (W - cols * step) / 2 + i * step;
      const y = (H - rows * step) / 2 + j * step;
      circle(x, y + 1.5, r + 0.8, '#f4e2be');
      circle(x, y, r, '#241a12');
    }
  for (const x of [step * 0.55, W - step * 0.55]) for (const y of [step * 0.55, H - step * 0.55]) circle(x, y, r * 1.5, '#8d8478');
  g.strokeStyle = 'rgba(84, 46, 20, 0.55)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, W, H);
  return canvas;
}

/** 판에 걸린 것 모두를 한 지오메트리로 */
export function pegboardItems(): Geometry {
  return mergeGeometries([...headphones(), ...coiledCable(), ...floppyTray(), ...screwdrivers()]);
}

const paint = (geometry: Geometry, tone: Tone): Geometry => ATLAS.paintFlat(geometry, tone);

const box = (size: Point, at: Point, tone: Tone, turnY = 0): Geometry => {
  const part = boxGeometry({ width: size[0], height: size[1], depth: size[2] });
  if (turnY) part.rotateY(turnY);
  part.translate(at[0], at[1], at[2]);
  return paint(part, tone);
};

/** `at`에 놓인, 축이 `axis`를 보는 원기둥 (`top`은 축 쪽 끝 반지름) */
const rod = (radius: number, length: number, at: Point, axis: Point, tone: Tone, top = radius, segments = 10): Geometry => {
  const part = cylinderGeometry({ radiusTop: top, radiusBottom: radius, height: length, radialSegments: segments });
  const l = Math.hypot(...axis);
  part.applyMatrix4(new Matrix4().makeRotationFromQuaternion(quatFromUnitVectors([0, 1, 0], [axis[0] / l, axis[1] / l, axis[2] / l])));
  part.translate(at[0], at[1], at[2]);
  return paint(part, tone);
};

const cord = (points: readonly Point[], radius: number, tone: Tone, segments: number): Geometry =>
  paint(tubeGeometry(new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z))), { tubularSegments: segments, radius, radialSegments: 5 }), tone);

/** 판 구멍에 꽂은 쇠 고리: 앞으로 나와 끝이 조금 들린다 */
const hook = (x: number, y: number, reach: number): Geometry => {
  const z = pegboardFront();
  return cord(
    [
      [x, y, z - 0.03],
      [x, y - 0.02, z + reach * 0.6],
      [x, y + 0.02, z + reach],
      [x, y + 0.16, z + reach + 0.03],
    ],
    0.028,
    'chrome',
    10,
  );
};

/** `out`은 귀덮개 축이 바깥쪽을 보는 몫, `front`는 방 쪽을 보는 몫 */
function headphones(out = 0.62, front = 0.78): Geometry[] {
  const { x, y, band, cup } = PEGBOARD.headphones;
  const z = pegboardFront() + 0.34;
  const top = y - band - 0.02;
  const parts = [hook(x, y - 0.06, 0.5)];
  // 머리띠: 납작하게 넓힌 반고리 둘 (바깥 검정, 안쪽 푹신한 띠)
  for (const [radius, tube, tone] of [
    [band, 0.045, 'black'],
    [band - 0.07, 0.05, 'cushion'],
  ] as const) {
    const arc = torusGeometry({ radius, tube, radialSegments: 6, tubularSegments: 22, arc: Math.PI });
    arc.scale(1, 1, 3.2);
    arc.translate(x, top, z);
    parts.push(paint(arc, tone));
  }
  for (const side of [-1, 1]) {
    const cx = x + side * (band + 0.02);
    const cy = top - 0.42;
    // 귀덮개 축은 바깥과 방 쪽 사이를 본다
    const axis: Point = [side * out, 0, front];
    const along = (d: number): Point => [cx + axis[0] * d, cy, z + axis[2] * d];
    parts.push(rod(0.03, 0.5, [cx, top - 0.18, z], [0, 1, 0], 'chrome', 0.03, 6));
    parts.push(rod(cup, 0.16, along(-0.13), axis, 'cushion', cup * 1.04, 20));
    parts.push(rod(cup * 0.96, 0.16, along(0.03), axis, 'tan', cup * 0.8, 20));
    parts.push(rod(cup * 0.56, 0.05, along(0.13), axis, 'chrome', cup * 0.5, 16));
    parts.push(rod(cup * 0.3, 0.03, along(0.17), axis, 'black', cup * 0.3, 12));
  }
  // 왼쪽 귀덮개에서 늘어져 도로 감기는 말린 줄
  const coil: [number, number, number][] = [];
  const turns = 13;
  for (let i = 0; i <= turns * 7; i++) {
    const t = i / (turns * 7);
    const a = (i / 7) * Math.PI * 2;
    const [px, py] = [x - band + 0.05 + t * 1.15, top - 0.92 - Math.sin(t * Math.PI) * 0.34];
    coil.push([px + Math.cos(a) * 0.035, py + Math.sin(a) * 0.075, z - 0.06 + Math.cos(a) * 0.06]);
  }
  parts.push(cord(coil, 0.02, 'black', 190));
  return parts;
}

function coiledCable(): Geometry[] {
  const { x, y, radius } = PEGBOARD.cable;
  const z = pegboardFront();
  const rand = createRandom(77);
  const parts = [hook(x, y - 0.04, 0.42)];
  const cy = y - radius - 0.02;
  for (let i = 0; i < 5; i++) {
    const loop = torusGeometry({ radius: radius + (rand() - 0.5) * 0.07, tube: 0.036, radialSegments: 5, tubularSegments: 30 });
    loop.scale(0.94 + rand() * 0.06, 1 + rand() * 0.05, 1);
    loop.rotateZ(rand());
    loop.translate(x + (rand() - 0.5) * 0.05, cy + (rand() - 0.5) * 0.04, z + 0.08 + i * 0.062);
    parts.push(paint(loop, i % 2 ? 'grey' : 'black'));
  }
  // 묶은 끈과 아래로 늘어진 단자 셋
  parts.push(box([0.12, 0.2, 0.42], [x + radius * 0.98, cy, z + 0.22], 'mustard'));
  for (const [dx, drop] of [
    [-0.22, 0.62],
    [0.02, 0.78],
    [0.24, 0.55],
  ]) {
    const from = cy - radius + 0.05;
    const zc = z + 0.3;
    parts.push(cord([[x + dx * 0.6, from + 0.1, zc - 0.1], [x + dx * 0.9, from - drop * 0.4, zc], [x + dx, from - drop, zc - 0.05]], 0.03, 'black', 10));
    parts.push(rod(0.05, 0.2, [x + dx, from - drop - 0.08, zc - 0.05], [0, -1, 0], 'grey', 0.045, 8));
    parts.push(rod(0.022, 0.16, [x + dx, from - drop - 0.25, zc - 0.05], [0, -1, 0], 'chrome', 0.018, 6));
  }
  return parts;
}

/** 흰 선반과 거기 꽂은 플로피 세 묶음 (맨 앞 장은 셔터와 이름표가 보인다) */
function floppyTray(): Geometry[] {
  const { x, y, width, depth, lip } = PEGBOARD.tray;
  const [fw, fh, ft] = PEGBOARD.floppy;
  const z = pegboardFront();
  const t = 0.05;
  const parts = [
    box([width, t, depth], [x, y, z + depth / 2], 'white'),
    box([width, lip, t], [x, y + lip / 2, z + depth - t / 2], 'white'),
    box([t, lip, depth], [x - width / 2 + t / 2, y + lip / 2, z + depth / 2], 'white'),
    box([t, lip, depth], [x + width / 2 - t / 2, y + lip / 2, z + depth / 2], 'white'),
  ];
  const stacks: readonly (readonly Tone[])[] = [
    ['blue', 'grey', 'blue', 'teal'],
    ['black', 'mustard', 'black', 'tan'],
    ['red', 'grey', 'red', 'white'],
  ];
  const span = (width - 2 * t - 0.06) / stacks.length;
  stacks.forEach((tones, s) => {
    const cx = x - width / 2 + t + 0.03 + span * (s + 0.5);
    tones.forEach((tone, k) => {
      // 앞에서 뒤로: 살짝 엇갈려 뒤 장의 모서리가 보인다
      const zc = z + depth - t - 0.05 - k * 0.115;
      const dx = (k % 2 ? 0.07 : -0.03) * (s - 1 || 1);
      const cy = y + t / 2 + fh / 2 + k * 0.035;
      const w = Math.min(fw, span * 1.14);
      parts.push(box([w, fh, ft], [cx + dx, cy, zc], tone));
      if (k === 0) {
        parts.push(box([w * 0.46, fh * 0.3, ft + 0.02], [cx + dx + 0.04, cy + fh * 0.33, zc], 'chrome'));
        parts.push(box([w * 0.72, fh * 0.34, ft + 0.014], [cx + dx, cy - fh * 0.06, zc], 'label'));
      }
    });
  });
  return parts;
}

function screwdrivers(): Geometry[] {
  const { x, y, step } = PEGBOARD.drivers;
  const z = pegboardFront() + 0.13;
  const tones = ['mustard', 'red', 'red'] as const;
  return tones.flatMap((tone, i) => {
    const cx = x + i * step;
    const down: Point = [0, -1, 0];
    const cy = y - i * 0.03;
    const cap = sphereGeometry({ radius: 0.085, widthSegments: 10, heightSegments: 6 });
    cap.translate(cx, cy + 0.27, z);
    return [
      hook(cx, cy - 0.32, 0.1),
      rod(0.085, 0.54, [cx, cy, z], down, tone, 0.075, 8),
      paint(cap, tone),
      rod(0.05, 0.08, [cx, cy - 0.3, z], down, 'chrome', 0.045, 8),
      rod(0.026, 0.72 - i * 0.08, [cx, cy - 0.68 + i * 0.04, z], down, 'chrome', 0.022, 6),
    ];
  });
}

