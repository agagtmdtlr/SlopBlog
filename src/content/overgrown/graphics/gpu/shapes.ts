import { cylinderGeometry, Geometry, GeometryAttribute, icosahedronGeometry, latheGeometry, mergeGeometries, mergeVertices } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { Vector3 } from '../../../../lib/math/vector';
import { groundHeight, ISLAND, islandEdge } from '../../objects/terrain';
import type { LogShape, RockShape } from '../../placement';

/**
 * 섬·돌·통나무·버섯·잎·풀 모양, three 없는 판 (docs/content/overgrown.md "두 그리기 길"). three 길 `graphics/shapes.ts`와 같은 식·차례이고
 * `overgrown.test.ts`가 꼭짓점을 견준다. 잎·풀의 바람 거리(`sway`)는 둘째 uv(`uv1`)의 x에 담는다 (gpu 길 꼭짓점 의미에 자유 칸이 없다).
 */

const randomDirection = (random: () => number): Vector3 => {
  const y = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
};

/** 돌: 공을 여러 평면으로 깎고 모서리만 조금 닳게 한다 */
export function rockShape({ seed, size }: RockShape): Geometry {
  const random = createRandom(seed);
  const planes = Array.from({ length: 11 }, () => ({ n: randomDirection(random), h: 0.62 + random() * 0.3 }));
  planes.push({ n: new Vector3((random() - 0.5) * 0.4, 1, (random() - 0.5) * 0.4).normalize(), h: 0.7 });
  const ball = icosahedronGeometry({ radius: 1, detail: 14 }).deleteAttribute('uv').deleteAttribute('normal');
  const geometry = mergeVertices(ball);
  const position = geometry.attribute('position');
  const d = new Vector3();
  for (let i = 0; i < position.count; i++) {
    d.set(position.get(i, 0), position.get(i, 1), position.get(i, 2)).normalize();
    let sum = 1;
    for (const { n, h } of planes) sum += Math.max(0, d.dot(n) / h) ** 70;
    const r = sum ** (-1 / 70) * (1 + 0.012 * Math.sin(d.x * 17 + seed) * Math.sin(d.y * 19) * Math.sin(d.z * 15));
    position.setXYZ(i, (d.x * r * size[0]) / 2, (d.y * r * size[1]) / 2 + size[1] * 0.36, (d.z * r * size[2]) / 2);
  }
  return geometry.computeVertexNormals();
}

/** 속이 빈 통나무 (x 축으로 눕는다). 껍질과, 잘린 단면·속 */
export function logShape({ length, radius }: LogShape): { bark: Geometry; wood: Geometry } {
  const HOLLOW = 0.66;
  const barkRadius = (angle: number, x: number) =>
    radius * (1 + 0.05 * Math.sin(angle * 11 + Math.sin(x * 9) * 1.2) + 0.03 * Math.sin(angle * 23 + x * 6) + 0.05 * Math.sin(angle * 2 + x * 3));
  const tube = (scale: number, rows: number) => {
    const geometry = cylinderGeometry({ radiusTop: 1, radiusBottom: 1, height: length, radialSegments: 96, heightSegments: rows, openEnded: true });
    const position = geometry.attribute('position');
    for (let i = 0; i < position.count; i++) {
      const angle = Math.atan2(position.get(i, 2), position.get(i, 0));
      const x = position.get(i, 1);
      const r = barkRadius(angle, x) * scale;
      position.setXYZ(i, x, -Math.cos(angle) * r, Math.sin(angle) * r);
    }
    return geometry.computeVertexNormals();
  };
  const bark = tube(1, 40);
  const inside = tube(HOLLOW, 1);
  const index = inside.index!;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i];
    index[i] = index[i + 1];
    index[i + 1] = a;
  }
  inside.markChanged().computeVertexNormals();
  const ring = (x: number, side: number) => {
    const n = 96;
    const points: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i <= n; i++) {
      const angle = (i / n) * Math.PI * 2;
      for (const scale of [HOLLOW, 1]) {
        const r = barkRadius(angle, x) * scale;
        points.push(x, -Math.cos(angle) * r, Math.sin(angle) * r);
        normals.push(side, 0, 0);
        uvs.push(scale, i / n);
      }
      if (i < n) {
        const a = i * 2;
        faces.push(...(side > 0 ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]));
      }
    }
    return new Geometry('log ring')
      .setAttribute('position', GeometryAttribute.float(points, 3))
      .setAttribute('normal', GeometryAttribute.float(normals, 3))
      .setAttribute('uv', GeometryAttribute.float(uvs, 2))
      .setIndex(faces);
  };
  return { bark, wood: mergeGeometries([inside, ring(length / 2, 1), ring(-length / 2, -1)]) };
}

