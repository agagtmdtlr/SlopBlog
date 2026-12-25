import { Geometry, boxGeometry, circleGeometry, latheGeometry, mergeGeometries, sphereGeometry, torusGeometry } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { atlasBox, atlasFace, type AtlasRect, type BoxFaces } from './atlasBox';
import { hangingPlantGeometry, plantMaterial, type PlantShape } from './hangingPlant';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';
import { wallHeadphonesMesh } from './pegboard';
import { finishMaterial, textureOf } from './studentDesk';
import { clockHands } from './wallClock';
import { shadeMesh, type ShadeBox } from './windowWallShade';
import { WALL_ART, WALL_ART_CELLS, drawWallArt, type WallArtCell } from './windowWallArt';

/**
 * 창문 아래 벽 꾸밈 (2026-12-25 사용자 요청: "창문아래 벽쪽은 심심해서 해당 이미지처럼 꾸미는걸로 개선하고 싶어", 보내 준 이미지).
 * - 콜라주(`wallCollageNode`): 액자, 테이프로 붙인 포스터, 즉석 사진, 레코드판과 재킷이 벽을 빽빽하게 채운다
 * - 레코드 선반(`recordShelfNode`): 늘어지는 화분, 반쯤 나온 레코드와 재킷, 카세트, 놋쇠 꽃병 둘
 * - 책 선반(`bookShelfNode`): 작은 화분, 바랜 책, 잡지 더미 위 탁상시계, 도자기 토끼와 새, 얇은 책 묶음
 * 헤드폰은 타공판의 것(`pegboard.ts`), 꼬마전구 줄과 사진 셋은 `stringLights.ts`다. 그림은 아틀라스 한 장(`windowWallArt.ts`). 리소스 없음, 상표 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: 창 벽(`windowWall`)에 놓이고 x는 벽을 볼 때 오른쪽(판 y), y는 책상 윗면에서 잰 높이, z는 벽에서 방 쪽.
 * 그리기: 종이·나무·책은 모두 `artMaterial` 하나, 작은 물건은 팔레트 하나, 잎은 화분과 함께 쓰는 재질이라 묶음 셋에 시곗바늘 하나다.
 */
export const WINDOW_WALL = {
  /** 콜라주 원점 (창 벽 좌표). 아래 자리들은 벽 좌표로 적고 이것을 뺀다 */
  origin: [-9.5, -3.5] as const,
  /** 액자: 나무 테 폭·두께, 대지 폭, 대지와 그림의 깊이 */
  frame: { bar: 0.09, depth: 0.14, mat: 0.085, sheet: 0.05, art: 0.058 },
  /** 벽에 붙인 종이: 벽에서 띄운 거리, 장마다 더 띄우는 거리(겹쳐도 깜박이지 않게), 들뜬 모서리 높이 */
  paper: { gap: 0.012, layer: 0.0016, curl: 0.05 },
  /** 레코드판 (벽에 건 것): 벽에서 띄운 거리 */
  recordGap: 0.03,
  /** 테이프 조각 크기 */
  tape: [0.1, 0.16] as const,
  /** 선반 판: 두께, 깊이 */
  board: 0.2,
  depth: 1.1,
  /** 종이 거칠기, 방 빛 배율 */
  roughness: 0.6,
  fill: 5.4,
  /** 작은 물건의 방 빛 배율 */
  itemFill: 3,
} as const;

/** 벽에 붙는 네모 하나: 그림 칸, 가운데 (창 벽 좌표), 그림 폭, 기운 각. 높이는 칸 비율이 정한다 */
export interface WallPiece {
  readonly cell: WallArtCell;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly turn: number;
  readonly tape?: 'tape' | 'tapeAmber';
}
const piece = (cell: WallArtCell, x: number, y: number, width: number, turn: number, tape?: WallPiece['tape']): WallPiece => ({ cell, x, y, width, turn, tape });

/** 액자 (폭은 그림만) */
export const WALL_FRAMES: readonly WallPiece[] = [
  piece('ladder', -12.66, 0.3, 0.98, 0.01),
  piece('guitarSun', -7.3, -1.64, 1.08, -0.012),
  piece('cactus', -5.84, -1.53, 0.78, 0.012),
  piece('dancers', -7.32, -3.62, 1.0, 0.014),
  piece('van', -5.86, -3.25, 1.05, -0.01),
  piece('volcano', -9.7, -4.2, 0.98, -0.014),
  piece('pajamas', -14.2, -3.72, 0.85, 0.016),
  piece('bassist', -10.9, -6.75, 0.92, 0.012),
];

