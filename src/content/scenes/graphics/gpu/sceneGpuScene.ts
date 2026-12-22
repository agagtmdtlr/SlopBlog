import { ScenePicker } from '../../../../lib/editable/gpu/scenePicker';
import { findAssetUrl } from '../../../../lib/assets/assetUrl';
import type { Bounds } from '../../../../lib/editable/pick';
import { poseMatrix } from '../../../../lib/editable/pose';
import {
  boxGeometry,
  coneGeometry,
  cylinderGeometry,
  planeGeometry,
  sphereGeometry,
  torusGeometry,
  type Geometry,
} from '../../../../lib/geometry';
import { buildGltfScene, decodeImage, gltfTextures, parseGlb, readMaterials, type ImageDecoder } from '../../../../lib/gltf';
import { srgbToLinear } from '../../../../lib/math/color';
import { Matrix4 } from '../../../../lib/math/matrix4';
import type { Vec3 } from '../../../../lib/math/math';
import { propParts } from '../../../../lib/props/shapes';
import type { RenderContext } from '../../../../lib/render';
import { Material, Mesh, Node, Scene } from '../../../../lib/scene';
import { DEFAULT_MATERIAL, MODEL_MATERIAL, PROP_SCALE, defaultMaterial, isPropShape, type SceneMaterial, type SceneObject, type SceneShape } from '../../../../lib/sceneFile';
import { installShading, PBR_MATERIAL } from '../../../../lib/shading/wgsl';
import type { SceneObjectView } from '../../objects';

const linear = (c: readonly number[]): Vec3 => [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])];

/** 기본 도형의 한 칸 모양 (three 길 `shapeGeometry`와 같다: 가운데가 원점, 판은 바닥에 눕힌 얇은 판) */
function shapeGeometry(kind: SceneShape, shape: Readonly<Record<string, number>>): Geometry {
  const sides = Math.round(shape.sides ?? 32);
  switch (kind) {
    case 'box':
      return boxGeometry();
    case 'sphere': {
      const detail = Math.round(shape.detail ?? 32);
      return sphereGeometry({ radius: 0.5, widthSegments: detail, heightSegments: Math.max(2, Math.round(detail / 2)) });
    }
    case 'cylinder': {
      // 위아래 중 굵은 쪽이 한 칸(반지름 0.5)이다
      const top = shape.top ?? 1;
      const widest = Math.max(1, top);
      return cylinderGeometry({ radiusTop: (0.5 * top) / widest, radiusBottom: 0.5 / widest, height: 1, radialSegments: sides });
    }
    case 'cone':
      return coneGeometry({ radius: 0.5, height: 1, radialSegments: sides });
    case 'plane':
      return planeGeometry().rotateX(-Math.PI / 2);
    case 'torus': {
      const thickness = shape.thickness ?? 0.15;
      return torusGeometry({ radius: 0.5 - thickness, tube: thickness, radialSegments: 16, tubularSegments: sides }).rotateX(-Math.PI / 2);
    }
    default:
      throw new Error(`기본 도형이 아니다: ${kind}`);
  }
}

/** 같은 모양을 함께 쓰는 열쇠 (도형과 모양 값, three 길과 같다) */
const shapeKey = (kind: SceneShape, shape: Readonly<Record<string, number>>): string =>
  [kind, ...Object.keys(shape).sort().map((name) => `${name}=${shape[name]}`)].join(' ');

/** 불러온 모델 하나: 맞춘 크기·자리로 둘러싼 새 복제를 짓는다 (도형 배열은 함께 쓴다) */
interface LoadedModel {
  instance(): Node;
}

/** 놓인 오브젝트 하나의 그림 (three 길 `ObjectMesh`와 같은 꼴) */
interface ObjectNode {
  readonly root: Node;
  material: string;
  shape: string;
  mesh?: Mesh;
  prop?: Node;
  model?: Node;
  ticket?: number;
}

