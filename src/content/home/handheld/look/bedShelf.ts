import { CatmullRomCurve3, Geometry, cylinderGeometry, latheGeometry, mergeGeometries, roundedBoxGeometry, sphereGeometry, torusGeometry, tubeGeometry } from '../../../../lib/geometry';
import { Matrix4, Vector3 } from '../../../../lib/math';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node } from '../../../../lib/scene';
import { bedWood } from './bed';
import { CASSETTES, cassettePileGeometry, cassettesSpec, type CassetteItem } from './cassettes';
import { mergeByMaterial } from './chair';
import { homeSceneMaterial } from './homeSceneMaterial';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';
import { paintPlant, plantMaterial, potGeometry, potHeight, type PlantSwatch } from './plant';
import { SceneParts } from './studentDesk';

/**
 * 침대 머리맡 선반 (2026-12-25 사용자 요청: "침대 쪽에 헤드보드랑, 작은 선반을 채워서 꾸미면 덜 심심할거 같아", 같이 보낸 이미지를 따른다).
 * 머리판(`bed.ts`의 `BED.headboard`) 바로 위 뒤 벽에 침대 폭만 한 나무 선반을 달고 왼쪽부터 눕혀 쌓은 카세트, 세워 둔 카세트 넷, 카세트 더미 하나 더,
 * 머리가 큰 작은 피규어, 덩굴이 선반 앞으로 늘어지는 화분을 올렸다. 카세트 그림·재질은 `cassettes.ts`, 화분과 팔레트는 `plant.ts`의 것을 쓴다.
 * 피규어는 지어낸 인물이다: 털모자와 목도리를 한 아이가 졸린 눈으로 작은 테이프를 안고 있다 (실제 인물·캐릭터·장난감 상품의 꼴을 따르지 않는다). 리소스 없음.
 * 더 위의 벽 선반(`mediaProps.ts`의 `wallShelfNode`)은 그대로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 선반 판 밑면 가운데 벽면, x 벽을 따라 오른쪽, y 위, z 벽에서 방 쪽 (`wallShelf`와 같다).
 */
export const BED_SHELF = {
  /** 판 길이(약 82cm)·깊이·두께, 판 밑 벽에 댄 받침 각목 높이·두께 */
  board: { length: 9.1, depth: 1.55, thickness: 0.28 },
  cleat: { inset: 0.5, height: 0.26, depth: 0.2 },
  /** 물건 자리 (선반 x, 벽에서 z) */
  leftPile: { x: -3.0, z: 0.82 },
  standing: { x: -1.62, z: 0.78, gap: 0.02 },
  rightPile: { x: -0.2, z: 0.82 },
  figure: { x: 1.55, z: 0.8, turn: -0.22 },
  /** 화분: 라디오 위 화분을 키운 배율 */
  plant: { x: 3.3, z: 0.78, scale: 1.4 },
  /** 늘어진 덩굴: 화분에서 나가는 방위각(0 = 오른쪽, π/2 = 방 쪽), 선반 앞 끝을 넘는 x(화분 기준), 선반 판 밑으로 늘어진 길이 */
  vines: [
    { angle: 2.5, x: -0.62, drop: 0.45 },
    { angle: 1.95, x: -0.22, drop: 1.15 },
    { angle: 1.3, x: 0.3, drop: 0.7 },
    { angle: 0.75, x: 0.72, drop: 1.6 },
  ],
  /** 흙 위로 무성한 잎 수, 잎 길이 (화분 쪽 → 덩굴 끝), 덩굴에서 잎 사이 */
  crown: 26,
  leaf: [0.42, 0.24] as const,
  spacing: 0.24,
  seed: 1225,
  /** 카세트·피규어·화분이 방 빛을 더 받는 배율 (침대 쪽은 창빛이 닿지 않는 그늘이다) */
  roomBoost: 2.2,
} as const;

/** 카세트 좌표(x 긴 쪽, +y 등, z 위) → 선반 좌표: 눕힌 더미는 등이 방 쪽을 본다 */
const LYING = new Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
/** 세운 카세트: 긴 쪽이 위, 등이 방 쪽 */
const UPRIGHT = new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);

