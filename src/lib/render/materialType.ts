import { UniformLayout, type BindGroupLayoutDesc, type BindingDesc, type BlendMode, type SamplerDesc, type UniformField, type VertexSemantic } from '../gpu';
import type { Material } from '../scene';

/** 그리기 통: 정렬 키의 첫 자리 (gpu 층 `SortBucket`) */
export type DrawBucket = 'opaque' | 'cutout' | 'transparent' | 'overlay';

/** 재질 타입이 정하는 파이프라인 상태 */
export interface MaterialState {
  readonly bucket: DrawBucket;
  readonly blend: BlendMode;
  readonly depthWrite: boolean;
  readonly depthCompare: GPUCompareFunction;
  readonly cull: GPUCullMode;
  /**
   * 그림자 지도(깊이만 그리는 보기)에 그리는가. 노드의 `castShadow`와 함께 참이어야 그린다. 주지 않으면 불투명·잘라내기 통만 참이다
   * (반투명·덧그리기는 그림자를 드리우지 않는다). 화면에서 정점을 미는 재질(외곽선)은 거짓으로 둔다.
   */
  readonly castShadow: boolean;
  /**
   * 뒷배경을 읽는다 (`sceneColorAt(uv, mip)`, three `viewportMipTexture`): 메인 패스를 이 재질의 첫 그리기 앞에서 나눠, 그때까지 그린 그림을
   * 밉맵 있는 타깃에 풀어 둔다 (docs/lib/render.md "뒷배경 읽기"). 반투명 통에 둔다.
   */
  readonly readsScene: boolean;
}

export const DEFAULT_MATERIAL_STATE: MaterialState = {
  bucket: 'opaque',
  blend: 'opaque',
  depthWrite: true,
  depthCompare: 'less',
  cull: 'back',
  castShadow: true,
  readsScene: false,
};

/** 텍스처 자리 하나: 셰이더에서 `<name>Texture`·`<name>Sampler`로 읽는다 */
export interface TextureSlot {
  readonly name: string;
  /** 기본 `SAMPLERS.linearRepeat`와 같은 고른 반복 */
  readonly sampler?: SamplerDesc;
  /** 셰이더 자리의 모양. `cube`면 `texture_cube<f32>` (환경 큐브 맵, 꽂는 것은 `TextureRef`). 기본 2D */
  readonly dimension?: '2d' | 'cube';
}

/**
 * 재질 타입 (docs/lib/render.md "재질 타입", 계획 "핵심 객체"): WGSL 템플릿 + 값 스키마 + 텍스처 자리 + 파이프라인 상태 + 변형 이름.
 * 한 번 등록하고(`MaterialRegistry`), 재질 인스턴스(scene 층 `Material`)는 이 이름과 값만 갖는다. 새 재질 = 새 타입 하나 등록이며 코어 코드는 고치지 않는다.
 *
 * 템플릿(`shader`)은 `@vertex fn vs(v: VertexIn) -> …`와 `@fragment fn fs(…)`를 둔다. 그 앞에 render 층이 붙이는 것
 * (`frame`·`object`·`material` uniform, 텍스처, 변형 `const`, 꼭짓점 레이아웃에서 만든 `VertexIn`과 읽기 함수)은 `shaderAssembly.ts`가 정한다.
 */
export interface MaterialType {
  /** 등록 이름. 콘텐츠만의 타입은 `<콘텐츠>.<이름>`으로 짓는다 */
  readonly name: string;
  /** 값 스키마. 셰이더에서 `material.<이름>`으로 읽는다 */
  readonly params: readonly UniformField[];
  readonly textures?: readonly TextureSlot[];
  /** 저장 버퍼 자리의 이름. 셰이더에서 `<이름>Buffer`(`array<vec4f>`, 읽기 전용)로 읽는다. 꽂는 것은 `BufferRef` (기능이 GPU에서 채운다) */
  readonly buffers?: readonly string[];
  /** 셰이더가 늘 읽는 지오메트리 속성. 지오메트리에 없으면 그리지 않고 알린다 */
  readonly vertex: readonly VertexSemantic[];
  /** 있으면 읽는 지오메트리 속성 (없으면 읽기 함수가 기본값을 준다) */
  readonly optionalVertex?: readonly VertexSemantic[];
  /** 쓸 수 있는 변형 이름 (대문자). 재질이 켠 것만 `const`로 들어간다 */
  readonly defines?: readonly string[];
  /** WGSL 템플릿 */
  readonly shader: string;
  /** 파이프라인 상태. 재질 값에 따라 바뀌면 함수로 (반환이 바뀌면 다른 파이프라인) */
  readonly state?: Partial<MaterialState> | ((material: Material) => Partial<MaterialState>);
  /**
   * 깊이만 그리는 보기에서 쓸 조각 함수 (보통은 조각 단계 없이 그린다): 변형 `when`을 켠 재질만 템플릿의 `entry`를 부른다
   * (알파로 자르는 잎·천이 그림자·하늘 가림에서도 구멍을 내게, `discard`만 한다)
   */
  readonly depthFragment?: { readonly entry: string; readonly when: string };
  /**
   * 참이면 정적 묶음이 이 타입의 불투명 메시를 월드 좌표로 이어 그려도 된다 (docs/lib/render/batching.md). 템플릿이 `object.world`·
   * `modelMatrix(v)`를 꼭짓점을 옮기는 데만 쓰고, 물체 자체 좌표는 `vertexLocalPosition(v)`·`vertexLocalNormal(v)`로 읽어야 한다
   * (묶음은 객체 행렬이 단위 행렬이다). 그러면 이 둘을 `optionalVertex`에 넣는다.
   */
  readonly batch?: boolean;
}