/** 테이프로 붙인 포스터·재킷·사진 (뒤의 것이 위에 온다) */
export const WALL_PAPERS: readonly WallPiece[] = [
  piece('moth', -12.52, 1.95, 0.9, 0.02, 'tape'),
  piece('teapot', -13.98, 0.42, 0.9, -0.02),
  piece('fish', -11.34, -0.72, 0.6, 0.03, 'tape'),
  piece('mushroom', -12.28, -1.22, 0.76, -0.02, 'tape'),
  piece('band', -13.32, -1.2, 1.05, 0.025),
  piece('longHair', -7.6, -5.6, 1.18, 0.012),
  piece('mandala', -6.5, -5.08, 0.84, 0.02, 'tapeAmber'),
  piece('newsprint', -5.55, -5.02, 0.78, -0.02, 'tape'),
  piece('owl', -6.48, -6.5, 0.92, -0.014),
  piece('whale', -5.42, -6.3, 0.8, 0.02, 'tape'),
  piece('balladeer', -9.8, -5.86, 0.85, 0.016, 'tape'),
  piece('faces', -8.77, -5.77, 1.13, -0.03),
  piece('afro', -12.1, -6.18, 0.8, -0.018),
  piece('accordion', -14.56, -6.7, 0.92, 0.02),
  piece('sleeveKraft', -8.89, -7.16, 1.16, 0.025),
  piece('sleevePale', -13.48, -7.34, 1.16, -0.03),
  piece('meadow', -14.5, -5.52, 0.8, 0.05),
  piece('friends', -13.64, -2.2, 0.54, 0.04, 'tape'),
  piece('toadstool', -13.28, -3.02, 0.56, -0.05, 'tape'),
  piece('hug', -8.73, -3.86, 0.5, 0.05, 'tapeAmber'),
  piece('stage', -8.25, -3.78, 0.5, -0.02, 'tapeAmber'),
  piece('campfire', -8.47, -4.66, 0.5, 0.015, 'tapeAmber'),
  piece('lake', -7.95, -6.95, 0.5, 0.05, 'tapeAmber'),
  piece('redMoon', -7.34, -6.93, 0.5, -0.03, 'tapeAmber'),
  piece('portrait', -12.86, -6.08, 0.52, -0.05, 'tape'),
  piece('busker', -13.6, -6.12, 0.54, 0.06),
  piece('cat', -5.5, -7.32, 0.52, -0.04, 'tape'),
  piece('tent', -4.95, -1.75, 0.5, 0.05, 'tape'),
  piece('duskBeach', -4.88, -2.8, 0.5, -0.04, 'tape'),
];

/** 벽에 건 레코드판: 칸, 가운데, 반지름 */
export const WALL_RECORDS: readonly { readonly cell: WallArtCell; readonly x: number; readonly y: number; readonly radius: number; readonly turn: number }[] = [
  { cell: 'recordRed', x: -12.24, y: -7.5, radius: 0.7, turn: 0.4 },
  { cell: 'recordCream', x: -10.2, y: -7.3, radius: 0.7, turn: -0.5 },
];

/** 그림 높이 (칸 비율) */
export const pieceHeight = ({ cell, width }: Pick<WallPiece, 'cell' | 'width'>): number => (width * WALL_ART_CELLS[cell].h) / WALL_ART_CELLS[cell].w;

/** 액자 바깥 크기 */
export function wallFrameSize(frame: WallPiece): { readonly width: number; readonly height: number } {
  const around = 2 * (WINDOW_WALL.frame.bar + WINDOW_WALL.frame.mat);
  return { width: frame.width + around, height: pieceHeight(frame) + around };
}

// ---- 재질 ----

let art: Material | null = null;
/** 아틀라스를 입힌 재질 (처음 쓸 때 그린다). 콜라주와 두 선반이 함께 쓴다 */
const artMaterial = (): Material =>
  (art ??= finishMaterial({ map: textureOf(drawWallArt()), roughness: WINDOW_WALL.roughness, surface: SURFACE_KINDS.paper, boost: 1, fill: WINDOW_WALL.fill }));

