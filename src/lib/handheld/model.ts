import {
  boxGeometry,
  extrudeGeometry,
  Geometry,
  GeometryAttribute,
  latheGeometry,
  mergeGeometries,
  Path,
  planeGeometry,
  roundedBoxGeometry,
  Shape,
  shapeGeometry,
  sphereGeometry,
} from '../geometry';
import { Matrix4 } from '../math/matrix4';
import { quatFromEuler, type Vec3 } from '../math/math';
import { Mesh, Node, type Material } from '../scene';
import { BEZEL, BODY, DPAD, type DpadDirection, dpadDirection, FACE_BUTTONS, LED, LENS, MODEL_SCALE, PILLS, RIDGE_Y, type RoundedRect, SCREEN, STRIPES, SWITCH, TITLE, toModel } from './layout';
import { COLORS, type PlasticOptions } from './skin';
import { dedupe, handheldSockets, type Point, type Socket } from './sockets';

/**
 * 게임기 모델, three 없는 판 (docs/lib/handheld.md "두 그리기 길"): `lib/geometry` 도형과 `lib/scene` 노드로 짓는다.
 * three 길 `graphics/handheldModel.ts`·`graphics/parts/`와 같은 도형·자리·차례이고 `handheld.test.ts`가 꼭짓점을 견준다.
 * 재질은 쓰는 콘텐츠가 `HandheldSceneSkin`으로 준다 (gpu 길 재질 타입).
 */

/** 누를 수 있는 곳 */
export type HandheldControl = DpadDirection | 'a' | 'b' | 'select' | 'start' | 'screen';

/** 게임기에 입히는 재질 (gpu 길). 그림은 쓰는 쪽이 텍스처로 만들어 재질에 꽂는다 */
export interface HandheldSceneSkin {
  plastic(options: PlasticOptions): Material;
  /** 조명을 받지 않는 그림 재질 (액정 `lcd`, 제목 스티커 `title`). `transparent`면 그림의 알파로 비친다 */
  picture(which: 'lcd' | 'title', transparent: boolean): Material;
}

export interface HandheldSceneOptions {
  /** 제목 스티커 그림의 가로 / 세로 (그림 크기로 판 너비를 정한다) */
  readonly titleAspect: number;
  /** 몸체 두께. 뒤로만 늘어난다. 기본 `BODY.depth` */
  readonly depth?: number;
}

export interface HandheldScene {
  /** 몸체 너비 1로 줄인 모델 (앞면이 +z, 위가 +y) */
  readonly root: Node;
  /** 고를 수 있는 메시 (누른 곳은 `controlAt`) */
  readonly pickables: readonly Mesh[];
  /** 광선이 맞은 메시와 월드 자리의 버튼 */
  controlAt(mesh: Mesh, point: Vec3): HandheldControl | null;
  hold(control: HandheldControl, held: boolean): void;
  /** 버튼 움직임을 한 프레임 나아간다. 아직 움직이는 중이면 true */
  update(dt: number): boolean;
}

/** 다가가는 빠르기 (1/초) */
const PRESS_SPEED = 30;
const CURVE_SEGMENTS = 32;

// ---------- 윤곽 (three 길 `graphics/shapes.ts`) ----------

function traceRoundedRect(path: Path, rect: RoundedRect): void {
  const x0 = rect.x - BODY.width / 2;
  const x1 = x0 + rect.width;
  const top = BODY.height / 2 - rect.y;
  const bottom = top - rect.height;
  const limit = Math.min(rect.width, rect.height) / 2;
  const [tl, tr, br, bl] = rect.radii.map((r) => Math.max(0.01, Math.min(r, limit)));
  path.moveTo(x0 + bl, bottom);
  path.lineTo(x1 - br, bottom);
  path.absarc(x1 - br, bottom + br, br, -Math.PI / 2, 0, false);
  path.lineTo(x1, top - tr);
  path.absarc(x1 - tr, top - tr, tr, 0, Math.PI / 2, false);
  path.lineTo(x0 + tl, top);
  path.absarc(x0 + tl, top - tl, tl, Math.PI / 2, Math.PI, false);
  path.lineTo(x0, bottom + bl);
  path.absarc(x0 + bl, bottom + bl, bl, Math.PI, Math.PI * 1.5, false);
}

