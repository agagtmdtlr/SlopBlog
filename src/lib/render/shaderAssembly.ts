import { BIND_GROUP, SEMANTICS, type VertexBufferDesc, type VertexSemantic } from '../gpu';
import type { MaterialDefine } from '../scene';
import { FRAME_LAYOUT, OBJECT_LAYOUT } from './frameUniforms';
import type { MaterialTypeEntry } from './materialType';

/** 꼭짓점 형식 → WGSL 형 */
const WGSL_OF_FORMAT: Readonly<Record<string, string>> = {
  float32: 'f32',
  float32x2: 'vec2f',
  float32x3: 'vec3f',
  float32x4: 'vec4f',
  unorm8x2: 'vec2f',
  unorm8x4: 'vec4f',
  snorm8x2: 'vec2f',
  snorm8x4: 'vec4f',
  unorm16x2: 'vec2f',
  unorm16x4: 'vec4f',
  snorm16x2: 'vec2f',
  snorm16x4: 'vec4f',
  float16x2: 'vec2f',
  float16x4: 'vec4f',
  uint8x2: 'vec2u',
  uint8x4: 'vec4u',
  uint16x2: 'vec2u',
  uint16x4: 'vec4u',
  uint32: 'u32',
  uint32x2: 'vec2u',
  uint32x3: 'vec3u',
  uint32x4: 'vec4u',
  sint8x2: 'vec2i',
  sint8x4: 'vec4i',
  sint16x2: 'vec2i',
  sint16x4: 'vec4i',
  sint32: 'i32',
};

/** 지오메트리 속성 읽기 함수: 이름, 내는 형, 없을 때 값, 칸 수에 따라 넓히는 식 */
const READERS: readonly { semantic: VertexSemantic; fn: string; type: string; fallback: string }[] = [
  { semantic: 'normal', fn: 'vertexNormal', type: 'vec3f', fallback: 'vec3f(0.0, 1.0, 0.0)' },
  { semantic: 'uv', fn: 'vertexUv', type: 'vec2f', fallback: 'vec2f(0.0)' },
  { semantic: 'uv1', fn: 'vertexUv1', type: 'vec2f', fallback: 'vec2f(0.0)' },
  { semantic: 'tangent', fn: 'vertexTangent', type: 'vec4f', fallback: 'vec4f(1.0, 0.0, 0.0, 1.0)' },
  { semantic: 'color', fn: 'vertexColor', type: 'vec4f', fallback: 'vec4f(1.0)' },
];

/** 쓸 형으로 넓힌다 (색 vec3 → vec4) */
function widen(expr: string, from: string, to: string): string {
  if (from === to) return expr;
  if (from === 'vec3f' && to === 'vec4f') return `vec4f(${expr}, 1.0)`;
  if (from === 'vec4f' && to === 'vec3f') return `${expr}.xyz`;
  throw new Error(`꼭짓점 속성을 ${from}에서 ${to}로 바꿀 수 없습니다`);
}

/** WGSL `const` 값 */
const constValue = (value: MaterialDefine): string => (typeof value === 'boolean' ? String(value) : Number.isInteger(value) ? `${value}` : `${value}`);

export interface ShaderVariant {
  readonly entry: MaterialTypeEntry;
  /** 꼭짓점 흐름들 (지오메트리 흐름, 인스턴스면 인스턴스 흐름) */
  readonly streams: readonly VertexBufferDesc[];
  /** 재질이 켠 변형 */
  readonly defines: readonly (readonly [string, MaterialDefine])[];
}

/**
 * 재질 템플릿 앞에 render 층의 머리를 붙여 WGSL 한 벌을 만든다 (docs/lib/render.md "셰이더 조립", 결정 N3: 글이 그대로 캐시 키).
 * 머리에 드는 것:
 * - `frame`(그룹 0), `object`(그룹 3, 동적 오프셋), `material`(그룹 2 자리 0)과 텍스처 자리마다 `<이름>Texture`·`<이름>Sampler`
 * - 변형 `const`: 타입이 적은 이름마다 하나 (재질이 켜지 않았으면 `false`), 그리고 `INSTANCED`
 * - 꼭짓점 레이아웃에서 만든 `struct VertexIn` (자리는 gpu 층 의미 표, 인스턴스 행렬은 `instanceMatrix0`~`3`)
 * - 읽기 함수 `modelMatrix(v)`·`normalMatrix(v)`·`instanceColor(v)`·`instanceData(v)`·`vertexNormal(v)` 따위:
 *   레이아웃에 없는 속성이면 기본값을 내어, 템플릿 하나가 인스턴싱 여부와 지오메트리 속성에 상관없이 컴파일된다.
 */
