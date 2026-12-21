import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createToonNodeMaterial } from '../../../lib/shading/node';
import type { SceneLights } from '../../../lib/shading';
import { BLOCKS, type Block } from '../objects/composition';
import { GIANT_HAND_TUNING, TUNED } from '../tuning';
import { BLOCKOUT_TOON, blockFrame, pondPoints, terrainPoints, type Surface } from './shape';

/** 면마다 법선이 따로인 삼각형 묶음 (각진 면 그대로 음영이 진다) */
function flatGeometry(points: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** 큐브 자세(`blockFrame`)를 three 행렬로 */
function blockMatrix(block: Block): Matrix4 {
  const { center, axes, size } = blockFrame(block);
  const [x, y, z] = axes.map((a) => new Vector3(...a));
  return new Matrix4().makeBasis(x, y, z).scale(new Vector3(...size)).setPosition(new Vector3(...center));
}

/** 큐브 배치와 지형. 색과 빛은 튜닝 `blockout`이다. */
export class BlockoutLayer implements RenderLayer {
  readonly object = new Group();
  private readonly materials = new Map<Surface, MeshBasicNodeMaterial>();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly edges = new EdgesGeometry(this.box);
  private readonly lines = new LineBasicMaterial();
  private readonly geometries: BufferGeometry[];
  /** 장면 광원 묶음 (`lib/shading`의 `SceneLights`): 블록아웃은 툰 음영이라 해 방향만 쓴다 (튜닝 `blockout.lightDirection`) */
  private readonly lights: SceneLights = {
    sun: { direction: new Vector3(...TUNED.blockout.lightDirection).normalize(), color: [1, 1, 1] },
  };

  constructor() {
    for (const block of BLOCKS) {
      const matrix = blockMatrix(block);
      const mesh = new Mesh(this.box, this.material(block.kind));
      const outline = new LineSegments(this.edges, this.lines);
      for (const object of [mesh, outline]) {
        object.matrixAutoUpdate = false;
        object.matrix.copy(matrix);
        this.object.add(object);
      }
    }
    const terrain = terrainPoints();
    const grass = flatGeometry(terrain.grass);
    const mountain = flatGeometry(terrain.mountain);
    const water = flatGeometry(pondPoints());
    this.geometries = [grass, mountain, water];
    this.object.add(new Mesh(grass, this.material('grass')), new Mesh(mountain, this.material('mountain')), new Mesh(water, this.material('water')));
  }

  update(): void {
    this.lines.color.setRGB(...TUNED.blockout.edge, SRGBColorSpace);
  }

  dispose(): void {
    this.box.dispose();
    this.edges.dispose();
    this.lines.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
  }

  private material(surface: Surface): MeshBasicNodeMaterial {
    let material = this.materials.get(surface);
    if (!material) {
      material = createToonNodeMaterial({
        color: GIANT_HAND_TUNING.uniform('blockout', surface),
        lights: this.lights,
        shadeLevels: [...BLOCKOUT_TOON.shadeLevels],
        rim: BLOCKOUT_TOON.rim,
        side: DoubleSide,
      });
      this.materials.set(surface, material);
    }
    return material;
  }
}
