import { type BufferGeometry, BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, Quaternion, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PbrMaterial } from './pbr';
import { ROOM_BOOST } from './materials';
import { wear } from './wear';
import { paletteAtlas, paletteMaterial, type PaletteMaps } from './paletteAtlas';

/**
 * 책상 위 필기도구 (2026-12-13 사용자 요청: 연필·펜·지우개 같은 필기도구와 연필꽂이를 책상 위에).
 * 연필꽂이(빛바랜 청록 도자기 컵에 노란 연필 둘, 빨강·파랑 색연필, 흰 육각 볼펜, 남색 뚜껑 펜), 눕혀 둔 쓰던 연필 한 자루,
 * 종이 띠를 두른 흰 지우개. 리소스 없음, 상표·글자 없음.
 *
 * 그리기를 줄이려고 세 소품 모두 작은 팔레트 그림 한 장(`PALETTE`, 칸마다 색·거칠기·금속성)을 같은 재질로 쓰고, 부품의 uv를 칸 가운데로 찍는다.
 * 그래서 소품마다 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 바닥 가운데, x 오른쪽, y 뒤, z 위.
 */
export const STATIONERY = {
  /** 연필꽂이: 바닥·윗 바깥 반지름(위가 조금 넓다, 지름 약 7.5cm), 높이(약 9cm), 벽·바닥 두께, 입술 아래 크림색 띠(아래·위 높이) */
  cup: { bottom: 0.4, top: 0.43, height: 1.0, wall: 0.035, base: 0.08, band: [0.8, 0.85] as const },
  /** 연필: 길이(약 17.5cm), 몸통 외접 반지름(육각, 맞모서리 약 7.5mm), 깎은 나무 길이, 심 길이, 쇠 띠·지우개 길이 */
  pencil: { length: 1.94, radius: 0.042, cone: 0.17, lead: 0.05, ferrule: 0.12, eraser: 0.1 },
  /** 눕혀 둔 쓰던 연필의 길이 (약 14cm) */
  loosePencil: 1.55,
  /** 볼펜 (약 13cm) */
  pen: { length: 1.47, radius: 0.042 },
  /** 지우개: 가로·세로·높이 (약 4.5 × 2.2 × 1.1cm), 종이 띠 너비 */
  eraser: { width: 0.5, depth: 0.24, height: 0.12, sleeve: 0.3 },
  /** 방 빛(환경 맵)을 더 받는 배율 (탁상 시계와 같은 꾀) */
  roomBoost: ROOM_BOOST.stationery,
} as const;

/**
 * 팔레트 칸: sRGB 색, 거칠기, 금속성. 그림은 4 × 4 칸이고 차례대로 왼쪽 위에서 오른쪽으로 채운다.
 * 칸 하나가 픽셀 하나이고 가장 가까운 픽셀로 읽어(`NearestFilter`) 칸끼리 섞이지 않는다.
 */
const PALETTE = {
  yellow: { color: 0xe9b43a, roughness: 0.35, metal: 0 },
  wood: { color: 0xe2bc8c, roughness: 0.8, metal: 0 },
  lead: { color: 0x3b3a3f, roughness: 0.35, metal: 0.4 },
  ferrule: { color: 0xc9c0ab, roughness: 0.3, metal: 1 },
  pink: { color: 0xe59b98, roughness: 0.85, metal: 0 },
  red: { color: 0xc8433a, roughness: 0.4, metal: 0 },
  blue: { color: 0x2f5f9e, roughness: 0.4, metal: 0 },
  white: { color: 0xf1ede3, roughness: 0.3, metal: 0 },
  black: { color: 0x26252a, roughness: 0.35, metal: 0 },
  navy: { color: 0x253a63, roughness: 0.35, metal: 0 },
  cupGlaze: { color: 0x5d9a93, roughness: 0.25, metal: 0 },
  cupCream: { color: 0xefe4cc, roughness: 0.3, metal: 0 },
  rubber: { color: 0xf4f1ea, roughness: 0.9, metal: 0 },
  sleeve: { color: 0x3d6db5, roughness: 0.7, metal: 0 },
  sleeveBand: { color: 0xf2efe6, roughness: 0.7, metal: 0 },
  steel: { color: 0xb8bcc2, roughness: 0.25, metal: 1 },
} as const;

