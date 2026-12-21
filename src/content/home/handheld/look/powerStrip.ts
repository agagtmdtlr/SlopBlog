import {
  CatmullRomCurve3,
  Path,
  Shape,
  boxGeometry,
  circleGeometry,
  cylinderGeometry,
  extrudeGeometry,
  latheGeometry,
  mergeGeometries,
  roundedBoxGeometry,
  torusGeometry,
  tubeGeometry,
  type Geometry,
} from '../../../../lib/geometry';
import { Matrix4, Vector3, quatFromUnitVectors } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { paletteAtlas, paletteSceneMaterial, type PaletteMaps } from './paletteAtlas';
import { ROOM } from './room';
import { ROOM_BOOST } from './roomBoost';
import { traceRoundedRect } from './roundedRect';

/**
 * 책상 위 2구 멀티탭과 꽂힌 휴대폰 충전기 (2026-12-13 사용자 요청: 보낸 사진처럼 콘센트와 충전기 장비를 만들어 배치).
 * 흰 2구 멀티탭(아래가 조금 넓은 두 단 몸체, 둥글게 파인 콘센트 구멍 둘에 핀 구멍과 놋쇠 접지 집게) 한쪽 구멍에 흰 충전기가 꽂혀 있고,
 * 충전기 위로 나온 흰 USB-C 케이블이 앞으로 넘어와 길쭉한 고리 뭉치로 감겨 검은 철사 끈으로 묶였다. 끝은 풀려 나와 USB-C 머리로 끝난다.
 * 멀티탭 자기 전선은 반대쪽 끝에서 나와 책상 오른쪽 끝을 넘어 바닥까지 늘어진다. 리소스 없음, 상표·글자 없음.
 *
 * 필기도구처럼 작은 팔레트 그림 한 장(`PALETTE`, 칸마다 색·거칠기·금속성)을 재질 하나로 쓰고 부품 uv를 칸 가운데로 찍어
 * 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 멀티탭 바닥 가운데, x 오른쪽(긴 쪽, 전선이 나오는 쪽), y 뒤, z 위.
 */
export const POWER_STRIP = {
  /** 멀티탭: 길이·폭(약 13.5 × 6cm), 아랫단·윗단 높이(합 약 3.7cm), 윗단이 안으로 들어간 폭, 모서리 반지름, 모서리 둥글기 */
  strip: { length: 1.5, width: 0.66, lower: 0.2, upper: 0.21, inset: 0.035, corner: 0.09, bevel: 0.02 },
  /** 콘센트 구멍: 반지름(지름 약 3.6cm), 가운데 x 자리, 핀 구멍 간격·반지름, 접지 집게 너비·높이 */
  socket: { radius: 0.2, x: 0.36, pinGap: 0.095, pinRadius: 0.026, clipWidth: 0.1, clipHeight: 0.12 },
  /** 충전기: 꽂힌 구멍(−x쪽), 홈 둘린 목 반지름·높이, 머리 너비·깊이·높이·모서리, 케이블 덮개 반지름·길이 */
  charger: { neck: 0.165, neckTop: 0.62, head: [0.34, 0.29, 0.34] as const, headRadius: 0.07, boot: 0.042, bootLength: 0.2 },
  /** 충전 케이블 반지름, 감긴 고리 수, 뭉치 가운데(x, y)·긴 반지름·짧은 반지름, 고리마다 쌓이는 높이, 묶은 자리(가운데에서 x로) */
  cable: { radius: 0.019, loops: 4, center: [-0.05, -0.75] as const, long: 0.6, short: 0.2, rise: 0.024, tie: 0.12 },
  /** 멀티탭 전선 반지름, 책상 끝까지 거리(원점에서 +x로, 놓인 자리 8.3에서 책상 오른쪽 끝 9.55까지) */
  cord: { radius: 0.03, edge: 1.25 },
  /** 방 빛(환경 맵)을 더 받는 배율 (필기도구와 같은 꾀) */
  roomBoost: ROOM_BOOST.powerStrip,
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 3 × 3 칸, 왼쪽 위부터 채운다 (가장 가까운 픽셀로 읽어 칸끼리 섞이지 않는다) */
const PALETTE = {
  plastic: { color: 0xeeeae1, roughness: 0.42, metal: 0 },
  socketFloor: { color: 0xd4cdbf, roughness: 0.6, metal: 0 },
  pinHole: { color: 0x2b2926, roughness: 0.8, metal: 0 },
  brass: { color: 0xc9a14c, roughness: 0.35, metal: 1 },
  charger: { color: 0xf1eee6, roughness: 0.62, metal: 0 },
  cable: { color: 0xf4f2ee, roughness: 0.38, metal: 0 },
  cord: { color: 0xdcd9d2, roughness: 0.5, metal: 0 },
  tie: { color: 0x1c1c1f, roughness: 0.45, metal: 0 },
  steel: { color: 0xb9bcc1, roughness: 0.25, metal: 1 },
} as const;

export type PowerSwatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 3);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function powerSwatchUv(swatch: PowerSwatch): [number, number] {
  return ATLAS.uv(swatch);
}

