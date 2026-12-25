import { circleGeometry, cylinderGeometry, latheGeometry, mergeGeometries, type Geometry } from '../../../../lib/geometry';
import { Matrix4, Vector3, quatFromUnitVectors } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { ROOM_BOOST } from './roomBoost';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';

/**
 * 라디오 위 작은 화분 (2026-12-13 사용자 요청: 라디오 위에 작은 화분). 빛바랜 테라코타 화분에 동전 같은 둥근 잎의 필레아가 자란다.
 * 잎은 잎자루가 잎 한가운데 밑에 붙는 둥근 잎이고, 아래 잎일수록 바깥으로 눕는다. 리소스 없음, 상표·글자 없음.
 *
 * 필기도구(`stationery.ts`)와 같은 꾀로 작은 팔레트 그림 한 장(`PALETTE`)을 색·거칠기·금속성 그림으로 쓰고 부품의 uv를 칸 가운데로 찍어
 * 메시 하나(그리기 호출 하나, 그림자 깊이 그림에도 하나)다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 화분 바닥 가운데, x 오른쪽, y 뒤, z 위.
 */
export const PLANT = {
  /** 화분: 바닥·몸통 위 바깥 반지름(지름 약 5 → 6cm), 몸통 높이, 테두리(바깥 반지름, 높이), 벽 두께, 흙 높이 */
  pot: { bottom: 0.27, top: 0.33, body: 0.46, rim: { radius: 0.36, height: 0.13 }, wall: 0.035, soil: 0.5 },
  /** 둥근 판 둘레 칸 수 (화분, 잎) */
  segments: { pot: 18, leaf: 12 },
  /** 줄기: 흙 위 높이, 반지름 */
  stem: { height: 0.32, radius: 0.025 },
  /** 잎자루 반지름 */
  petiole: 0.011,
  /** 잎 오목한 정도 (가장자리가 가운데보다 반지름 × 이만큼 높다) */
  cup: 0.18,
  /** 방 빛(환경 맵)을 더 받는 배율 (필기도구와 같은 꾀) */
  roomBoost: ROOM_BOOST.plant,
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 3 × 3 칸, 왼쪽 위부터 채운다 */
const PALETTE = {
  terracotta: { color: 0xc0714a, roughness: 0.85, metal: 0 },
  terracottaPale: { color: 0xd9a27c, roughness: 0.9, metal: 0 },
  soil: { color: 0x3a2a20, roughness: 0.95, metal: 0 },
  leaf: { color: 0x4f8a3c, roughness: 0.45, metal: 0 },
  leafYoung: { color: 0x86ad4a, roughness: 0.45, metal: 0 },
  leafUnder: { color: 0x8fae78, roughness: 0.6, metal: 0 },
  stem: { color: 0x6f9a4a, roughness: 0.55, metal: 0 },
} as const;

export type PlantSwatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 3);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function plantSwatchUv(swatch: PlantSwatch): [number, number] {
  return ATLAS.uv(swatch);
}

/** 지오메트리의 모든 uv를 한 칸으로 찍는다 */
const paint = ATLAS.paint;

/** 화분 팔레트로 칠한다 (색인 없는 지오메트리로 바꾼다) */
export const paintPlant = ATLAS.paintFlat;

/** 화분 바깥 반지름 (높이 z, 몸통은 위로 조금 넓고 그 위가 테두리) */
export function potOuter(z: number): number {
  const { bottom, top, body, rim } = PLANT.pot;
  if (z >= body) return rim.radius;
  return bottom + ((top - bottom) * Math.max(z, 0)) / body;
}

/** 화분 꼭대기 (테두리 윗면) 높이 */
export const potHeight = (): number => PLANT.pot.body + PLANT.pot.rim.height;

/**
 * 화분 옆 윤곽 (반지름, 높이)과 점마다의 칸. 바닥 가운데에서 바깥 벽, 테두리, 둥근 입술을 넘어 안 벽을 흙까지 내려와 흙 가운데까지.
 * 칸이 바뀌는 곳은 조금 띄운 점을 하나 더 둔다.
 */
export function potProfile(): { points: [number, number][]; swatches: PlantSwatch[] } {
  const { bottom, body, rim, wall, soil } = PLANT.pot;
  const points: [number, number][] = [];
  const swatches: PlantSwatch[] = [];
  const add = (x: number, z: number, swatch: PlantSwatch) => {
    points.push([x, z]);
    swatches.push(swatch);
  };
  const top = body + rim.height;
  add(0, 0, 'terracotta');
  add(bottom - 0.03, 0, 'terracotta');
  add(potOuter(0.025), 0.025, 'terracotta');
  for (let i = 1; i <= 4; i++) add(potOuter((body * i) / 4 - 0.001), (body * i) / 4 - 0.001, 'terracotta');
  // 테두리: 몸통에서 바깥으로 나와 곧게 선다 (물때로 조금 밝다)
  add(rim.radius, body + 0.002, 'terracottaPale');
  add(rim.radius, top - wall / 2, 'terracottaPale');
  const lip = rim.radius - wall / 2;
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    add(lip + (Math.cos(a) * wall) / 2, top - wall / 2 + (Math.sin(a) * wall) / 2, 'terracottaPale');
  }
  add(rim.radius - wall, top - wall / 2, 'terracotta');
  add(rim.radius - wall, soil + 0.002, 'terracotta');
  add(rim.radius - wall - 0.002, soil, 'soil');
  add(0, soil + 0.03, 'soil');
  return { points, swatches };
}