/** 복제의 메시마다 모델에 든 재질 (씬 재질에서 돌아올 때 쓴다) */
const ORIGINAL = 'sceneModelMaterial';

/**
 * 씬 실행기의 gpu 길 장면 (docs/content/scenes.md "두 그리기 길", 포팅 단계 6). three 길 `SceneLayer`와 같은 바닥·오브젝트(기본 도형, 공용 소품, 모델 파일)·재질을
 * scene 데이터로 짓는다. 오브젝트를 더하고 빼는 것은 실행기의 `SceneObjects`가 같은 꼴(`SceneObjectView`)로 부른다.
 * 빛은 실행기가 낸 프레임 환경(해·하늘·땅)을 그대로 받는다. 편집기 고르기는 scene 노드 광선(`ScenePicker`, 포팅 단계 7)이다.
 */
export class SceneGpuScene implements SceneObjectView {
  readonly scene = new Scene('scene');
  private readonly ground: Mesh;
  private readonly objects = new Node('scene-objects');
  private readonly meshes = new Map<string, ObjectNode>();
  private readonly materials = new Map<string, Material>();
  private readonly shapes = new Map<string, { geometry: Geometry; users: number }>();
  /** 소품의 고정 색 재질 (색·거칠기마다 하나) */
  private readonly fixed = new Map<string, Material>();
  private readonly models = new Map<string, Promise<LoadedModel>>();
  private tickets = 0;
  private readonly picker = new ScenePicker();

  constructor(
    private readonly render: RenderContext,
    private readonly ground0: () => { visible: boolean; size: number; color: readonly number[]; roughness: number },
    private readonly decode: ImageDecoder | null = decodeImage,
    private readonly loadModel: (asset: string) => Promise<ArrayBuffer> = fetchModel,
  ) {
    installShading(render);
    this.ground = new Mesh(planeGeometry().rotateX(-Math.PI / 2), new Material(PBR_MATERIAL.name, { roughness: 0.9 }, 'scene ground'), 'scene-ground');
    this.scene.add(this.ground, this.objects);
    render.addScene(this.scene);
  }

  // ---------- 재질 ----------

  setMaterial(look: SceneMaterial): void {
    const values = { baseColor: linear(look.color), roughness: look.roughness, metallic: look.metalness };
    const found = this.materials.get(look.id);
    if (found) {
      found.set('baseColor', values.baseColor).set('roughness', values.roughness).set('metallic', values.metallic);
      return;
    }
    this.materials.set(look.id, new Material(PBR_MATERIAL.name, values, `scene material ${look.id}`));
  }

  removeMaterial(id: string): void {
    if (id !== DEFAULT_MATERIAL) this.materials.delete(id);
  }

  private materialOf(id: string): Material {
    const found = this.materials.get(id) ?? this.materials.get(DEFAULT_MATERIAL);
    if (found) return found;
    this.setMaterial(defaultMaterial());
    return this.materials.get(DEFAULT_MATERIAL)!;
  }

  private fixedMaterial(color: Vec3, roughness: number): Material {
    const key = `${color.join(',')}:${roughness}`;
    let material = this.fixed.get(key);
    if (!material) {
      material = new Material(PBR_MATERIAL.name, { baseColor: color, roughness }, `scene prop ${key}`);
      this.fixed.set(key, material);
    }
    return material;
  }

  // ---------- 오브젝트 ----------

  addObject(object: SceneObject): void {
    this.removeObject(object.id);
    const key = shapeKey(object.kind, object.shape) + (object.asset ? ` asset=${object.asset}` : '');
    const root = new Node(`scene-object-${object.id}`);
    const entry: ObjectNode = { root, material: object.material, shape: key };
    this.fillShape(entry, object);
    this.meshes.set(object.id, entry);
    this.objects.add(root);
    this.setPose(object.id, object.pose);
  }

