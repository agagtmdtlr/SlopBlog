import {
  CatmullRomCurve3,
  Shape,
  boxGeometry,
  cylinderGeometry,
  extrudeGeometry,
  mergeGeometries,
  roundedBoxGeometry,
  tubeGeometry,
  type Geometry,
} from '../../../../lib/geometry';
import { Matrix4, Vector3, quatFromUnitVectors } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { ROOM_BOOST } from './roomBoost';
import { paletteAtlas, paletteSceneMaterial, type PaletteMaps } from './paletteAtlas';
import { traceRoundedRect } from './roundedRect';

/**
 * 책상 위 레트로 유선 게임 컨트롤러 (2026-12-13 사용자 요청: 레트로 게임 컨트롤러도 책상 위에).
 * 80·90년대풍 납작한 네모 패드: 누렇게 바랜 아이보리 윗판과 짙은 회갈색 아랫판 사이에 이음매가 있고, 윗면의 짙은 판에
 * 왼쪽 십자 버튼, 가운데 비스듬한 고무 SELECT·START 알약 둘, 오른쪽 비스듬히 놓인 둥근 버튼 둘(산호·청록)과 가는 산호색 띠가 있다.
 * 위쪽 끝에서 나온 검은 줄이 왼쪽으로 느슨하게 돌아 패드 앞을 지나고, 끝의 네모 플러그가 책상에 누워 있다.
 * 특정 제품 모양을 따르지 않았고 상표·글자는 없다. 리소스 없음.
 *
 * 필기도구·멀티탭처럼 작은 팔레트 그림 한 장(`PALETTE`, 칸마다 색·거칠기·금속성)을 재질 하나로 쓰고 부품 uv를 칸 가운데로 찍어
 * 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 패드 바닥 가운데, x 오른쪽(긴 쪽), y 뒤(줄이 나오는 위쪽 끝), z 위.
 */
export const GAMEPAD = {
  /** 몸체: 너비·깊이(약 12.6 × 5.6cm), 모서리 반지름, 아랫판·윗판 높이(합 약 1.8cm), 모서리 둥글기 */
  body: { width: 1.4, depth: 0.62, corner: 0.2, lower: 0.085, upper: 0.11, bevel: 0.035 },
  /** 윗면의 짙은 판: 너비·깊이·모서리 반지름·두께 */
  panel: { width: 1.2, depth: 0.44, corner: 0.12, thickness: 0.008 },
  /** 산호색 띠: 판 위쪽 끝에서 안으로 들어온 거리, 너비·두께 */
  stripe: { inset: 0.05, width: 1.06, depth: 0.018 },
  /** 십자 버튼: 가운데(x, y), 팔 끝까지 길이, 팔 너비, 높이, 밑에 파인 둥근 자리 반지름 */
  dpad: { x: -0.4, y: -0.01, span: 0.3, arm: 0.095, height: 0.045, well: 0.18 },
  /** 둥근 버튼 둘: 가운데(x, y)와 칸, 반지름, 높이, 밑 고리 반지름 */
  buttons: {
    keys: [
      { x: 0.33, y: -0.075, swatch: 'buttonB' },
      { x: 0.53, y: 0.055, swatch: 'buttonA' },
    ] as const,
    radius: 0.07,
    height: 0.04,
    ring: 0.092,
  },
  /** SELECT·START 알약: 가운데 x 둘, y, 길이·너비·높이, 기운 각 */
  pills: { xs: [-0.06, 0.12] as const, y: -0.1, length: 0.13, width: 0.045, height: 0.022, turn: 0.4 },
  /** 줄: 반지름, 나오는 자리 x, 줄 꺾임 막이 반지름·길이 */
  cable: { radius: 0.026, exitX: -0.1, boot: 0.045, bootLength: 0.12 },
  /** 플러그: 손잡이 길이·너비·높이, 쇠 끝 길이·너비·높이 */
  plug: { grip: [0.24, 0.17, 0.09] as const, shell: [0.08, 0.13, 0.05] as const },
  /** 방 빛(환경 맵)을 더 받는 배율 (필기도구·멀티탭과 같은 꾀) */
  roomBoost: ROOM_BOOST.gamepad,
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 3 × 3 칸, 왼쪽 위부터 채운다 (가장 가까운 픽셀로 읽어 칸끼리 섞이지 않는다) */
const PALETTE = {
  shellTop: { color: 0xd8cdb3, roughness: 0.55, metal: 0 },
  shellBottom: { color: 0x6f6860, roughness: 0.6, metal: 0 },
  panel: { color: 0x34302d, roughness: 0.5, metal: 0 },
  dpad: { color: 0x1d1b1a, roughness: 0.4, metal: 0 },
  buttonA: { color: 0xc65a43, roughness: 0.3, metal: 0 },
  buttonB: { color: 0x3f8c86, roughness: 0.3, metal: 0 },
  rubber: { color: 0x8a857e, roughness: 0.75, metal: 0 },
  cable: { color: 0x232120, roughness: 0.45, metal: 0 },
  steel: { color: 0xb7b9bc, roughness: 0.3, metal: 1 },
} as const;

export type GamepadSwatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 3);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function gamepadSwatchUv(swatch: GamepadSwatch): [number, number] {
  return ATLAS.uv(swatch);
}