export function assembleShader(variant: ShaderVariant): string {
  const { entry, streams, defines } = variant;
  const type = entry.type;
  const out: string[] = [`// render 층 머리 (lib/render/shaderAssembly.ts) · 재질 타입 ${type.name}`];
  out.push(FRAME_LAYOUT.wgsl, `@group(${BIND_GROUP.frame}) @binding(0) var<uniform> frame: Frame;`);
  out.push(OBJECT_LAYOUT.wgsl, `@group(${BIND_GROUP.object}) @binding(0) var<uniform> object: ObjectData;`);
  out.push(entry.layout.wgsl, `@group(${BIND_GROUP.material}) @binding(0) var<uniform> material: MaterialParams;`);
  (type.textures ?? []).forEach((slot, i) => {
    out.push(`@group(${BIND_GROUP.material}) @binding(${1 + i * 2}) var ${slot.name}Texture: texture_2d<f32>;`);
    out.push(`@group(${BIND_GROUP.material}) @binding(${2 + i * 2}) var ${slot.name}Sampler: sampler;`);
  });

  const on = new Map(defines);
  for (const name of on.keys()) if (!(type.defines ?? []).includes(name)) throw new Error(`${type.name}: 등록하지 않은 변형입니다: ${name}`);
  const attributes = new Map<VertexSemantic, string>();
  for (const stream of streams) for (const a of stream.attributes) attributes.set(a.semantic, a.format);
  const instanced = attributes.has('instanceMatrix');
  for (const name of type.defines ?? []) out.push(`const ${name} = ${constValue(on.get(name) ?? false)};`);
  out.push(`const INSTANCED = ${instanced};`);

  const fields = ['  @builtin(instance_index) instanceIndex: u32,'];
  for (const [semantic, format] of attributes) {
    const wgsl = WGSL_OF_FORMAT[format];
    if (!wgsl) throw new Error(`WGSL 형을 모르는 꼭짓점 형식입니다: ${format}`);
    const { location, span = 1 } = SEMANTICS[semantic];
    if (span === 1) fields.push(`  @location(${location}) ${semantic}: ${wgsl},`);
    else for (let c = 0; c < span; c++) fields.push(`  @location(${location + c}) ${semantic}${c}: ${wgsl},`);
  }
  out.push(`struct VertexIn {\n${fields.join('\n')}\n}`);

  const instanceMatrix = 'mat4x4f(v.instanceMatrix0, v.instanceMatrix1, v.instanceMatrix2, v.instanceMatrix3)';
  out.push(
    `fn modelMatrix(v: VertexIn) -> mat4x4f {\n  return object.world${instanced ? ` * ${instanceMatrix}` : ''};\n}`,
    // 인스턴스 행렬은 고른 크기로 본다: 위 3×3을 그대로 곱하고 조각에서 정규화한다
    `fn normalMatrix(v: VertexIn) -> mat3x3f {\n  let objectNormal = mat3x3f(object.normalMatrix[0].xyz, object.normalMatrix[1].xyz, object.normalMatrix[2].xyz);\n  return objectNormal${
      instanced ? ' * mat3x3f(v.instanceMatrix0.xyz, v.instanceMatrix1.xyz, v.instanceMatrix2.xyz)' : ''
    };\n}`,
    `fn instanceColor(v: VertexIn) -> vec3f {\n  return ${attributes.has('instanceColor') ? widen('v.instanceColor', WGSL_OF_FORMAT[attributes.get('instanceColor')!], 'vec3f') : 'vec3f(1.0)'};\n}`,
    `fn instanceData(v: VertexIn) -> vec4f {\n  return ${attributes.has('instanceData') ? widen('v.instanceData', WGSL_OF_FORMAT[attributes.get('instanceData')!], 'vec4f') : 'vec4f(0.0)'};\n}`,
  );
  for (const reader of READERS) {
    const format = attributes.get(reader.semantic);
    const body = format ? widen(`v.${reader.semantic}`, WGSL_OF_FORMAT[format], reader.type) : reader.fallback;
    out.push(`fn ${reader.fn}(v: VertexIn) -> ${reader.type} {\n  return ${body};\n}`);
  }
  out.push(`// --- 재질 타입 ${type.name} 템플릿 ---`, type.shader);
  return out.join('\n\n');
}