const ITEMS = paletteAtlas(
  {
    brass: { color: 0xe9d9a6, roughness: 0.3, metal: 0.6 },
    porcelain: { color: 0xefe6d2, roughness: 0.32, metal: 0 },
    blush: { color: 0xe2b596, roughness: 0.4, metal: 0 },
    rust: { color: 0xd8b294, roughness: 0.4, metal: 0 },
    dark: { color: 0x3a302a, roughness: 0.4, metal: 0 },
    feather: { color: 0xc9a273, roughness: 0.45, metal: 0 },
  },
  3,
);
type Tone = Parameters<typeof ITEMS.uv>[0];
let items: Material | null = null;
const itemMaterial = (): Material => (items ??= paletteSceneMaterial(ITEMS.maps(), 'ceramic', WINDOW_WALL.itemFill));

// ---- 모양 도구 ----

type Span = readonly [number, number];
const cell = (name: WallArtCell): AtlasRect => {
  // 이웃 칸이 번지지 않게 한 픽셀 안쪽만 읽는다
  const { x, y, w, h } = WALL_ART_CELLS[name];
  return { x: x + 1, y: y + 1, w: w - 2, h: h - 2 };
};

/** 그림 칸을 면마다 붙인 상자. 방 쪽(+z)이 `top`, 위(+y)가 `back`, 아래가 `front`다 (`atlasBox.ts`의 면 이름) */
const artBox = (x: Span, y: Span, z: Span, faces: BoxFaces): Geometry => atlasBox(WALL_ART, x, y, z, faces);
const sameFaces = (name: WallArtCell, but: BoxFaces = {}): BoxFaces => {
  const rect = cell(name);
  return { top: rect, front: rect, back: rect, left: rect, right: rect, ...but };
};

/** 벽을 보는 종이 한 장: 3 × 3 점, 한 모서리가 들떴다. 가운데가 원점 */
function sheet(name: WallArtCell, width: number, height: number, corner = -1, curl = 0): Geometry {
  const rect = cell(name);
  const [u0, u1] = [rect.x / WALL_ART.width, (rect.x + rect.w) / WALL_ART.width];
  const [v0, v1] = [1 - (rect.y + rect.h) / WALL_ART.height, 1 - rect.y / WALL_ART.height];
  const positions: number[] = [];
  const uvs: number[] = [];
  const point = (i: number, j: number) => {
    positions.push((i / 2 - 0.5) * width, (j / 2 - 0.5) * height, corner >= 0 && i === (corner % 2) * 2 && j === (corner >> 1) * 2 ? curl : 0);
    uvs.push(u0 + ((u1 - u0) * i) / 2, v0 + ((v1 - v0) * j) / 2);
  };
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) point(i + a, j + b);
  const geometry = new Geometry();
  geometry.setAttribute('position', new Float32Array(positions), 3);
  geometry.setAttribute('uv', new Float32Array(uvs), 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** 레코드판: 얇은 원판 (앞면만) */
function disc(name: WallArtCell, radius: number): Geometry {
  const geometry = circleGeometry({ radius, segments: 40 }).toNonIndexed();
  const rect = cell(name);
  const uv = geometry.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.set(i, 0, (rect.x + (0.02 + 0.96 * uv.get(i, 0)) * rect.w) / WALL_ART.width);
    uv.set(i, 1, 1 - (rect.y + (0.02 + 0.96 * (1 - uv.get(i, 1))) * rect.h) / WALL_ART.height);
  }
  uv.markChanged();
  return geometry;
}

const put = (geometry: Geometry, x: number, y: number, z: number, turn = 0): Geometry => {
  if (turn) geometry.rotateZ(turn);
  geometry.translate(x, y, z);
  return geometry;
};

// ---- 콜라주 ----

/** 액자 하나: 나무 테 넷, 대지, 그림 (가운데가 원점, 벽면이 z = 0) */
function framed(frame: WallPiece): Geometry {
  const { bar, depth, sheet: back, art: front } = WINDOW_WALL.frame;
  const { width, height } = wallFrameSize(frame);
  const [w, h] = [width / 2, height / 2];
  const wood = sameFaces('frameWood');
  const mat = atlasFace(WALL_ART, [-w + bar, -h + bar, back], [width - 2 * bar, 0, 0], [0, height - 2 * bar, 0], cell('mat'));
  const picture = sheet(frame.cell, frame.width, pieceHeight(frame));
  picture.translate(0, 0, front);
  return mergeGeometries([
    artBox([-w, w], [h - bar, h], [0, depth], wood),
    artBox([-w, w], [-h, -h + bar], [0, depth], wood),
    artBox([-w, -w + bar], [-h + bar, h - bar], [0, depth], wood),
    artBox([w - bar, w], [-h + bar, h - bar], [0, depth], wood),
    mat,
    picture,
  ]);
}

