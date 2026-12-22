import { BIND_GROUP, SEMANTICS, type VertexBufferDesc, type VertexSemantic } from '../gpu';
import type { MaterialDefine } from '../scene';
import { FRAME_LAYOUT, OBJECT_LAYOUT, OCCLUSION_LAYOUT, PANEL_SHADOW_LAYOUT, PANEL_SHADOW_VIEWS, PASS_LAYOUT, SKY_OCCLUSION_VIEWS } from './frameUniforms';
import type { MaterialTypeEntry } from './materialType';
import type { ShaderLibrary } from './shaderLibrary';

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
  { semantic: 'instanceTag', fn: 'instanceTag', type: 'vec2f', fallback: 'vec2f(0.0)' },
  { semantic: 'instanceData1', fn: 'instanceData1', type: 'vec4f', fallback: 'vec4f(0.0)' },
  // 물체 자체 좌표 × 크기와 자체 법선 (공용 PBR 무늬·해짐). 정적 묶음은 구운 값을 준다 (docs/lib/render/batching.md)
  { semantic: 'localPosition', fn: 'vertexLocalPosition', type: 'vec3f', fallback: '' },
  { semantic: 'localNormal', fn: 'vertexLocalNormal', type: 'vec3f', fallback: 'vertexNormal(v)' },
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

/** 파이프라인 맛: 메인 패스의 색 그리기, 또는 깊이만 그리는 보기(그림자 지도) */
export type ShaderFlavor = 'color' | 'depth';

export interface ShaderVariant {
  readonly entry: MaterialTypeEntry;
  /** 꼭짓점 흐름들 (지오메트리 흐름, 인스턴스면 인스턴스 흐름) */
  readonly streams: readonly VertexBufferDesc[];
  /** 재질이 켠 변형 */
  readonly defines: readonly (readonly [string, MaterialDefine])[];
  /** `#import`를 펼칠 조각 모음. 없으면 `#import`가 있을 때 예외 */
  readonly library?: ShaderLibrary;
  /** 기본 `color`. `depth`면 `DEPTH_PASS`가 참이다 (정점만 쓰고 조각 단계 없이 깊이를 그린다) */
  readonly flavor?: ShaderFlavor;
}

/**
 * 머리에 늘 드는 해 그림자 읽기 (그룹 1). 그림자 기능이 없으면 `shadowParams.x`가 0이라 1을 낸다.
 * 깊이 비교는 `textureSampleCompareLevel`(밉 0)이라 고르지 않은 흐름 안에서도 부를 수 있다. 3×3 칸을 비교해 가장자리를 무르게 한다.
 */
const SHADOW_HELPERS = /* wgsl */ `fn sunShadow(world: vec3f, normal: vec3f) -> f32 {
  let params = passData.shadowParams;
  if (params.x < 0.5) {
    return 1.0;
  }
  let clip = passData.shadowMatrix * vec4f(world + normal * params.z, 1.0);
  let ndc = clip.xyz / clip.w;
  let uv = ndc.xy * vec2f(0.5, -0.5) + vec2f(0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || ndc.z > 1.0) {
    return 1.0;
  }
  let depth = ndc.z - params.y;
  var lit = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      lit += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(f32(x), f32(y)) * params.w, depth);
    }
  }
  return lit / 9.0;
}

fn receivedShadow(world: vec3f, normal: vec3f) -> f32 {
  return mix(1.0, sunShadow(world, normal), object.flags.x);
}`;

/**
 * 뼈로 움직이는 메시의 머리 (꼭짓점에 `skinIndex`·`skinWeight`가 있을 때, docs/lib/scene.md "뼈와 셰이프 키"):
 * 그룹 3 자리 1의 이번 프레임 뼈 행렬(월드 스킨 행렬)을 객체 칸 `flags.y`부터 읽어 무게로 섞는다 (three 스키닝과 같은 선형 섞기).
 */
