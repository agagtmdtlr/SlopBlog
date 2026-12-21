import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { poseMatrix, type Bounds } from '../../../lib/editable';
import { RayPicker } from '../../../lib/editable/graphics/rayPicker';
import type { SceneObject, SceneShape } from '../../../lib/sceneFile';
import type { SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { SceneTuning } from '..';

/** sRGB 색 (튜닝 값) → 선형 RGB */
export function srgbToLinear([r, g, b]: readonly number[]): [number, number, number] {
  const c = new Color().setRGB(r, g, b, 'srgb');
  return [c.r, c.g, c.b];
}

/** 기본 도형의 한 칸 모양 (가운데가 원점). 판은 바닥에 눕힌 얇은 판이다 */
function shapeGeometry(kind: SceneShape): BufferGeometry {
  switch (kind) {
    case 'box':
      return new BoxGeometry(1, 1, 1);
    case 'sphere':
      return new SphereGeometry(0.5, 32, 16);
    case 'cylinder':
      return new CylinderGeometry(0.5, 0.5, 1, 32);
    case 'cone':
      return new ConeGeometry(0.5, 1, 32);
    case 'plane':
      return new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    case 'torus':
      return new TorusGeometry(0.35, 0.15, 16, 48).rotateX(-Math.PI / 2);
  }
}

/** 놓인 오브젝트 하나의 그림 */
interface ObjectMesh {
  readonly mesh: Mesh;
  readonly color: Vector3;
  readonly roughness: { value: number };
  readonly metalness: { value: number };
}

/**
 * 씬의 바닥·오브젝트와 빛 (docs/content/scenes.md). 재질은 공용 PBR이고 빛은 장면 광원 묶음(`SceneLights`) 하나로 받는다.
 * 묶음 안의 `Vector3`를 프레임마다 실행기가 낸 빛으로 고쳐 넣으므로 편집기에서 빛을 바꾸면 바로 따른다.
 * 오브젝트는 도형마다 모양 하나를 함께 쓰고, 재질은 오브젝트마다 하나다 (색·거칠기·금속성이 저마다 다르다).
 */
export class SceneLayer implements RenderLayer {
  readonly object = new Group();
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly sunColor = new Vector3(1, 1, 1);
  private readonly sky = new Vector3();
  private readonly groundLight = new Vector3();
  readonly lights: SceneLights = {
    sun: { direction: this.sunDirection, color: this.sunColor },
    ambient: { sky: this.sky, ground: this.groundLight },
  };
  private readonly groundColor = new Vector3();
  private readonly groundRoughness = { value: 0.9 };
  private readonly plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly groundMaterial = createPbrNodeMaterial({ lights: this.lights, baseColor: this.groundColor, roughness: this.groundRoughness });
  private readonly ground = new Mesh(this.plane, this.groundMaterial);
  private readonly objects = new Group();
  private readonly meshes = new Map<string, ObjectMesh>();
  private readonly shapes = new Map<SceneShape, BufferGeometry>();
  private readonly picker = new RayPicker();
  private readonly pickCamera = new PerspectiveCamera();
  private aspect = 1;

  constructor(private readonly tuning: SceneTuning) {
    this.ground.name = 'scene-ground';
    this.objects.name = 'scene-objects';
    this.object.add(this.ground, this.objects);
  }

  /** 오브젝트를 더한다 (같은 id가 있으면 바꾼다) */
  addObject(object: SceneObject): void {
    this.removeObject(object.id);
    let geometry = this.shapes.get(object.kind);
    if (!geometry) {
      geometry = shapeGeometry(object.kind);
      this.shapes.set(object.kind, geometry);
    }
    const color = new Vector3(...srgbToLinear(object.color));
    const roughness = { value: object.roughness };
    const metalness = { value: object.metalness };
    const material = createPbrNodeMaterial({ lights: this.lights, baseColor: color, roughness, metallic: metalness });
    const mesh = new Mesh(geometry, material);
    mesh.name = `scene-object-${object.id}`;
    mesh.matrixAutoUpdate = false;
    this.meshes.set(object.id, { mesh, color, roughness, metalness });
    this.objects.add(mesh);
    this.setPose(object.id, object.pose);
  }

  removeObject(id: string): void {
    const found = this.meshes.get(id);
    if (!found) return;
    this.objects.remove(found.mesh);
    (found.mesh.material as { dispose(): void }).dispose();
    this.meshes.delete(id);
  }

  /** 자세를 넣는다 (`[x, y, z, rx, ry, rz, sx, sy, sz]`) */
  setPose(id: string, pose: readonly number[]): void {
    const found = this.meshes.get(id);
    if (!found) return;
    found.mesh.matrix.fromArray(poseMatrix(pose));
    found.mesh.matrixWorldNeedsUpdate = true;
  }

  /** 편집기 표시 상자: 제 모양 상자와 월드 행렬 */
  bounds(id: string): Bounds | null {
    const found = this.meshes.get(id);
    if (!found) return null;
    const geometry = found.mesh.geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    found.mesh.updateMatrixWorld();
    return { min: box.min.toArray(), max: box.max.toArray(), matrix: [...found.mesh.matrixWorld.elements] };
  }

  /** 화면 한 점(NDC)에 보이는 오브젝트 id를 앞에서 뒤로 (편집기 오브젝트 모드). 바닥이 앞을 가리면 거기서 멈춘다 */
  pick(ndcX: number, ndcY: number, limit: number, aspect: number): string[] {
    this.aspect = aspect;
    this.pickCamera.aspect = aspect;
    this.pickCamera.updateProjectionMatrix();
    this.object.updateMatrixWorld();
    const targets = [...this.meshes].map(([id, { mesh }]) => ({ id, object: mesh }));
    return this.picker.pick(this.object, this.pickCamera, targets, ndcX, ndcY, limit);
  }

  update({ environment, camera }: FrameView): void {
    const pick = this.pickCamera;
    pick.fov = (camera.fovY * 180) / Math.PI;
    pick.aspect = this.aspect;
    pick.near = camera.near;
    pick.far = camera.far;
    pick.up.set(...camera.up);
    pick.position.set(...camera.position);
    pick.lookAt(...camera.target);
    pick.updateProjectionMatrix();
    pick.updateMatrixWorld();

    this.sunDirection.fromArray(environment.lightDirection);
    this.sunColor.fromArray(environment.lightColor);
    this.sky.fromArray(environment.skyColor);
    this.groundLight.fromArray(environment.groundColor);
    const ground = this.tuning.values.ground;
    this.ground.visible = ground.visible;
    this.ground.scale.set(ground.size, 1, ground.size);
    this.groundColor.fromArray(srgbToLinear(ground.color));
    this.groundRoughness.value = ground.roughness;
  }

  dispose(): void {
    for (const id of [...this.meshes.keys()]) this.removeObject(id);
    for (const geometry of this.shapes.values()) geometry.dispose();
    this.plane.dispose();
    this.groundMaterial.dispose();
    this.picker.dispose();
  }
}
