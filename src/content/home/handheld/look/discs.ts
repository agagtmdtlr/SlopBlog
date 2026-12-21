import { boxGeometry, cylinderGeometry, planeGeometry, ringGeometry } from '../../../../lib/geometry';
import { quatFromAxisAngle, quatFromUnitVectors, quatMultiply } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { ImageTexture } from '../../../../lib/texture';
import { newCanvas } from '../../canvasArt';
import { BODY, MODEL_SCALE, POSE } from '../layout';
import { canvasImage } from './canvasImage';
import { dropPile, type PileItem, type PileShape, type PileSupport } from './discPile';
import { homeMaterialSpec, type WearKind } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { MAGAZINE } from './magazine';
import { deskPlacement, type DeskPlacement } from './placement';

/**
 * 게임기 옆 책상에 어지럽게 쌓인 옛 게임 디스크 무더기 (2026-12-01 사용자 요청).
 * 가지런히 두지 않고, 한 줌을 책상에 떨어뜨려 흐트러진 것처럼 케이스와 알맹이 디스크가 서로 걸쳐 비스듬히 놓인다.
 * 쌓인 자리는 `dropPile`이 차례로 떨어뜨려 구한다 (아래 물건에 일부만 걸치면 기울어 기댄다). 잡지와 게임기 몸체도 받침으로 친다.
 * 케이스는 CD 주얼 케이스(검은 받침, 표지 인쇄지, 왼쪽 경첩), 디스크는 가운데 구멍이 뚫린 원판(인쇄 라벨 면 또는 은빛 기록 면)이다.
 * 표지·라벨은 캔버스로 그린 이 블로그만의 그림이다. 실제 게임·회사의 이름·로고·캐릭터는 쓰지 않고, 글자는 읽히지 않는 막대로 그린다.
 * 다만 라벨이 위로 보이는 디스크 두 장과 케이스 네 개는 실제 Wii 게임 디스크 라벨·표지 사진(`photo`, 리소스)을 입힌다 (2026-12-10 사용자 요청).
 * 사진은 남의 저작물이라 `src/content/home/credits.ts`에 저작권 표시를 함께 둔다. 사진을 불러오기 전과 못 불러왔을 때는 그린 그림이 보인다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 자리는 게임기 가운데 기준 눕힌 판의 x·y다.
 */
export const DISCS = {
  // 무더기 가운데(게임기 오른쪽, 잡지 아래쪽 위, 오른쪽 아래로 화면 밖까지 흘러내린다)와 돌린 각은 튜닝 `objects.discs` (`deskPlacement.ts`)
  /** 주얼 케이스 (14.2 × 12.5 × 1.0cm): 가로, 세로, 두께, 왼쪽 경첩 너비 */
  caseWidth: 1.58,
  caseDepth: 1.39,
  caseThickness: 0.115,
  hingeWidth: 0.12,
  /** 디스크 (지름 12cm, 두께 1.2mm): 반지름, 두께, 가운데 구멍과 투명 허브 반지름 */
  discRadius: 0.667,
  discThickness: 0.0135,
  holeRadius: 0.083,
  hubRadius: 0.2,
  /** 케이스 받침 색, 경첩 색 (sRGB) */
  trayColor: 0x141416,
  hingeColor: 0x6f7378,
  /** 표지·라벨 그림 크기 (px) */
  pixels: 512,
} as const;

/** 디스크 그림 종류: 표지 무늬 */
type Art = 'space' | 'racer' | 'castle' | 'blocks' | 'meadow';

type PieceKind =
  | { readonly kind: 'case'; readonly art: Art; readonly photo?: CasePhoto }
  | { readonly kind: 'disc'; readonly art: Art; readonly face: 'label' | 'data'; readonly photo?: DiscPhoto };

