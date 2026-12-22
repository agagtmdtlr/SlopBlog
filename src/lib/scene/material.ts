import type { DataTexture, ImageTexture } from '../texture';
import type { BufferRef } from './bufferRef';
import type { TextureRef } from './textureRef';

/** 재질 텍스처 자리에 꽂는 것: 그림, 값 그림(코드로 채운 배열), 또는 render 층 기능이 만드는 텍스처의 이름표 */
export type MaterialTexture = ImageTexture | DataTexture | TextureRef;

/** 재질 값 하나: 수 또는 수 목록 (벡터·행렬). 재질 타입의 스키마(`UniformField`)가 이름과 꼴을 정한다 */
export type MaterialValue = number | readonly number[];

/** 변형 값: 켜고 끄기 또는 수 (셰이더의 `const`가 된다) */
export type MaterialDefine = boolean | number;

let nextMaterialId = 1;

/**
 * 재질 인스턴스 (docs/lib/scene.md, 계획 "핵심 객체"): 재질 타입 이름과 그 값·텍스처·변형. GPU를 모르는 데이터다.
 * 어떻게 그릴지(WGSL·스키마·파이프라인 상태)는 render 층에 등록한 `MaterialType`이 정하고, 이것은 값만 갖는다.
 * - 값을 바꾸면 `version`이 오른다 (render 층이 uniform을 다시 올린다). 같은 값이면 오르지 않는다.
 * - 텍스처·변형을 바꾸면 `layoutVersion`이 오른다 (바인드 그룹·파이프라인을 다시 고른다).
 * 튜닝(`lib/tuning`)과 편집기는 스키마 이름으로 `set`한다.
 */
export class Material {
  readonly id = nextMaterialId++;
  label: string;
  /** 값이 바뀔 때마다 오른다 */
  version = 0;
  /** 텍스처·변형이 바뀔 때마다 오른다 */
  layoutVersion = 0;
  readonly userData: Record<string, unknown> = {};
  private readonly values = new Map<string, MaterialValue>();
  private readonly textureSlots = new Map<string, MaterialTexture>();
  private readonly bufferSlots = new Map<string, BufferRef>();
  private readonly defineValues = new Map<string, MaterialDefine>();

  constructor(
    /** 등록한 재질 타입 이름 (`MaterialRegistry`) */
    readonly type: string,
    values: Readonly<Record<string, MaterialValue>> = {},
    label = '',
  ) {
    this.label = label || type;
    for (const [name, value] of Object.entries(values)) this.set(name, value);
    this.version = 0;
  }

  /** 값을 정한다. 지난 값과 같으면 아무것도 하지 않는다 */
  set(name: string, value: MaterialValue): this {
    const old = this.values.get(name);
    if (sameValue(old, value)) return this;
    this.values.set(name, typeof value === 'number' ? value : [...value]);
    this.version++;
    return this;
  }

  /** 정한 값. 없으면 `undefined` (render 층은 스키마의 기본값을 쓴다) */
  get(name: string): MaterialValue | undefined {
    return this.values.get(name);
  }

  /** 정한 값의 이름들 */
  names(): IterableIterator<string> {
    return this.values.keys();
  }

  /** 텍스처 자리를 채우거나(`null`이면) 비운다 */
  setTexture(name: string, texture: MaterialTexture | null): this {
    if ((this.textureSlots.get(name) ?? null) === texture) return this;
    if (texture) this.textureSlots.set(name, texture);
    else this.textureSlots.delete(name);
    this.layoutVersion++;
    return this;
  }

  texture(name: string): MaterialTexture | null {
    return this.textureSlots.get(name) ?? null;
  }

  /** 저장 버퍼 자리를 채우거나(`null`이면) 비운다 */
  setBuffer(name: string, buffer: BufferRef | null): this {
    if ((this.bufferSlots.get(name) ?? null) === buffer) return this;
    if (buffer) this.bufferSlots.set(name, buffer);
    else this.bufferSlots.delete(name);
    this.layoutVersion++;
    return this;
  }

  buffer(name: string): BufferRef | null {
    return this.bufferSlots.get(name) ?? null;
  }

  /** 변형을 정한다. `false`는 끈다(지운다) */
  define(name: string, value: MaterialDefine): this {
    if (value === false) {
      if (!this.defineValues.delete(name)) return this;
    } else {
      if (this.defineValues.get(name) === value) return this;
      this.defineValues.set(name, value);
    }
    this.layoutVersion++;
    return this;
  }

  /** 켠 변형 (이름 차례) */
  defines(): [string, MaterialDefine][] {
    return [...this.defineValues].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  }
}

function sameValue(a: MaterialValue | undefined, b: MaterialValue): boolean {
  if (a === undefined) return false;
  if (typeof a === 'number' || typeof b === 'number') return a === b;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