/** 눕혀 쌓은 두 더미 (아래에서부터) */
export const SHELF_PILES: Readonly<Record<'leftPile' | 'rightPile', readonly CassetteItem[]>> = {
  leftPile: [
    { kind: 'box', art: 'road', x: 0, y: 0, turn: 0.02 },
    { kind: 'box', art: 'teal', x: 0.04, y: 0.01, turn: -0.05 },
    { kind: 'box', art: 'pixel', x: -0.03, y: 0, turn: 0.03 },
    { kind: 'tape', art: 'nightRadio', x: 0.02, y: -0.01, turn: -0.08 },
  ],
  rightPile: [
    { kind: 'box', art: 'sunset', x: 0, y: 0, turn: -0.03 },
    { kind: 'box', art: 'road', x: -0.03, y: 0.01, turn: 0.05 },
    { kind: 'tape', art: 'studyBeats', x: 0.03, y: 0, turn: 0.1 },
  ],
};
/** 세워 둔 넷 (왼쪽부터) */
const STANDING = ['pixel', 'sunset', 'teal', 'road'] as const;

/** 선반 위 카세트 모두 (메시 하나) */
export function shelfCassettesGeometry(): Geometry {
  const top = BED_SHELF.board.thickness;
  const parts: Geometry[] = [];
  for (const name of ['leftPile', 'rightPile'] as const) {
    const pile = cassettePileGeometry(SHELF_PILES[name]);
    pile.applyMatrix4(LYING);
    pile.translate(BED_SHELF[name].x, top, BED_SHELF[name].z);
    parts.push(pile);
  }
  const { length, height } = CASSETTES.box;
  STANDING.forEach((art, i) => {
    const one = cassettePileGeometry([{ kind: 'box', art, x: 0, y: 0, turn: 0 }]);
    one.applyMatrix4(UPRIGHT);
    // 원점은 상자 바닥 가운데였다: 두께는 x로 0부터, 길이는 위아래로 반씩
    const x = BED_SHELF.standing.x + (i - STANDING.length / 2) * (height + BED_SHELF.standing.gap);
    one.translate(x, top + length / 2, BED_SHELF.standing.z + (i % 2 ? 0.03 : 0));
    parts.push(one);
  });
  return mergeGeometries(parts);
}

// ---- 피규어 ----

const FIGURE_ATLAS = paletteAtlas(
  {
    skin: { color: 0xe4dccb, roughness: 0.5, metal: 0 },
    blush: { color: 0xe0a084, roughness: 0.55, metal: 0 },
    ink: { color: 0x33241f, roughness: 0.4, metal: 0 },
    hair: { color: 0x5a3524, roughness: 0.6, metal: 0 },
    knit: { color: 0x5fb3a8, roughness: 0.85, metal: 0 },
    knitPale: { color: 0xece0c4, roughness: 0.9, metal: 0 },
    coat: { color: 0x6a80b4, roughness: 0.6, metal: 0 },
    scarf: { color: 0xdb6a42, roughness: 0.85, metal: 0 },
    boot: { color: 0x9a7a54, roughness: 0.5, metal: 0 },
  },
  3,
);
type FigureTone = Parameters<typeof FIGURE_ATLAS.uv>[0];

/** 피규어 전체 높이 (약 14cm) */
export const FIGURE_HEIGHT = 1.58;