const SKIN_HELPERS = (indexType: string, weightType: string): string => /* wgsl */ `@group(${BIND_GROUP.object}) @binding(1) var<storage, read> bones: array<mat4x4f>;

fn skinMatrix(v: VertexIn) -> mat4x4f {
  let base = u32(object.flags.y + 0.5);
  let index = ${indexType === 'vec4u' ? 'v.skinIndex' : 'vec4u(v.skinIndex + vec4f(0.5))'};
  let weight = ${weightType === 'vec4f' ? 'v.skinWeight' : 'vec4f(v.skinWeight)'};
  return bones[base + index.x] * weight.x + bones[base + index.y] * weight.y + bones[base + index.z] * weight.z + bones[base + index.w] * weight.w;
}

fn skinNormalMatrix(v: VertexIn) -> mat3x3f {
  let m = skinMatrix(v);
  return mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz);
}`;

/**
 * 머리에 늘 드는 하늘 가림 읽기 (그룹 1 자리 5·6, docs/lib/render/sceneReads.md "하늘 가림", three 길 PBR `skyVisibility`와 같은 식):
 * 하늘 쪽 방향마다 그린 깊이 그림으로 그 방향 하늘이 보이는지 보고, 면이 그 방향을 향한 만큼(법선·방향 내적) 무게를 준 평균을 낸다.
 * 무게가 작으면(아래를 보는 면) 고른 평균으로 옮겨 간다. 결과는 세기(`params.z`)만큼 1에서 섞는다. 기능이 없으면 방향 수가 0이라 1이다.
 */
const SKY_OCCLUSION_HELPERS = /* wgsl */ `fn skyVisibility(world: vec3f, normal: vec3f) -> f32 {
  let params = occlusionData.params;
  let views = i32(params.x + 0.5);
  if (views <= 0) {
    return 1.0;
  }
  let p = vec4f(world + normal * params.y, 1.0);
  var sum = 0.0;
  var weight = 0.0;
  var flatSum = 0.0;
  var count = 0.0;
  for (var i = 0; i < ${SKY_OCCLUSION_VIEWS}; i++) {
    if (i >= views) {
      break;
    }
    let clip = occlusionData.matrices[i] * p;
    let ndc = clip.xyz / clip.w;
    let uv = ndc.xy * vec2f(0.5, -0.5) + vec2f(0.5);
    let seen = textureSampleCompareLevel(skyOcclusionMap, shadowSampler, uv, i, ndc.z - 0.002);
    let w = max(dot(normal, occlusionData.directions[i].xyz), 0.0);
    sum += seen * w;
    weight += w;
    flatSum += seen;
    count += 1.0;
  }
  let even = flatSum / count;
  var visible = even;
  if (weight > 0.05) {
    visible = mix(even, sum / weight, smoothstep(0.05, 0.5, weight / count));
  }
  return mix(1.0, visible, params.z);
}`;

/**
 * 머리에 늘 드는 판 광원 그림자 읽기 (그룹 1 자리 7·8, docs/lib/render/sceneReads.md "판 광원 그림자", three 길 PBR `screenShadowFactors`와 같은 식):
 * 판 i(앞 `params.x`개)의 원근 깊이 그림(층 i)으로 받는 몫 (1 = 다 받음). 그림 밖(시야 밖·뒤)과 그림자를 쓰지 않는 판은 1이다.
 * 판 광원은 넓어 그림자가 무르므로 네 점을 1.5칸 간격으로 읽어 평균한다.
 */
