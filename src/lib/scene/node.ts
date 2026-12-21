import { Matrix4, quatFromEuler, type Quat, type Vec3 } from '../math';

/** 노드 종류. render 층이 그릴 것을 고를 때 본다 (`instanceof` 대신 값으로 견줘 번들 나누기와 무관하게 한다) */
export type NodeKind = 'node' | 'scene' | 'mesh' | 'instances';

let nextNodeId = 1;

/**
 * scene 층의 노드 하나 (docs/lib/scene.md): 자리·회전·크기와 자식. GPU·DOM·three.js를 모른다 (계층 규칙 `src/layers.test.ts`).
 * 지역 행렬은 바뀐 것만 다시 짜고, 월드 행렬은 `updateWorld`가 더러운 노드와 그 아래만 다시 계산한다 (계획 "데이터 구조"의 변환).
 * 월드 행렬이 바뀔 때마다 `worldVersion`이 올라 render 층이 그 값으로 객체 자리를 다시 쓴다.
 * 그리는 노드(`Mesh`·`InstanceSet`)와 장면 뿌리(`Scene`)가 이것을 잇는다. 편집기·고르기가 붙이는 값은 `userData`에 둔다 (three `Object3D.userData` 자리).
 */
export class Node {
  readonly id = nextNodeId++;
  readonly kind: NodeKind = 'node';
  name: string;
  /** 꺼진 노드는 그 아래까지 그리지 않는다 */
  visible = true;
  /**
   * 같은 통(불투명·반투명…) 안에서 그리는 차례: 작은 것 먼저 (three `renderOrder`). -8~7, 기본 0.
   * 반투명끼리는 이 차례가 거리(뒤→앞)보다 앞선다.
   */
  renderOrder = 0;
  /** 편집기·고르기·콘텐츠가 붙이는 값. render 층은 읽지 않는다 */
  readonly userData: Record<string, unknown> = {};
  readonly children: Node[] = [];
  /** 월드 행렬 (열 우선 16, GPU에 올릴 꼴) */
  readonly world = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  /** 월드 행렬 (Float64, 자식 계산과 역행렬에 쓴다) */
  readonly worldMatrix = new Matrix4();
  /** 월드 행렬이 바뀔 때마다 오른다 */
  worldVersion = 0;
  /** 자리·회전·크기·지역 행렬을 고칠 때마다 오른다 (공존 기간의 three 짝 `graphics/three.ts`가 바뀐 노드만 옮긴다) */
  localVersion = 0;
  private parentNode: Node | null = null;
  private readonly pos: [number, number, number] = [0, 0, 0];
  private readonly rot: [number, number, number, number] = [0, 0, 0, 1];
  private readonly scl: [number, number, number] = [1, 1, 1];
  private readonly local = new Matrix4();
  private localDirty = false;
  private worldDirty = true;
  /** 자리·회전·크기 대신 쓰는 지역 행렬 (`setLocalMatrix`) */
  private matrixOverride = false;

  constructor(name = '') {
    this.name = name;
  }

  get parent(): Node | null {
    return this.parentNode;
  }

  get position(): Vec3 {
    return this.pos;
  }

  get quaternion(): Quat {
    return this.rot;
  }

  get scale(): Vec3 {
    return this.scl;
  }

  setPosition(x: number, y: number, z: number): this {
    if (this.pos[0] === x && this.pos[1] === y && this.pos[2] === z) return this;
    this.pos[0] = x;
    this.pos[1] = y;
    this.pos[2] = z;
    this.localDirty = true;
    this.localVersion++;
    return this;
  }

  /** 회전 (단위 사원수 x, y, z, w) */
  setQuaternion(q: Quat): this {
    if (this.rot[0] === q[0] && this.rot[1] === q[1] && this.rot[2] === q[2] && this.rot[3] === q[3]) return this;
    this.rot[0] = q[0];
    this.rot[1] = q[1];
    this.rot[2] = q[2];
    this.rot[3] = q[3];
    this.localDirty = true;
    this.localVersion++;
    return this;
  }

  /** 오일러 각(라디안, XYZ 차례: three `rotation.set`과 같은 사원수)으로 돌린다 */
  setRotation(x: number, y: number, z: number): this {
    return this.setQuaternion(quatFromEuler(x, y, z));
  }

  setScale(x: number, y = x, z = x): this {
    if (this.scl[0] === x && this.scl[1] === y && this.scl[2] === z) return this;
    this.scl[0] = x;
    this.scl[1] = y;
    this.scl[2] = z;
    this.localDirty = true;
    this.localVersion++;
    return this;
  }

  /**
   * 지역 행렬을 직접 준다 (열 우선 16): 자리·회전·크기로 나눌 수 없는 변형(한 축으로 누르기 따위, three `matrixAutoUpdate = false`).
   * `null`이면 다시 자리·회전·크기를 쓴다.
   */
  setLocalMatrix(matrix: ArrayLike<number> | null): this {
    this.localVersion++;
    this.matrixOverride = matrix !== null;
    if (matrix) {
      this.local.fromArray(matrix);
      this.worldDirty = true;
    } else {
      this.localDirty = true;
    }
    return this;
  }

  /** `setLocalMatrix`로 준 지역 행렬 (열 우선 16). 자리·회전·크기를 쓰면 `null` */
  get localMatrix(): Float64Array | null {
    return this.matrixOverride ? this.local.elements : null;
  }

  /** 자식을 단다. 다른 부모에 달려 있었으면 옮긴다 */
  add(...children: Node[]): this {
    for (const child of children) {
      if (child === this) throw new Error('노드를 제 자식으로 달 수 없습니다');
      for (let p: Node | null = this; p; p = p.parentNode) if (p === child) throw new Error('조상을 자식으로 달 수 없습니다 (고리)');
      child.parentNode?.remove(child);
      child.parentNode = this;
      child.worldDirty = true;
      this.children.push(child);
    }
    return this;
  }

  remove(child: Node): this {
    const at = this.children.indexOf(child);
    if (at >= 0) {
      this.children.splice(at, 1);
      child.parentNode = null;
      child.worldDirty = true;
    }
    return this;
  }

  /** 이 노드와 아래 모두를 앞→뒤(깊이 우선)로 */
  traverse(visit: (node: Node) => void): void {
    visit(this);
    for (const child of this.children) child.traverse(visit);
  }

  /** 보이는 것만. 꺼진 노드의 아래는 건너뛴다 */
  traverseVisible(visit: (node: Node) => void): void {
    if (!this.visible) return;
    visit(this);
    for (const child of this.children) child.traverseVisible(visit);
  }

  /**
   * 이 노드와 아래의 월드 행렬을 바뀐 것만 다시 계산한다. 보통 장면 뿌리에서 한 번 부른다 (render 층이 프레임마다 부른다).
   * `parentChanged`는 부모의 월드 행렬이 이번에 바뀌었다는 뜻이다.
   */
  updateWorld(parentChanged = false): void {
    if (this.localDirty && !this.matrixOverride) {
      this.local.compose(this.pos, this.rot, this.scl);
      this.localDirty = false;
      this.worldDirty = true;
    }
    const changed = this.worldDirty || parentChanged;
    if (changed) {
      if (this.parentNode) this.worldMatrix.multiplyMatrices(this.parentNode.worldMatrix, this.local);
      else this.worldMatrix.copy(this.local);
      this.worldMatrix.toArray(this.world);
      this.worldVersion++;
      this.worldDirty = false;
    }
    for (const child of this.children) child.updateWorld(changed);
  }
}