/** 지오메트리의 모든 uv를 한 칸으로 찍는다 (index 없는 지오메트리로 바꿔 합치기 좋게) */
const paint = ATLAS.paintFlat;

/** 둥근 네모 판을 z 0에서 `height`까지 돌출한다 (모서리를 `bevel`만큼 둥글리고 바깥 크기는 그대로). 구멍은 판을 뚫는다 */
function slab(width: number, depth: number, corner: number, height: number, bevel: number, holes: readonly [number, number, number][] = []): Geometry {
  const shape = new Shape();
  traceRoundedRect(shape, width - bevel * 2, depth - bevel * 2, Math.max(corner - bevel, 0.01));
  for (const [hx, hy, hr] of holes) {
    const hole = new Path();
    hole.absarc(hx, hy, hr + bevel, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = extrudeGeometry(shape, {
    depth: height - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geometry.translate(0, 0, bevel);
  return geometry;
}

/** 멀티탭 몸체·콘센트 구멍 속(핀 구멍, 놋쇠 접지 집게) */
function stripParts(): Geometry[] {
  const { length, width, lower, upper, inset, corner, bevel } = POWER_STRIP.strip;
  const { radius, x, pinGap, pinRadius, clipWidth, clipHeight } = POWER_STRIP.socket;
  const parts: Geometry[] = [];
  parts.push(paint(slab(length, width, corner, lower, bevel), 'plastic'));
  const top = slab(length - inset * 2, width - inset * 2, corner - inset / 2, upper, bevel, [
    [-x, 0, radius],
    [x, 0, radius],
  ]);
  top.translate(0, 0, lower);
  parts.push(paint(top, 'plastic'));
  for (const sx of [-x, x]) {
    // 구멍 바닥 (아랫단 윗면 위에 얇게 깔아 조금 어둡게)
    const floor = circleGeometry({ radius, segments: 24 });
    floor.translate(sx, 0, lower + 0.002);
    parts.push(paint(floor, 'socketFloor'));
    for (const side of [-1, 1]) {
      const pin = circleGeometry({ radius: pinRadius, segments: 12 });
      pin.translate(sx + side * pinGap, 0, lower + 0.004);
      parts.push(paint(pin, 'pinHole'));
      // 접지 집게: 구멍 벽 앞뒤(±y)에 붙은 휜 놋쇠 띠
      const clip = boxGeometry({ width: clipWidth, height: 0.018, depth: clipHeight });
      clip.translate(sx, side * (radius - 0.012), lower + clipHeight / 2);
      parts.push(paint(clip, 'brass'));
    }
  }
  return parts;
}

/** 충전기 목의 옆 윤곽: 구멍 바닥에서 위로 홈이 둘린 원기둥 */
function neckProfile(): [number, number][] {
  const { neck, neckTop } = POWER_STRIP.charger;
  const bottom = POWER_STRIP.strip.lower;
  const points: [number, number][] = [
    [0, bottom],
    [neck - 0.01, bottom],
  ];
  const ribs = 9;
  for (let i = 0; i <= ribs * 2; i++) {
    const z = bottom + 0.01 + ((neckTop - bottom - 0.02) * i) / (ribs * 2);
    points.push([i % 2 === 0 ? neck : neck - 0.012, z]);
  }
  points.push([neck - 0.01, neckTop], [0, neckTop]);
  return points;
}

/** 충전기 (−x 구멍에 꽂힘): 홈 목, 둥근 머리, 케이블 덮개. 덮개 위 끝 자리도 돌려준다 */
function chargerParts(): { parts: Geometry[]; top: Vector3 } {
  const { neckTop, head, headRadius, boot, bootLength } = POWER_STRIP.charger;
  const cx = -POWER_STRIP.socket.x;
  const neck = latheGeometry({ points: neckProfile(), segments: 20 });
  neck.rotateX(Math.PI / 2);
  neck.translate(cx, 0, 0);
  const [hw, hd, hh] = head;
  const headBox = roundedBoxGeometry({ width: hw, height: hd, depth: hh, segments: 3, radius: headRadius });
  headBox.translate(cx, 0, neckTop - 0.02 + hh / 2);
  const headTop = neckTop - 0.02 + hh;
  const bootGeometry = cylinderGeometry({ radiusTop: boot * 0.75, radiusBottom: boot, height: bootLength, radialSegments: 12 });
  bootGeometry.rotateX(Math.PI / 2);
  bootGeometry.translate(cx, 0, headTop + bootLength / 2 - 0.01);
  return {
    parts: [paint(neck, 'charger'), paint(headBox, 'charger'), paint(bootGeometry, 'charger')],
    top: new Vector3(cx, 0, headTop + bootLength - 0.02),
  };
}

/**
 * 충전 케이블 길의 점 (DOM 없음, 테스트): 충전기 위에서 솟아 앞으로 넘어와 뭉치 왼쪽 끝에 닿고, 길쭉한 고리로 `loops`번 감긴 뒤
 * (끈으로 묶은 자리에서 잘록하다) 왼쪽 끝에서 풀려 나와 −x로 뻗는다. 책상에 닿는 점은 높이가 케이블 반지름이다.
 */
export function chargerCablePoints(start: Vector3): Vector3[] {
  const { radius: r, loops, center, long, short, rise, tie } = POWER_STRIP.cable;
  const [cx, cy] = center;
  const left = cx - long;
  const points = [
    start.clone(),
    new Vector3(start.x, start.y - 0.01, start.z + 0.18),
    new Vector3(start.x - 0.06, start.y - 0.14, start.z + 0.27),
    new Vector3(start.x - 0.17, start.y - 0.34, start.z + 0.04),
    new Vector3(left - 0.04, cy + 0.18, 0.5),
    new Vector3(left - 0.06, cy + 0.08, 0.12),
  ];
  const steps = loops * 44;
  const tieX = cx + tie;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI + t * Math.PI * 2 * loops;
    const loop = t * loops;
    // 고리마다 크기·자리가 조금씩 다르다
    const a = long * (1 - 0.05 * Math.sin(loop * 2.3));
    const b = short * (0.85 + 0.15 * Math.sin(loop * 1.7 + 0.4));
    const x = cx + a * Math.cos(angle) + 0.03 * Math.sin(loop * 2.9);
    // 묶은 자리 가까이서 고리가 잘록하다
    const pinch = 0.3 + 0.7 * smooth(Math.abs(x - tieX) / 0.3);
    const y = cy + b * pinch * Math.sin(angle) + 0.02 * Math.sin(loop * 1.3);
    points.push(new Vector3(x, y, r + rise * loop));
  }
  // 풀려 나온 끝: 왼쪽 끝에서 앞으로 돌아 −x로
  points.push(new Vector3(left - 0.08, cy - 0.13, r), new Vector3(left - 0.3, cy - 0.2, r), new Vector3(left - 0.62, cy - 0.15, r), new Vector3(left - 0.95, cy - 0.05, r));
  return points;
}

/** 0..1에서 부드럽게 0→1 (넘으면 1) */
function smooth(x: number): number {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * 멀티탭 전선 길의 점 (DOM 없음, 테스트): +x 끝에서 나와 책상 위를 지나 책상 끝(`cord.edge`)을 넘어 바닥(`ROOM.floor`)까지 늘어지고
 * 바닥에서 벽 쪽(+y)으로 조금 눕는다.
 */
export function cordPoints(): Vector3[] {
  const { radius: r, edge } = POWER_STRIP.cord;
  const end = POWER_STRIP.strip.length / 2;
  const floor = ROOM.floor;
  return [
    new Vector3(end + 0.06, 0, 0.12),
    new Vector3(end + 0.18, 0.01, 0.07),
    new Vector3(end + 0.3, 0.03, r),
    new Vector3(edge - 0.12, 0.06, r + 0.002),
    new Vector3(edge + 0.02, 0.08, -0.04),
    new Vector3(edge + 0.07, 0.1, -0.3),
    new Vector3(edge + 0.08, 0.14, -1.6),
    new Vector3(edge + 0.06, 0.2, floor * 0.55),
    new Vector3(edge + 0.05, 0.26, floor + 0.5),
    new Vector3(edge + 0.1, 0.4, floor + r),
    new Vector3(edge + 0.12, 1.2, floor + r),
    new Vector3(edge + 0.1, 2.2, floor + r),
  ];
}

/** 철사 끈: 뭉치 잘록한 자리를 세로로 두른 납작한 고리와 위로 꼬아 나온 짧은 끝 */
function tieParts(): Geometry[] {
  const { center, tie, radius, rise, loops } = POWER_STRIP.cable;
  const [cx, cy] = center;
  const height = rise * loops + radius * 2;
  const ring = torusGeometry({ radius: 1, tube: 0.012, radialSegments: 6, tubularSegments: 20 });
  // 고리를 y·z 면에 세우고 뭉치 단면에 맞춰 늘인다 (지름 방향만 늘이고 굵기는 그대로 두려고 점을 직접 옮긴다)
  const pos = ring.attribute('position');
  const ry = 0.095;
  const rz = height / 2 + 0.012;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.get(i, 0);
    const y = pos.get(i, 1);
    const z = pos.get(i, 2);
    const len = Math.hypot(x, y) || 1;
    const k = (len - 1) / len;
    // 고리 가운데선 (x, y)/len에서 굵기 몫 k만큼 벗어난 점
    const ux = x / len;
    const uy = y / len;
    pos.set(i, 0, z);
    pos.set(i, 1, uy * ry + uy * k * len);
    pos.set(i, 2, ux * rz + ux * k * len);
  }
  ring.computeVertexNormals();
  ring.translate(cx + tie, cy, height / 2);
  const twist = cylinderGeometry({ radiusTop: 0.01, radiusBottom: 0.01, height: 0.16, radialSegments: 6 });
  twist.rotateX(Math.PI / 2);
  twist.rotateY(0.5);
  twist.translate(cx + tie + 0.03, cy, height + 0.07);
  return [paint(ring, 'tie'), paint(twist, 'tie')];
}

/** USB-C 머리: 케이블 끝 `end`에서 `direction`으로 덮개(흰 플라스틱)와 쇠 끝 */
function plugParts(end: Vector3, direction: Vector3): Geometry[] {
  const turn = new Matrix4().makeRotationFromQuaternion(quatFromUnitVectors([0, 0, 1], direction.clone().normalize().toTuple()));
  const mold = roundedBoxGeometry({ width: 0.13, height: 0.068, depth: 0.22, segments: 2, radius: 0.03 });
  mold.translate(0, 0, 0.1);
  const tip = roundedBoxGeometry({ width: 0.092, height: 0.028, depth: 0.08, segments: 1, radius: 0.012 });
  tip.translate(0, 0, 0.24);
  const parts = [paint(mold, 'cable'), paint(tip, 'steel')];
  for (const p of parts) {
    p.applyMatrix4(turn);
    p.translate(end.x, end.y, end.z);
  }
  return parts;
}

/** 멀티탭·충전기·케이블·전선을 한 지오메트리로 */
export function powerStripGeometry(): Geometry {
  const parts = stripParts();
  const charger = chargerParts();
  parts.push(...charger.parts);

  const cablePath = new CatmullRomCurve3(chargerCablePoints(charger.top));
  parts.push(paint(tubeGeometry(cablePath, { tubularSegments: 560, radius: POWER_STRIP.cable.radius, radialSegments: 5, closed: false }), 'cable'));
  const tailEnd = cablePath.getPoint(1);
  const tangent = cablePath.getTangent(1);
  parts.push(...plugParts(new Vector3(tailEnd.x, tailEnd.y, 0.034), new Vector3(tangent.x, tangent.y, 0)));
  parts.push(...tieParts());

  const cordPath = new CatmullRomCurve3(cordPoints());
  parts.push(paint(tubeGeometry(cordPath, { tubularSegments: 120, radius: POWER_STRIP.cord.radius, radialSegments: 6, closed: false }), 'cord'));
  const cordBoot = cylinderGeometry({ radiusTop: 0.045, radiusBottom: 0.06, height: 0.12, radialSegments: 12 });
  cordBoot.rotateZ(Math.PI / 2);
  cordBoot.translate(POWER_STRIP.strip.length / 2 + 0.02, 0, 0.12);
  parts.push(paint(cordBoot, 'cord'));

  const merged = mergeGeometries(parts);
  return merged;
}

// ---- 재질 ----

let palette: PaletteMaps | null = null;

/** 팔레트 색 그림과 거칠기·금속성 그림 (glTF 규약: 초록 거칠기, 파랑 금속성). 그림은 함께 쓰고 재질은 만들 때마다 새로 (추상화 보기가 갈아 끼우고 버린다) */
function powerStripMaterial(): Material {
  palette ??= ATLAS.maps();
  return paletteSceneMaterial(palette, undefined, POWER_STRIP.roomBoost);
}

/** 충전기가 꽂힌 2구 멀티탭과 감긴 충전 케이블 scene 노드. 원점은 멀티탭 바닥 가운데, 돌림 0이면 전선이 +x(오른쪽)로 나온다 */
export function powerStripNode(): Node {
  const group = new Node('powerStrip');
  const mesh = new Mesh(powerStripGeometry(), powerStripMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}