/** 라벨 면에 입히는 실제 디스크 라벨 사진 (리소스 이름). 정사각 그림의 내접원이 디스크 면이다 */
type DiscPhoto = 'handheld/disc-galaxy2' | 'handheld/disc-paper';
/**
 * 케이스 표지 인쇄지에 입히는 실제 표지 사진 (리소스 이름). 표지 자리(경첩 오른쪽, 가로 : 세로 = 1.46 : 1.39) 비율로 미리 잘라 둔
 * 그림이다 (세로로 긴 Wii 케이스 표지에서 제목이 있는 위쪽이나 아래쪽을 잘라 냄)
 */
type CasePhoto = 'handheld/case-galaxy2' | 'handheld/case-paper' | 'handheld/case-galaxy' | 'handheld/case-nsmbw';

/**
 * 떨어뜨린 차례대로 (먼저 놓인 것이 아래). 자리는 무더기 가운데 기준 x·y, 돌린 각.
 * 한 줌을 쏟은 듯 가운데 몰려 있되 바깥으로 갈수록 덜 겹치게 흩었다.
 */
const PIECES: readonly (PieceKind & { readonly x: number; readonly y: number; readonly turn: number })[] = [
  { kind: 'case', art: 'blocks', photo: 'handheld/case-nsmbw', x: 0.15, y: -0.6, turn: -0.4 },
  { kind: 'case', art: 'castle', photo: 'handheld/case-paper', x: 0, y: 0.5, turn: 0.3 },
  { kind: 'case', art: 'meadow', photo: 'handheld/case-galaxy2', x: 0.45, y: -1.25, turn: -0.9 },
  { kind: 'disc', art: 'castle', face: 'data', x: -0.3, y: -0.3, turn: 0 },
  { kind: 'case', art: 'space', photo: 'handheld/case-galaxy', x: 0.6, y: -0.05, turn: 1.1 },
  { kind: 'disc', art: 'space', face: 'label', photo: 'handheld/disc-galaxy2', x: -0.35, y: 0.45, turn: 2.1 },
  { kind: 'disc', art: 'racer', face: 'label', photo: 'handheld/disc-paper', x: 0.45, y: 0.9, turn: 0.9 },
];

const scaleShape = (shape: PileShape, size: number): PileShape =>
  shape.kind === 'box' ? { kind: 'box', width: shape.width * size, depth: shape.depth * size } : { kind: 'disc', radius: shape.radius * size };

function shapeOf(piece: PieceKind): PileShape {
  return piece.kind === 'case' ? { kind: 'box', width: DISCS.caseWidth, depth: DISCS.caseDepth } : { kind: 'disc', radius: DISCS.discRadius };
}

/** 떨어뜨릴 물건 목록 (책상 좌표). 무더기 가운데 `center`의 x·y로 옮기고 그 둘레로 돌린다 */
export function discPileItems(center: DeskPlacement = deskPlacement('discs')): PileItem[] {
  const [cx, cy, turn, size = 1] = center;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  // 크기는 무더기 전체를 키운다: 물건 크기·두께와 가운데에서 떨어진 거리
  return PIECES.map((p) => ({
    shape: scaleShape(shapeOf(p), size),
    thickness: (p.kind === 'case' ? DISCS.caseThickness : DISCS.discThickness) * size,
    x: cx + (c * p.x - s * p.y) * size,
    y: cy + (s * p.x + c * p.y) * size,
    turn: p.turn + turn,
  }));
}

/** 게임기의 처음 자리 (책상 가운데, `POSE.turnZ`만큼 돌림) */
const HANDHELD_HOME: DeskPlacement = [0, 0, POSE.turnZ, 1, 0];

/**
 * 받침으로 치는 잡지 윗면과 게임기 몸체 윗면 (무더기가 이것들을 뚫지 않고 걸친다). 잡지는 기준 자리 `magazine`에,
 * 게임기는 기준 자리 `handheld`에 있다. 둘 다 크기와 들어 올린 높이를 따른다.
 */
