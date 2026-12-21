import { BoxGeometry, Group, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createToonNodeMaterial } from '../../../lib/shading/node';
import { TRAIN_TUNING, TUNED } from '../tuning';
import { terrainHeight, trainCars } from '../world';
import { GROUND_CENTER_Z, GROUND_SEGMENTS, GROUND_SIZE, TERRAIN_TOON, TRAIN_TOON } from './shape';

function groundGeometry(): PlaneGeometry {
  const geometry = new PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGMENTS, GROUND_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, GROUND_CENTER_Z);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, terrainHeight(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  return geometry;
}

/** 지형과 큐브 기차를 공용 툰 재질로 그리는 층 */
export class TrainLayer implements RenderLayer {
  readonly object = new Group();
  private readonly sun = new Vector3();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly trainMaterial = createToonNodeMaterial({
    color: TRAIN_TUNING.uniform('train', 'color'),
    lightDir: this.sun,
    shadeEdges: [...TRAIN_TOON.shadeEdges],
    shadeLevels: [...TRAIN_TOON.shadeLevels],
    rim: TRAIN_TOON.rim,
  });
  private readonly groundMaterial = createToonNodeMaterial({
    color: TRAIN_TUNING.uniform('terrain', 'color'),
    lightDir: this.sun,
    shadeEdges: [...TERRAIN_TOON.shadeEdges],
    shadeLevels: [...TERRAIN_TOON.shadeLevels],
    rim: TERRAIN_TOON.rim,
  });
  private readonly ground = new Mesh(groundGeometry(), this.groundMaterial);
  private readonly cars = trainCars().map(() => new Mesh(this.box, this.trainMaterial));
  private readonly unsubscribe = TRAIN_TUNING.onChange(() => {
    this.ground.geometry.dispose();
    this.ground.geometry = groundGeometry();
  }, 'terrain');

  constructor() {
    this.object.add(this.ground, ...this.cars);
  }

  update(): void {
    this.sun.fromArray(TUNED.environment.sunDirection).normalize();
    trainCars().forEach((car, i) => {
      const mesh = this.cars[i];
      mesh.position.fromArray(car.center);
      mesh.rotation.y = car.rotationY;
      mesh.scale.fromArray(car.size);
    });
  }

  dispose(): void {
    this.unsubscribe();
    this.box.dispose();
    this.ground.geometry.dispose();
    this.trainMaterial.dispose();
    this.groundMaterial.dispose();
  }
}