/** 털모자를 쓴 졸린 아이 (원점은 두 발 사이 바닥, y 위, +z가 얼굴) */
export function figureGeometry(): Geometry {
  const parts: Geometry[] = [];
  const add = (g: Geometry, tone: FigureTone, x = 0, y = 0, z = 0) => {
    g.translate(x, y, z);
    parts.push(FIGURE_ATLAS.paintFlat(g, tone));
  };
  const ball = (radius: number, scale: readonly [number, number, number] = [1, 1, 1], segments = 16) => {
    const g = sphereGeometry({ radius, widthSegments: segments, heightSegments: Math.round(segments * 0.7) });
    g.scale(...scale);
    return g;
  };
  // 장화와 다리
  for (const side of [-1, 1]) {
    add(roundedBoxGeometry({ width: 0.17, height: 0.13, depth: 0.25, segments: 2, radius: 0.05 }), 'boot', side * 0.11, 0.065, 0.03);
    add(cylinderGeometry({ radiusTop: 0.07, radiusBottom: 0.075, height: 0.12, radialSegments: 10 }), 'coat', side * 0.11, 0.17, 0);
  }
  // 밑이 넓은 솜 외투와 밑단
  add(latheGeometry({ points: [[0, 0.19], [0.25, 0.19], [0.275, 0.24], [0.25, 0.4], [0.19, 0.58], [0.1, 0.66], [0, 0.67]], segments: 18 }), 'coat');
  const hem = torusGeometry({ radius: 0.262, tube: 0.028, radialSegments: 6, tubularSegments: 20 });
  hem.rotateX(Math.PI / 2);
  add(hem, 'knitPale', 0, 0.225, 0);
  // 두 팔: 앞으로 모아 작은 테이프를 안는다
  for (const side of [-1, 1]) {
    const arm = new CatmullRomCurve3([new Vector3(side * 0.17, 0.55, 0), new Vector3(side * 0.27, 0.42, 0.1), new Vector3(side * 0.15, 0.37, 0.27)]);
    add(tubeGeometry(arm, { tubularSegments: 8, radius: 0.058, radialSegments: 8 }), 'coat');
    add(ball(0.06, [1, 1, 1], 10), 'skin', side * 0.14, 0.37, 0.285);
  }
  add(roundedBoxGeometry({ width: 0.25, height: 0.16, depth: 0.045, segments: 2, radius: 0.018 }), 'knitPale', 0, 0.38, 0.3);
  for (const side of [-1, 1]) {
    const reel = cylinderGeometry({ radiusTop: 0.026, radiusBottom: 0.026, height: 0.012, radialSegments: 10 });
    reel.rotateX(Math.PI / 2);
    add(reel, 'ink', side * 0.05, 0.385, 0.325);
  }
  // 목도리와 한쪽으로 늘어진 끝
  const wrap = torusGeometry({ radius: 0.15, tube: 0.07, radialSegments: 8, tubularSegments: 18 });
  wrap.rotateX(Math.PI / 2);
  add(wrap, 'scarf', 0, 0.66, 0.01);
  const tail = roundedBoxGeometry({ width: 0.11, height: 0.24, depth: 0.05, segments: 2, radius: 0.02 });
  tail.rotateZ(0.16);
  add(tail, 'scarf', 0.13, 0.55, 0.2);

  // 큰 머리: 옆으로 조금 넓은 둥근 얼굴
  const head = { y: 1.0, r: 0.36 };
  const face = [1.1, 0.95, 0.98] as const;
  add(ball(head.r, face, 26), 'skin', 0, head.y, 0);
  /** 얼굴 겉면의 점 (옆 각, 위 각), `out`만큼 띄운다 */
  const onFace = (yaw: number, pitch: number, out: number): [number, number, number] => {
    const r = head.r + out;
    return [Math.sin(yaw) * Math.cos(pitch) * r * face[0], head.y + Math.sin(pitch) * r * face[1], Math.cos(yaw) * Math.cos(pitch) * r * face[2]];
  };
  // 감긴 눈(아래로 처진 짧은 호), 발그레한 볼, 코, 작은 웃음
  const arc = (yaw: number, pitch: number, half: number, sag: number, radius: number) => {
    const at = (t: number) => new Vector3(...onFace(yaw + t * half, pitch + sag * (t * t - 1), 0.004));
    return tubeGeometry(new CatmullRomCurve3([at(-1), at(-0.5), at(0), at(0.5), at(1)]), { tubularSegments: 10, radius, radialSegments: 5 });
  };
  for (const side of [-1, 1]) {
    add(arc(side * 0.42, -0.02, 0.15, 0.1, 0.013), 'ink');
    const cheek = ball(0.055, [1, 0.7, 0.35], 10);
    cheek.rotateY(side * 0.66);
    add(cheek, 'blush', ...onFace(side * 0.66, -0.27, -0.004));
  }
  add(ball(0.03, [1, 0.8, 0.9], 10), 'skin', ...onFace(0, -0.14, 0.006));
  add(arc(0, -0.34, 0.1, 0.06, 0.01), 'ink');
  // 모자 밑으로 나온 앞머리와 옆머리
  for (const [yaw, pitch, size] of [[-0.62, 0.3, 0.1], [-0.28, 0.34, 0.11], [0.08, 0.33, 0.115], [0.44, 0.31, 0.105], [0.95, 0.12, 0.11], [-0.98, 0.12, 0.11], [1.35, 0.0, 0.12], [-1.35, 0.0, 0.12]] as const) {
    const lock = ball(size, [0.95, 0.75, 0.42], 10);
    lock.rotateY(yaw);
    add(lock, 'hair', ...onFace(yaw, pitch, 0.002));
  }
  add(ball(head.r * 1.02, [1.08, 0.9, 0.9], 18), 'hair', 0, head.y + 0.01, -0.045);
  // 털모자: 접어 올린 단, 봉긋한 몸, 방울
  const crown = sphereGeometry({ radius: 0.4, widthSegments: 24, heightSegments: 9, thetaLength: Math.PI / 2 });
  crown.scale(1.06, 0.84, 1.0);
  add(crown, 'knit', 0, head.y + 0.13, -0.02);
  const cuff = torusGeometry({ radius: 0.385, tube: 0.062, radialSegments: 8, tubularSegments: 26 });
  cuff.rotateX(Math.PI / 2);
  cuff.scale(1.06, 1.15, 1.0);
  add(cuff, 'knitPale', 0, head.y + 0.15, -0.02);
  add(ball(0.095, [1, 1, 1], 12), 'knitPale', 0, FIGURE_HEIGHT - 0.095, -0.02);
  return mergeGeometries(parts);
}

