import { CatmullRomCurve3, type Geometry, sphereGeometry, tubeGeometry } from '../../../../lib/geometry';
import { srgbToLinear } from '../../../../lib/math/color';
import { Matrix4, quatFromRotationMatrix } from '../../../../lib/math/matrix4';
import { quatFromAxisAngle, quatFromEuler, quatFromUnitVectors, quatMultiply, type Quat, type Vec3 } from '../../../../lib/math/math';
import { createRandom } from '../../../../lib/math/random';
import { Vector3 } from '../../../../lib/math/vector';
import { InstanceSet, type Material, type Mesh, Node } from '../../../../lib/scene';
import { BUSHES, MOSS, SHELVES, TOADSTOOLS, VINES } from '../../objects/growth';
import { onDevice } from '../../objects/device';
import { GREENS } from '../foliageColors';
import { shelfShape, toadstoolShape } from './shapes';

/**
 * 게임기에 붙어 자란 것과 잎 인스턴스, three 없는 판 (docs/content/overgrown.md "두 그리기 길"). three 길 `graphics/growth.ts`·`graphics/foliage.ts`와
 * 같은 난수 차례·자리·색이다.
 */

/** 잎·풀 한 개의 자리 (three 길 `Leaf`) */
export interface SceneLeaf {
  readonly position: Vector3;
  readonly up: Vector3;
  readonly forward?: Vector3;
  readonly spin?: number;
  readonly scale: readonly [number, number, number];
  readonly tint: number;
}

const UP_TUPLE: Vec3 = [0, 1, 0];
const UP = new Vector3(0, 1, 0);

/** sRGB 16진 → 선형 (three `Color(hex)`) */
export const linearOf = (hex: number): Vec3 => [srgbToLinear(((hex >> 16) & 255) / 255), srgbToLinear(((hex >> 8) & 255) / 255), srgbToLinear((hex & 255) / 255)];

/** 잎 하나의 회전 (`forward`가 있으면 그쪽으로 뻗는 틀, 없으면 `up`을 축으로 `spin`) */
export function leafTurn(leaf: SceneLeaf): Quat {
  if (leaf.forward) {
    const x = new Vector3().crossVectors(leaf.up, leaf.forward);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    x.normalize();
    const y = new Vector3().crossVectors(leaf.forward, x);
    const f = leaf.forward;
    return quatFromRotationMatrix(new Matrix4().set(x.x, y.x, f.x, 0, x.y, y.y, f.y, 0, x.z, y.z, f.z, 0, 0, 0, 0, 1));
  }
  return quatMultiply(quatFromUnitVectors(UP_TUPLE, leaf.up.toTuple()), quatFromAxisAngle(UP_TUPLE, leaf.spin ?? 0));
}