/** 벽을 채운 액자·종이·레코드판을 한 지오메트리로 (원점은 `WINDOW_WALL.origin`) */
export function wallCollageGeometry(): Geometry {
  const { origin, paper, tape, recordGap } = WINDOW_WALL;
  const rand = createRandom(1967);
  const parts: Geometry[] = WALL_FRAMES.map((frame) => put(framed(frame), frame.x, frame.y, 0, frame.turn));
  for (const { cell: name, x, y, radius, turn } of WALL_RECORDS) parts.push(put(disc(name, radius), x, y, recordGap, turn));
  WALL_PAPERS.forEach((p, i) => {
    const height = pieceHeight(p);
    const z = paper.gap + i * paper.layer;
    // 테이프가 위에 있으면 아래 모서리가, 없으면 아무 모서리나 들뜬다
    const corner = Math.floor(rand() * (p.tape ? 2 : 4));
    parts.push(put(sheet(p.cell, p.width, height, corner, paper.curl * (0.3 + rand() * 0.7)), p.x, p.y, z, p.turn));
    if (!p.tape) return;
    const strip = atlasFace(WALL_ART, [-tape[0] / 2, -tape[1] / 2, 0], [tape[0], 0, 0], [0, tape[1], 0], cell(p.tape));
    strip.rotateZ((rand() - 0.5) * 0.3);
    strip.translate((rand() - 0.5) * 0.1, height / 2, 0.006);
    parts.push(put(strip, p.x, p.y, z, p.turn));
  });
  const geometry = mergeGeometries(parts);
  geometry.translate(-origin[0], -origin[1], 0);
  return geometry;
}

/** 이 벽의 소품은 그림자를 드리우지 않는다 (그늘은 `windowWallShade.ts`가 얹는다). 조건이 같아 재질마다 정적 묶음 하나로 그려진다 */
const still = (mesh: Mesh): Mesh => {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
};
const artMesh = (geometry: Geometry, name: string): Mesh => still(new Mesh(geometry, artMaterial(), name));
const itemMesh = (geometry: Geometry, name: string): Mesh => still(new Mesh(geometry, itemMaterial(), name));
const plantMesh = (shape: PlantShape, x: number): Mesh => {
  const geometry = hangingPlantGeometry(shape);
  geometry.translate(x, 0, 0);
  return still(new Mesh(geometry, plantMaterial(), 'shelf plant'));
};

/** 벽 콜라주 (scene 노드) */
export function wallCollageNode(): Node {
  const group = new Node('wallCollage');
  group.add(shadeMesh('collage', { area: [-6, -4.8, 5.3, 6.5], z: 0.006, boxes: collageShade() }), artMesh(wallCollageGeometry(), 'wall collage'));
  return group;
}

/** 액자·종이·레코드판이 벽에 드리우는 그늘 (콜라주 좌표) */
function collageShade(): ShadeBox[] {
  const [ox, oy] = WINDOW_WALL.origin;
  return [
    ...WALL_PAPERS.map((p): ShadeBox => ({ x: p.x - ox, y: p.y - oy, width: p.width, height: pieceHeight(p), turn: p.turn, strength: 0.55, spread: 0.6 })),
    ...WALL_RECORDS.map((p): ShadeBox => ({ x: p.x - ox, y: p.y - oy, width: p.radius * 1.7, height: p.radius * 1.7, strength: 0.7, spread: 0.9 })),
    ...WALL_FRAMES.map((f): ShadeBox => ({ x: f.x - ox, y: f.y - oy, ...wallFrameSize(f), turn: f.turn, strength: 0.95 })),
  ];
}

// ---- 헤드폰 ----

