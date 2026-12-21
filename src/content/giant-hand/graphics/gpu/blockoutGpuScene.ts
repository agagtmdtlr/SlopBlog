import { boxGeometry, edgesGeometry, Geometry } from '../../../../lib/geometry';
import { Matrix4, quatFromRotationMatrix } from '../../../../lib/math/matrix4';
import { UNLIT_MATERIAL, type RenderContext } from '../../../../lib/render';
import { Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { BLOCKS } from '../../objects/composition';
import { TUNED } from '../../tuning';
import { BLOCKOUT_TOON, blockFrame, pondPoints, terrainPoints, type Surface } from '../shape';

/** 면마다 법선이 따로인 삼각형 묶음 (각진 면 그대로 음영이 진다) */
function flatGeometry(points: number[], label: string): Geometry {
  return new Geometry(label).setAttribute('position', new Float32Array(points), 3).computeVertexNormals();
}

/**
 * 거인의 손 블록아웃을 순수 WebGPU 길(`?engine=gpu`, docs/plans/webgpuPort.md 단계 6)의 scene 데이터로 둔다. three 길 `BlockoutLayer`와 같은 장면이다:
 * 큐브마다 툰 면과 모서리 선, 풀밭·바위·연못 메시. 툰은 앞뒤를 모두 그린다(`DOUBLE_SIDED`), 선은 `unlit` 재질의 `line-list`다.
 */
export class BlockoutGpuScene {
  readonly scene = new Scene('giant-hand');
  private readonly materials = new Map<Surface, Material>();
  private readonly lines = new Material(UNLIT_MATERIAL.name, {}, 'giant-hand edges');

  constructor(render: RenderContext) {
    installShading(render);
    const box = boxGeometry();
    box.label = 'giant-hand block';
    const edges = edgesGeometry(box);
    const matrix = new Matrix4();
    for (const block of BLOCKS) {
      const { center, axes, size } = blockFrame(block);
      const [x, y, z] = axes;
      matrix.set(x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1);
      const rotation = quatFromRotationMatrix(matrix);
      for (const mesh of [new Mesh(box, this.material(block.kind), block.kind), new Mesh(edges, this.lines, `${block.kind} edges`)]) {
        mesh.setPosition(...center).setQuaternion(rotation).setScale(...size);
        this.scene.add(mesh);
      }
    }
    const terrain = terrainPoints();
    this.scene.add(
      new Mesh(flatGeometry(terrain.grass, 'giant-hand grass'), this.material('grass'), 'grass'),
      new Mesh(flatGeometry(terrain.mountain, 'giant-hand mountain'), this.material('mountain'), 'mountain'),
      new Mesh(flatGeometry(pondPoints(), 'giant-hand pond'), this.material('water'), 'water'),
    );
    render.addScene(this.scene);
  }

  /** 튜닝 색을 재질에 쓴다 */
  sync(): void {
    const look = TUNED.blockout as unknown as Record<Surface | 'edge', readonly number[]>;
    for (const [surface, material] of this.materials) material.set('color', look[surface]);
    this.lines.set('color', look.edge);
  }

  private material(surface: Surface): Material {
    let material = this.materials.get(surface);
    if (!material) {
      material = new Material(TOON_MATERIAL.name, BLOCKOUT_TOON, `giant-hand toon ${surface}`).define('DOUBLE_SIDED', true);
      this.materials.set(surface, material);
    }
    return material;
  }
}
