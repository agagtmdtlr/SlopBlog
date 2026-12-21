import { boxGeometry, planeGeometry, type Geometry } from '../../../../lib/geometry';
import { quatFromAxisAngle } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { TRAIN_TUNING, TUNED } from '../../tuning';
import { GROUND_CENTER_Z, GROUND_SEGMENTS, GROUND_SIZE, TRAIN_TOON, TERRAIN_TOON } from '../shape';
import { terrainHeight, trainCars } from '../../world';

/** 지형 판: 눕힌 판의 높이를 `terrainHeight`로 올리고 법선을 다시 구한다 (three 길 `TrainLayer`와 같은 모양) */
export function groundShape(): Geometry {
  const geometry = planeGeometry({ width: GROUND_SIZE, height: GROUND_SIZE, widthSegments: GROUND_SEGMENTS, heightSegments: GROUND_SEGMENTS })
    .rotateX(-Math.PI / 2)
    .translate(0, 0, GROUND_CENTER_Z);
  const position = geometry.attribute('position');
  for (let i = 0; i < position.count; i++) position.set(i, 1, terrainHeight(position.get(i, 0), position.get(i, 2)));
  position.markChanged();
  geometry.computeVertexNormals();
  geometry.label = 'train ground';
  return geometry;
}

/**
 * 초원의 기차를 순수 WebGPU 길(`?engine=gpu`, docs/plans/webgpuPort.md 단계 6)의 scene 데이터로 둔다. three 길 `TrainLayer`와 같은 장면이다:
 * 지형 메시 하나와 상자 칸 둘, 공용 툰 재질 타입 `toon`(`lib/shading/wgsl`). 해 방향은 프레임 빛(`FrameView.environment`)에서 읽는다.
 */
export class TrainGpuScene {
  readonly scene = new Scene('train');
  private readonly ground: Mesh;
  private readonly cars: Mesh[];
  private readonly trainMaterial = new Material(TOON_MATERIAL.name, TRAIN_TOON, 'train toon body');
  private readonly groundMaterial = new Material(TOON_MATERIAL.name, TERRAIN_TOON, 'train toon ground');
  private readonly unsubscribe: () => void;

  constructor(render: RenderContext) {
    installShading(render);
    const cube = boxGeometry();
    cube.label = 'train car';
    this.ground = new Mesh(groundShape(), this.groundMaterial, 'ground');
    this.cars = trainCars().map((_, i) => new Mesh(cube, this.trainMaterial, `car ${i}`));
    this.scene.add(this.ground, ...this.cars);
    render.addScene(this.scene);
    this.unsubscribe = TRAIN_TUNING.onChange(() => {
      this.ground.geometry = groundShape();
    }, 'terrain');
  }

  /** 튜닝 값(색·칸 배치)을 장면에 쓴다 */
  sync(): void {
    this.trainMaterial.set('color', TUNED.train.color);
    this.groundMaterial.set('color', TUNED.terrain.color);
    trainCars().forEach((car, i) => {
      const mesh = this.cars[i];
      mesh.setPosition(...car.center);
      mesh.setQuaternion(quatFromAxisAngle([0, 1, 0], car.rotationY));
      mesh.setScale(...car.size);
    });
  }

  dispose(): void {
    this.unsubscribe();
  }
}