/** 벽에 건 헤드폰과 그 뒤 그늘 (scene 노드, 모양은 `pegboard.ts`) */
export function wallHeadphonesNode(): Node {
  const group = new Node('wallHeadphones');
  const boxes: ShadeBox[] = [
    { x: 0, y: -0.2, width: 0.7, height: 0.3, strength: 0.6 },
    { x: -0.4, y: -0.6, width: 0.4, height: 0.5, strength: 0.75 },
    { x: 0.4, y: -0.6, width: 0.4, height: 0.5, strength: 0.75 },
    { x: 0, y: -0.95, width: 0.6, height: 0.14, strength: 0.5 },
  ];
  group.add(shadeMesh('headphones', { area: [-0.95, -1.45, 0.95, 0.35], z: 0.008, boxes }), still(wallHeadphonesMesh()));
  return group;
}

// ---- 레코드 선반 ----

/** 레코드 선반: 길이, 화분 자리와 모양, 재킷·레코드·카세트·꽃병 자리 (원점은 선반 윗면 가운데 벽면) */
export const RECORD_SHELF = {
  length: 3.55,
  plantX: -1.12,
  plant: {
    pot: { bottom: 0.32, top: 0.44, height: 0.62, rim: 0.12, out: 0.6 },
    crown: 26,
    vines: [[0.75, 1.3], [1.15, 2.55], [1.55, 1.7], [2.05, 2.2], [2.75, 1.5]],
    spacing: 0.3,
    leaf: [0.4, 0.27],
    seed: 77,
    tones: 'dusky',
    ledge: WINDOW_WALL.depth,
  } satisfies PlantShape as PlantShape,
  /** 재킷: 가운데 x, 한 변, 아래 끝과 위 끝이 벽에서 나온 거리 */
  album: { x: 0.3, size: 1.14, foot: 0.42, lean: 0.12 },
  record: { x: 0.92, radius: 0.53 },
  cassettes: { x: 0.42, z: 0.8, size: [0.62, 0.13, 0.4] as const },
  vases: [[1.18, 0.78, 0.8], [1.45, 0.52, 1]] as const,
} as const;

/** 선반 판 (윗면이 y = 0) */
const shelfBoard = (length: number): Geometry => artBox([-length / 2, length / 2], [-WINDOW_WALL.board, 0], [0, WINDOW_WALL.depth], sameFaces('shelfWood'));

/** 벽에 기댄 것: 아래 끝이 z `foot`, 높이 `size`인 위 끝이 z `lean`에 온다 */
function leaned(geometry: Geometry, size: number, foot: number, lean: number): Geometry {
  geometry.rotateX(-Math.asin((foot - lean) / size));
  geometry.translate(0, 0, foot);
  return geometry;
}

export function recordShelfGeometry(): Geometry {
  const { length, album, record, cassettes } = RECORD_SHELF;
  const s = album.size;
  // 재킷 뒤로 다른 재킷 두 장의 가장자리가 조금 보인다
  const sleeves = mergeGeometries([
    artBox([-s / 2, s / 2], [0, s], [-0.03, 0], sameFaces('pages', { top: cell('album') })),
    artBox([-s / 2 - 0.03, s / 2 - 0.03], [0.01, s + 0.03], [-0.07, -0.04], sameFaces('cover7')),
    artBox([-s / 2 + 0.02, s / 2 + 0.02], [0, s + 0.015], [-0.1, -0.08], sameFaces('cover8')),
  ]);
  const vinyl = disc('recordOrange', record.radius);
  vinyl.translate(record.x - album.x, record.radius + 0.02, -0.036);
  const leaning = leaned(mergeGeometries([sleeves, vinyl]), s, album.foot, album.lean);
  leaning.translate(album.x, 0, 0);
  const [cw, ch, cd] = cassettes.size;
  const side = cell('cassetteSide');
  const tapes = [0, 1].map((i) => {
    const box = artBox([-cw / 2, cw / 2], [0, ch], [-cd / 2, cd / 2], sameFaces('cassetteSide', { back: cell('cassette'), top: side }));
    box.rotateY(i ? -0.24 : 0.1);
    box.translate(cassettes.x + i * 0.03, i * (ch + 0.002), cassettes.z);
    return box;
  });
  return mergeGeometries([shelfBoard(length), leaning, ...tapes]);
}

