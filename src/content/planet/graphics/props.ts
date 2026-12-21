import {
  BoxGeometry,
  Box3,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  type Material,
  Matrix4,
  Mesh,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceAxes } from '../../../lib/editable';
import type { SphereHeightField } from '../../../lib/heightField';
import { createRandom } from '../../../lib/math/random';
import type { KindDef, Kinds, Spot } from '../../../lib/sceneObjects';
import { type SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import { PLANET_RADIUS } from '../objects/terrain';
import { KIND_SPECS, type RockShape, type SizeShape } from '../placement';

/**
 * 손으로 놓는 소품의 모양 (docs/content/planet.md "소품"). 그림 파일 없이 three.js 기본 도형으로 짓는 낮은 폴리곤 모양이고,
 * 파스텔 색 PBR이라 수채화 후처리가 그 위에 얹힌다. 한 칸 `UNIT`(월드 단위)으로 짓고 모양 값 `size`로 키운다.
 * 자리는 위도·경도·방향이고, 높이는 그 자리 땅(`SphereHeightField`)을 따라 땅을 고치면 `refit`으로 다시 앉는다.
 */

/** 소품 모양의 한 칸 (월드 단위). 작은 집이 약 3칸 높이다 */
export const UNIT = 0.012;
/** 비탈에서 떠 보이지 않게 땅에 묻는 깊이 (칸) */
const SINK = 0.25;

const linear = (hex: number): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** 파스텔 색 (선형). 저절로 자라는 숲도 나무 색을 여기서 가져간다 */
export const COLORS = {
  wall: linear(0xf3e6cf),
  roofs: [linear(0xd9785f), linear(0x7f9ccf), linear(0x8fb27a)],
  door: linear(0x7a5a46),
  trunk: linear(0x9a6f52),
  pine: linear(0x5f9a6e),
  leaf: linear(0x8cc27a),
  rock: linear(0xa8a3a0),
  towerWhite: linear(0xf6f1ea),
  towerRed: linear(0xd96a5c),
  lamp: linear(0xffe9a8),
} as const;

/** id에서 고른 정수 (같은 id면 같은 지붕 색) */
const pickIndex = (id: string, count: number): number => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % count;

/** 낮은 폴리곤 조각: 면마다 법선을 따로 두고 (색인 없는 도형) 자리를 옮긴다 */
function flatPiece(geometry: BufferGeometry, x = 0, y = 0, z = 0): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.translate(x, y, z);
  flat.computeVertexNormals();
  return flat;
}

/** 조각들을 한 도형으로 합친다 (조각은 지운다) */
function mergePieces(pieces: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('나무 조각을 합치지 못했다');
  return merged;
}

/** 나무 한 그루의 줄기와 잎 도형 (손으로 놓는 나무와 저절로 자라는 숲이 같은 모양을 쓴다). 한 칸 단위, 밑동이 원점 */
export function treeParts(kind: 'pine' | 'roundTree'): { trunk: BufferGeometry; crown: BufferGeometry } {
  if (kind === 'pine') {
    const tiers: [number, number, number][] = [
      [1.0, 1.6, 1.3],
      [0.8, 1.4, 2.0],
      [0.55, 1.2, 2.6],
    ];
    return {
      trunk: flatPiece(new CylinderGeometry(0.15, 0.2, 0.9, 6), 0, 0.45, 0),
      crown: mergePieces(tiers.map(([radius, height, y]) => flatPiece(new ConeGeometry(radius, height, 7), 0, y, 0))),
    };
  }
  const crown = new IcosahedronGeometry(1.1, 0);
  crown.scale(1, 0.9, 1);
  return {
    trunk: flatPiece(new CylinderGeometry(0.18, 0.24, 1.1, 6), 0, 0.55, 0),
    crown: mergePieces([flatPiece(crown, 0, 1.85, 0), flatPiece(new IcosahedronGeometry(0.6, 0), 0.55, 2.35, 0.2)]),
  };
}

/** 소품 한 개: 모양 무리와 그 크기 */
export interface Prop {
  readonly group: Group;
  readonly size: number;
}

/** 위도·경도·방향의 땅 위 행렬 (모양의 y가 위, x가 옆, -z가 앞) */
export function propMatrix(field: SphereHeightField, [latitude, longitude, heading]: Spot, size: number, out = new Matrix4()): Matrix4 {
  const { up, front, side } = surfaceAxes(latitude, longitude, heading);
  const r = PLANET_RADIUS + field.heightAt(up) - SINK * UNIT * size;
  const scale = UNIT * size;
  const x = new Vector3(...side).multiplyScalar(scale);
  const y = new Vector3(...up).multiplyScalar(scale);
  const z = new Vector3(...front).multiplyScalar(-scale);
  return out.makeBasis(x, y, z).setPosition(up[0] * r, up[1] * r, up[2] * r);
}

/** 손으로 놓는 소품의 모양과 재질. 재질과 도형은 종류마다 한 벌을 함께 쓴다 */
export class PlanetProps {
  readonly kinds: Kinds;
  private readonly materials = new Map<string, Material>();
  private readonly geometries: BufferGeometry[] = [];

