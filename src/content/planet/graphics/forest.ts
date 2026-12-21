import { type BufferGeometry, Group, InstancedMesh, type Material, Matrix4, Color } from 'three';
import { surfaceLatLon } from '../../../lib/editable';
import type { SphereHeightField } from '../../../lib/heightField';
import { type SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import { MAX_TREES, type Tree, type TreeKind } from '../forest';
import { COLORS, propMatrix, treeParts } from './props';

/** 잎 색 (선형)과 흔들림. 튜닝 `forest` 페이지가 준다 */
export interface ForestColors {
  readonly pine: readonly [number, number, number];
  readonly leaf: readonly [number, number, number];
  /** 나무마다 잎 밝기를 바꾸는 최대 몫 */
  readonly tint: number;
}

interface KindMeshes {
  readonly trunk: InstancedMesh;
  readonly crown: InstancedMesh;
}

/**
 * 저절로 자라는 숲을 그린다 (docs/content/planet.md "숲"). 나무 종류마다 줄기·잎 두 인스턴스 메시라 수천 그루도 그리기 네 번이다.
 * 모양은 손으로 놓는 나무와 같고 (`treeParts`), 잎 색은 나무마다 `instanceColor`로 조금씩 흔든다. 해 그림자도 함께 드리운다
 */
export class PlanetForest {
  readonly object = new Group();
  private readonly meshes: Record<TreeKind, KindMeshes>;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly matrix = new Matrix4();
  private readonly color = new Color();
  private trees: readonly Tree[] = [];

  constructor(
    private readonly field: SphereHeightField,
    lights: SceneLights,
  ) {
    this.object.name = 'planet-forest';
    // 잎 재질은 인스턴스 색을 바탕색으로 쓴다 (공용 PBR). 손으로 놓는 소품과 재질을 나누지 않아 프로그램이 섞이지 않는다
    const trunkMaterial = createPbrNodeMaterial({ lights, baseColor: COLORS.trunk, roughness: 0.8 });
    const crownMaterial = createPbrNodeMaterial({ lights, baseColor: COLORS.leaf, roughness: 0.8 });
    this.materials.push(trunkMaterial, crownMaterial);
    const build = (kind: TreeKind): KindMeshes => {
      const { trunk, crown } = treeParts(kind);
      this.geometries.push(trunk, crown);
      const meshes = { trunk: this.instanced(trunk, trunkMaterial, `forest-${kind}-trunk`), crown: this.instanced(crown, crownMaterial, `forest-${kind}-crown`) };
      // 처음부터 색 칸을 만들어 둔다 (나중에 생기면 재질 프로그램이 바뀐다)
      meshes.crown.setColorAt(0, this.color.setRGB(1, 1, 1));
      return meshes;
    };
    this.meshes = { pine: build('pine'), roundTree: build('roundTree') };
  }

  private instanced(geometry: BufferGeometry, material: Material, name: string): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, MAX_TREES);
    mesh.name = name;
    mesh.count = 0;
    // 나무가 행성 곳곳에 흩어지므로 메시 단위로 거르지 않는다
    mesh.frustumCulled = false;
    this.object.add(mesh);
    return mesh;
  }

  /** 새 숲을 놓는다 */
  setTrees(trees: readonly Tree[], colors: ForestColors): void {
    this.trees = trees;
    this.refit();
    this.paint(colors);
  }

  /** 땅 높이를 따라 나무를 다시 앉힌다 */
  refit(): void {
    const counts: Record<TreeKind, number> = { pine: 0, roundTree: 0 };
    for (const tree of this.trees) {
      const meshes = this.meshes[tree.kind];
      const index = counts[tree.kind]++;
      const [latitude, longitude] = surfaceLatLon(tree.direction);
      propMatrix(this.field, [latitude, longitude, tree.heading, 1, 0], tree.size, this.matrix);
      meshes.trunk.setMatrixAt(index, this.matrix);
      meshes.crown.setMatrixAt(index, this.matrix);
    }
    for (const kind of ['pine', 'roundTree'] as const) {
      const { trunk, crown } = this.meshes[kind];
      trunk.count = crown.count = counts[kind];
      trunk.instanceMatrix.needsUpdate = true;
      crown.instanceMatrix.needsUpdate = true;
    }
  }

  /** 잎 색을 다시 칠한다 */
  paint(colors: ForestColors): void {
    const counts: Record<TreeKind, number> = { pine: 0, roundTree: 0 };
    for (const tree of this.trees) {
      const base = tree.kind === 'pine' ? colors.pine : colors.leaf;
      const k = 1 + tree.tint * colors.tint;
      // 밝기와 함께 노란 쪽으로 조금 기울여 칸마다 다른 풀빛이 되게 한다
      this.color.setRGB(base[0] * k * (1 + tree.tint * colors.tint * 0.4), base[1] * k, base[2] * k * (1 - tree.tint * colors.tint * 0.3));
      this.meshes[tree.kind].crown.setColorAt(counts[tree.kind]++, this.color);
    }
    for (const kind of ['pine', 'roundTree'] as const) {
      const color = this.meshes[kind].crown.instanceColor;
      if (color) color.needsUpdate = true;
    }
  }

  get count(): number {
    return this.trees.length;
  }

  dispose(): void {
    for (const { trunk, crown } of Object.values(this.meshes)) {
      trunk.dispose();
      crown.dispose();
    }
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}