/** 놋쇠 꽃병 하나 (돌려 깎은 모양, 손잡이) */
function vase(scale: number): Geometry[] {
  const body = latheGeometry({ points: [[0, 0], [0.13, 0], [0.12, 0.02], [0.2, 0.1], [0.21, 0.16], [0.13, 0.25], [0.055, 0.31], [0.05, 0.37], [0.1, 0.43], [0.085, 0.43], [0.03, 0.37]], segments: 18 });
  const handle = torusGeometry({ radius: 0.075, tube: 0.014, radialSegments: 5, tubularSegments: 14, arc: Math.PI * 1.2 });
  handle.rotateZ(-Math.PI * 0.55);
  handle.translate(0.09, 0.32, 0);
  return [body, handle].map((g) => {
    g.scale(scale, scale, scale);
    return ITEMS.paintFlat(g, 'brass');
  });
}

export function recordShelfItems(): Geometry {
  return mergeGeometries(RECORD_SHELF.vases.flatMap(([x, z, scale]) => vase(scale).map((g) => put(g, x, 0, z))));
}

/** 선반 그늘: 판 바로 밑이 가장 짙고, 화분과 세운 물건 뒤도 어둡다. 벽에 붙은 종이보다 앞, 액자 테보다 뒤에 얹는다 */
const SHELF_SHADE_Z = 0.075;
const shelfShade = (length: number, things: readonly ShadeBox[]): { area: readonly [number, number, number, number]; z: number; boxes: ShadeBox[] } => ({
  area: [-length / 2 - 0.5, -1.7, length / 2 + 0.5, 1.4],
  z: SHELF_SHADE_Z,
  boxes: [
    { x: 0, y: -0.32, width: length - 0.1, height: 0.34, strength: 0.95 },
    { x: 0, y: -0.55, width: length - 0.3, height: 0.7, strength: 0.6, spread: 2.4 },
    ...things,
  ],
});

/** 레코드 선반 (scene 노드) */
export function recordShelfNode(): Node {
  const group = new Node('recordShelf');
  const { album, plantX, length } = RECORD_SHELF;
  const shade = shelfShade(length, [
    { x: plantX, y: 0.35, width: 1.1, height: 1.1, strength: 0.75, spread: 2.2 },
    { x: album.x + 0.2, y: 0.5, width: 1.5, height: 1, strength: 0.75, spread: 1.4 },
  ]);
  group.add(shadeMesh('recordShelf', shade), artMesh(recordShelfGeometry(), 'record shelf'), itemMesh(recordShelfItems(), 'record shelf brass'), plantMesh(RECORD_SHELF.plant, RECORD_SHELF.plantX));
  return group;
}

// ---- 책 선반 ----

export const BOOK_SHELF = {
  length: 3.6,
  plantX: -1.42,
  plant: {
    pot: { bottom: 0.24, top: 0.33, height: 0.46, rim: 0.09, out: 0.68 },
    crown: 80,
    vines: [[0.4, 0.8], [0.8, 1.05], [1.15, 0.7], [1.5, 1.2], [1.85, 0.75], [2.2, 1.15], [2.6, 0.9], [3.0, 0.6]],
    spacing: 0.105,
    leaf: [0.18, 0.14],
    seed: 1212,
    tones: 'dusky',
    ledge: WINDOW_WALL.depth,
  } satisfies PlantShape as PlantShape,
  /** 세워 꽂은 책: 첫 책 왼쪽 x, 책등이 벽에서 나온 거리, [두께, 높이] (마지막 책은 왼쪽으로 기댄다) */
  books: { x: -1.02, front: 0.98, sizes: [[0.25, 1.17], [0.18, 1.12], [0.15, 1.08], [0.14, 1.06], [0.15, 1.05], [0.15, 1.0], [0.12, 1.02], [0.15, 1.06]] as const, depth: 0.76, lean: 0.22 },
  /** 눕혀 쌓은 잡지: 가운데 x·z, 폭·깊이, 두께들 */
  stack: { x: 0.84, z: 0.6, width: 0.8, depth: 0.62, layers: [0.12, 0.11, 0.14] as const },
  /** 탁상시계 (잡지 위): 한 변, 두께 */
  clock: { x: 0.74, z: 0.6, size: 0.46, depth: 0.22, turn: 0.12, hour: 0.1, minute: 0.155 },
  rabbit: [1.4, 0.72] as const,
  bird: [1.6, 0.9] as const,
  /** 오른쪽 뒤에 세운 얇은 책 묶음: 첫 책 왼쪽 x, 두께, 높이 */
  slim: { x: 1.34, front: 0.44, step: 0.09, height: 0.8, count: 4 },
} as const;