export function pileSupports(magazine: DeskPlacement = deskPlacement('magazine'), handheld: DeskPlacement = HANDHELD_HOME): PileSupport[] {
  const [x, y, turn, scale, lift = 0] = magazine;
  const [hx, hy, hturn, hscale = 1, hlift = 0] = handheld;
  return [
    { x, y, turn, width: MAGAZINE.width * scale, depth: MAGAZINE.height * scale, top: lift + MAGAZINE.thickness * scale },
    { x: hx, y: hy, turn: hturn, width: BODY.width * MODEL_SCALE * hscale, depth: BODY.height * MODEL_SCALE * hscale, top: hlift + BODY.depth * MODEL_SCALE * hscale },
  ];
}

// ---------------------------------------------------------------- 그림

/** 읽히지 않는 글자 막대 한 줄 */
function bars(g: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, seed: number): void {
  g.fillStyle = color;
  let cx = x;
  let s = seed;
  while (cx < x + width) {
    s = (s * 9301 + 49297) % 233280;
    const w = height * (0.6 + (s / 233280) * 2.2);
    g.fillRect(cx, y, Math.min(w, x + width - cx), height);
    cx += w + height * 0.45;
  }
}

/** 픽셀 그림: 글자마다 팔레트 색, '.'은 빈칸 */
function sprite(g: CanvasRenderingContext2D, rows: readonly string[], palette: Record<string, string>, x: number, y: number, cell: number): void {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      const color = palette[ch];
      if (!color) return;
      g.fillStyle = color;
      g.fillRect(x + i * cell, y + j * cell, cell + 0.5, cell + 0.5);
    });
  });
}

const ROCKET = ['....w....', '...wrw...', '...www...', '..wwbww..', '..wwbww..', '..wwwww..', '.rwwwwwr.', 'rr.www.rr', '...oyo...', '....o....'];
const SWORD = ['.......ww', '......wsw', '.....wsw.', '....wsw..', '.y.wsw...', '..ysw....', '..yy.....', '.b..y....', 'b........'];
const HERO = ['..wwwww..', '.wyyyyyw.', 'wykyyykyw', 'wyyyyyyyw', 'wyrryrryw', '.wyrrryw.', '..wwwww..', '..w...w..', '.ww...ww.'];

