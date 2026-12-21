import { Box3, Sphere } from '../math/bounds';
import { Matrix4 } from '../math/matrix4';
import { Vector3 } from '../math/vector';
import { attributeBytes, GeometryAttribute, type AttributeArray, type AttributeFormat, type AttributeName } from './attribute';

/** 그리는 기본형 (WebGPU `GPUPrimitiveTopology`와 같은 낱말) */
export type Topology = 'triangle-list' | 'triangle-strip' | 'line-list' | 'line-strip' | 'point-list';

export type IndexArray = Uint16Array | Uint32Array;

/** 색인(없으면 꼭짓점) 범위 하나와 그 범위가 쓸 재질 번호. 재질 여러 개로 그리는 지오메트리의 칸 (three `groups`) */
export interface GeometryGroup {
  readonly start: number;
  readonly count: number;
  readonly material: number;
}

/**
 * 꼭짓점 흐름 하나: 끼워 넣은 속성들과 그 바이트 (gpu 층 `VertexBufferDesc`와 같은 꼴이라 `new VertexLayout(streams)`에 그대로 넣는다).
 * `data`는 그대로 꼭짓점 버퍼에 올린다.
 */
export interface VertexStream<N extends string = AttributeName> {
  readonly attributes: readonly { readonly semantic: N; readonly format: AttributeFormat; readonly offset: number }[];
  readonly stride: number;
  readonly data: ArrayBufferView<ArrayBuffer>;
}

/** 꼭짓점 수에 맞는 색인 배열 (65,535 넘게 가리키면 32비트) */
export function makeIndex(indices: ArrayLike<number>, vertexCount?: number): IndexArray {
  let max = vertexCount !== undefined ? vertexCount - 1 : 0;
  if (vertexCount === undefined) for (let i = 0; i < indices.length; i++) if (indices[i] > max) max = indices[i];
  return max > 65535 ? Uint32Array.from(indices) : Uint16Array.from(indices);
}

/**
 * 지오메트리: 꼭짓점 속성 지도(이름 → `GeometryAttribute`), 색인, 재질 칸, 경계 (docs/lib/geometry.md, 계획 "핵심 객체"의 scene 층).
 * GPU 핸들을 갖지 않는 순수 데이터다. 바꾸면 `version`이 오르고, render 층이 그 수를 보고 GPU 쪽 짝을 만들거나 다시 올린다 (`lib/render`의 `GeometryBuffers`).
 * 경계 상자·구는 처음 물을 때 계산해 `version`이 바뀔 때까지 둔다.
 * 고치는 도우미(`translate`·`rotateX`·`applyMatrix4`·`computeVertexNormals`…)는 three.js `BufferGeometry`와 같은 이름·같은 식이다 (MIT, 결정 N5).
 * GPU와 DOM에 의존하지 않는다.
 */
export class Geometry {
  readonly attributes = new Map<AttributeName, GeometryAttribute>();
  index: IndexArray | null = null;
  groups: GeometryGroup[] = [];
  topology: Topology = 'triangle-list';
  label = '';
  /** 바뀔 때마다 오른다: 속성·색인을 바꾸거나 `markChanged()` */
  version = 0;
  private boundsVersion = -1;
  private box = new Box3();
  private sphere = new Sphere();

  constructor(label = '') {
    this.label = label;
  }

  setAttribute(name: AttributeName, attribute: GeometryAttribute | AttributeArray, itemSize?: number): this {
    if (!(attribute instanceof GeometryAttribute)) {
      if (itemSize === undefined) throw new Error(`속성 ${name}: 칸 수가 필요합니다`);
      attribute = new GeometryAttribute(attribute, itemSize);
    }
    this.attributes.set(name, attribute);
    this.version++;
    return this;
  }

  getAttribute(name: AttributeName): GeometryAttribute | undefined {
    return this.attributes.get(name);
  }

  /** 있어야 하는 속성 (없으면 오류) */
  attribute(name: AttributeName): GeometryAttribute {
    const attribute = this.attributes.get(name);
    if (!attribute) throw new Error(`${this.label || '지오메트리'}: 속성 ${name}이 없습니다`);
    return attribute;
  }

  hasAttribute(name: AttributeName): boolean {
    return this.attributes.has(name);
  }

  deleteAttribute(name: AttributeName): this {
    if (this.attributes.delete(name)) this.version++;
    return this;
  }

  setIndex(indices: ArrayLike<number> | null): this {
    this.index = indices === null ? null : indices instanceof Uint16Array || indices instanceof Uint32Array ? indices : makeIndex(indices);
    this.version++;
    return this;
  }