/** 책 한 권: 등이 방 쪽(+z), 윗면은 책장 (왼쪽 아래 앞이 원점) */
function book(index: number, thickness: number, height: number, depth: number): Geometry {
  const cover = cell(`cover${index}`);
  return artBox([0, thickness], [0, height], [-depth, 0], { top: cell(`spine${index}`), back: cell('pages'), left: cover, right: cover });
}

export function bookShelfGeometry(): Geometry {
  const { length, books, stack, clock, slim } = BOOK_SHELF;
  const rand = createRandom(303);
  const parts: Geometry[] = [shelfBoard(length)];
  let x = books.x;
  books.sizes.forEach(([thickness, height], i) => {
    const part = book(i, thickness, height, books.depth);
    if (i === books.sizes.length - 1) {
      // 왼쪽 책들에 기댄 마지막 책: 왼쪽 위가 이웃에 닿게 오른쪽 아래 모서리로 선다
      part.translate(-thickness, 0, 0);
      part.rotateZ(books.lean);
      x += Math.sin(books.lean) * height + thickness * Math.cos(books.lean) + 0.012;
    }
    parts.push(put(part, x, 0, books.front - rand() * 0.06));
    x += thickness + 0.008;
  });
  let y = 0;
  stack.layers.forEach((t, i) => {
    const [w, d] = [stack.width - i * 0.03, stack.depth - i * 0.02];
    const spineRect = cell(i === 1 ? 'cover4' : 'cover6');
    const part = artBox([-w / 2, w / 2], [0, t], [-d / 2, d / 2], { top: spineRect, back: cell(i === 2 ? 'magazineA' : 'magazineB'), front: spineRect, left: cell('pages'), right: cell('pages') });
    part.rotateY((rand() - 0.5) * 0.22);
    parts.push(put(part, stack.x, y, stack.z));
    y += t;
  });
  parts.push(put(clockCase(), clock.x, y, clock.z));
  for (let i = 0; i < slim.count; i++) parts.push(put(book(BOOK_SLIM[i], slim.step - 0.006, slim.height - rand() * 0.12, 0.4), slim.x + i * slim.step, 0, slim.front));
  return mergeGeometries(parts);
}
const BOOK_SLIM = [8, 9, 10, 7] as const;

/** 잡지 더미 윗면 높이 (시계가 선 곳) */
export const stackTop = (): number => BOOK_SHELF.stack.layers.reduce<number>((sum, t) => sum + t, 0);

/** 네모난 탁상시계 몸통과 숫자판 (바닥 가운데가 원점, 앞이 조금 오른쪽을 본다) */
function clockCase(): Geometry {
  const { size, depth, turn } = BOOK_SHELF.clock;
  const s = size / 2;
  const body = artBox([-s, s], [0.03, size + 0.03], [-depth / 2, depth / 2], sameFaces('clockCase', { top: cell('clock') }));
  const feet = [-1, 1].map((side) => artBox([side * s * 0.6 - 0.03, side * s * 0.6 + 0.03], [0, 0.03], [-0.04, 0.04], sameFaces('clockCase')));
  const all = mergeGeometries([body, ...feet]);
  all.rotateY(turn);
  return all;
}

