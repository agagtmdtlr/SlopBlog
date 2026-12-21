import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { poseMatrix, type Bounds } from '../../../lib/editable';
import { RayPicker } from '../../../lib/editable/graphics/rayPicker';
import { PropShapes, type BuiltProp } from '../../../lib/props/graphics/propShapes';
import { DEFAULT_MATERIAL, MODEL_MATERIAL, PROP_SCALE, defaultMaterial, isPropShape, type SceneMaterial, type SceneObject, type SceneShape } from '../../../lib/sceneFile';
import type { SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { SceneTuning } from '..';
import { ModelLibrary, useMaterial, useModelMaterial } from './models';

/** sRGB 색 (튜닝 값) → 선형 RGB */
export function srgbToLinear([r, g, b]: readonly number[]): [number, number, number] {
  const c = new Color().setRGB(r, g, b, 'srgb');
  return [c.r, c.g, c.b];
}

/** 기본 도형의 한 칸 모양 (가운데가 원점, 모양 값은 `SCENE_SHAPES[kind].params`). 판은 바닥에 눕힌 얇은 판이다. 공용 소품은 `PropShapes`가 짓는다 */
function shapeGeometry(kind: SceneShape, shape: Readonly<Record<string, number>>): BufferGeometry {
  const sides = Math.round(shape.sides ?? 32);
  switch (kind) {
    case 'box':
      return new BoxGeometry(1, 1, 1);
    case 'sphere': {
      const detail = Math.round(shape.detail ?? 32);
      return new SphereGeometry(0.5, detail, Math.max(2, Math.round(detail / 2)));
    }
    case 'cylinder': {
      // 위아래 중 굵은 쪽이 한 칸(반지름 0.5)이다
      const top = shape.top ?? 1;
      const widest = Math.max(1, top);
      return new CylinderGeometry((0.5 * top) / widest, 0.5 / widest, 1, sides);
    }
    case 'cone':
      return new ConeGeometry(0.5, 1, sides);
    case 'plane':
      return new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    case 'torus': {
      const thickness = shape.thickness ?? 0.15;
      return new TorusGeometry(0.5 - thickness, thickness, 16, sides).rotateX(-Math.PI / 2);
    }
    default:
      throw new Error(`기본 도형이 아니다: ${kind}`);
  }
}

/** 같은 모양을 함께 쓰는 열쇠 (도형과 모양 값) */
const shapeKey = (kind: SceneShape, shape: Readonly<Record<string, number>>): string =>
  [kind, ...Object.keys(shape).sort().map((name) => `${name}=${shape[name]}`)].join(' ');

/** 놓인 오브젝트 하나의 그림. 자세 행렬은 `root`에 두고, 그 아래 기본 도형 메시 하나나 공용 소품 무리(`PROP_SCALE`로 줄인)가 있다 */
interface ObjectMesh {
  readonly root: Group;
  /** 쓰는 재질 id (`materials`) */
  material: string;
  /** 쓰는 모양의 열쇠 (기본 도형은 `shapes`의 열쇠, 공용 소품은 모양 값) */
  shape: string;
  /** 기본 도형의 메시 (공용 소품이면 없다) */
  mesh?: Mesh;
  /** 공용 소품의 지은 무리 */
  prop?: BuiltProp;
  /** 모델 파일의 복제 (불러오면 들어온다) */
  model?: Object3D;
  /** 모델을 부르는 중인 오브젝트를 바꾸거나 지웠는지 가리는 번호 */
  ticket?: number;
}

/** 씬 재질 하나의 그림 재질. 여러 메쉬가 함께 쓰고, 값은 uniform이라 바꾸면 바로 따른다 */
interface MaterialEntry {
  readonly material: Material;
  readonly color: Vector3;
  readonly roughness: { value: number };
  readonly metalness: { value: number };
}

/**
 * 씬의 바닥·오브젝트와 빛 (docs/content/scenes.md). 재질은 공용 PBR이고 빛은 장면 광원 묶음(`SceneLights`) 하나로 받는다.
 * 묶음 안의 `Vector3`를 프레임마다 실행기가 낸 빛으로 고쳐 넣으므로 편집기에서 빛을 바꾸면 바로 따른다.
 * 오브젝트는 도형마다 모양 하나를 함께 쓰고, 재질은 씬 재질마다 하나를 그 재질을 쓰는 메쉬가 함께 쓴다 (docs/content/scenes.md "재질").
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
  private readonly materials = new Map<string, MaterialEntry>();
  /** 모양 열쇠 → 모양과 그 모양을 쓰는 오브젝트 수 (아무도 안 쓰면 버린다) */
  private readonly shapes = new Map<string, { geometry: BufferGeometry; users: number }>();
  private readonly props: PropShapes;
  private readonly models: ModelLibrary;
  private tickets = 0;
  private readonly picker = new RayPicker();
  private readonly pickCamera = new PerspectiveCamera();
  private aspect = 1;

  constructor(private readonly tuning: SceneTuning) {
    this.props = new PropShapes(this.lights);
    this.models = new ModelLibrary(this.lights);
    this.ground.name = 'scene-ground';
    this.objects.name = 'scene-objects';
    this.object.add(this.ground, this.objects);
  }

  /** 씬 재질을 만들거나 값을 고친다 (쓰는 메쉬가 바로 따른다) */
  setMaterial(look: SceneMaterial): void {
    const found = this.materials.get(look.id);
    if (found) {
      found.color.set(...srgbToLinear(look.color));
      found.roughness.value = look.roughness;
      found.metalness.value = look.metalness;
      return;
    }
    const color = new Vector3(...srgbToLinear(look.color));
    const roughness = { value: look.roughness };
    const metalness = { value: look.metalness };
    const material = createPbrNodeMaterial({ lights: this.lights, baseColor: color, roughness, metallic: metalness });
    this.materials.set(look.id, { material, color, roughness, metalness });
  }

  /** 씬 재질을 버린다 (쓰는 메쉬가 없을 때만 부른다) */
  removeMaterial(id: string): void {
    const found = this.materials.get(id);
    if (!found || id === DEFAULT_MATERIAL) return;
    found.material.dispose();
    this.materials.delete(id);
  }

  /** 그 id의 재질. 아직 없으면 기본 재질 (없으면 처음 값으로 만든다) */
  private materialOf(id: string): Material {
    const found = this.materials.get(id) ?? this.materials.get(DEFAULT_MATERIAL);
    if (found) return found.material;
    this.setMaterial(defaultMaterial());
    return this.materials.get(DEFAULT_MATERIAL)!.material;
  }

  /** 오브젝트를 더한다 (같은 id가 있으면 바꾼다) */
  addObject(object: SceneObject): void {
    this.removeObject(object.id);
    const key = shapeKey(object.kind, object.shape) + (object.asset ? ` asset=${object.asset}` : "");
    const root = new Group();
    root.name = `scene-object-${object.id}`;
    root.matrixAutoUpdate = false;
    const entry: ObjectMesh = { root, material: object.material, shape: key };
    this.fillShape(entry, object);
    this.meshes.set(object.id, entry);
    this.objects.add(root);
    this.setPose(object.id, object.pose);
  }

  /** 모양을 `root` 아래에 넣는다 (기본 도형은 함께 쓰는 모양의 메시, 공용 소품은 새로 지은 무리) */
  private fillShape(entry: ObjectMesh, object: SceneObject): void {
    if (object.kind === 'model') {
      this.fillModel(entry, object);
      return;
    }
    const material = this.materialOf(entry.material);
    if (isPropShape(object.kind)) {
      const prop = this.props.build(object.kind, material, object.shape.seed ?? 1);
      prop.group.scale.setScalar(PROP_SCALE);
      entry.root.add(prop.group);
      entry.prop = prop;
      return;
    }
    const mesh = new Mesh(this.takeShape(entry.shape, object), material);
    entry.root.add(mesh);
    entry.mesh = mesh;
  }

  /** 모델 파일: 불러온 뒤 복제를 넣는다 (그사이 바뀌거나 지웠으면 버린다). 못 불러오면 빈 채로 두고 알린다 */
  private fillModel(entry: ObjectMesh, object: SceneObject): void {
    const ticket = ++this.tickets;
    entry.ticket = ticket;
    if (!object.asset) return;
    this.models
      .load(object.asset)
      .then((model) => {
        if (entry.ticket !== ticket || !this.meshes.has(object.id) || this.meshes.get(object.id) !== entry) return;
        const copy = model.instance();
        entry.model = copy;
        this.paintModel(entry);
        entry.root.add(copy);
      })
      .catch((error: unknown) => console.warn(`씬 모델 ${object.asset}를 불러오지 못했다`, error));
  }

  /** 모델 복제에 재질을 입힌다: 모델에 든 재질이거나 씬 재질 하나 */
  private paintModel(entry: ObjectMesh): void {
    if (!entry.model) return;
    if (entry.material === MODEL_MATERIAL) useModelMaterial(entry.model);
    else useMaterial(entry.model, this.materialOf(entry.material));
  }

  /** `fillShape`로 넣은 모양을 뺀다 */
  private clearShape(entry: ObjectMesh, key: string): void {
    entry.ticket = undefined;
    if (entry.model) {
      entry.root.remove(entry.model);
      entry.model = undefined;
    }
    if (entry.prop) {
      entry.root.remove(entry.prop.group);
      entry.prop.dispose();
      entry.prop = undefined;
    }
    if (entry.mesh) {
      entry.root.remove(entry.mesh);
      this.dropShape(key);
      entry.mesh = undefined;
    }
  }

  removeObject(id: string): void {
    const found = this.meshes.get(id);
    if (!found) return;
    this.objects.remove(found.root);
    this.clearShape(found, found.shape);
    this.meshes.delete(id);
  }

  /** 자세를 넣는다 (`[x, y, z, rx, ry, rz, sx, sy, sz]`) */
  setPose(id: string, pose: readonly number[]): void {
    const found = this.meshes.get(id);
    if (!found) return;
    found.root.matrix.fromArray(poseMatrix(pose));
    found.root.matrixWorldNeedsUpdate = true;
  }

  /** 쓰는 재질이나 모양 값이 바뀌었으면 바꿔 낀다 (기본 도형은 재질만 갈아 끼우고, 공용 소품·모양 값은 다시 짓는다) */
  setLook(object: SceneObject): void {
    const found = this.meshes.get(object.id);
    if (!found) return;
    const key = shapeKey(object.kind, object.shape) + (object.asset ? ` asset=${object.asset}` : "");
    if (key === found.shape && object.material === found.material) return;
    if (key === found.shape && found.mesh) {
      found.material = object.material;
      found.mesh.material = this.materialOf(object.material);
      return;
    }
    // 모델은 다시 부르지 않고 재질만 갈아입힌다 (불러오는 중이면 다 온 뒤 입힌다)
    if (key === found.shape && object.kind === 'model') {
      found.material = object.material;
      this.paintModel(found);
      return;
    }
    const old = found.shape;
    found.shape = key;
    found.material = object.material;
    this.clearShape(found, old);
    this.fillShape(found, object);
  }

  private takeShape(key: string, object: SceneObject): BufferGeometry {
    let entry = this.shapes.get(key);
    if (!entry) {
      entry = { geometry: shapeGeometry(object.kind, object.shape), users: 0 };
      this.shapes.set(key, entry);
    }
    entry.users++;
    return entry.geometry;
  }

  private dropShape(key: string): void {
    const entry = this.shapes.get(key);
    if (!entry || --entry.users > 0) return;
    entry.geometry.dispose();
    this.shapes.delete(key);
  }

  /** 편집기 표시 상자: 자세를 뺀 제 좌표의 상자와 월드 행렬 (공용 소품은 조각을 모두 담는다) */
  bounds(id: string): Bounds | null {
    const found = this.meshes.get(id);
    if (!found) return null;
    found.root.updateWorldMatrix(true, true);
    const box = new Box3();
    const toRoot = new Matrix4().copy(found.root.matrixWorld).invert();
    const part = new Box3();
    found.root.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.computeBoundingBox();
      box.union(part.copy(o.geometry.boundingBox!).applyMatrix4(new Matrix4().multiplyMatrices(toRoot, o.matrixWorld)));
    });
    if (box.isEmpty()) return null;
    return { min: box.min.toArray(), max: box.max.toArray(), matrix: [...found.root.matrixWorld.elements] };
  }

  /** 화면 한 점(NDC)에 보이는 오브젝트 id를 앞에서 뒤로 (편집기 오브젝트 모드). 바닥이 앞을 가리면 거기서 멈춘다 */
  pick(ndcX: number, ndcY: number, limit: number, aspect: number): string[] {
    this.aspect = aspect;
    this.pickCamera.aspect = aspect;
    this.pickCamera.updateProjectionMatrix();
    this.object.updateMatrixWorld();
    const targets = [...this.meshes].map(([id, { root }]) => ({ id, object: root }));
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
    for (const { geometry } of this.shapes.values()) geometry.dispose();
    for (const { material } of this.materials.values()) material.dispose();
    this.props.dispose();
    this.models.dispose();
    this.plane.dispose();
    this.groundMaterial.dispose();
    this.picker.dispose();
  }
}
