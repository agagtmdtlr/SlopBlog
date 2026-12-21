import { UniformLayout, type BindGroupLayoutDesc, type BindingKind, type UniformField } from '../../gpu';
import type { ShaderLibrary } from '../shaderLibrary';

/**
 * 후처리 셰이더 한 장이 읽는 텍스처 자리 (docs/lib/render.md "후처리").
 * - `float`(기본): 걸러 읽는 색 그림. 셰이더에 `<이름>Texture`와 읽기 함수 `<이름>At(uv)`·`<이름>AtLod(uv, lod)`·`<이름>Nearest(uv)`가 생긴다.
 * - `unfilterable`: 거르지 않는 그림(`r32float` 깊이 따위). `<이름>At(uv)`는 가장 가까운 텍셀을 `textureLoad`로 읽는다.
 * - `depth`·`depth-multisampled`: 깊이 텍스처 그대로 (`textureLoad`만). 메인 패스 깊이를 푸는 패스가 쓴다.
 */
export interface PostTextureSlot {
  readonly name: string;
  readonly sample?: 'float' | 'unfilterable' | 'depth' | 'depth-multisampled';
}

/** 후처리 셰이더 한 장 (`PostProgram`)의 정의 */
export interface PostProgramDesc {
  /** 디버거·오류 메시지에 쓸 이름 (`<모듈>.<단계>`) */
  readonly label: string;
  /**
   * `@fragment fn fs(p: PostIn) -> @location(0) vec4f`를 둔 WGSL. `#import`로 공용 조각을 부를 수 있다.
   * 값은 `params.<이름>`, 화면 크기는 `params.resolution`·`params.texel`로 읽는다.
   */
  readonly shader: string;
  /** uniform 스키마 (`params.<이름>`). 머리가 `resolution`·`texel`을 앞에 넣는다 */
  readonly params?: readonly UniformField[];
  readonly textures?: readonly PostTextureSlot[];
  /** 굽는 값의 기본 (`const 이름 = 값;`). 그릴 때 준 값이 이긴다. 셰이더가 읽는 굽는 값은 여기 모두 적는다 */
  readonly defines?: Readonly<Record<string, PostDefine>>;
}

/** 머리가 늘 넣는 uniform: 그리는 타깃의 픽셀 크기와 그 역수 */
const BUILTIN_PARAMS: readonly UniformField[] = [
  { name: 'resolution', type: 'vec2f' },
  { name: 'texel', type: 'vec2f' },
];

/** 셰이더가 읽는 샘플러 셋: 쌍선형(밉 사이도 섞음)·가장 가까운 텍셀(가장자리 늘이기)·쌍선형 되풀이 */
export const POST_SAMPLERS = 3;

/** 텍스처 자리 → 바인드 그룹 항목 종류 */
const BINDING_OF_SLOT: Readonly<Record<NonNullable<PostTextureSlot['sample']>, BindingKind>> = {
  float: 'texture',
  unfilterable: 'texture-unfilterable',
  depth: 'texture-depth',
  'depth-multisampled': 'texture-depth-multisampled',
};

const WGSL_OF_SLOT: Readonly<Record<NonNullable<PostTextureSlot['sample']>, string>> = {
  float: 'texture_2d<f32>',
  unfilterable: 'texture_2d<f32>',
  depth: 'texture_depth_2d',
  'depth-multisampled': 'texture_depth_multisampled_2d',
};

/** 굽는 값 (`const 이름 = 값;`): 참거짓 변형이나 표본 수 같은 반복 횟수. 값마다 파이프라인이 다르다 */
export type PostDefine = boolean | number;

const constValue = (value: PostDefine): string => (typeof value === 'boolean' ? String(value) : Number.isInteger(value) ? `${value}` : `${value}`);

/**
 * 머리의 화면 덮는 삼각형과 좌표 도구. 좌표는 three 길 TSL 모듈(`post/node/quad.ts`)과 같은 말로 쓴다: 왼쪽 아래가 원점이고
 * 위로 갈수록 커진다 (`postUv`·`postCoord`). WebGPU 텍스처 좌표는 왼쪽 위 원점이라 읽기 함수가 한 번 뒤집는다 (`flipUv`).
 * 그래서 TSL·GLSL판 모듈 식을 그대로 옮길 수 있다.
 */
const COMMON = /* wgsl */ `struct PostIn {
  @builtin(position) position: vec4f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> PostIn {
  let x = f32((index << 1u) & 2u);
  let y = f32(index & 2u);
  var out: PostIn;
  out.position = vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  return out;
}

/// 0~1 화면 좌표 (왼쪽 아래 원점, TSL vUv)
fn postUv(p: PostIn) -> vec2f {
  let uv = p.position.xy * params.texel;
  return vec2f(uv.x, 1.0 - uv.y);
}

/// 픽셀 좌표 (왼쪽 아래 원점, 픽셀 가운데. TSL fragCoord)
fn postCoord(p: PostIn) -> vec2f {
  return vec2f(p.position.x, params.resolution.y - p.position.y);
}

/// 왼쪽 아래 원점 좌표를 텍스처 좌표로
fn flipUv(uv: vec2f) -> vec2f {
  return vec2f(uv.x, 1.0 - uv.y);
}

/// 그리는 타깃에 낼 값. 캔버스(sRGB 형식이 아닌 8비트)면 선형을 화면 값으로 바꾼다 (three 길은 렌더러가 하던 일)
fn postOutput(c: vec4f) -> vec4f {
  if (ENCODE_SRGB) {
    let rgb = c.rgb;
    return vec4f(mix(rgb * 12.92, pow(max(rgb, vec3f(0.0)), vec3f(1.0 / 2.4)) * 1.055 - 0.055, step(vec3f(0.0031308), rgb)), c.a);
  }
  return c;
}`;