// ---- 화분 ----

/** 뾰족한 달걀꼴 잎 하나 (앞뒤 두 면). `base`에서 `along`으로 뻗고 `face` 쪽을 본다. 가운데 맥을 따라 살짝 접혔다 */
function leafGeometry(base: Vector3, along: Vector3, face: Vector3, length: number, swatch: PlantSwatch): Geometry {
  const y = along.clone().normalize();
  const x = new Vector3().crossVectors(y, face).normalize();
  const z = new Vector3().crossVectors(x, y);
  const half = [[0, 0], [0.27, 0.14], [0.36, 0.38], [0.22, 0.72], [0, 1]] as const;
  const sides: Record<'top' | 'under', number[]> = { top: [], under: [] };
  const put = (to: number[], u: number, v: number) => {
    const lift = Math.abs(u) * 0.3 - v * v * 0.2;
    for (const axis of ['x', 'y', 'z'] as const) to.push(base[axis] + (x[axis] * u + y[axis] * v + z[axis] * lift) * length);
  };
  for (const side of [1, -1])
    for (let i = 1; i < half.length - 1; i++) {
      const corners = [half[0], half[i], half[i + 1]];
      if (side < 0) corners.reverse();
      for (const [u, v] of corners) put(sides.top, u * side, v);
      for (const [u, v] of corners.reverse()) put(sides.under, u * side, v);
    }
  const build = (positions: number[], tone: PlantSwatch) => {
    const g = new Geometry();
    g.setAttribute('position', new Float32Array(positions), 3);
    g.setAttribute('uv', new Float32Array((positions.length / 3) * 2), 2);
    g.computeVertexNormals();
    return paintPlant(g, tone);
  };
  return mergeGeometries([build(sides.top, swatch), build(sides.under, 'leafUnder')]);
}