/** 잎 하나: 잎자루가 나오는 줄기 높이(흙 위 몫 0~1), 방위각, 잎 가운데까지 바깥 거리, 잎 가운데 높이(흙 위), 반지름, 바깥으로 눕는 각, 칸 */
export interface PlantLeaf {
  readonly from: number;
  readonly angle: number;
  readonly reach: number;
  readonly rise: number;
  readonly radius: number;
  readonly tilt: number;
  readonly swatch: PlantSwatch;
}

/** 잎들: 황금각으로 돌며 위로 갈수록 작고 곧추선다 (고정 값이라 매번 같다) */
export const PLANT_LEAVES: readonly PlantLeaf[] = Array.from({ length: 11 }, (_, i) => {
  const t = i / 10;
  return {
    from: 0.15 + 0.85 * t,
    angle: i * 2.39996 + 0.4,
    reach: 0.5 - 0.32 * t,
    rise: 0.08 + 0.42 * t,
    radius: 0.2 - 0.07 * t + (i % 3 === 0 ? 0.02 : 0),
    tilt: 1.05 - 0.75 * t,
    swatch: t > 0.75 ? 'leafYoung' : 'leaf',
  };
});

/** 잎 가운데 자리 (화분 원점 기준) */
export function leafCenter(leaf: PlantLeaf): Vector3 {
  return new Vector3(Math.cos(leaf.angle) * leaf.reach, Math.sin(leaf.angle) * leaf.reach, PLANT.pot.soil + leaf.rise);
}

/** 잎자루가 줄기에서 나오는 자리 */
export function leafBase(leaf: PlantLeaf): Vector3 {
  return new Vector3(0, 0, PLANT.pot.soil + PLANT.stem.height * leaf.from);
}

/** a에서 b까지 가는 막대 (둘레 4칸) */
function rod(a: Vector3, b: Vector3, radius: number, swatch: PlantSwatch): Geometry {
  const length = a.distanceTo(b);
  const part = cylinderGeometry({ radiusTop: radius * 0.8, radiusBottom: radius, height: length, radialSegments: 4, heightSegments: 1, openEnded: true });
  // 원기둥은 +y 축이다: z로 세운 뒤 a → b로 돌린다
  part.rotateX(Math.PI / 2);
  part.translate(0, 0, length / 2);
  part.applyMatrix4(new Matrix4().makeRotationFromQuaternion(quatFromUnitVectors([0, 0, 1], b.clone().sub(a).normalize().toTuple())));
  part.translate(a.x, a.y, a.z);
  return paint(part.toNonIndexed(), swatch);
}

/** 둥근 잎 (윗면과 연한 아랫면). 가운데가 오목하고, 바깥으로 tilt만큼 눕는다 */
function leafGeometry(leaf: PlantLeaf): Geometry {
  const { radius } = leaf;
  const make = (under: boolean) => {
    const disc = circleGeometry({ radius, segments: PLANT.segments.leaf });
    const position = disc.attribute('position');
    for (let i = 0; i < position.count; i++) {
      const d = Math.hypot(position.get(i, 0), position.get(i, 1));
      position.set(i, 2, (PLANT.cup * d * d) / radius - (under ? 0.006 : 0));
    }
    if (under) disc.scale(1, -1, 1); // 감는 방향을 뒤집어 아래를 보게 한다
    position.markChanged();
    disc.computeVertexNormals();
    return paint(disc.toNonIndexed(), under ? 'leafUnder' : leaf.swatch);
  };
  const parts = [make(false), make(true)];
  const merged = mergeGeometries(parts);
  // 바깥(방위각 쪽)으로 눕힌 뒤 자리로
  merged.rotateY(leaf.tilt);
  merged.rotateZ(leaf.angle);
  const c = leafCenter(leaf);
  merged.translate(c.x, c.y, c.z);
  return merged;
}

/** 흙까지 담긴 빈 화분 (침대 머리맡 선반 `bedShelf.ts`도 쓴다). 원점은 화분 바닥 가운데 */
export function potGeometry(): Geometry {
  const { points, swatches } = potProfile();
  const pot = latheGeometry({ points, segments: PLANT.segments.pot });
  const uv = pot.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = plantSwatchUv(swatches[i % points.length]);
    uv.set(i, 0, u);
    uv.set(i, 1, v);
  }
  uv.markChanged();
  pot.rotateX(Math.PI / 2);
  return pot.toNonIndexed();
}

/** 화분과 필레아를 한 지오메트리로. 원점은 화분 바닥 가운데 */
export function plantGeometry(): Geometry {
  const parts: Geometry[] = [potGeometry()];

  const soil = PLANT.pot.soil;
  parts.push(rod(new Vector3(0, 0, soil - 0.02), new Vector3(0, 0, soil + PLANT.stem.height), PLANT.stem.radius, 'stem'));
  for (const leaf of PLANT_LEAVES) {
    // 잎자루는 잎 가운데 밑(아랫면)에 붙는다
    parts.push(rod(leafBase(leaf), leafCenter(leaf).add(new Vector3(0, 0, -0.008)), PLANT.petiole, 'stem'));
    parts.push(leafGeometry(leaf));
  }
  return mergeGeometries(parts);
}

// ---- 재질 ----

/** 화분 팔레트 재질 */
export const plantMaterial = (roomBoost: number = PLANT.roomBoost): Material => paletteSceneMaterial(ATLAS.maps(), 'ceramic', roomBoost);

/** 라디오 위 작은 화분 (scene 노드). 원점은 화분 바닥 가운데 */
export function plantNode(): Node {
  const group = new Node('plant');
  const mesh = new Mesh(plantGeometry(), plantMaterial());
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}
