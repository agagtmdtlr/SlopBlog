import { type BufferGeometry, Group, IcosahedronGeometry, Matrix4, Mesh, type Material, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceAxes } from '../../../lib/editable';
import { type SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import { cloudBand, type Cloud, type CloudRules } from '../clouds';

/** 구름 색 (선형) */
export interface CloudLook {
  readonly color: readonly [number, number, number];
}

interface CloudMesh {
  readonly mesh: Mesh;
  readonly cloud: Cloud;
  /** 행성 축 둘레로 돌기 전 자리 */
  readonly base: Matrix4;
}

/**
 * 행성 둘레를 도는 구름 띠를 그린다 (docs/content/planet.md "구름 띠"). 구름마다 뭉게 몇 개를 합친 낮은 폴리곤 도형 하나,
 * 재질 하나다. 불투명이라 해 그림자에 든다 (구름이 도는 동안 그림자는 `planetLayer`가 정한 빠르기로 다시 그린다)
 */
export class PlanetClouds {
  readonly object = new Group();
  private meshes: CloudMesh[] = [];
  private material: Material | null = null;
  private readonly spin = new Matrix4();

  constructor(private readonly lights: SceneLights) {
    this.object.name = 'planet-clouds';
  }

  /** 규칙과 색으로 구름을 새로 짓는다 */
  rebuild(rules: CloudRules, look: CloudLook): void {
    this.clear();
    this.material = createPbrNodeMaterial({ lights: this.lights, baseColor: look.color, roughness: 1 });
    for (const cloud of cloudBand(rules)) {
      const mesh = new Mesh(cloudGeometry(cloud), this.material);
      mesh.name = 'planet-cloud';
      mesh.matrixAutoUpdate = false;
      const { up, front, side } = surfaceAxes(cloud.latitude, cloud.longitude, cloud.heading);
      const s = cloud.size;
      const base = new Matrix4().makeBasis(
        new Vector3(...side).multiplyScalar(s),
        new Vector3(...up).multiplyScalar(s),
        new Vector3(...front).multiplyScalar(-s),
      );
      base.setPosition(up[0] * cloud.orbit, up[1] * cloud.orbit, up[2] * cloud.orbit);
      this.meshes.push({ mesh, cloud, base });
      this.object.add(mesh);
    }
  }

  /** 시각(초)의 자리로 돌린다 */
  update(seconds: number): void {
    for (const { mesh, cloud, base } of this.meshes) {
      mesh.matrix.multiplyMatrices(this.spin.makeRotationY(cloud.speed * seconds), base);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  get count(): number {
    return this.meshes.length;
  }

  private clear(): void {
    for (const { mesh } of this.meshes) {
      mesh.geometry.dispose();
      this.object.remove(mesh);
    }
    this.meshes = [];
    this.material?.dispose();
    this.material = null;
  }

  dispose(): void {
    this.clear();
  }
}

/** 구름 한 덩이의 도형: 뭉게마다 한 번 나눈 정이십면체, 아래를 눌러 납작하게, 면마다 법선을 따로 둔다 */
export function cloudGeometry(cloud: Cloud): BufferGeometry {
  const pieces = cloud.puffs.map((puff) => {
    const g = new IcosahedronGeometry(puff.radius, 1);
    g.scale(1, 0.72, 1);
    g.translate(puff.x, puff.y, puff.z);
    g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('구름 뭉게를 합치지 못했다');
  return merged;
}