export function roundedRectShape(rect: RoundedRect, holes: readonly RoundedRect[] = []): Shape {
  const shape = new Shape();
  traceRoundedRect(shape, rect);
  for (const hole of holes) {
    const path = new Path();
    traceRoundedRect(path, hole);
    shape.holes.push(path);
  }
  return shape;
}

export function stadiumShape(length: number, thickness: number): Shape {
  const r = thickness / 2;
  const half = length / 2 - r;
  const shape = new Shape();
  shape.moveTo(-half, -r);
  shape.lineTo(half, -r);
  shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-half, r);
  shape.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return shape;
}

export function insetRect(rect: RoundedRect, inset: number): RoundedRect {
  return {
    x: rect.x + inset,
    y: rect.y + inset,
    width: rect.width - inset * 2,
    height: rect.height - inset * 2,
    radii: rect.radii.map((r) => Math.max(0.5, r - inset)) as unknown as RoundedRect['radii'],
  };
}

/** 윤곽을 경로로 (같은 점이 이어지면 하나로) */
function socketPath<T extends Path>(points: readonly Point[], into: T): T {
  into.setFromPoints(dedupe(points).map(([x, y]) => [x, y] as const));
  return into;
}

// ---------- 파츠 (three 길 `graphics/parts/`) ----------

const mesh = (geometry: Geometry, material: Material, name = '', castShadow = false): Mesh => {
  const m = new Mesh(geometry, material, name);
  m.castShadow = castShadow;
  return m;
};

/** 밀어 낸 몸체에서 앞면 뚜껑(모든 점이 가장 앞 `z`에 있는 삼각형)만 뺀다 */
function withoutFrontLid(geometry: Geometry, frontZ: number): Geometry {
  const position = geometry.attribute('position');
  const normal = geometry.attribute('normal');
  const uv = geometry.attribute('uv');
  const keep = { position: [] as number[], normal: [] as number[], uv: [] as number[] };
  const atFront = (i: number) => Math.abs(position.get(i, 2) - frontZ) < 1e-4;
  for (let i = 0; i < position.count; i += 3) {
    if (atFront(i) && atFront(i + 1) && atFront(i + 2)) continue;
    for (let k = i; k < i + 3; k++) {
      keep.position.push(position.get(k, 0), position.get(k, 1), position.get(k, 2));
      keep.normal.push(normal.get(k, 0), normal.get(k, 1), normal.get(k, 2));
      keep.uv.push(uv.get(k, 0), uv.get(k, 1));
    }
  }
  return new Geometry('case shell')
    .setAttribute('position', GeometryAttribute.float(keep.position, 3))
    .setAttribute('normal', GeometryAttribute.float(keep.normal, 3))
    .setAttribute('uv', GeometryAttribute.float(keep.uv, 2));
}

function createCase(skin: HandheldSceneSkin, depth: number): Node {
  const group = new Node('case');
  const outline = insetRect({ x: 0, y: 0, width: BODY.width, height: BODY.height, radii: BODY.radii }, BODY.bevel);
  const core = depth - BODY.bevel * 2;
  const solid = extrudeGeometry(roundedRectShape(outline), {
    depth: core,
    bevelEnabled: true,
    bevelThickness: BODY.bevel,
    bevelSize: BODY.bevel,
    bevelSegments: 6,
    curveSegments: CURVE_SEGMENTS,
  });
  const frontZ = solid.boundingBox.max.z;
  const material = skin.plastic({ color: COLORS.body, finish: 'rough' });
  const shell = mesh(withoutFrontLid(solid, frontZ), material, 'case shell', true);
  shell.setPosition(0, 0, -frontZ);
  const lidShape = roundedRectShape(outline);
  for (const socket of handheldSockets()) lidShape.holes.push(socketPath(socket.rim, new Path()));
  const lid = mesh(shapeGeometry(lidShape, { curveSegments: CURVE_SEGMENTS }), material, 'case lid', true);
  const grooveMaterial = skin.plastic({ color: COLORS.groove, finish: 'rough' });
  const ridge = mesh(boxGeometry({ width: BODY.width - BODY.bevel * 2, height: 0.5, depth: 0.2 }), grooveMaterial, 'ridge');
  ridge.setPosition(0, toModel(0, RIDGE_Y)[1], 0.02);
  const switchSlot = mesh(boxGeometry({ width: SWITCH.width, height: SWITCH.height, depth: 0.2 }), grooveMaterial, 'switch');
  const [sx, sy] = toModel(SWITCH.x + SWITCH.width / 2, SWITCH.y + SWITCH.height / 2);
  switchSlot.setPosition(sx, sy, 0.02);
  return group.add(shell, lid, ridge, switchSlot);
}