  addGroup(start: number, count: number, material = 0): this {
    this.groups.push({ start, count, material });
    return this;
  }

  clearGroups(): this {
    this.groups = [];
    return this;
  }

  /** 값을 손으로 고친 뒤 부른다 (경계를 다시 계산하고 GPU가 다시 올린다) */
  markChanged(): this {
    this.version++;
    return this;
  }

  get vertexCount(): number {
    return this.attributes.get('position')?.count ?? 0;
  }

  /** 그릴 수: 색인이 있으면 색인 수, 없으면 꼭짓점 수 */
  get drawCount(): number {
    return this.index ? this.index.length : this.vertexCount;
  }

  get indexFormat(): 'uint16' | 'uint32' {
    return this.index instanceof Uint32Array ? 'uint32' : 'uint16';
  }

  /** 꼭짓점·색인 바이트 (메모리 표시) */
  get byteLength(): number {
    let bytes = this.index?.byteLength ?? 0;
    for (const attribute of this.attributes.values()) bytes += attribute.count * attributeBytes(attribute);
    return bytes;
  }

  get boundingBox(): Box3 {
    this.updateBounds();
    return this.box;
  }

  get boundingSphere(): Sphere {
    this.updateBounds();
    return this.sphere;
  }

  private updateBounds(): void {
    if (this.boundsVersion === this.version) return;
    this.boundsVersion = this.version;
    const position = this.attributes.get('position');
    if (!position) {
      this.box.makeEmpty();
      this.sphere = new Sphere();
      return;
    }
    this.box.setFromArray(position.array, position.stride, position.offset);
    this.sphere.setFromArray(position.array, position.stride, position.offset, this.box);
  }

  /** 자리·법선·탄젠트를 행렬로 옮긴다 (법선은 역전치 행렬로) */
  applyMatrix4(m: Matrix4): this {
    const position = this.attributes.get('position');
    const v = new Vector3();
    if (position) {
      for (let i = 0; i < position.count; i++) {
        v.set(position.get(i, 0), position.get(i, 1), position.get(i, 2)).applyMatrix4(m);
        position.setXYZ(i, v.x, v.y, v.z);
      }
      position.markChanged();
    }
    const normalMatrix = new Matrix4().copy(m).invert().transpose();
    for (const name of ['normal', 'tangent'] as const) {
      const attribute = this.attributes.get(name);
      if (!attribute) continue;
      const matrix = name === 'normal' ? normalMatrix : m;
      for (let i = 0; i < attribute.count; i++) {
        v.set(attribute.get(i, 0), attribute.get(i, 1), attribute.get(i, 2)).transformDirection(matrix);
        attribute.setXYZ(i, v.x, v.y, v.z);
      }
      attribute.markChanged();
    }
    // 뒤집는 행렬(행렬식 < 0)은 삼각형 감김을 뒤집지 않는다 (three와 같다). 필요하면 `flipWinding`
    return this.markChanged();
  }

  translate(x: number, y: number, z: number): this {
    return this.applyMatrix4(new Matrix4().makeTranslation(x, y, z));
  }

  scale(x: number, y: number, z: number): this {
    return this.applyMatrix4(new Matrix4().makeScale(x, y, z));
  }