export type Swatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 4);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function swatchUv(swatch: Swatch): [number, number] {
  return ATLAS.uv(swatch);
}

/** 지오메트리의 모든 uv를 한 칸으로 찍는다 */
const paint = ATLAS.paint;

// ---- 막대 (연필·펜): +z를 따라 뒤 끝(z 0)에서 앞 끝(z 길이)까지 부품을 잇는다 ----

/** 막대 한 토막: 길이, 뒤·앞 반지름, 둘레 면 수 (6이면 육각이라 면마다 평평하게 비춘다), 칸 */
interface Segment {
  readonly length: number;
  readonly from: number;
  readonly to: number;
  readonly sides: number;
  readonly swatch: Swatch;
}

function stick(segments: readonly Segment[]): BufferGeometry {
  const parts: BufferGeometry[] = [];
  let z = 0;
  for (const s of segments) {
    // 원기둥은 +y가 위(radiusTop)라 x로 눕혀 +z를 앞으로 한다
    const part = new CylinderGeometry(Math.max(s.to, 0.0005), Math.max(s.from, 0.0005), s.length, s.sides);
    part.rotateX(Math.PI / 2);
    part.translate(0, 0, z + s.length / 2);
    const flat = part.toNonIndexed();
    part.dispose();
    if (s.sides <= 6) flat.computeVertexNormals();
    parts.push(paint(flat, s.swatch));
    z += s.length;
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 막대 종류. `pencil`은 뒤에 지우개, `redBlue`는 양쪽을 깎은 빨강·파랑 색연필 */
export type StickKind = 'pencil' | 'redBlue' | 'pen' | 'cappedPen';

/** 막대 길이 (뒤 끝에서 앞 끝까지) */
export function stickLength(kind: StickKind, length?: number): number {
  return stickGeometrySegments(kind, length).reduce((sum, s) => sum + s.length, 0);
}

function stickGeometrySegments(kind: StickKind, length?: number): Segment[] {
  const { radius: r, cone, lead, ferrule, eraser } = STATIONERY.pencil;
  const total = length ?? STATIONERY.pencil.length;
  const leadR = 0.014;
  switch (kind) {
    case 'pencil':
      return [
        { length: eraser, from: 0.034, to: 0.035, sides: 10, swatch: 'pink' },
        { length: ferrule, from: 0.038, to: 0.038, sides: 10, swatch: 'ferrule' },
        { length: total - eraser - ferrule - cone - lead, from: r, to: r, sides: 6, swatch: 'yellow' },
        { length: cone, from: r, to: leadR, sides: 6, swatch: 'wood' },
        { length: lead, from: leadR, to: 0.002, sides: 6, swatch: 'lead' },
      ];
    case 'redBlue': {
      const body = (total - 2 * (cone + lead)) / 2;
      return [
        { length: lead, from: 0.002, to: leadR, sides: 6, swatch: 'blue' },
        { length: cone, from: leadR, to: r, sides: 6, swatch: 'wood' },
        { length: body, from: r, to: r, sides: 6, swatch: 'blue' },
        { length: body, from: r, to: r, sides: 6, swatch: 'red' },
        { length: cone, from: r, to: leadR, sides: 6, swatch: 'wood' },
        { length: lead, from: leadR, to: 0.002, sides: 6, swatch: 'red' },
      ];
    }
    case 'pen': {
      // 흰 육각 몸통에 검은 끝 마개와 검은 원뿔 앞, 쇠 촉
      const { length: L, radius: pr } = STATIONERY.pen;
      return [
        { length: 0.1, from: 0.036, to: 0.038, sides: 10, swatch: 'black' },
        { length: L - 0.1 - 0.2 - 0.05, from: pr, to: pr, sides: 6, swatch: 'white' },
        { length: 0.2, from: pr, to: 0.018, sides: 12, swatch: 'black' },
        { length: 0.05, from: 0.012, to: 0.004, sides: 8, swatch: 'steel' },
      ];
    }
    case 'cappedPen':
      // 파란 둥근 몸통에 남색 뚜껑을 씌웠다 (클립은 `cappedPenClip`)
      return [
        { length: 0.06, from: 0.03, to: 0.04, sides: 12, swatch: 'navy' },
        { length: 0.92, from: 0.045, to: 0.045, sides: 12, swatch: 'blue' },
        { length: 0.48, from: 0.05, to: 0.05, sides: 12, swatch: 'navy' },
        { length: 0.06, from: 0.05, to: 0.03, sides: 12, swatch: 'navy' },
      ];
  }
}

/** 막대 지오메트리 (+z로 뒤 끝 0에서 앞 끝까지). 뚜껑 펜은 뚜껑 옆에 쇠 클립을 붙인다 */
export function stickGeometry(kind: StickKind, length?: number): BufferGeometry {
  const body = stick(stickGeometrySegments(kind, length));
  if (kind !== 'cappedPen') return body;
  const total = stickLength(kind);
  const clip = paint(new BoxGeometry(0.03, 0.02, 0.38), 'steel').toNonIndexed();
  clip.translate(0, 0.062, total - 0.24);
  const merged = mergeGeometries([body, clip]);
  body.dispose();
  clip.dispose();
  return merged;
}

// ---- 연필꽂이 ----

/** 연필꽂이 바깥 반지름 (바닥에서 `z` 높이): 위가 조금 넓다 */
export function cupOuter(z: number): number {
  const { bottom, top, height } = STATIONERY.cup;
  return bottom + ((top - bottom) * Math.min(Math.max(z, 0), height)) / height;
}

/**
 * 연필꽂이 옆 윤곽 (반지름, 높이)과 점마다의 칸. 바깥 바닥 가운데에서 바깥 벽, 둥근 입술을 넘어 안 벽을 내려와 안 바닥까지.
 * 칸이 바뀌는 곳은 같은 자리에 아주 조금(0.002) 띄운 점을 하나 더 두어 칸이 섞이는 면이 생기지 않게 한다.
 */
export function cupProfile(): { points: Vector2[]; swatches: Swatch[] } {
  const { height: h, wall, base, band } = STATIONERY.cup;
  const points: Vector2[] = [];
  const swatches: Swatch[] = [];
  const add = (x: number, z: number, swatch: Swatch) => {
    points.push(new Vector2(x, z));
    swatches.push(swatch);
  };
  const top = h - wall / 2;
  // 바닥: 가장자리를 조금 깎은 평평한 바닥
  add(0, 0, 'cupGlaze');
  add(cupOuter(0) - 0.03, 0, 'cupGlaze');
  add(cupOuter(0.02), 0.02, 'cupGlaze');
  // 바깥 벽: 띠 아래 청록, 크림색 띠, 띠 위 청록
  const wallTo = (from: number, to: number, swatch: Swatch, steps: number) => {
    for (let i = 1; i <= steps; i++) {
      const z = from + ((to - from) * i) / steps;
      add(cupOuter(z), z, swatch);
    }
  };
  wallTo(0.02, band[0], 'cupGlaze', 6);
  add(cupOuter(band[0] + 0.002), band[0] + 0.002, 'cupCream');
  wallTo(band[0] + 0.002, band[1], 'cupCream', 1);
  add(cupOuter(band[1] + 0.002), band[1] + 0.002, 'cupGlaze');
  wallTo(band[1] + 0.002, top, 'cupGlaze', 2);
  // 둥근 입술 (바깥 → 안, 위는 크림색)
  const rim = cupOuter(top) - wall / 2;
  add(cupOuter(top), top + 0.002, 'cupCream');
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    add(rim + (Math.cos(a) * wall) / 2, top + (Math.sin(a) * wall) / 2, 'cupCream');
  }
  // 안 벽을 내려와 바닥 위까지
  for (let i = 0; i <= 6; i++) {
    const z = top - ((top - base - 0.03) * i) / 6;
    add(cupOuter(z) - wall, z, 'cupCream');
  }
  add(cupOuter(base) - wall - 0.03, base, 'cupCream');
  add(0, base, 'cupCream');
  return { points, swatches };
}

/** 연필꽂이 안 막대 하나: 종류, 바닥 닿는 자리(가운데에서 반지름·각), 기대는 쪽 각, 앞 끝(촉)을 아래로 꽂았는지, 제 축 둘레 돌림 */
interface CupItem {
  readonly kind: StickKind;
  readonly baseRadius: number;
  readonly baseAngle: number;
  readonly lean: number;
  readonly tipDown: boolean;
  readonly spin: number;
}

/**
 * 연필꽂이 안 막대들. 바닥 닿는 점은 기대는 쪽에서 조금 비낀 쪽에 있어 막대가 15~20°쯤 기운다 (가운데를 가로지르면 30° 가까이 눕는다).
 * 기대는 쪽은 고루 퍼지고, 앞쪽(카메라 쪽, 돌림 0에서 −y·+x)에 연필 촉과 뚜껑 펜을 둔다.
 */
export const CUP_ITEMS: readonly CupItem[] = [
  { kind: 'pencil', baseRadius: 0.09, baseAngle: -0.4, lean: -0.95, tipDown: false, spin: 0.3 },
  { kind: 'pen', baseRadius: 0.1, baseAngle: 2.1, lean: 1.6, tipDown: true, spin: 0 },
  { kind: 'redBlue', baseRadius: 0.08, baseAngle: 3.9, lean: 3.4, tipDown: false, spin: 1.1 },
  { kind: 'cappedPen', baseRadius: 0.1, baseAngle: 5.3, lean: 4.6, tipDown: false, spin: 2.2 },
  { kind: 'pencil', baseRadius: 0.1, baseAngle: 0.9, lean: 0.45, tipDown: true, spin: 0.9 },
];

/** 막대가 기대는 입술 안쪽 반지름 (막대 반지름만큼 안) */
const leanRadius = (kind: StickKind) => cupOuter(STATIONERY.cup.height) - STATIONERY.cup.wall - (kind === 'cappedPen' ? 0.05 : 0.043);

/** 연필꽂이 안 막대의 축: 바닥에 닿는 점과 축 방향 (단위 벡터) */
export function cupItemAxis(item: CupItem): { base: Vector3; direction: Vector3 } {
  const { height, base: floor } = STATIONERY.cup;
  const base = new Vector3(Math.cos(item.baseAngle) * item.baseRadius, Math.sin(item.baseAngle) * item.baseRadius, floor);
  const rest = new Vector3(Math.cos(item.lean) * leanRadius(item.kind), Math.sin(item.lean) * leanRadius(item.kind), height);
  return { base, direction: rest.sub(base).normalize() };
}

/** 연필꽂이 몸통과 안의 막대들을 한 지오메트리로 (uv는 팔레트 칸) */
export function pencilCupGeometry(): BufferGeometry {
  const { points, swatches } = cupProfile();
  const body = new LatheGeometry(points, 32);
  const uv = body.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = swatchUv(swatches[i % points.length]);
    uv.setXY(i, u, v);
  }
  // 돌림 축(y)을 z로 세운다
  body.rotateX(Math.PI / 2);
  const parts: BufferGeometry[] = [body.toNonIndexed()];
  body.dispose();

  const zAxis = new Vector3(0, 0, 1);
  const turn = new Quaternion();
  for (const item of CUP_ITEMS) {
    const geometry = stickGeometry(item.kind);
    geometry.rotateZ(item.spin);
    if (item.tipDown) {
      // 앞 끝을 아래(z 0)로 뒤집는다
      geometry.rotateX(Math.PI);
      geometry.translate(0, 0, stickLength(item.kind));
    }
    const { base, direction } = cupItemAxis(item);
    geometry.applyQuaternion(turn.setFromUnitVectors(zAxis, direction));
    geometry.translate(base.x, base.y, base.z);
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

// ---- 눕혀 둔 연필, 지우개 ----

/** 책상에 눕힌 연필: 길이 방향이 x(촉이 +x), 육각 면 하나가 책상(z 0)에 닿고, 가운데가 원점이다 */
export function loosePencilGeometry(): BufferGeometry {
  const geometry = stickGeometry('pencil', STATIONERY.loosePencil);
  // +z 막대를 x로 눕힌다(촉이 +x). 육각 원기둥은 꼭짓점이 ±y에 있어 눕히면 면 하나가 아래(−z)로 온다
  geometry.rotateY(Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  geometry.translate(-(box.min.x + box.max.x) / 2, 0, -box.min.z);
  return geometry;
}

/** 흰 지우개와 가운데를 두른 파란 종이 띠 (띠 가운데에 크림색 줄). 바닥 가운데가 원점, 긴 쪽이 x다 */
export function eraserGeometry(): BufferGeometry {
  const { width, depth, height, sleeve } = STATIONERY.eraser;
  const block = paint(new RoundedBoxGeometry(width, depth, height, 2, 0.025), 'rubber').toNonIndexed();
  block.translate(0, 0, height / 2);
  // 종이 띠는 지우개를 조금 감싸 바깥에 있고, 줄은 띠보다 조금 더 바깥이다 (밑면도 감싼다)
  const paper = paint(new BoxGeometry(sleeve, depth + 0.008, height + 0.008), 'sleeve').toNonIndexed();
  paper.translate(0.04, 0, height / 2);
  const stripe = paint(new BoxGeometry(0.04, depth + 0.012, height + 0.012), 'sleeveBand').toNonIndexed();
  stripe.translate(0.04, 0, height / 2);
  const merged = mergeGeometries([block, paper, stripe]);
  // 줄이 밑면 아래로 가장 많이(0.006) 나오므로 그만큼 올려 바닥(z 0)에 닿게 한다
  merged.translate(0, 0, 0.006);
  block.dispose();
  paper.dispose();
  stripe.dispose();
  return merged;
}

// ---- 재질 ----

let palette: PaletteMaps | null = null;

/**
 * 세 소품의 재질: 팔레트 색 그림과 거칠기·금속성 그림 (glTF 규약: 초록 거칠기, 파랑 금속성). 그림은 함께 쓰고 재질은 소품마다 만든다
 * (추상화 보기가 소품마다 재질을 갈아 끼우고 버린다). 셰이더 프로그램은 같아 three.js가 한 번만 만든다.
 */
function stationeryMaterial(): PbrMaterial {
  palette ??= ATLAS.maps();
  return paletteMaterial(palette, wear('stationery'), STATIONERY.roomBoost);
}

export interface DeskStationery {
  readonly group: Group;
}

function single(name: string, geometry: BufferGeometry): DeskStationery {
  const group = new Group();
  group.name = name;
  const mesh = new Mesh(geometry, stationeryMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return { group };
}

/** 연필과 펜을 꽂은 연필꽂이. 원점은 컵 바닥 가운데 */
export const createPencilCup = (): DeskStationery => single('pencilCup', pencilCupGeometry());

/** 책상에 눕혀 둔 쓰던 연필. 원점은 연필 가운데 밑, 돌림 0이면 촉이 +x(오른쪽) */
export const createLoosePencil = (): DeskStationery => single('pencil', loosePencilGeometry());

/** 종이 띠를 두른 흰 지우개. 원점은 바닥 가운데, 돌림 0이면 긴 쪽이 x */
export const createEraser = (): DeskStationery => single('eraser', eraserGeometry());