  private fillShape(entry: ObjectNode, object: SceneObject): void {
    if (object.kind === 'model') {
      this.fillModel(entry, object);
      return;
    }
    const material = this.materialOf(entry.material);
    if (isPropShape(object.kind)) {
      const prop = new Node('prop').setScale(PROP_SCALE);
      for (const part of propParts(object.kind, object.shape.seed ?? 1)) {
        const partMaterial = part.material === 'accent' ? material : this.fixedMaterial(part.material.color, part.material.roughness);
        prop.add(new Mesh(part.geometry, partMaterial).setPosition(part.position[0], part.position[1], part.position[2]));
      }
      entry.root.add(prop);
      entry.prop = prop;
      return;
    }
    const mesh = new Mesh(this.takeShape(entry.shape, object), material);
    entry.root.add(mesh);
    entry.mesh = mesh;
  }

  private fillModel(entry: ObjectNode, object: SceneObject): void {
    const ticket = ++this.tickets;
    entry.ticket = ticket;
    if (!object.asset) return;
    this.model(object.asset)
      .then((model) => {
        if (entry.ticket !== ticket || this.meshes.get(object.id) !== entry) return;
        entry.model = model.instance();
        this.paintModel(entry);
        entry.root.add(entry.model);
      })
      .catch((error: unknown) => console.warn(`씬 모델 ${object.asset}를 불러오지 못했다`, error));
  }

  /** 모델 복제에 재질을 입힌다: 모델에 든 재질이거나 씬 재질 하나 */
  private paintModel(entry: ObjectNode): void {
    if (!entry.model) return;
    const scene = entry.material === MODEL_MATERIAL ? null : this.materialOf(entry.material);
    entry.model.traverse((node) => {
      if (node instanceof Mesh) node.material = scene ?? (node.userData[ORIGINAL] as Material);
    });
  }

  private clearShape(entry: ObjectNode, key: string): void {
    entry.ticket = undefined;
    for (const part of [entry.model, entry.prop]) if (part) entry.root.remove(part);
    entry.model = entry.prop = undefined;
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

  setPose(id: string, pose: readonly number[]): void {
    this.meshes.get(id)?.root.setLocalMatrix(poseMatrix(pose as Parameters<typeof poseMatrix>[0]));
  }

  setLook(object: SceneObject): void {
    const found = this.meshes.get(object.id);
    if (!found) return;
    const key = shapeKey(object.kind, object.shape) + (object.asset ? ` asset=${object.asset}` : '');
    if (key === found.shape && object.material === found.material) return;
    if (key === found.shape && found.mesh) {
      found.material = object.material;
      found.mesh.material = this.materialOf(object.material);
      return;
    }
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

  private takeShape(key: string, object: SceneObject): Geometry {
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
    if (entry && --entry.users <= 0) this.shapes.delete(key);
  }

  /** 편집기 표시 상자: 자세를 뺀 제 좌표의 상자와 월드 행렬 */
  /** 화면 한 점(NDC)에 보이는 오브젝트 id를 앞에서 뒤로 (편집기, three 길 `SceneLayer.pick`). 바닥이 앞을 가리면 거기서 멈춘다 */
  pick(ndcX: number, ndcY: number, limit: number, viewProjection: readonly number[] | null): string[] {
    const targets = [...this.meshes].map(([id, { root }]) => ({ id, node: root }));
    return this.picker.pick(this.scene, targets, viewProjection, ndcX, ndcY, limit);
  }

  bounds(id: string): Bounds | null {
    const found = this.meshes.get(id);
    if (!found) return null;
    this.scene.updateWorld();
    const toRoot = found.root.worldMatrix.clone().invert();
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const local = new Matrix4();
    found.root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      local.multiplyMatrices(toRoot, node.worldMatrix);
      const box = node.geometry.boundingBox;
      for (let corner = 0; corner < 8; corner++) {
        const p = local.transformPoint([corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z]);
        for (let c = 0; c < 3; c++) {
          min[c] = Math.min(min[c], p[c]);
          max[c] = Math.max(max[c], p[c]);
        }
      }
    });
    if (min[0] > max[0]) return null;
    return { min, max, matrix: [...found.root.worldMatrix.elements] };
  }