const PANEL_SHADOW_HELPERS = /* wgsl */ `fn panelShadow(i: u32, world: vec3f, normal: vec3f) -> f32 {
  let params = panelShadowData.params;
  if (f32(i) + 0.5 > params.x || i >= ${PANEL_SHADOW_VIEWS}u) {
    return 1.0;
  }
  let clip = panelShadowData.matrices[i] * vec4f(world + normal * params.z, 1.0);
  if (clip.w <= 1e-4) {
    return 1.0;
  }
  let ndc = clip.xyz / clip.w;
  let uv = ndc.xy * vec2f(0.5, -0.5) + vec2f(0.5);
  let spread = params.w * 1.5;
  if (any(uv <= vec2f(spread)) || any(uv >= vec2f(1.0 - spread)) || ndc.z >= 1.0) {
    return 1.0;
  }
  let depth = ndc.z - params.y;
  var lit = 0.0;
  lit += textureSampleCompareLevel(panelShadowMap, shadowSampler, uv + vec2f(-0.5, -0.5) * spread, i, depth);
  lit += textureSampleCompareLevel(panelShadowMap, shadowSampler, uv + vec2f(0.5, -0.5) * spread, i, depth);
  lit += textureSampleCompareLevel(panelShadowMap, shadowSampler, uv + vec2f(-0.5, 0.5) * spread, i, depth);
  lit += textureSampleCompareLevel(panelShadowMap, shadowSampler, uv + vec2f(0.5, 0.5) * spread, i, depth);
  return lit / 4.0;
}`;

/**
 * 머리에 늘 드는 출력 변환 (단계 5). 그리는 타깃이 캔버스(sRGB 형식이 아닌 8비트)면 화면 값(sRGB)을, 후처리 체인의 선형 타깃이면 선형 값을 낸다
 * (`frame.outputLinear`). 재질은 선형으로 계산한 색을 `outputFromLinear`로, sRGB로 계산한 색(툰·외곽선)을 `outputFromSrgb`로 내면
 * 두 경우 모두 화면에 같은 값이 나온다. 식은 공용 조각 `color`의 `linearToSrgb`·`srgbToLinear`와 같다 (이름이 겹치지 않게 따로 둔다).
 */
const OUTPUT_HELPERS = /* wgsl */ `fn outputFromLinear(c: vec3f) -> vec3f {
  if (frame.outputLinear > 0.5) {
    return c;
  }
  return mix(c * 12.92, pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) * 1.055 - 0.055, step(vec3f(0.0031308), c));
}

fn outputFromSrgb(c: vec3f) -> vec3f {
  if (frame.outputLinear < 0.5) {
    return c;
  }
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), step(vec3f(0.04045), c));
}`;

/**
 * 뒷배경 읽기 (`MaterialState.readsScene`): 화면 uv(왼쪽 위 0, 아래로 +)와 밉 단계로 메인 패스 앞부분의 그림을 선형 값으로 읽는다.
 * 그림이 캔버스 형식(sRGB 값, 프레임이 sRGB를 낼 때)이면 선형으로 바꾼다. 나누지 않은 프레임에서는 검정이다.
 */
const SCENE_COLOR_HELPERS = /* wgsl */ `fn sceneColorAt(uv: vec2f, mip: f32) -> vec3f {
  let c = textureSampleLevel(sceneColorTexture, sceneColorSampler, uv, mip).rgb;
  if (frame.outputLinear > 0.5) {
    return c;
  }
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), step(vec3f(0.04045), c));
}

fn screenUv(position: vec4f) -> vec2f {
  return position.xy / frame.resolution;
}`;

/**
 * 재질 템플릿 앞에 render 층의 머리를 붙여 WGSL 한 벌을 만든다 (docs/lib/render.md "셰이더 조립", 결정 N3: 글이 그대로 캐시 키).
 * 머리에 드는 것:
 * - `frame`(그룹 0)과 출력 변환 `outputFromLinear`·`outputFromSrgb`, `object`(그룹 3, 동적 오프셋), `material`(그룹 2 자리 0)과 텍스처 자리마다 `<이름>Texture`·`<이름>Sampler`, 저장 버퍼 자리마다 `<이름>Buffer`
 * - 변형 `const`: 타입이 적은 이름마다 하나 (재질이 켜지 않았으면 `false`), 그리고 `INSTANCED`·`INSTANCE_COLOR`(인스턴스 색이 있다)·`DEPTH_PASS`(깊이만 그리는 보기)
 * - 패스 묶음(그룹 1: `passData`·`shadowMap`·`shadowSampler`·`sceneColorTexture`·`sceneColorSampler`)과 해 그림자 읽기 `sunShadow(world, normal)`·`receivedShadow(world, normal)`,
 *   뒷배경 읽기 `sceneColorAt(uv, mip)`와 조각 자리의 화면 uv `screenUv(position)`
 * - 템플릿의 `#import` 줄은 조각 모음(`ShaderLibrary`)이 펼친다
 * - 꼭짓점 레이아웃에서 만든 `struct VertexIn` (자리는 gpu 층 의미 표, 인스턴스 행렬은 `instanceMatrix0`~`3`)
 * - 읽기 함수 `modelMatrix(v)`·`normalMatrix(v)`·`instanceColor(v)`·`instanceData(v)`·`vertexNormal(v)` 따위:
 *   레이아웃에 없는 속성이면 기본값을 내어, 템플릿 하나가 인스턴싱 여부와 지오메트리 속성에 상관없이 컴파일된다.
 */