  rotateX(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationX(angle));
  }

  rotateY(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationY(angle));
  }

  rotateZ(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationZ(angle));
  }

  /** 경계 상자 가운데를 원점으로 옮긴다 */
  center(): this {
    const [x, y, z] = this.boundingBox.getCenter();
    return this.translate(-x, -y, -z);
  }

  /** 삼각형 감김을 뒤집는다 (앞면을 바꾼다) */
  flipWinding(): this {
    if (this.index) {
      for (let i = 0; i + 2 < this.index.length; i += 3) [this.index[i + 1], this.index[i + 2]] = [this.index[i + 2], this.index[i + 1]];
    } else {
      for (const attribute of this.attributes.values()) {
        for (let i = 0; i + 2 < attribute.count; i += 3) {
          for (let k = 0; k < attribute.itemSize; k++) {
            const t = attribute.get(i + 1, k);
            attribute.set(i + 1, k, attribute.get(i + 2, k));
            attribute.set(i + 2, k, t);
          }
        }
      }
    }
    return this.markChanged();
  }

  /** 면 법선을 꼭짓점마다 더해 정규화한다 (색인이 없으면 면마다 평평한 법선). three `computeVertexNormals`와 같다 */
  computeVertexNormals(): this {
    const position = this.attributes.get('position');
    if (!position) return this;
    let normal = this.attributes.get('normal');
    if (!normal || normal.count !== position.count) {
      normal = new GeometryAttribute(new Float32Array(position.count * 3), 3);
      this.attributes.set('normal', normal);
    } else {
      for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 0, 0);
    }
    const pA = new Vector3(), pB = new Vector3(), pC = new Vector3();
    const cb = new Vector3(), ab = new Vector3();
    const read = (out: Vector3, i: number) => out.set(position.get(i, 0), position.get(i, 1), position.get(i, 2));
    const faceNormal = (a: number, b: number, c: number) => {
      read(pA, a);
      read(pB, b);
      read(pC, c);
      cb.subVectors(pC, pB);
      ab.subVectors(pA, pB);
      return cb.cross(ab);
    };
    if (this.index) {
      const index = this.index;
      for (let i = 0; i + 2 < index.length; i += 3) {
        const n = faceNormal(index[i], index[i + 1], index[i + 2]);
        for (const v of [index[i], index[i + 1], index[i + 2]]) normal.setXYZ(v, normal.get(v, 0) + n.x, normal.get(v, 1) + n.y, normal.get(v, 2) + n.z);
      }
    } else {
      for (let i = 0; i + 2 < position.count; i += 3) {
        const n = faceNormal(i, i + 1, i + 2);
        for (let k = 0; k < 3; k++) normal.setXYZ(i + k, n.x, n.y, n.z);
      }
    }
    this.normalizeNormals();
    normal.markChanged();
    return this.markChanged();
  }

  normalizeNormals(): this {
    const normal = this.attributes.get('normal');
    if (!normal) return this;
    const v = new Vector3();
    for (let i = 0; i < normal.count; i++) {
      v.set(normal.get(i, 0), normal.get(i, 1), normal.get(i, 2)).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
    }
    return this;
  }

  /** 색인을 풀어 삼각형마다 꼭짓점을 따로 둔 새 지오메트리 (색인이 없으면 복제) */
  toNonIndexed(): Geometry {
    if (!this.index) return this.clone();
    const out = new Geometry(this.label);
    for (const [name, attribute] of this.attributes) out.setAttribute(name, attribute.gather(this.index));
    out.groups = this.groups.map((g) => ({ ...g }));
    out.topology = this.topology;
    return out;
  }

  clone(): Geometry {
    const out = new Geometry(this.label);
    for (const [name, attribute] of this.attributes) out.setAttribute(name, attribute.clone());
    out.index = this.index ? (this.index.slice() as IndexArray) : null;
    out.groups = this.groups.map((g) => ({ ...g }));
    out.topology = this.topology;
    return out;
  }

  /**
   * GPU에 올릴 꼭짓점 흐름. `streams`의 칸마다 그 이름들의 속성을 끼워 넣은 버퍼 하나를 만든다 (빠지면 모든 속성을 한 흐름에).
   * 같은 배열 종류만 한 흐름에 끼울 수 있다 (`Float32Array`끼리 등). 4바이트 맞춤이 안 되는 속성은 흐름을 나눈다.
   * 이름의 차례가 흐름 안 차례다 (셰이더 자리는 의미가 정하므로 차례는 성능에만 쓰인다).
   */
  vertexStreams<N extends AttributeName>(streams?: readonly (readonly N[])[]): VertexStream<N>[] {
    const groups = streams ?? [[...this.attributes.keys()] as N[]];
    const count = this.vertexCount;
    return groups.map((names) => {
      const attributes = names.map((name) => ({ name, attribute: this.attribute(name) }));
      const ctor = attributes[0].attribute.array.constructor as new (n: number) => AttributeArray;
      if (attributes.some(({ attribute }) => attribute.array.constructor !== ctor)) throw new Error(`한 흐름에는 같은 배열 종류만 끼웁니다: ${names.join(', ')}`);
      const elementBytes = attributes[0].attribute.array.BYTES_PER_ELEMENT;
      const elements = attributes.reduce((sum, { attribute }) => sum + attribute.itemSize, 0);
      // 한 칸은 4바이트 배수여야 한다 (WebGPU arrayStride)
      const strideElements = Math.ceil((elements * elementBytes) / 4) * (4 / elementBytes);
      const data = new ctor(count * strideElements);
      let offset = 0;
      const layout = attributes.map(({ name, attribute }) => {
        for (let i = 0; i < count; i++) for (let k = 0; k < attribute.itemSize; k++) data[i * strideElements + offset + k] = attribute.get(i, k);
        const entry = { semantic: name, format: attribute.format, offset: offset * elementBytes };
        offset += attribute.itemSize;
        return entry;
      });
      return { attributes: layout, stride: strideElements * elementBytes, data: data as ArrayBufferView<ArrayBuffer> };
    });
  }
}
