import type { Geometry } from '../geometry';
import { Matrix4, type Quat, type Sphere, type Vec3 } from '../math';
import type { Material } from './material';
import { Node, type NodeKind } from './node';

/**
 * 인스턴스 속성의 의미와 칸 수. 셰이더 자리는 gpu 층 `SEMANTICS`(instanceMatrix 8~11, instanceColor 12, instanceData 13, instanceTag 14, instanceData1 15)가 정한다.
 * `instanceData`·`instanceTag`·`instanceData1`은 뜻을 재질 템플릿이 정하는 자유 값이다.
 */
export const INSTANCE_SEMANTICS = { instanceMatrix: 16, instanceColor: 3, instanceData: 4, instanceTag: 2, instanceData1: 4 } as const;
export type InstanceSemantic = keyof typeof INSTANCE_SEMANTICS;

/** 인스턴스 한 칸 안의 속성 자리 (수 단위) */
export interface InstanceAttribute {
  readonly semantic: InstanceSemantic;
  readonly size: number;
  readonly offset: number;
}

/** 기본: 모델 행렬과 색 */
export const MATRIX_AND_COLOR: readonly InstanceSemantic[] = ['instanceMatrix', 'instanceColor'];

/**
 * 같은 모양을 여러 번 그리는 노드 (docs/lib/scene.md, 계획 "핵심 객체"의 `InstanceSet`). 인스턴스 속성은 의미 목록(스키마)으로 정하고
 * 한 `Float32Array`에 칸마다 끼워 둔다. 셰이더는 노드의 월드 행렬 × 인스턴스 행렬로 그린다.
 * 값을 쓰면 `version`이 올라 render 층이 앞 `count`칸만 다시 올린다. 경계(`bounds`, 노드 좌표)를 주면 화면 밖일 때 통째로 건너뛴다.
 */
export class InstanceSet extends Node {
  override readonly kind: NodeKind = 'instances';
  readonly attributes: readonly InstanceAttribute[];
  /** 인스턴스 한 칸의 수 개수 */
  readonly stride: number;
  data: Float32Array;
  /** 그릴 인스턴스 수 */
  count = 0;
  /** 값을 쓸 때마다 오른다 */
  version = 0;
  /** 인스턴스 전체를 담는 구 (노드 좌표). `null`이면 고르지 않고 늘 그린다 */
  bounds: Sphere | null = null;
  /** 그림자 기능(`ShadowFeature`)의 깊이 그림에 그린다 */
  castShadow = false;
  /** 재질이 해 그림자를 받는다 (객체 uniform `object.flags.x`) */
  receiveShadow = false;

  constructor(
    public geometry: Geometry,
    public material: Material,
    semantics: readonly InstanceSemantic[] = MATRIX_AND_COLOR,
    capacity = 16,
    name = '',
  ) {
    super(name);
    if (new Set(semantics).size !== semantics.length) throw new Error(`인스턴스 속성이 겹칩니다: ${semantics.join(', ')}`);
    let offset = 0;
    this.attributes = semantics.map((semantic) => {
      const size = INSTANCE_SEMANTICS[semantic];
      const attribute = { semantic, size, offset };
      offset += size;
      return attribute;
    });
    this.stride = offset;
    this.data = new Float32Array(Math.max(1, capacity) * this.stride);
  }

  get capacity(): number {
    return this.data.length / this.stride;
  }

  /** 그릴 수를 정한다. 자리가 모자라면 두 배씩 늘린다 (앞 값은 지킨다) */
  setCount(count: number): this {
    if (count > this.capacity) {
      let capacity = this.capacity;
      while (capacity < count) capacity *= 2;
      const data = new Float32Array(capacity * this.stride);
      data.set(this.data);
      this.data = data;
    }
    if (this.count !== count) {
      this.count = count;
      this.version++;
    }
    return this;
  }

  /** `index`번 인스턴스의 이동·회전·크기 (크기가 수 하나면 고른 크기) */
  setMatrix(index: number, position: Vec3, rotation: Quat, scale: Vec3 | number): this {
    Matrix4.writeComposed(this.data, this.at(index, 'instanceMatrix'), position, rotation, scale);
    this.version++;
    return this;
  }

  /** `index`번 인스턴스의 색 (재질 색에 곱한다) */
  setColor(index: number, color: readonly number[]): this {
    const at = this.at(index, 'instanceColor');
    this.data[at] = color[0];
    this.data[at + 1] = color[1];
    this.data[at + 2] = color[2];
    this.version++;
    return this;
  }

  /** `index`번 인스턴스의 자유 값 넷 (재질 템플릿이 뜻을 정한다) */
  setData(index: number, values: readonly number[]): this {
    const at = this.at(index, 'instanceData');
    for (let i = 0; i < 4; i++) this.data[at + i] = values[i] ?? 0;
    this.version++;
    return this;
  }

  /** 한 칸 안에서 속성이 시작하는 자리 (수 단위). 많은 인스턴스를 `data`에 바로 쓸 때: `index * stride + offsetOf(의미)` */
  offsetOf(semantic: InstanceSemantic): number {
    const attribute = this.attributes.find((a) => a.semantic === semantic);
    if (!attribute) throw new Error(`이 인스턴스 묶음에는 ${semantic} 속성이 없습니다`);
    return attribute.offset;
  }

  /** `data`를 바로 고쳤을 때 */
  markChanged(): this {
    this.version++;
    return this;
  }

  private at(index: number, semantic: InstanceSemantic): number {
    if (!(index >= 0 && index < this.capacity)) throw new Error(`인스턴스 번호가 자리(${this.capacity}) 밖입니다: ${index}`);
    const attribute = this.attributes.find((a) => a.semantic === semantic);
    if (!attribute) throw new Error(`이 인스턴스 묶음에는 ${semantic} 속성이 없습니다`);
    return index * this.stride + attribute.offset;
  }
}