/** 자리 하나의 읽기 함수 */
function slotHelpers(slot: PostTextureSlot): string {
  const t = `${slot.name}Texture`;
  switch (slot.sample ?? 'float') {
    case 'float':
      return [
        `fn ${slot.name}At(uv: vec2f) -> vec4f {\n  return textureSampleLevel(${t}, linearSampler, flipUv(uv), 0.0);\n}`,
        `fn ${slot.name}AtLod(uv: vec2f, lod: f32) -> vec4f {\n  return textureSampleLevel(${t}, linearSampler, flipUv(uv), lod);\n}`,
        `fn ${slot.name}Nearest(uv: vec2f) -> vec4f {\n  return textureSampleLevel(${t}, nearestSampler, flipUv(uv), 0.0);\n}`,
      ].join('\n\n');
    case 'unfilterable':
      // 가장 가까운 텍셀. 작은 그림의 픽셀 가운데가 텍셀 경계에 걸려 이웃으로 뒤집히지 않게 1/4 텍셀 민다 (TSL createDepthReader와 같다)
      return `fn ${slot.name}At(uv: vec2f) -> vec4f {\n  let size = vec2f(textureDimensions(${t}));\n  let at = vec2i(floor((flipUv(uv) + 0.25 / size) * size));\n  return textureLoad(${t}, clamp(at, vec2i(0), vec2i(size) - 1), 0);\n}`;
    default:
      return '';
  }
}

/**
 * 후처리 셰이더 한 장 (docs/lib/render.md "후처리"): 화면 덮는 삼각형 하나로 그리는 조각 셰이더와 그 uniform 스키마·텍스처 자리.
 * 모듈이 한 번 만들어 두고 프레임마다 `PostRunner.draw`로 그린다. 장치를 모른다 (파이프라인은 그리는 쪽이 장치마다 만든다).
 *
 * 바인드 그룹은 하나(`@group(0)`): uniform `params`, 샘플러 셋(`linearSampler`·`nearestSampler`·`repeatSampler`), 텍스처 자리 차례.
 */
export class PostProgram {
  readonly layout: UniformLayout;
  readonly bindings: BindGroupLayoutDesc;
  readonly textures: readonly PostTextureSlot[];

  constructor(readonly desc: PostProgramDesc) {
    if (!/@fragment\s+fn\s+fs\s*\(/.test(desc.shader)) throw new Error(`${desc.label}: @fragment fn fs(…)가 없습니다`);
    this.layout = new UniformLayout('PostParams', [...BUILTIN_PARAMS, ...(desc.params ?? [])]);
    this.textures = desc.textures ?? [];
    const names = new Set<string>();
    for (const slot of this.textures) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(slot.name)) throw new Error(`${desc.label}: 텍스처 자리 이름은 소문자로 시작하는 WGSL 이름이어야 합니다: ${slot.name}`);
      if (names.has(slot.name)) throw new Error(`${desc.label}: 텍스처 자리 ${slot.name}이 두 번 나옵니다`);
      names.add(slot.name);
    }
    this.bindings = [{ kind: 'uniform' }, { kind: 'sampler' }, { kind: 'sampler' }, { kind: 'sampler' }, ...this.textures.map((slot) => ({ kind: BINDING_OF_SLOT[slot.sample ?? 'float'] }))];
  }

  get label(): string {
    return this.desc.label;
  }

  /** 조립한 WGSL 한 벌 (결정 N3: 글이 그대로 캐시 키). `encodeSrgb`는 캔버스에 쓸 때 */
  code(library: ShaderLibrary | null, defines: Readonly<Record<string, PostDefine>>, encodeSrgb: boolean): string {
    const out: string[] = [`// 후처리 머리 (lib/render/post/postProgram.ts) · ${this.label}`];
    out.push(this.layout.wgsl, '@group(0) @binding(0) var<uniform> params: PostParams;');
    out.push('@group(0) @binding(1) var linearSampler: sampler;', '@group(0) @binding(2) var nearestSampler: sampler;', '@group(0) @binding(3) var repeatSampler: sampler;');
    this.textures.forEach((slot, i) => out.push(`@group(0) @binding(${1 + POST_SAMPLERS + i}) var ${slot.name}Texture: ${WGSL_OF_SLOT[slot.sample ?? 'float']};`));
    out.push(`const ENCODE_SRGB = ${encodeSrgb};`);
    const all = { ...(this.desc.defines ?? {}), ...defines };
    for (const name of Object.keys(defines)) if (!(name in (this.desc.defines ?? {}))) throw new Error(`${this.label}: 적지 않은 굽는 값입니다: ${name}`);
    for (const [name, value] of Object.entries(all)) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error(`${this.label}: 굽는 값 이름은 대문자여야 합니다: ${name}`);
      out.push(`const ${name} = ${constValue(value)};`);
    }
    out.push(COMMON);
    for (const slot of this.textures) {
      const helpers = slotHelpers(slot);
      if (helpers) out.push(helpers);
    }
    const body = library ? library.expand(this.desc.shader) : this.desc.shader;
    if (/^[ \t]*#import\b/m.test(body)) throw new Error(`${this.label}: #import를 펼칠 조각 모음이 없습니다`);
    out.push(`// --- ${this.label} ---`, body);
    return out.join('\n\n');
  }
}