/** 지오메트리의 모든 uv를 한 칸으로 찍는다 (index 없는 지오메트리로 바꿔 합치기 좋게) */
const paint = ATLAS.paintFlat;

/** 둥근 네모 판을 z 0에서 `height`까지 돌출한다 (모서리를 `bevel`만큼 둥글리고 바깥 크기는 그대로) */
function slab(width: number, depth: number, corner: number, height: number, bevel: number): Geometry {
  const shape = new Shape();
  traceRoundedRect(shape, width - bevel * 2, depth - bevel * 2, Math.max(corner - bevel, 0.01));
  const geometry = extrudeGeometry(shape, {
    depth: Math.max(height - bevel * 2, 0.001),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geometry.translate(0, 0, bevel);
  return geometry;
}

/** 몸체 윗면 높이 (윗판 위) */
export const gamepadTop = (): number => GAMEPAD.body.lower + GAMEPAD.body.upper;

/** 몸체(아랫판·윗판)와 윗면 판·띠 */
function bodyParts(): Geometry[] {
  const { width, depth, corner, lower, upper, bevel } = GAMEPAD.body;
  const top = gamepadTop();
  const lowerShell = paint(slab(width, depth, corner, lower, bevel), 'shellBottom');
  // 윗판은 아랫판보다 조금 작게 얹어 둘 사이에 이음매 홈이 보이게 한다
  const upperShell = slab(width - 0.01, depth - 0.01, corner, upper, bevel);
  upperShell.translate(0, 0, lower);
  const { width: pw, depth: pd, corner: pc, thickness } = GAMEPAD.panel;
  const panel = slab(pw, pd, pc, thickness, 0);
  panel.translate(0, 0, top);
  const { inset, width: sw, depth: sd } = GAMEPAD.stripe;
  const stripe = boxGeometry({ width: sw, height: sd, depth: 0.004 });
  stripe.translate(0, pd / 2 - inset, top + thickness + 0.002);
  return [lowerShell, paint(upperShell, 'shellTop'), paint(panel, 'panel'), paint(stripe, 'buttonA')];
}

/** 십자 버튼과 밑의 파인 둥근 자리 */
function dpadParts(): Geometry[] {
  const { x, y, span, arm, height, well } = GAMEPAD.dpad;
  const base = gamepadTop() + GAMEPAD.panel.thickness;
  const ring = cylinderGeometry({ radiusTop: well, radiusBottom: well, height: 0.006, radialSegments: 28 });
  ring.rotateX(Math.PI / 2);
  ring.translate(x, y, base + 0.003);
  const parts = [paint(ring, 'dpad')];
  for (const turn of [0, Math.PI / 2]) {
    const bar = roundedBoxGeometry({ width: span, height: arm, depth: height, segments: 2, radius: 0.014 });
    bar.rotateZ(turn);
    bar.translate(x, y, base + height / 2);
    parts.push(paint(bar, 'dpad'));
  }
  return parts;
}

/** 둥근 버튼 둘과 밑 고리 */
function buttonParts(): Geometry[] {
  const { keys, radius, height, ring } = GAMEPAD.buttons;
  const base = gamepadTop() + GAMEPAD.panel.thickness;
  const parts: Geometry[] = [];
  for (const key of keys) {
    const well = cylinderGeometry({ radiusTop: ring, radiusBottom: ring, height: 0.006, radialSegments: 24 });
    well.rotateX(Math.PI / 2);
    well.translate(key.x, key.y, base + 0.003);
    parts.push(paint(well, 'dpad'));
    // 위가 조금 좁은 둥근 버튼
    const button = cylinderGeometry({ radiusTop: radius * 0.93, radiusBottom: radius, height, radialSegments: 24 });
    button.rotateX(Math.PI / 2);
    button.translate(key.x, key.y, base + height / 2);
    parts.push(paint(button, key.swatch));
  }
  return parts;
}

/** SELECT·START 고무 알약 */
function pillParts(): Geometry[] {
  const { xs, y, length, width, height, turn } = GAMEPAD.pills;
  const base = gamepadTop() + GAMEPAD.panel.thickness;
  return xs.map((x) => {
    const pill = roundedBoxGeometry({ width: length, height: width, depth: height, segments: 3, radius: width / 2 - 0.001 });
    pill.rotateZ(turn);
    pill.translate(x, y, base + height / 2);
    return paint(pill, 'rubber');
  });
}

/** 줄이 나오는 자리 (위쪽 끝 꺾임 막이 끝, 몸체 높이 가운데) */
export function cableExit(): Vector3 {
  const { exitX, bootLength } = GAMEPAD.cable;
  return new Vector3(exitX, GAMEPAD.body.depth / 2 + bootLength - 0.02, gamepadTop() / 2);
}

/**
 * 줄 길의 점 (DOM 없음, 테스트): 위쪽 끝에서 나와 책상으로 내려앉고, 왼쪽으로 돌아 패드 왼쪽 끝을 지나 패드 앞을 오른쪽으로 지나간다.
 * 끝(마지막 점)에 플러그가 +x를 보고 눕는다. 책상에 누운 점은 곡선이 점 사이에서 조금 처져도 책상을 뚫지 않게 줄 반지름보다 살짝 높다.
 * 왼쪽 뒤는 디스크 무더기의 케이스 모서리가 가까워 패드 왼쪽 위 모서리를 바짝 돈다 (`handheld.test.ts`가 배치 자리에서 겹침을 본다).
 */
export function gamepadCablePoints(): Vector3[] {
  const r = GAMEPAD.cable.radius + 0.005;
  const start = cableExit();
  return [
    start,
    new Vector3(start.x - 0.01, start.y + 0.07, start.z * 0.5),
    new Vector3(start.x - 0.08, start.y + 0.13, r),
    new Vector3(-0.5, 0.44, r),
    new Vector3(-0.79, 0.2, r),
    new Vector3(-0.86, -0.1, r),
    new Vector3(-0.76, -0.42, r),
    new Vector3(-0.45, -0.55, r),
    new Vector3(-0.05, -0.57, r),
    new Vector3(0.3, -0.6, r),
    new Vector3(0.5, -0.62, r),
  ];
}

/** 줄 끝의 플러그: 줄 끝 `end`에서 `direction`(책상 면 위)으로 놓인 손잡이와 쇠 끝. 바닥이 책상에 닿는다 */
function plugParts(end: Vector3, direction: Vector3): Geometry[] {
  const { grip, shell } = GAMEPAD.plug;
  const [gl, gw, gh] = grip;
  const [sl, sw, sh] = shell;
  const flat = direction.clone();
  flat.z = 0;
  const turn = new Matrix4().makeRotationFromQuaternion(quatFromUnitVectors([1, 0, 0], flat.normalize().toTuple()));
  const body = roundedBoxGeometry({ width: gl, height: gw, depth: gh, segments: 2, radius: 0.025 });
  body.translate(gl / 2 - 0.02, 0, gh / 2);
  // 쇠 끝은 아래쪽이 좁은 사다리꼴 (아랫면 점만 좁힌다)
  const tip = boxGeometry({ width: sl, height: sw, depth: sh });
  const pos = tip.attribute('position');
  for (let i = 0; i < pos.count; i++) if (pos.get(i, 2) < 0) pos.set(i, 1, pos.get(i, 1) * 0.78);
  pos.markChanged();
  tip.computeVertexNormals();
  tip.translate(gl - 0.02 + sl / 2, 0, gh / 2);
  const parts = [paint(body, 'shellBottom'), paint(tip, 'steel')];
  for (const p of parts) {
    p.applyMatrix4(turn);
    p.translate(end.x, end.y, 0);
  }
  return parts;
}

/** 패드·줄·플러그를 한 지오메트리로 */
export function gamepadGeometry(): Geometry {
  const parts = [...bodyParts(), ...dpadParts(), ...buttonParts(), ...pillParts()];

  const { exitX, boot, bootLength } = GAMEPAD.cable;
  const relief = cylinderGeometry({ radiusTop: boot * 0.7, radiusBottom: boot, height: bootLength, radialSegments: 12 });
  relief.translate(exitX, GAMEPAD.body.depth / 2 + bootLength / 2 - 0.03, gamepadTop() / 2);
  parts.push(paint(relief, 'shellBottom'));

  const path = new CatmullRomCurve3(gamepadCablePoints(), false, 'centripetal');
  parts.push(paint(tubeGeometry(path, { tubularSegments: 90, radius: GAMEPAD.cable.radius, radialSegments: 6, closed: false }), 'cable'));
  parts.push(...plugParts(path.getPoint(1), path.getTangent(1)));

  return mergeGeometries(parts);
}

// ---- 재질 ----

let palette: PaletteMaps | null = null;

/**
 * 팔레트 색 그림과 거칠기·금속성 그림 (glTF 규약: 초록 거칠기, 파랑 금속성). 해진 느낌은 결 있는 무광 플라스틱 묶음이다 (손 닿는 곳이 반들거린다).
 * 그림은 함께 쓰고 재질은 만들 때마다 새로 (추상화 보기가 갈아 끼우고 버린다).
 */
function gamepadMaterial(): Material {
  palette ??= ATLAS.maps();
  return paletteSceneMaterial(palette, 'plasticMatte', GAMEPAD.roomBoost);
}

/** 줄이 달린 레트로 게임 컨트롤러 (scene 노드). 원점은 패드 바닥 가운데, 돌림 0이면 줄이 나오는 위쪽 끝이 뒤(+y)다 */
export function gamepadNode(): Node {
  const group = new Node('gamepad');
  const mesh = new Mesh(gamepadGeometry(), gamepadMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}