function createBezel(skin: HandheldSceneSkin): Node {
  const group = new Node('bezel');
  const geometry = extrudeGeometry(roundedRectShape(BEZEL, [SCREEN]), {
    depth: BEZEL.depth - 0.3,
    bevelEnabled: true,
    bevelThickness: 0.3,
    bevelSize: 0.3,
    bevelSegments: 2,
    curveSegments: 24,
  });
  group.add(mesh(geometry, skin.plastic({ color: COLORS.bezel, finish: 'rough' }), 'bezel plate', true));
  STRIPES.forEach((stripe, i) => {
    const m = mesh(boxGeometry({ width: stripe.width, height: stripe.height, depth: 0.1 }), skin.plastic({ color: i === 0 ? COLORS.stripeTop : COLORS.stripeBottom, roughness: 0.5 }), 'stripe');
    const [x, y] = toModel(stripe.x + stripe.width / 2, stripe.y + stripe.height / 2);
    m.setPosition(x, y, BEZEL.depth + 0.05);
    group.add(m);
  });
  return group;
}

function createDisplay(skin: HandheldSceneSkin): Mesh {
  const m = mesh(planeGeometry({ width: SCREEN.width, height: SCREEN.height }), skin.picture('lcd', false), 'display');
  const [x, y] = toModel(SCREEN.x + SCREEN.width / 2, SCREEN.y + SCREEN.height / 2);
  return m.setPosition(x, y, BEZEL.depth - SCREEN.recess);
}

function createLed(skin: HandheldSceneSkin): Mesh {
  const m = mesh(sphereGeometry({ radius: LED.radius, widthSegments: 24, heightSegments: 12 }), skin.plastic({ color: COLORS.led, finish: 'glossy', glow: { color: COLORS.led, strength: 1.6 } }), 'led');
  const [x, y] = toModel(LED.x, LED.y);
  return m.setPosition(x, y, BEZEL.depth).setScale(1, 1, 0.2);
}