/** 도자기 토끼와 새 */
export function bookShelfItems(): Geometry {
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, tone: Tone, turn = 0): Geometry => {
    const g = sphereGeometry({ radius: 1, widthSegments: 12, heightSegments: 8 });
    g.scale(rx, ry, rz);
    if (turn) g.rotateZ(turn);
    g.translate(x, y, z);
    return ITEMS.paintFlat(g, tone);
  };
  const rabbit = [
    ball(0, 0.19, 0, 0.125, 0.19, 0.12, 'porcelain'),
    ball(0, 0.15, 0.07, 0.085, 0.12, 0.07, 'rust'),
    ball(0, 0.44, 0.02, 0.1, 0.1, 0.095, 'porcelain'),
    ball(-0.045, 0.62, 0, 0.032, 0.13, 0.022, 'porcelain', 0.12),
    ball(0.045, 0.62, 0, 0.032, 0.13, 0.022, 'porcelain', -0.12),
    ball(-0.045, 0.62, 0.014, 0.017, 0.09, 0.014, 'blush', 0.12),
    ball(0.045, 0.62, 0.014, 0.017, 0.09, 0.014, 'blush', -0.12),
    ball(-0.04, 0.46, 0.1, 0.014, 0.018, 0.01, 'dark'),
    ball(0.04, 0.46, 0.1, 0.014, 0.018, 0.01, 'dark'),
    ball(0, 0.42, 0.112, 0.013, 0.01, 0.01, 'blush'),
    ball(-0.07, 0.04, 0.09, 0.05, 0.035, 0.07, 'porcelain'),
    ball(0.07, 0.04, 0.09, 0.05, 0.035, 0.07, 'porcelain'),
  ];
  const bird = [
    ball(0, 0.13, 0, 0.115, 0.13, 0.1, 'porcelain'),
    ball(0, 0.3, 0, 0.092, 0.088, 0.086, 'porcelain'),
    ball(-0.1, 0.14, 0, 0.035, 0.09, 0.07, 'feather', 0.2),
    ball(0.1, 0.14, 0, 0.035, 0.09, 0.07, 'feather', -0.2),
    ball(0, 0.36, -0.01, 0.075, 0.04, 0.07, 'feather'),
    ball(-0.036, 0.31, 0.076, 0.02, 0.024, 0.014, 'dark'),
    ball(0.036, 0.31, 0.076, 0.02, 0.024, 0.014, 'dark'),
    ball(0, 0.275, 0.088, 0.014, 0.014, 0.022, 'rust'),
  ];
  const [rx, rz] = BOOK_SHELF.rabbit;
  const [bx, bz] = BOOK_SHELF.bird;
  return mergeGeometries([...rabbit.map((g) => put(g, rx, 0, rz)), ...bird.map((g) => put(g, bx, 0, bz))]);
}

/** 시침과 분침을 한 지오메트리로 (숫자판 가운데가 원점) */
export function shelfClockHands(time: Date): Geometry {
  const { hour, minute } = BOOK_SHELF.clock;
  const turn = clockHands(time);
  const hand = (length: number, width: number, z: number, angle: number): Geometry => {
    const bar = boxGeometry({ width, height: length * 1.2, depth: 0.006 });
    bar.translate(0, length * 0.4, z);
    bar.rotateZ(-angle);
    return ITEMS.paintFlat(bar, 'dark');
  };
  return mergeGeometries([hand(hour, 0.022, 0.006, turn.hour), hand(minute, 0.015, 0.014, turn.minute)]);
}

export interface BookShelfNodes {
  readonly group: Node;
  /** 탁상시계를 시각에 맞춘다. 움직였으면 true */
  update(time: Date): boolean;
}

/** 책 선반 (scene 노드). 탁상시계가 기기 시각을 가리킨다 */
export function bookShelfNodes(): BookShelfNodes {
  const { clock } = BOOK_SHELF;
  const group = new Node('bookShelf');
  const hands = new Mesh(shelfClockHands(new Date(0)), itemMaterial(), 'shelf clock hands');
  still(hands);
  // 숫자판 앞면 가운데
  const out = clock.depth / 2;
  hands.setPosition(clock.x + Math.sin(clock.turn) * out, stackTop() + 0.03 + clock.size / 2, clock.z + Math.cos(clock.turn) * out).setRotation(0, clock.turn, 0);
  const { plantX, length } = BOOK_SHELF;
  const shade = shelfShade(length, [
    { x: plantX, y: 0.3, width: 0.8, height: 0.7, strength: 0.7, spread: 2 },
    { x: -0.3, y: 0.45, width: 1.5, height: 0.95, strength: 0.85, spread: 1.6 },
    { x: 1.1, y: 0.3, width: 1.2, height: 0.6, strength: 0.75, spread: 1.6 },
  ]);
  group.add(shadeMesh('bookShelf', shade), artMesh(bookShelfGeometry(), 'book shelf'), itemMesh(bookShelfItems(), 'book shelf figurines'), plantMesh(BOOK_SHELF.plant, BOOK_SHELF.plantX), hands);
  let shown = -1;
  const update = (time: Date): boolean => {
    const at = time.getHours() * 60 + time.getMinutes();
    if (at === shown) return false;
    shown = at;
    const position = hands.geometry.attribute('position');
    const next = shelfClockHands(time).attribute('position');
    for (let i = 0; i < position.count; i++) for (const k of [0, 1, 2]) position.set(i, k, next.get(i, k));
    position.markChanged();
    return true;
  };
  update(new Date());
  return { group, update };
}