  constructor(
    private readonly field: SphereHeightField,
    private readonly lights: SceneLights,
  ) {
    const place = (prop: Prop, spot: Spot) => {
      prop.group.matrixAutoUpdate = false;
      propMatrix(this.field, spot, prop.size, prop.group.matrix);
      prop.group.matrixWorldNeedsUpdate = true;
    };
    const kind = <P extends SizeShape>(spec: (typeof KIND_SPECS)[keyof typeof KIND_SPECS], build: (id: string, params: P) => Group): KindDef<P, Prop> => ({
      ...(spec as never as KindDef<P, Prop>),
      params: spec.params as never,
      build({ id, params }, spot) {
        const prop = { group: build(id, params), size: params.size };
        prop.group.name = id;
        place(prop, spot);
        return prop;
      },
      place,
      bounds({ group }) {
        group.updateWorldMatrix(true, true);
        const box = new Box3();
        const toGroup = group.matrixWorld.clone().invert();
        const part = new Box3();
        group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.geometry.computeBoundingBox();
          box.union(part.copy(o.geometry.boundingBox!).applyMatrix4(new Matrix4().multiplyMatrices(toGroup, o.matrixWorld)));
        });
        return { min: box.min.toArray(), max: box.max.toArray(), matrix: group.matrixWorld.elements };
      },
    });
    this.kinds = {
      house: kind(KIND_SPECS.house, (id) => this.house(id)),
      lighthouse: kind(KIND_SPECS.lighthouse, () => this.lighthouse()),
      pine: kind(KIND_SPECS.pine, () => this.tree('pine')),
      roundTree: kind(KIND_SPECS.roundTree, () => this.tree('roundTree')),
      rock: kind<RockShape>(KIND_SPECS.rock, (_, params) => this.rock(params.seed)),
    };
  }

  private material(color: readonly [number, number, number], roughness = 0.8): Material {
    const key = `${color.join(',')}:${roughness}`;
    let material = this.materials.get(key);
    if (!material) {
      material = createPbrNodeMaterial({ lights: this.lights, baseColor: color, roughness });
      this.materials.set(key, material);
    }
    return material;
  }

  /** 도형을 만들어 기억하고 (지울 때 함께 지운다) 낮은 폴리곤 결이 보이게 면마다 법선을 따로 둔다 */
  private shape<G extends BufferGeometry>(geometry: G): BufferGeometry {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    flat.computeVertexNormals();
    this.geometries.push(flat);
    return flat;
  }

  private mesh(geometry: BufferGeometry, color: readonly [number, number, number], x = 0, y = 0, z = 0, roughness?: number): Mesh {
    const mesh = new Mesh(geometry, this.material(color, roughness));
    mesh.position.set(x, y, z);
    return mesh;
  }

  private house(id: string): Group {
    const group = new Group();
    group.add(this.mesh(this.shape(new BoxGeometry(2.4, 1.6, 1.8)), COLORS.wall, 0, 0.8, 0));
    // 지붕: 세모 기둥 (옆으로 눕힌 세 모 원기둥, 꼭짓점이 위)
    const roof = new CylinderGeometry(1.3, 1.3, 2.8, 3, 1, false, Math.PI / 2);
    roof.rotateZ(Math.PI / 2);
    group.add(this.mesh(this.shape(roof), COLORS.roofs[pickIndex(id, COLORS.roofs.length)], 0, 1.6 + 0.65, 0));
    group.add(this.mesh(this.shape(new BoxGeometry(0.5, 0.8, 0.08)), COLORS.door, 0.4, 0.4, -0.92));
    group.add(this.mesh(this.shape(new BoxGeometry(0.35, 0.9, 0.35)), COLORS.wall, -0.7, 2.5, 0.3));
    return group;
  }

  private lighthouse(): Group {
    const group = new Group();
    group.add(this.mesh(this.shape(new CylinderGeometry(0.55, 0.8, 4, 10)), COLORS.towerWhite, 0, 2, 0));
    for (const y of [1.3, 2.7]) group.add(this.mesh(this.shape(new CylinderGeometry(0.66 - y * 0.045, 0.7 - y * 0.045, 0.55, 10)), COLORS.towerRed, 0, y, 0));
    group.add(this.mesh(this.shape(new CylinderGeometry(0.5, 0.5, 0.6, 10)), COLORS.lamp, 0, 4.3, 0, 0.3));
    group.add(this.mesh(this.shape(new ConeGeometry(0.75, 0.7, 10)), COLORS.towerRed, 0, 4.95, 0));
    return group;
  }

  private tree(kind: 'pine' | 'roundTree'): Group {
    const { trunk, crown } = treeParts(kind);
    this.geometries.push(trunk, crown);
    const group = new Group();
    group.add(this.mesh(trunk, COLORS.trunk), this.mesh(crown, kind === 'pine' ? COLORS.pine : COLORS.leaf));
    return group;
  }

  private rock(seed: number): Group {
    const geometry = new DodecahedronGeometry(0.9, 0);
    const random = createRandom(seed * 977 + 13);
    const position = geometry.getAttribute('position');
    // 같은 자리의 꼭짓점은 같은 만큼 밀어 틈이 나지 않게 한다
    const pushed = new Map<string, number>();
    for (let i = 0; i < position.count; i++) {
      const key = `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
      let push = pushed.get(key);
      if (push === undefined) {
        push = 0.8 + random() * 0.4;
        pushed.set(key, push);
      }
      position.setXYZ(i, position.getX(i) * push * 1.25, position.getY(i) * push * 0.7, position.getZ(i) * push);
    }
    const group = new Group();
    group.add(this.mesh(this.shape(geometry), COLORS.rock, 0, 0.35, 0, 0.9));
    return group;
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
  }
}