  /** 바닥 값(튜닝)을 쓴다. 그리기 전에 부른다 */
  sync(): void {
    const ground = this.ground0();
    this.ground.visible = ground.visible;
    this.ground.setScale(ground.size, 1, ground.size);
    this.ground.material.set('baseColor', linear(ground.color)).set('roughness', ground.roughness);
  }

  dispose(): void {
    for (const id of [...this.meshes.keys()]) this.removeObject(id);
    this.render.removeScene(this.scene);
  }

  // ---------- 모델 파일 ----------

  /** 리소스 이름의 모델 (한 번만 불러온다) */
  private model(asset: string): Promise<LoadedModel> {
    let found = this.models.get(asset);
    if (!found) {
      found = this.loadModel(asset).then((buffer) => this.prepareModel(buffer, asset));
      this.models.set(asset, found);
    }
    return found;
  }

  /**
   * 모델에 든 재질을 그림·색·거칠기·금속성을 받은 공용 PBR로 바꾸고(같은 모델의 복제끼리 함께 쓴다), 가장 긴 변이 한 칸(1)이 되게 줄여
   * 밑동 가운데를 원점에 두는 복제를 짓는다 (three 길 `ModelLibrary`와 같다).
   */
  private async prepareModel(buffer: ArrayBuffer, asset: string): Promise<LoadedModel> {
    const doc = parseGlb(buffer);
    const infos = readMaterials(doc);
    const textures = await gltfTextures(doc, infos, this.decode, { label: asset, slots: ['baseColor', 'normal'] });
    const materials = infos.map((info) => {
      const material = new Material(PBR_MATERIAL.name, { baseColor: [info.baseColor[0], info.baseColor[1], info.baseColor[2]], roughness: info.roughness, metallic: info.metallic }, `${asset} ${info.index}`);
      const map = info.baseColorTexture && textures.get(info.baseColorTexture.image);
      if (map) material.setTexture('map', map).define('MAP', true);
      const normal = info.normalTexture && textures.get(info.normalTexture.image);
      if (normal) material.setTexture('normalMap', normal).define('NORMAL_MAP', true);
      return material;
    });
    const plain = new Material(PBR_MATERIAL.name, { roughness: 1, metallic: 1 }, `${asset} default`);
    const build = () => buildGltfScene(doc, (index) => materials[index] ?? plain, asset);
    // 크기·자리 맞추기: 한 번 지어 경계를 잰다 (메시 상자의 꼭짓점 여덟을 월드로, three `Box3.setFromObject`)
    const probe = build();
    probe.root.updateWorld();
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const { mesh } of probe.parts) {
      const box = mesh.geometry.boundingBox;
      for (let corner = 0; corner < 8; corner++) {
        const p = mesh.worldMatrix.transformPoint([corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z]);
        for (let c = 0; c < 3; c++) {
          min[c] = Math.min(min[c], p[c]);
          max[c] = Math.max(max[c], p[c]);
        }
      }
    }
    const longest = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
    const scale = 1 / longest;
    const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    let spare: typeof probe | null = probe;
    return {
      instance: () => {
        const made = spare ?? build();
        spare = null;
        for (const { mesh } of made.parts) mesh.userData[ORIGINAL] = mesh.material;
        return new Node(`${asset} copy`).add(made.root).setScale(scale).setPosition(-center[0] * scale, -min[1] * scale, -center[2] * scale);
      },
    };
  }
}

/** 리소스 목록의 모델 바이트 */
async function fetchModel(asset: string): Promise<ArrayBuffer> {
  const url = findAssetUrl(asset);
  if (!url) throw new Error(`리소스 목록에 모델 ${asset}가 없다`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`모델 ${asset}: ${response.status}`);
  return response.arrayBuffer();
}