/** 화분과 늘어진 덩굴 (선반 좌표) */
export function shelfPlantGeometry(): Geometry {
  const { plant, board, crown, vines, leaf, spacing, seed } = BED_SHELF;
  const rand = createRandom(seed);
  const tone = (): PlantSwatch => (rand() < 0.35 ? 'leafYoung' : 'leaf');
  // 흙은 잎에 가려 안 보이므로 화분 전체를 그늘에서도 읽히는 밝은 흙빛 하나로 칠한다
  const pot = paintPlant(potGeometry(), 'terracottaPale');
  // 화분은 z가 위다: 선반 좌표(y 위)로 세운다
  pot.rotateX(-Math.PI / 2);
  pot.scale(plant.scale, plant.scale, plant.scale);
  pot.translate(plant.x, board.thickness, plant.z);
  const parts: Geometry[] = [pot];
  const rim = board.thickness + potHeight() * plant.scale;
  const radius = 0.36 * plant.scale;
  /** 벽(포스터)과 닿지 않게 */
  const clear = (v: Vector3) => {
    v.z = Math.max(v.z, 0.12);
    return v;
  };
  for (let i = 0; i < crown; i++) {
    const t = Math.sqrt((i + 0.5) / crown);
    const a = i * 2.39996;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const base = clear(new Vector3(plant.x + dx * t * radius * 0.85, rim + 0.02 + (1 - t) * 0.42 + rand() * 0.1, plant.z + dz * t * radius * 0.85));
    const size = leaf[0] * (0.85 + rand() * 0.3);
    // 벽 쪽 잎은 위로 세워 벽에 들지 않는다
    const back = Math.max(0, -dz);
    parts.push(leafGeometry(base, new Vector3(dx * (0.5 + t), 0.8 - t * 0.75 + back, dz * (0.5 + t) * (dz < 0 ? 0.2 : 1)), new Vector3(dx * 0.4, 1, dz * 0.4 + 0.3), size, tone()));
  }
  const edge = board.depth;
  for (const { angle, x, drop } of vines) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const hang = plant.x + x;
    const points = [
      new Vector3(plant.x + c * radius * 0.5, rim - 0.08, plant.z + s * radius * 0.5),
      new Vector3(plant.x + c * radius * 1.1, rim + 0.1, plant.z + s * radius * 1.1),
      new Vector3((plant.x + c * radius * 1.35 + hang) / 2, rim - 0.36, edge - 0.02),
      new Vector3(hang, board.thickness + 0.02, edge + 0.1),
      new Vector3(hang + 0.05, -drop * 0.5, edge + 0.09),
      new Vector3(hang + (x < 0 ? -0.06 : 0.08), -drop, edge + 0.05),
    ];
    const curve = new CatmullRomCurve3(points);
    parts.push(paintPlant(tubeGeometry(curve, { tubularSegments: 22, radius: 0.016, radialSegments: 4 }), 'stem'));
    const count = Math.round(curve.getLength() / spacing);
    const at = curve.getSpacedPoints(count);
    for (let i = 2; i <= count; i++) {
      const side = i % 2 ? 1 : -1;
      const size = leaf[0] + (leaf[1] - leaf[0]) * (i / count);
      parts.push(leafGeometry(at[i], new Vector3(side * 0.85, -0.55 - rand() * 0.4, 0.4), new Vector3(side * 0.2, 0.35, 1), size * (0.9 + rand() * 0.2), tone()));
    }
  }
  return mergeGeometries(parts);
}

/** 침대 머리맡 선반 (scene 노드: 판, 카세트, 피규어, 화분 메시 넷) */
export function bedShelfNode(): Node {
  const { board, cleat, figure, roomBoost } = BED_SHELF;
  const parts = new SceneParts();
  const wood = bedWood();
  parts.box([-board.length / 2, board.length / 2], [0, board.thickness], [0, board.depth], wood, 0.05);
  parts.box([-board.length / 2 + cleat.inset, board.length / 2 - cleat.inset], [-cleat.height, 0.02], [0, cleat.depth], wood);
  const group = mergeByMaterial(parts.group);
  group.name = 'bedShelf';

  const kid = figureGeometry();
  kid.rotateY(figure.turn);
  kid.translate(figure.x, board.thickness, figure.z);
  const items = [
    new Mesh(shelfCassettesGeometry(), homeSceneMaterial({ ...cassettesSpec(), roomBoost }), 'bedShelfCassettes'),
    new Mesh(kid, paletteSceneMaterial(FIGURE_ATLAS.maps(), 'painted', roomBoost), 'bedShelfFigure'),
    new Mesh(shelfPlantGeometry(), plantMaterial(roomBoost), 'bedShelfPlant'),
  ];
  for (const mesh of items) {
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