/** 표지 그림 (정사각, 위 띠에 제목 막대) */
function drawCover(art: Art, size: number): HTMLCanvasElement {
  const canvas = newCanvas(size);
  const g = canvas.getContext('2d')!;
  const s = size / 512;
  const band = (color: string, text: string, seed: number) => {
    g.fillStyle = color;
    g.fillRect(0, 0, size, 92 * s);
    bars(g, 26 * s, 24 * s, 330 * s, 26 * s, text, seed);
    bars(g, 26 * s, 60 * s, 180 * s, 12 * s, text, seed + 7);
    // 이름 없는 상표 딱지 자리
    g.fillStyle = text;
    g.fillRect(size - 96 * s, 22 * s, 70 * s, 48 * s);
    g.fillStyle = color;
    g.fillRect(size - 88 * s, 30 * s, 54 * s, 32 * s);
  };

  switch (art) {
    case 'space': {
      g.fillStyle = '#2346c8';
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 70; i++) {
        const x = (i * 197) % 512;
        const y = 100 + ((i * 89) % 400);
        g.fillStyle = i % 5 === 0 ? '#ffe680' : '#cfd8ff';
        g.fillRect(x * s, y * s, ((i % 3) + 2) * s, ((i % 3) + 2) * s);
      }
      g.fillStyle = '#ff7a3a';
      g.beginPath();
      g.arc(380 * s, 380 * s, 110 * s, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffb36b';
      g.fillRect(270 * s, 360 * s, 220 * s, 16 * s);
      sprite(g, ROCKET, { w: '#f2f2f2', r: '#e3342f', b: '#3ba5ff', o: '#ff9a2a', y: '#ffe14d' }, 90 * s, 170 * s, 22 * s);
      band('#e3342f', '#ffffff', 3);
      break;
    }
    case 'racer': {
      const sky = g.createLinearGradient(0, 0, 0, size);
      sky.addColorStop(0, '#2a0d4e');
      sky.addColorStop(0.55, '#ff4f7b');
      sky.addColorStop(0.56, '#1a0a2a');
      g.fillStyle = sky;
      g.fillRect(0, 0, size, size);
      g.fillStyle = '#ffd34d';
      g.beginPath();
      g.arc(256 * s, 282 * s, 90 * s, Math.PI, 0);
      g.fill();
      g.strokeStyle = '#ff3fd0';
      g.lineWidth = 4 * s;
      for (let i = -8; i <= 8; i++) {
        g.beginPath();
        g.moveTo(256 * s, 286 * s);
        g.lineTo((256 + i * 90) * s, size);
        g.stroke();
      }
      for (let k = 0; k < 7; k++) {
        const y = 286 + (226 * (k * k)) / 36;
        g.beginPath();
        g.moveTo(0, y * s);
        g.lineTo(size, y * s);
        g.stroke();
      }
      band('#111111', '#ffd34d', 11);
      break;
    }
    case 'castle': {
      g.fillStyle = '#7d4bc8';
      g.fillRect(0, 0, size, size);
      g.fillStyle = '#f4efd0';
      g.beginPath();
      g.arc(400 * s, 170 * s, 46 * s, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2a1440';
      const towers = [
        [40, 250, 90],
        [150, 200, 80],
        [250, 280, 120],
        [380, 230, 90],
      ];
      for (const [x, y, w] of towers) {
        g.fillRect(x * s, y * s, w * s, (512 - y) * s);
        for (let c = 0; c < w; c += 24) g.fillRect((x + c) * s, (y - 16) * s, 14 * s, 16 * s);
      }
      g.fillStyle = '#ffcf4a';
      g.fillRect(180 * s, 260 * s, 14 * s, 20 * s);
      g.fillRect(290 * s, 330 * s, 14 * s, 20 * s);
      sprite(g, SWORD, { w: '#ffffff', s: '#b9c6d6', y: '#e5b53a', b: '#8a4b2a' }, 300 * s, 330 * s, 16 * s);
      band('#7a1f2b', '#f4d27a', 23);
      break;
    }
    case 'blocks': {
      g.fillStyle = '#1fb5b0';
      g.fillRect(0, 0, size, size);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 2 * s;
      for (let i = 0; i <= 512; i += 32) {
        g.beginPath();
        g.moveTo(i * s, 0);
        g.lineTo(i * s, size);
        g.stroke();
      }
      const colors = ['#ffcf3a', '#ff5a5a', '#5ad1ff', '#9b6bff', '#6bff8a'];
      const shapes = [
        [
          [0, 0],
          [1, 0],
          [2, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [0, 1],
          [0, 2],
          [1, 2],
        ],
        [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [2, 1],
        ],
        [
          [0, 0],
          [0, 1],
          [0, 2],
          [0, 3],
        ],
      ];
      const place = [
        [2, 4],
        [9, 3],
        [5, 9],
        [10, 10],
        [1, 10],
        [6, 5],
      ];
      place.forEach(([px, py], i) => {
        g.fillStyle = colors[i % colors.length];
        for (const [bx, by] of shapes[i % shapes.length]) {
          g.fillRect((px + bx) * 32 * s + 2 * s, (py + by) * 32 * s + 2 * s, 28 * s, 28 * s);
        }
      });
      band('#f5f0e6', '#1fb5b0', 31);
      break;
    }
    case 'meadow': {
      g.fillStyle = '#7fd0ff';
      g.fillRect(0, 0, size, size);
      g.fillStyle = '#ffffff';
      for (const [x, y] of [
        [60, 140],
        [300, 120],
        [410, 190],
      ]) {
        g.fillRect(x * s, y * s, 90 * s, 22 * s);
        g.fillRect((x + 18) * s, (y - 18) * s, 50 * s, 20 * s);
      }
      g.fillStyle = '#3fae4a';
      g.beginPath();
      g.arc(120 * s, 560 * s, 260 * s, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2d8a3a';
      g.beginPath();
      g.arc(470 * s, 600 * s, 250 * s, 0, Math.PI * 2);
      g.fill();
      sprite(g, HERO, { w: '#2b1a10', y: '#ffd23a', k: '#2b1a10', r: '#e3342f' }, 190 * s, 250 * s, 18 * s);
      band('#ffd23a', '#2b1a10', 41);
      break;
    }
  }
  // 인쇄지 가장자리의 얇은 흰 테
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 6 * s;
  g.strokeRect(3 * s, 3 * s, size - 6 * s, size - 6 * s);
  return canvas;
}

/** 디스크 라벨 면: 표지 색을 딴 동심 띠와 제목 막대. 가운데 투명 허브 자리는 비운다 */
function drawLabel(art: Art, size: number): HTMLCanvasElement {
  const canvas = newCanvas(size);
  const g = canvas.getContext('2d')!;
  const c = size / 2;
  const palette: Record<Art, [string, string, string]> = {
    space: ['#2346c8', '#e3342f', '#ffffff'],
    racer: ['#ff4f7b', '#ffd34d', '#2a0d4e'],
    castle: ['#7d4bc8', '#f4d27a', '#f4efd0'],
    blocks: ['#1fb5b0', '#ffcf3a', '#f5f0e6'],
    meadow: ['#7fd0ff', '#3fae4a', '#2b1a10'],
  };
  const [base, accent, ink] = palette[art];
  // 흰 인쇄 바탕에 표지 색 띠: 위쪽 반은 표지 바탕색, 그 경계에 굵은 강조색 띠
  g.fillStyle = '#f3efe6';
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = base;
  g.fillRect(0, 0, size, size * 0.44);
  g.fillStyle = accent;
  g.fillRect(0, size * 0.44, size, size * 0.06);
  g.restore();
  bars(g, size * 0.24, size * 0.2, size * 0.52, size * 0.04, ink, art.length * 13);
  bars(g, size * 0.32, size * 0.28, size * 0.36, size * 0.018, ink, art.length * 5);
  bars(g, size * 0.26, size * 0.74, size * 0.48, size * 0.02, '#3a3a3a', art.length * 3);
  bars(g, size * 0.34, size * 0.8, size * 0.32, size * 0.014, '#3a3a3a', art.length * 7);
  g.fillStyle = accent;
  g.fillRect(size * 0.74, size * 0.56, size * 0.1, size * 0.08);
  return canvas;
}

/** 디스크 기록 면: 은빛 바탕에 빛이 갈라진 듯 옅은 무지개 부채꼴과 기록 끝 테두리 */
function drawDataSide(size: number): HTMLCanvasElement {
  const canvas = newCanvas(size);
  const g = canvas.getContext('2d')!;
  const c = size / 2;
  g.fillStyle = '#c9ced6';
  g.fillRect(0, 0, size, size);
  const rainbow = g.createConicGradient(0.6, c, c);
  const hues = ['#d8c6f2', '#c6e6f5', '#cdeccf', '#f2ecc0', '#f3cfc6', '#d8c6f2', '#c9ced6', '#c9ced6', '#d8c6f2', '#c6e6f5', '#cdeccf', '#f2ecc0', '#f3cfc6', '#c9ced6'];
  hues.forEach((h, i) => rainbow.addColorStop(i / (hues.length - 1), h));
  g.fillStyle = rainbow;
  g.beginPath();
  g.arc(c, c, c * 0.97, 0, Math.PI * 2);
  g.fill();
  // 기록된 부분 끝: 조금 짙은 고리
  g.strokeStyle = 'rgba(90,96,110,0.35)';
  g.lineWidth = size * 0.012;
  g.beginPath();
  g.arc(c, c, c * 0.86, 0, Math.PI * 2);
  g.stroke();
  return canvas;
}

/**
 * 라벨·표지 캔버스를 사진으로 다시 칠한다 (텍스처는 그대로 두고 `needsUpdate`만 켠다). 못 불러오면 그린 그림을 둔다.
 * 캔버스는 정사각이고 면 비율대로 늘어나 입혀지므로, 면 비율로 잘라 둔 사진을 캔버스에 꽉 채워 그린다.
 * R2는 다른 출처라 픽셀을 캔버스에 그리려면 `crossOrigin`이 있어야 한다 (docs/rules.md "리소스").
 */
function paintPhoto(texture: ImageTexture, photo: DiscPhoto | CasePhoto): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = assetUrl(photo);
  return image
    .decode()
    .then(() => {
      const canvas = texture.image as HTMLCanvasElement;
      const g = canvas.getContext('2d')!;
      const size = canvas.width;
      g.drawImage(image, 0, 0, size, size);
      texture.needsUpdate();
    })
    .catch((error: unknown) => {
      console.warn('디스크 사진을 불러오지 못했다', photo, error);
    });
}

// ---------------------------------------------------------------- 모양

function pbr(options: { color?: number; map?: ImageTexture; roughness?: number; metallic?: number; surface?: number; opacity?: number; wear?: WearKind }): Material {
  return homeSceneMaterial(
    homeMaterialSpec({
      srgb: options.color ?? 0xffffff,
      roughness: options.roughness ?? 0.5,
      metallic: options.metallic ?? 0,
      surface: options.surface,
      wear: options.wear,
      map: options.map,
      opacity: options.opacity,
    }),
  );
}

function texture(canvas: HTMLCanvasElement): ImageTexture {
  return canvasImage(canvas, { anisotropy: 8 });
}

/** 주얼 케이스 하나 (바닥 가운데가 원점, 위 +z). 사진을 다 칠하면 `loaded`가 풀린다 */
function createCase(art: Art, photo?: CasePhoto): { group: Node; loaded: Promise<void> } {
  const { caseWidth: w, caseDepth: d, caseThickness: t, hingeWidth: hinge } = DISCS;
  const group = new Node();
  const tray = new Mesh(boxGeometry({ width: w, height: d, depth: t }), pbr({ color: DISCS.trayColor, roughness: 0.25, surface: SURFACE_KINDS.glossyPlastic }));
  tray.setPosition(0, 0, t / 2);
  tray.castShadow = true;
  group.add(tray);

  // 표지 인쇄지: 경첩 오른쪽에 정사각에 가깝게 (투명 뚜껑 아래라 매끈하게 비친다)
  const coverWidth = w - hinge;
  const coverMap = texture(drawCover(art, DISCS.pixels));
  const loaded = photo ? paintPhoto(coverMap, photo) : Promise.resolve();
  const cover = new Mesh(planeGeometry({ width: coverWidth, height: d }), pbr({ map: coverMap, roughness: 0.12, wear: 'plasticGlossy' }));
  cover.setPosition(hinge / 2, 0, t + 0.0006);
  group.add(cover);

  // 왼쪽 경첩: 반투명 회색 플라스틱 띠
  const hingeBar = new Mesh(boxGeometry({ width: hinge, height: d, depth: 0.02 }), pbr({ color: DISCS.hingeColor, roughness: 0.2, surface: SURFACE_KINDS.glossyPlastic }));
  hingeBar.setPosition(-w / 2 + hinge / 2, 0, t - 0.005);
  group.add(hingeBar);
  return { group, loaded };
}

/** 알맹이 디스크 하나 (바닥 가운데가 원점, 위 +z). `face`는 위로 보이는 면. 사진을 다 칠하면 `loaded`가 풀린다 */
function createDisc(art: Art, face: 'label' | 'data', photo?: DiscPhoto): { group: Node; loaded: Promise<void> } {
  const { discRadius: r, discThickness: t, holeRadius: hole, hubRadius: hub } = DISCS;
  const group = new Node();
  const segments = 96;

  // 옆면 (구멍 둘레는 생략: 너무 얇아 보이지 않는다)
  const edge = new Mesh(
    cylinderGeometry({ radiusTop: r, radiusBottom: r, height: t, radialSegments: segments, heightSegments: 1, openEnded: true }),
    pbr({ color: 0xd8dadc, roughness: 0.3, wear: 'plasticGlossy' }),
  );
  edge.setRotation(Math.PI / 2, 0, 0);
  edge.setPosition(0, 0, t / 2);
  edge.castShadow = true;
  group.add(edge);

  // 위·아래 면: 구멍 뚫린 고리. 투명 허브는 옅은 회색 플라스틱
  const silver = pbr({ map: texture(drawDataSide(DISCS.pixels)), metallic: 0.35, roughness: 0.2, wear: 'plasticGlossy' });
  const hubMaterial = pbr({ color: 0x9aa0a6, roughness: 0.2, opacity: 0.55, wear: 'plasticGlossy' });
  const label = face === 'label' ? texture(drawLabel(art, DISCS.pixels)) : undefined;
  const loaded = label && photo ? paintPhoto(label, photo) : Promise.resolve();
  const top = new Mesh(
    ringGeometry({ innerRadius: hub, outerRadius: r, thetaSegments: segments, phiSegments: 1 }),
    label ? pbr({ map: label, roughness: 0.45, wear: 'paper' }) : silver,
  );
  top.setPosition(0, 0, t);
  top.castShadow = true;
  group.add(top);
  const topHub = new Mesh(ringGeometry({ innerRadius: hole, outerRadius: hub, thetaSegments: segments, phiSegments: 1 }), hubMaterial);
  topHub.setPosition(0, 0, t);
  group.add(topHub);
  const bottom = new Mesh(ringGeometry({ innerRadius: hole, outerRadius: r, thetaSegments: segments, phiSegments: 1 }), silver);
  bottom.setRotation(Math.PI, 0, 0);
  group.add(bottom);
  return { group, loaded };
}

/** 디스크 무더기 scene 노드 (책상 판 위 `floorZ`에 놓는다). `pieces`는 케이스·디스크 하나씩 (`place`가 자리를 바꾼다) */
export interface DiscsNodes {
  readonly root: Node;
  readonly pieces: readonly Node[];
  /** 라벨 사진을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 무더기 가운데와 잡지·게임기 자리로 다시 떨어뜨려 쌓는다 (편집기에서 옮길 때). 메시는 그대로 두고 자리만 바꾼다 */
  place(center: DeskPlacement, magazine: DeskPlacement, handheld?: DeskPlacement): void;
}

export function discsNodes(floorZ: number): DiscsNodes {
  const root = new Node('discs');
  root.setPosition(0, 0, floorZ);
  const loads: Promise<void>[] = [];
  const pieces = PIECES.map((piece) => {
    const made = piece.kind === 'case' ? createCase(piece.art, piece.photo) : createDisc(piece.art, piece.face, piece.photo);
    loads.push(made.loaded);
    root.add(made.group);
    return made.group;
  });
  const place = (center: DeskPlacement, magazine: DeskPlacement, handheld?: DeskPlacement) => {
    const [, , , size = 1, lift = 0] = center;
    dropPile(discPileItems(center), pileSupports(magazine, handheld)).forEach((pose, i) => {
      const piece = pieces[i];
      piece.setScale(size, size, size);
      // 바닥 평면 z = c + slopeU·u + slopeV·v 의 법선으로 눕힌 뒤 돌린다
      const length = Math.hypot(pose.slopeU, pose.slopeV, 1);
      const tilt = quatFromUnitVectors([0, 0, 1], [-pose.slopeU / length, -pose.slopeV / length, 1 / length]);
      piece.setQuaternion(quatMultiply(quatFromAxisAngle([0, 0, 1], pose.turn), tilt));
      piece.setPosition(pose.x, pose.y, pose.z + lift);
    });
  };
  return { root, pieces, loaded: Promise.all(loads).then(() => undefined), place };
}