/** 등록된 타입과 그 스키마에서 만든 uniform 레이아웃 */
export interface MaterialTypeEntry {
  readonly type: MaterialType;
  readonly layout: UniformLayout;
  /** 바인드 그룹 2(재질)의 레이아웃: uniform 하나 + 텍스처 자리마다 텍스처·샘플러 + 저장 버퍼 자리 */
  readonly groupLayout: BindGroupLayoutDesc;
  /** 콘텐츠를 바꿀 때 지우지 않는 타입 (render 층 기본 타입) */
  readonly builtIn: boolean;
}

const NAME = /^[a-z][a-z0-9-]*(\.[a-z][a-zA-Z0-9-]*)?$/;
const DEFINE = /^[A-Z][A-Z0-9_]*$/;
const IDENT = /^[a-z][a-zA-Z0-9]*$/;

/** 값이 없는 타입도 struct가 비지 않게 넣는 자리 */
const EMPTY_PARAMS: readonly UniformField[] = [{ name: 'unused', type: 'f32' }];

/** 재질의 상태 (타입의 기본 위에 덮는다) */
export function materialState(type: MaterialType, material: Material): MaterialState {
  const state = typeof type.state === 'function' ? type.state(material) : type.state;
  const merged = { ...DEFAULT_MATERIAL_STATE, ...state };
  if (state?.castShadow === undefined) merged.castShadow = merged.bucket === 'opaque' || merged.bucket === 'cutout';
  return merged;
}

/** 상태를 키 글로 (파이프라인 고르기) */
export const stateKey = (s: MaterialState): string => `${s.bucket}/${s.blend}/${s.depthWrite ? 'w' : 'r'}/${s.depthCompare}/${s.cull}/${s.castShadow ? 'c' : '-'}`;

/**
 * 재질 타입 등록부 (docs/lib/render.md). 이름 → 타입. 같은 이름을 다른 타입으로 다시 등록하면 예외를 던지고, 같은 객체면 그대로 둔다
 * (콘텐츠가 열릴 때마다 등록해도 된다). 콘텐츠를 바꾸면 기본 타입만 남긴다 (`resetContent`).
 */
export class MaterialRegistry {
  private readonly entries = new Map<string, MaterialTypeEntry>();

  register(type: MaterialType, builtIn = false): MaterialTypeEntry {
    const existing = this.entries.get(type.name);
    if (existing) {
      if (existing.type === type) return existing;
      throw new Error(`재질 타입 ${type.name}이 이미 다른 정의로 등록돼 있습니다`);
    }
    validate(type);
    const layout = new UniformLayout('MaterialParams', type.params.length > 0 ? type.params : EMPTY_PARAMS);
    const groupLayout: BindingDesc[] = [{ kind: 'uniform' }];
    for (const slot of type.textures ?? []) groupLayout.push({ kind: slot.dimension === 'cube' ? 'texture-cube' : 'texture' }, { kind: 'sampler' });
    for (const _ of type.buffers ?? []) groupLayout.push({ kind: 'read-only-storage' });
    const entry: MaterialTypeEntry = { type, layout, groupLayout, builtIn };
    this.entries.set(type.name, entry);
    return entry;
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  /** 이름의 타입. 없으면 등록된 이름을 적어 예외를 던진다 */
  entry(name: string): MaterialTypeEntry {
    const entry = this.entries.get(name);
    if (!entry) throw new Error(`재질 타입 ${name}이 등록되지 않았습니다 (등록: ${[...this.entries.keys()].join(', ') || '없음'})`);
    return entry;
  }

  get names(): string[] {
    return [...this.entries.keys()];
  }

  /** 콘텐츠를 바꿀 때: 콘텐츠가 등록한 타입을 지운다 */
  resetContent(): void {
    for (const [name, entry] of this.entries) if (!entry.builtIn) this.entries.delete(name);
  }
}

function validate(type: MaterialType): void {
  if (!NAME.test(type.name)) throw new Error(`재질 타입 이름은 소문자로 시작하고 '<콘텐츠>.<이름>' 꼴입니다: ${type.name}`);
  for (const define of type.defines ?? []) if (!DEFINE.test(define)) throw new Error(`${type.name}: 변형 이름은 대문자입니다: ${define}`);
  for (const slot of type.textures ?? []) if (!IDENT.test(slot.name)) throw new Error(`${type.name}: 텍스처 자리 이름이 셰이더 이름이 될 수 없습니다: ${slot.name}`);
  for (const name of type.buffers ?? []) if (!IDENT.test(name)) throw new Error(`${type.name}: 버퍼 자리 이름이 셰이더 이름이 될 수 없습니다: ${name}`);
  if (!/@vertex\s+fn\s+vs\s*\(/.test(type.shader)) throw new Error(`${type.name}: 템플릿에 @vertex fn vs(…)가 없습니다`);
  if (!/@fragment\s+fn\s+fs\s*\(/.test(type.shader)) throw new Error(`${type.name}: 템플릿에 @fragment fn fs(…)가 없습니다`);
}