function createLens(skin: HandheldSceneSkin): Mesh {
  const bevel = 0.15;
  const geometry = extrudeGeometry(roundedRectShape(insetRect(BEZEL, LENS.inset + bevel)), {
    depth: LENS.thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const m = mesh(geometry, skin.plastic({ color: COLORS.lens, finish: 'lens' }), 'lens');
  m.setPosition(0, 0, BEZEL.depth + LENS.gap + bevel);
  // 반투명이라 불투명한 파츠를 다 그린 뒤에 그린다
  m.renderOrder = 1;
  return m;
}

function createTitlePlate(skin: HandheldSceneSkin, aspect: number): Mesh {
  const width = TITLE.height * aspect;
  const m = mesh(planeGeometry({ width, height: TITLE.height }), skin.picture('title', true), 'title');
  const [x, y] = toModel(TITLE.x + width / 2, TITLE.y + TITLE.height / 2);
  return m.setPosition(x, y, 0.06);
}

function createDpad(skin: HandheldSceneSkin): { group: Node; pivot: Node; hitMeshes: Mesh[] } {
  const group = new Node('dpad');
  const [x, y] = toModel(DPAD.x, DPAD.y);
  group.setPosition(x, y, 0);
  const pivot = new Node('dpad pivot');
  const material = skin.plastic({ color: COLORS.dpad, finish: 'glossy' });
  const height = DPAD.lift + 5;
  const bar = (width: number, barHeight: number) => mesh(roundedBoxGeometry({ width, height: barHeight, depth: height, segments: 4, radius: 1.2 }), material, 'dpad bar', true).setPosition(0, 0, DPAD.lift - height / 2);
  const vertical = bar(DPAD.arm, DPAD.span);
  const horizontal = bar(DPAD.span, DPAD.arm);
  const dimple = mesh(sphereGeometry({ radius: 2.6, widthSegments: 24, heightSegments: 12 }), skin.plastic({ color: COLORS.dimple, finish: 'glossy' }), 'dimple');
  dimple.setScale(1, 1, 0.12).setPosition(0, 0, DPAD.lift);
  pivot.add(vertical, horizontal, dimple);
  group.add(pivot);
  return { group, pivot, hitMeshes: [vertical, horizontal] };
}

function createFaceButton(skin: HandheldSceneSkin, at: { readonly x: number; readonly y: number }): { group: Node; cap: Mesh } {
  const group = new Node('face button');
  const [x, y] = toModel(at.x, at.y);
  group.setPosition(x, y, 0);
  const r = FACE_BUTTONS.radius;
  const profile: [number, number][] = [
    [0.001, 0],
    [r * 0.5, -0.1],
    [r * 0.85, -0.4],
    [r * 0.97, -0.9],
    [r, -1.5],
    [r, -7],
  ];
  const geometry = latheGeometry({ points: profile.reverse(), segments: 48 }).rotateX(Math.PI / 2);
  const cap = mesh(geometry, skin.plastic({ color: COLORS.faceButton, finish: 'glossy' }), 'face cap', true).setPosition(0, 0, FACE_BUTTONS.lift);
  group.add(cap);
  return { group, cap };
}

function createPillButton(skin: HandheldSceneSkin, at: { readonly x: number; readonly y: number }): { group: Node; cap: Mesh } {
  const group = new Node('pill button');
  const [x, y] = toModel(at.x, at.y);
  group.setPosition(x, y, 0).setQuaternion(quatFromEuler(0, 0, PILLS.angle));
  const bevel = 0.8;
  const height = PILLS.lift + 3;
  const geometry = extrudeGeometry(stadiumShape(PILLS.length - bevel * 2, PILLS.thickness - bevel * 2), {
    depth: height - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 16,
  }).translate(0, 0, -(height - bevel));
  const cap = mesh(geometry, skin.plastic({ color: COLORS.pill, finish: 'glossy' }), 'pill cap', true).setPosition(0, 0, PILLS.lift);
  group.add(cap);
  return { group, cap };
}

/** 윤곽 `outer` 안에 `holes`를 뚫은 평평한 면을 높이 `z`에 둔다 */
function flat(outer: readonly Point[], holes: readonly (readonly Point[])[], z: number): Geometry {
  const shape = socketPath(outer, new Shape());
  for (const hole of holes) shape.holes.push(socketPath(hole, new Path()));
  return shapeGeometry(shape).translate(0, 0, z);
}

/** 같은 점 수의 두 윤곽을 잇는 띠 (면은 구멍 속을 본다) */
function band(top: readonly Point[], bottom: readonly Point[], zTop: number, zBottom: number): Geometry {
  const n = top.length;
  const positions: number[] = [];
  for (const [x, y] of top) positions.push(x, y, zTop);
  for (const [x, y] of bottom) positions.push(x, y, zBottom);
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(i, j, n + j, i, n + j, n + i);
  }
  return new Geometry('socket band')
    .setAttribute('position', GeometryAttribute.float(positions, 3))
    .setAttribute('uv', GeometryAttribute.float(new Array(n * 4).fill(0), 2))
    .setIndex(index)
    .computeVertexNormals();
}

function socketParts(socket: Socket): { dish: Geometry[]; wall: Geometry; bottom: Geometry } {
  const dish: Geometry[] = [];
  let wallTop = 0;
  if (socket.floor) {
    dish.push(band(socket.rim, socket.floor, 0, -socket.dish));
    dish.push(flat(socket.floor, [socket.hole], -socket.dish));
    wallTop = -socket.dish;
  }
  return { dish, wall: band(socket.hole, socket.hole, wallTop, -socket.depth), bottom: flat(socket.hole, [], -socket.depth) };
}

function createSockets(skin: HandheldSceneSkin): Node {
  const parts = handheldSockets().map(socketParts);
  return new Node('sockets').add(
    mesh(mergeGeometries(parts.flatMap((p) => p.dish)), skin.plastic({ color: COLORS.well, finish: 'rough' }), 'socket dish', true),
    mesh(mergeGeometries(parts.map((p) => p.wall)), skin.plastic({ color: COLORS.well, finish: 'rough' }), 'socket wall', true),
    mesh(mergeGeometries(parts.map((p) => p.bottom)), skin.plastic({ color: COLORS.slot, finish: 'rough' }), 'socket bottom'),
  );
}

// ---------- 조립 ----------

/**
 * 파츠를 따로 만들어 한 몸으로 합친다 (three 길 `createHandheldModel`과 같은 차례): 케이스, 화면 테두리, 액정, 표시등, 화면 렌즈, 제목,
 * 십자 버튼, A·B, SELECT·START, 버튼·스피커 구멍 속.
 */
export function createHandheldScene(skin: HandheldSceneSkin, { titleAspect, depth = BODY.depth }: HandheldSceneOptions): HandheldScene {
  const root = new Node('handheld').setScale(MODEL_SCALE);
  const display = createDisplay(skin);
  const dpad = createDpad(skin);
  const faceButtons = { a: createFaceButton(skin, FACE_BUTTONS.a), b: createFaceButton(skin, FACE_BUTTONS.b) };
  const pills = { select: createPillButton(skin, PILLS.select), start: createPillButton(skin, PILLS.start) };
  root.add(
    createCase(skin, depth),
    createBezel(skin),
    display,
    createLed(skin),
    createLens(skin),
    createTitlePlate(skin, titleAspect),
    dpad.group,
    faceButtons.a.group,
    faceButtons.b.group,
    pills.select.group,
    pills.start.group,
    createSockets(skin),
  );

  const controls = new Map<Mesh, HandheldControl | 'dpad'>([
    [display, 'screen'],
    [faceButtons.a.cap, 'a'],
    [faceButtons.b.cap, 'b'],
    [pills.select.cap, 'select'],
    [pills.start.cap, 'start'],
    ...dpad.hitMeshes.map((m): [Mesh, 'dpad'] => [m, 'dpad']),
  ]);
  const caps = [
    { id: 'a', mesh: faceButtons.a.cap, up: FACE_BUTTONS.lift, down: FACE_BUTTONS.pressedLift },
    { id: 'b', mesh: faceButtons.b.cap, up: FACE_BUTTONS.lift, down: FACE_BUTTONS.pressedLift },
    { id: 'select', mesh: pills.select.cap, up: PILLS.lift, down: PILLS.pressedLift },
    { id: 'start', mesh: pills.start.cap, up: PILLS.lift, down: PILLS.pressedLift },
  ] as const;
  const held = new Set<HandheldControl>();
  const tilt = { x: 0, y: 0 };
  const inverse = new Matrix4();

  return {
    root,
    pickables: [...controls.keys()],
    controlAt(hit, point) {
      const control = controls.get(hit);
      if (control !== 'dpad') return control ?? null;
      const [x, y] = inverse.copy(dpad.group.worldMatrix).invert().transformPoint(point);
      return dpadDirection(x, y);
    },
    hold(control, isHeld) {
      if (isHeld) held.add(control);
      else held.delete(control);
    },
    update(dt) {
      const k = 1 - Math.exp(-dt * PRESS_SPEED);
      let moving = false;
      const approach = (value: number, target: number) => {
        const next = Math.abs(target - value) < 1e-3 ? target : value + (target - value) * k;
        if (next !== target) moving = true;
        return next;
      };
      for (const cap of caps) {
        const [x, y, z] = cap.mesh.position;
        const next = approach(z, held.has(cap.id) ? cap.down : cap.up);
        if (next !== z) cap.mesh.setPosition(x, y, next);
      }
      // 십자 버튼은 누른 팔 쪽이 내려가게 기운다 (오른쪽을 누르면 y축으로 +, 위를 누르면 x축으로 -)
      const tiltY = held.has('right') ? DPAD.tilt : held.has('left') ? -DPAD.tilt : 0;
      const tiltX = held.has('up') ? -DPAD.tilt : held.has('down') ? DPAD.tilt : 0;
      const nx = approach(tilt.x, tiltX);
      const ny = approach(tilt.y, tiltY);
      if (nx !== tilt.x || ny !== tilt.y) {
        tilt.x = nx;
        tilt.y = ny;
        dpad.pivot.setQuaternion(quatFromEuler(nx, ny, 0));
      }
      return moving;
    },
  };
}