/** 섬: 풀이 덮는 윗면과, 아래로 좁아지는 흙 */
export function islandShape(): { top: Geometry; soil: Geometry } {
  const SEGMENTS = 160;
  const grid = (rings: readonly ((angle: number) => [number, number, number])[]) => {
    const points: number[] = [];
    const faces: number[] = [];
    const row = SEGMENTS + 1;
    rings.forEach((ring, k) => {
      for (let i = 0; i <= SEGMENTS; i++) {
        points.push(...ring((i / SEGMENTS) * Math.PI * 2));
        if (k > 0 && i < SEGMENTS) {
          const a = (k - 1) * row + i;
          const b = k * row + i;
          faces.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    });
    const out = new Geometry('island').setAttribute('position', GeometryAttribute.float(points, 3)).setIndex(faces);
    return mergeVertices(out, 1e-5).computeVertexNormals();
  };
  const point = (angle: number, t: number): [number, number] => [Math.cos(angle) * islandEdge(angle) * t, Math.sin(angle) * islandEdge(angle) * t];
  const top = grid(
    Array.from({ length: 49 }, (_, k) => (angle: number): [number, number, number] => {
      const [x, z] = point(angle, k / 48);
      return [x, groundHeight(x, z), z];
    }),
  );
  const rim = (t: number, drop: number, rough: number) => (angle: number): [number, number, number] => {
    const [x, z] = point(angle, t + rough * (Math.sin(angle * 17) + Math.sin(angle * 31 + 2)) * 0.5);
    const [ex, ez] = point(angle, 1);
    return [x, groundHeight(ex, ez) - drop, z];
  };
  const d = ISLAND.depth;
  return { top, soil: grid([rim(1, 0, 0), rim(1, d * 0.25, 0.006), rim(0.97, d * 0.6, 0.02), rim(0.9, d * 0.9, 0.03), rim(0.6, d * 1.05, 0.03), rim(0, d * 1.1, 0)]) };
}

/** 빨간 갓 버섯 (밑동이 원점, y 위) */
export function toadstoolShape(cap: number, stem: number): { cap: Geometry; stem: Geometry } {
  const dome: [number, number][] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * (Math.PI / 2) * 1.12;
    dome.push([Math.sin(a) * cap, stem + Math.cos(a) * cap * 0.72]);
  }
  const s = cap * 0.27;
  const foot: [number, number][] = [[s * 1.45, 0], [s * 1.15, stem * 0.2], [s * 0.92, stem * 0.6], [s, stem * 0.95]];
  const gills: [number, number][] = [[cap * 0.6, stem - cap * 0.02], [dome[18][0], dome[18][1]]];
  return { cap: latheGeometry({ points: [...dome].reverse(), segments: 36 }), stem: latheGeometry({ points: [...foot, ...gills], segments: 28 }) };
}

/** 선반버섯 한 장: 벽(z 0)에서 +z로 내민 반원판 */
export function shelfShape(radius: number): { top: Geometry; rim: Geometry } {
  const turned = (profile: readonly (readonly [number, number])[]) => {
    const geometry = latheGeometry({ points: profile.map(([x, y]) => [x * radius, y * radius] as const), segments: 30, phiStart: -Math.PI / 2 - 0.25, phiLength: Math.PI + 0.5 });
    const position = geometry.attribute('position');
    for (let i = 0; i < position.count; i++) {
      const a = Math.atan2(position.get(i, 0), position.get(i, 2));
      const r = Math.hypot(position.get(i, 0), position.get(i, 2)) / radius;
      const wave = 1 + 0.05 * Math.sin(a * 5 + radius * 90);
      position.setXYZ(i, position.get(i, 0) * wave, position.get(i, 1) + Math.sin(a * 4) * 0.035 * radius * r, position.get(i, 2) * wave);
    }
    return geometry.computeVertexNormals();
  };
  return {
    top: turned([[0.84, 0.12], [0.6, 0.2], [0.3, 0.28], [0.001, 0.32]]),
    rim: turned([[0.001, -0.14], [0.5, -0.08], [0.85, -0.03], [0.98, 0.01], [1, 0.05], [0.95, 0.09], [0.84, 0.12]]),
  };
}

/** 양면으로 보이게 삼각형을 뒤집어 한 벌 더 넣는다 (법선은 그대로). 바람 거리는 `uv1.x` */
function bothSides(points: number[], normals: number[], faces: number[], sway: number[]): Geometry {
  const back: number[] = [];
  for (let i = 0; i < faces.length; i += 3) back.push(faces[i], faces[i + 2], faces[i + 1]);
  const swayUv = sway.flatMap((s) => [s, 0]);
  return new Geometry('leaf')
    .setAttribute('position', GeometryAttribute.float(points, 3))
    .setAttribute('normal', GeometryAttribute.float(normals, 3))
    .setAttribute('uv1', GeometryAttribute.float(swayUv, 2))
    .setIndex([...faces, ...back]);
}

/** 잎 한 장: 밑동이 원점, +z로 길이 1, 위가 +y */
export function leafShape(width: number, fold: number, droop: number, flex: number, segments = 5): Geometry {
  const sway: number[] = [];
  const points: number[] = [];
  const normals: number[] = [];
  const faces: number[] = [];
  const n = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const half = (width / 2) * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.04)) ** 0.75;
    const y = 0.16 * Math.sin(t * Math.PI * 0.8) - droop * t * t;
    const slope = 0.4 * Math.cos(t * Math.PI * 0.8) - 2 * droop * t;
    for (const side of [-1, 0, 1]) {
      points.push(side * half, y + Math.abs(side) * half * fold, t);
      sway.push(flex * t * t);
      n.set(-side * fold, 1, -slope).normalize();
      normals.push(n.x, n.y, n.z);
    }
    if (i < segments) {
      const a = i * 3;
      for (const k of [0, 1]) faces.push(a + k, a + k + 3, a + k + 1, a + k + 1, a + k + 3, a + k + 4);
    }
  }
  return bothSides(points, normals, faces, sway);
}

/** 풀 한 포기: 잎 다섯이 밑동에서 벌어진다. 키 1 */
export function tuftShape(flex: number): Geometry {
  const sway: number[] = [];
  const points: number[] = [];
  const normals: number[] = [];
  const faces: number[] = [];
  const BLADES = 5;
  const n = new Vector3();
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + (b % 2) * 0.4;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new Vector3(-out.z, 0, out.x);
    const height = 0.72 + ((b * 37) % 10) * 0.03;
    const base = points.length / 3;
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const half = 0.1 * (1 - t ** 1.6) + 0.004;
      const reach = 0.06 + t * t * 0.42;
      for (const s of [-1, 1]) {
        points.push(out.x * reach + side.x * half * s, t * height, out.z * reach + side.z * half * s);
        sway.push(flex * t * t);
        n.set(out.x * 0.45, 1, out.z * 0.45).normalize();
        normals.push(n.x, n.y, n.z);
      }
      if (i < 3) {
        const k = base + i * 2;
        faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  return bothSides(points, normals, faces, sway);
}