/** 잎 모양 하나를 여러 자리에 (인스턴스 행렬·색, 색은 묶음 사이를 선형으로 섞는다) */
export function leafInstanceSet(geometry: Geometry, material: Material, leaves: readonly SceneLeaf[], palette: readonly number[], name = 'leaves'): InstanceSet {
  const set = new InstanceSet(geometry, material, ['instanceMatrix', 'instanceColor'], Math.max(1, leaves.length), name);
  set.setCount(leaves.length);
  const colors = palette.map(linearOf);
  leaves.forEach((leaf, i) => {
    set.setMatrix(i, leaf.position.toTuple(), leafTurn(leaf), leaf.scale);
    const at = Math.min(0.999, Math.max(0, leaf.tint)) * (colors.length - 1);
    const k = Math.floor(at);
    const t = at - k;
    const [a, b] = [colors[k], colors[k + 1]];
    set.setColor(i, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  });
  return set;
}

/** 붙어 자란 것을 짓는 데 쓰는 재질과 만들기 (장면이 준다) */
export interface GrowthSceneKit {
  readonly bark: Material;
  readonly red: Material;
  readonly cream: Material;
  readonly orange: Material;
  readonly pale: Material;
  mesh(geometry: Geometry, material: Material): Mesh;
  leaves(shape: 'leaf' | 'moss', leaves: readonly SceneLeaf[], palette: readonly number[]): Node;
}

/** 게임기에 붙어 자란 덩굴·덤불·이끼·버섯 (게임기 좌표) */
export function createGrowthScene(kit: GrowthSceneKit): Node[] {
  const random = createRandom(9);
  return [...vines(kit, random), kit.leaves('leaf', bushes(random), GREENS.bush), kit.leaves('moss', moss(random), GREENS.moss), ...toadstools(kit, random), ...shelves(kit)];
}

const vec = (p: Vec3) => new Vector3(p[0], p[1], p[2]);

function vines(kit: GrowthSceneKit, random: () => number): Node[] {
  const out: Node[] = [];
  const leaves: SceneLeaf[] = [];
  for (const vine of VINES) {
    const curve = new CatmullRomCurve3(vine.path.map((p) => vec(p.position)));
    const normals = new CatmullRomCurve3(vine.path.map((p) => vec(p.normal)));
    out.push(kit.mesh(tubeGeometry(curve, { tubularSegments: vine.path.length * 10, radius: vine.radius, radialSegments: 8 }), kit.bark));
    const length = curve.getLength();
    for (let s = vine.spacing * 0.5, i = 0; s < length; s += vine.spacing, i++) {
      const t = curve.getUtoTmapping(0, s);
      const along = curve.getTangent(t);
      const normal = normals.getPoint(t).normalize();
      const forward = new Vector3()
        .crossVectors(along, normal)
        .normalize()
        .multiplyScalar(i % 2 ? 1 : -1)
        .addScaledVector(along, 0.35 + random() * 0.3)
        .addScaledVector(normal, 0.35 + random() * 0.35)
        .addScaledVector(UP, -0.2)
        .normalize();
      const size = vine.leaf * (0.75 + random() * 0.5);
      leaves.push({ position: curve.getPoint(t), up: normal, forward, scale: [size, size, size], tint: random() });
    }
  }
  out.push(kit.leaves('leaf', leaves, GREENS.vine));
  return out;
}

function bushes(random: () => number): SceneLeaf[] {
  return BUSHES.flatMap((bush) => {
    const center = vec(bush.at.position);
    return Array.from({ length: bush.leaves }, (): SceneLeaf => {
      const y = random();
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      const d = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const depth = random();
      const position = new Vector3(d.x, d.y * bush.rise, d.z).multiplyScalar(bush.radius * (0.62 + 0.4 * depth)).add(center);
      const forward = d.clone().add(new Vector3(random() - 0.5, random() * 0.3 - 0.35, random() - 0.5)).normalize();
      const size = bush.leaf * (0.7 + random() * 0.5);
      return { position, up: d.add(new Vector3(0, 0.8, 0)).normalize(), forward, scale: [size, size, size], tint: depth * 0.7 + random() * 0.3 };
    });
  });
}

function moss(random: () => number): SceneLeaf[] {
  return MOSS.flatMap((band) =>
    Array.from({ length: band.count }, (): SceneLeaf => {
      const u = band.from[0] + random() * (band.to[0] - band.from[0]);
      const k = band.face === 'top' ? random() : random() ** 1.8;
      const v = band.from[1] < 0.5 ? band.from[1] + k * (band.to[1] - band.from[1]) : band.to[1] - k * (band.to[1] - band.from[1]);
      const p = onDevice(band.face, u, v, -0.006);
      const size = band.size * (0.6 + random() * 0.6);
      return { position: vec(p.position), up: vec(p.normal), spin: random() * 6.3, scale: [size, size * 0.6, size], tint: random() };
    }),
  );
}

function toadstools(kit: GrowthSceneKit, random: () => number): Node[] {
  const dot = sphereGeometry({ radius: 1, widthSegments: 12, heightSegments: 8 });
  return TOADSTOOLS.map((t) => {
    const { cap, stem } = toadstoolShape(t.cap, t.stem);
    const group = new Node('toadstool').add(kit.mesh(cap, kit.red), kit.mesh(stem, kit.cream));
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const b = 0.2 + (i / 8) * 1.05;
      const on = new Vector3(Math.cos(a) * Math.sin(b), Math.cos(b) * 0.72, Math.sin(a) * Math.sin(b));
      const speck = kit.mesh(dot, kit.cream);
      const at = on.clone().multiplyScalar(t.cap).add(new Vector3(0, t.stem, 0));
      const size = t.cap * (0.1 + random() * 0.07);
      speck
        .setPosition(at.x, at.y, at.z)
        .setQuaternion(quatFromUnitVectors(UP_TUPLE, new Vector3(on.x, on.y / 0.52, on.z).normalize().toTuple()))
        .setScale(size, size * 0.35, size);
      group.add(speck);
    }
    const [x, y, z] = t.at.position;
    return group.setPosition(x, y, z).setQuaternion(quatFromEuler(t.tilt[0], 0, t.tilt[1]));
  });
}

function shelves(kit: GrowthSceneKit): Node[] {
  return SHELVES.map((shelf) => {
    const { top, rim } = shelfShape(shelf.radius);
    const [x, y, z] = shelf.at.position;
    return new Node('shelf')
      .add(kit.mesh(top, kit.orange), kit.mesh(rim, kit.pale))
      .setPosition(x, y, z)
      .setQuaternion(quatFromEuler(0, Math.PI / 2 - shelf.turn, 0));
  });
}
