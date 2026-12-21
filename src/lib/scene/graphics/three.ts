/**
 * 공존 기간의 짝 맞추기: scene 층 노드 트리 → three.js 객체 트리 (결정 N5, docs/lib/scene.md "three와 짝").
 * 콘텐츠가 모양을 scene 데이터로 한 번만 짓고 three 길에서도 그리게 한다 (메인 페이지 이식, docs/plans/webgpuPort/homePort.md).
 * 재질은 콘텐츠가 고르는 함수(`material`)가 바꾸고, 지오메트리는 `toThreeGeometry`로 한 짝을 함께 쓴다.
 * 노드를 고치면(`localVersion`·`visible`·지오메트리 `version`) `sync`가 바뀐 것만 three 객체에 옮긴다. 단계 8에서 three와 함께 지운다.
 */
import { Group, Mesh as ThreeMesh, type BufferGeometry, type Material as ThreeMaterial, type Object3D } from 'three';
import { toThreeGeometry } from '../../geometry/graphics/three';
import type { Geometry } from '../../geometry';
import type { Material } from '../material';
import type { Mesh } from '../mesh';
import type { Node } from '../node';

export interface ThreeMirrorOptions {
  /** scene 재질 → three 재질. 같은 재질은 한 번만 묻는다 (three 재질도 함께 쓴다) */
  readonly material: (material: Material) => ThreeMaterial;
}

interface Entry {
  readonly object: Object3D;
  localVersion: number;
  visible: boolean;
  renderOrder: number;
  geometry?: Geometry;
  geometryVersion?: number;
  material?: Material;
}

export class ThreeMirror {
  private readonly entries = new Map<Node, Entry>();
  private readonly geometries = new WeakMap<Geometry, BufferGeometry>();
  private readonly materials = new Map<Material, ThreeMaterial>();

  constructor(private readonly options: ThreeMirrorOptions) {}

  /** 노드와 그 아래의 three 객체 (처음 부르면 짓는다). 그룹 노드는 `Group`, 그리는 노드는 `Mesh`다 */
  object(node: Node): Object3D {
    const known = this.entries.get(node);
    if (known) return known.object;
    const object = node.kind === 'mesh' ? new ThreeMesh(this.geometry((node as Mesh).geometry), this.material((node as Mesh).material)) : new Group();
    const entry: Entry = { object, localVersion: -1, visible: node.visible, renderOrder: node.renderOrder };
    if (node.kind === 'mesh') {
      const mesh = node as Mesh;
      object.castShadow = mesh.castShadow;
      object.receiveShadow = mesh.receiveShadow;
      object.frustumCulled = mesh.frustumCulled;
      entry.geometry = mesh.geometry;
      entry.geometryVersion = mesh.geometry.version;
      entry.material = mesh.material;
    }
    object.name = node.name;
    object.visible = node.visible;
    object.renderOrder = node.renderOrder;
    Object.assign(object.userData, node.userData);
    this.entries.set(node, entry);
    this.place(node, entry);
    for (const child of node.children) object.add(this.object(child));
    return object;
  }

  /** 이 노드에 지은 three 객체 (아직 짓지 않았으면 `undefined`) */
  find(node: Node): Object3D | undefined {
    return this.entries.get(node)?.object;
  }

  /** 지은 노드 중 바뀐 것을 three 객체에 옮긴다 (자리·회전·크기, 보임, 그리는 차례, 지오메트리·재질 바꿔 끼우기, 꼭짓점 고침) */
  sync(): void {
    for (const [node, entry] of this.entries) this.syncEntry(node, entry);
  }

  /** 노드 하나만 옮긴다 (그리기 직전에 자세를 고치는 소품: 선풍기 날개 따위). 아직 짓지 않은 노드는 건너뛴다 */
  syncNode(node: Node): void {
    const entry = this.entries.get(node);
    if (entry) this.syncEntry(node, entry);
  }

  private syncEntry(node: Node, entry: Entry): void {
    if (entry.localVersion !== node.localVersion) this.place(node, entry);
    if (entry.visible !== node.visible) entry.object.visible = entry.visible = node.visible;
    if (entry.renderOrder !== node.renderOrder) entry.object.renderOrder = entry.renderOrder = node.renderOrder;
    if (node.kind !== 'mesh') return;
    const mesh = node as Mesh;
    const three = entry.object as ThreeMesh;
    if (entry.geometry !== mesh.geometry) {
      three.geometry = this.geometry(mesh.geometry);
      entry.geometry = mesh.geometry;
      entry.geometryVersion = mesh.geometry.version;
    } else if (entry.geometryVersion !== mesh.geometry.version) {
      this.refreshGeometry(mesh.geometry, three.geometry);
      entry.geometryVersion = mesh.geometry.version;
    }
    if (entry.material !== mesh.material) {
      three.material = this.material(mesh.material);
      entry.material = mesh.material;
    }
  }

  private place(node: Node, entry: Entry): void {
    const object = entry.object;
    const matrix = node.localMatrix;
    if (matrix) {
      object.matrixAutoUpdate = false;
      object.matrix.fromArray(matrix);
      object.matrixWorldNeedsUpdate = true;
    } else {
      object.matrixAutoUpdate = true;
      object.position.fromArray(node.position);
      object.quaternion.fromArray(node.quaternion);
      object.scale.fromArray(node.scale);
    }
    entry.localVersion = node.localVersion;
  }

  private geometry(geometry: Geometry): BufferGeometry {
    let three = this.geometries.get(geometry);
    if (!three) this.geometries.set(geometry, (three = toThreeGeometry(geometry)));
    return three;
  }

  /** 같은 배열을 함께 쓰므로 고쳤다고만 알린다 (배열을 바꿔 끼웠으면 새로 단다) */
  private refreshGeometry(geometry: Geometry, three: BufferGeometry): void {
    for (const [name, attribute] of geometry.attributes) {
      const target = three.getAttribute(name);
      if (!target || target.array !== attribute.array) {
        const fresh = toThreeGeometry(geometry);
        three.setAttribute(name, fresh.getAttribute(name));
      } else target.needsUpdate = true;
    }
    three.computeBoundingSphere();
    three.boundingBox = null;
  }

  /** scene 재질의 three 재질 (처음 부르면 짓는다. 거울 밖 three 객체가 같은 재질을 함께 쓸 때) */
  materialOf(material: Material): ThreeMaterial {
    return this.material(material);
  }

  private material(material: Material): ThreeMaterial {
    let three = this.materials.get(material);
    if (!three) this.materials.set(material, (three = this.options.material(material)));
    return three;
  }
}