export function assembleShader(variant: ShaderVariant): string {
  const { entry, streams, defines } = variant;
  const type = entry.type;
  const flavor = variant.flavor ?? 'color';
  const out: string[] = [`// render 층 머리 (lib/render/shaderAssembly.ts) · 재질 타입 ${type.name} · ${flavor}`];
  out.push(FRAME_LAYOUT.wgsl, `@group(${BIND_GROUP.frame}) @binding(0) var<uniform> frame: Frame;`, OUTPUT_HELPERS);
  out.push(
    PASS_LAYOUT.wgsl,
    `@group(${BIND_GROUP.pass}) @binding(0) var<uniform> passData: PassData;`,
    `@group(${BIND_GROUP.pass}) @binding(1) var shadowMap: texture_depth_2d;`,
    `@group(${BIND_GROUP.pass}) @binding(2) var shadowSampler: sampler_comparison;`,
    `@group(${BIND_GROUP.pass}) @binding(3) var sceneColorTexture: texture_2d<f32>;`,
    `@group(${BIND_GROUP.pass}) @binding(4) var sceneColorSampler: sampler;`,
    SCENE_COLOR_HELPERS,
    OCCLUSION_LAYOUT.wgsl,
    `@group(${BIND_GROUP.pass}) @binding(5) var<uniform> occlusionData: OcclusionData;`,
    `@group(${BIND_GROUP.pass}) @binding(6) var skyOcclusionMap: texture_depth_2d_array;`,
    PANEL_SHADOW_LAYOUT.wgsl,
    `@group(${BIND_GROUP.pass}) @binding(7) var<uniform> panelShadowData: PanelShadowData;`,
    `@group(${BIND_GROUP.pass}) @binding(8) var panelShadowMap: texture_depth_2d_array;`,
  );
  out.push(OBJECT_LAYOUT.wgsl, `@group(${BIND_GROUP.object}) @binding(0) var<uniform> object: ObjectData;`);
  out.push(entry.layout.wgsl, `@group(${BIND_GROUP.material}) @binding(0) var<uniform> material: MaterialParams;`);
  (type.textures ?? []).forEach((slot, i) => {
    out.push(`@group(${BIND_GROUP.material}) @binding(${1 + i * 2}) var ${slot.name}Texture: ${slot.dimension === 'cube' ? 'texture_cube' : 'texture_2d'}<f32>;`);
    out.push(`@group(${BIND_GROUP.material}) @binding(${2 + i * 2}) var ${slot.name}Sampler: sampler;`);
  });
  const firstBuffer = 1 + (type.textures ?? []).length * 2;
  (type.buffers ?? []).forEach((name, i) => out.push(`@group(${BIND_GROUP.material}) @binding(${firstBuffer + i}) var<storage, read> ${name}Buffer: array<vec4f>;`));

  const on = new Map(defines);
  for (const name of on.keys()) if (!(type.defines ?? []).includes(name)) throw new Error(`${type.name}: 등록하지 않은 변형입니다: ${name}`);
  const attributes = new Map<VertexSemantic, string>();
  for (const stream of streams) for (const a of stream.attributes) attributes.set(a.semantic, a.format);
  const instanced = attributes.has('instanceMatrix');
  for (const name of type.defines ?? []) out.push(`const ${name} = ${constValue(on.get(name) ?? false)};`);
  out.push(`const INSTANCED = ${instanced};`, `const INSTANCE_COLOR = ${attributes.has('instanceColor')};`, `const DEPTH_PASS = ${flavor === 'depth'};`);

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
  const skinned = attributes.has('skinIndex') && attributes.has('skinWeight');
  if (skinned) out.push(SKIN_HELPERS(WGSL_OF_FORMAT[attributes.get('skinIndex')!], WGSL_OF_FORMAT[attributes.get('skinWeight')!]));
  out.push(
    skinned
      ? `fn modelMatrix(v: VertexIn) -> mat4x4f {\n  return skinMatrix(v);\n}`
      : `fn modelMatrix(v: VertexIn) -> mat4x4f {\n  return object.world${instanced ? ` * ${instanceMatrix}` : ''};\n}`,
    `fn instanceTransform(v: VertexIn) -> mat4x4f {\n  return ${instanced ? instanceMatrix : 'mat4x4f(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)'};\n}`,
    // 인스턴스 행렬은 고른 크기로 본다: 위 3×3을 그대로 곱하고 조각에서 정규화한다
    `fn normalMatrix(v: VertexIn) -> mat3x3f {\n  let objectNormal = mat3x3f(object.normalMatrix[0].xyz, object.normalMatrix[1].xyz, object.normalMatrix[2].xyz);\n  return objectNormal${
      skinned
        ? // three 붙어 묶음과 같다: 지역 법선 = 객체 역행렬 × 스킨, 그 뒤 객체 법선 행렬 (객체 역행렬의 위 3×3 = 법선 행렬의 전치)
          ' * transpose(objectNormal) * skinNormalMatrix(v)'
        : instanced
          ? ' * mat3x3f(v.instanceMatrix0.xyz, v.instanceMatrix1.xyz, v.instanceMatrix2.xyz)'
          : ''
    };\n}`,
    `fn instanceColor(v: VertexIn) -> vec3f {\n  return ${attributes.has('instanceColor') ? widen('v.instanceColor', WGSL_OF_FORMAT[attributes.get('instanceColor')!], 'vec3f') : 'vec3f(1.0)'};\n}`,
    `fn instanceData(v: VertexIn) -> vec4f {\n  return ${attributes.has('instanceData') ? widen('v.instanceData', WGSL_OF_FORMAT[attributes.get('instanceData')!], 'vec4f') : 'vec4f(0.0)'};\n}`,
  );
  for (const reader of READERS) {
    const format = attributes.get(reader.semantic);
    // 자리 없는 흐름(화면 한 장 그리기)은 물체 좌표를 0으로
    const position = attributes.get('position');
    const fallback =
      reader.semantic !== 'localPosition' ? reader.fallback
      : position && ['vec3f', 'vec4f'].includes(WGSL_OF_FORMAT[position]) ? `${widen('v.position', WGSL_OF_FORMAT[position], 'vec3f')} * length(object.world[0].xyz)`
      : 'vec3f(0.0)';
    const body = format ? widen(`v.${reader.semantic}`, WGSL_OF_FORMAT[format], reader.type) : fallback;
    out.push(`fn ${reader.fn}(v: VertexIn) -> ${reader.type} {\n  return ${body};\n}`);
  }
  out.push(SHADOW_HELPERS, SKY_OCCLUSION_HELPERS, PANEL_SHADOW_HELPERS);
  const template = variant.library ? variant.library.expand(type.shader) : type.shader;
  if (/^[ \t]*#import\b/m.test(template)) throw new Error(`${type.name}: #import를 펼칠 조각 모음이 없습니다`);
  out.push(`// --- 재질 타입 ${type.name} 템플릿 ---`, template);
  return out.join('\n\n');
}
