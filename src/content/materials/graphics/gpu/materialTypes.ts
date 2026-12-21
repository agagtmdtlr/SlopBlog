import type { MaterialType } from '../../../../lib/render';
import { CATHODE_PIXEL } from '../../shaders/constants';
import { TITANIUM } from '../../shaders/constants';

/**
 * 재질 격자의 gpu 길 재질 타입 (docs/content/materials.md, 포팅 단계 6). three 길 TSL판(`shaders/*.ts`)과 같은 식이다.
 * 이름은 `materials.<이름>`. 공용 조각(`color`·`noise`·`pbr`)은 `installShading`이 넣는다.
 * 정점 단계는 모두 같은 꼴: 월드 자리·월드 법선(지오메트리 법선 그대로, three `normalWorldGeometry`)·보기 법선·물체 자리·물체 법선을 넘긴다.
 * 젤리 몸과 껍데기는 `JELLY` 변형으로 물체 자리·법선을 누른다 (`jellyPosition`과 같은 식).
 */

/** 정점 출력과 정점 단계 (젤리 누르기 포함) */
const VERTEX = /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec3f,
  @location(3) localNormal: vec3f,
  @location(4) uv: vec2f,
}

// 축 방향 눌림: 축 방향 1 − s배, 옆 1 + s/2배 (jelly.ts squashMatrix)
fn squashPosition(p: vec3f, axis: vec3f, s: f32) -> vec3f {
  let along = 1.0 - s;
  let side = s * 0.5 + 1.0;
  return p * side + axis * dot(p, axis) * (along - side);
}

fn squashNormal(n: vec3f, axis: vec3f, s: f32) -> vec3f {
  let along = 1.0 - s;
  let side = s * 0.5 + 1.0;
  return n / side + axis * dot(n, axis) * (1.0 / along - 1.0 / side);
}

fn deformed(v: VertexIn) -> array<vec3f, 2> {
  var p = v.position * material.shellScale;
  var n = vertexNormal(v);
  if (JELLY) {
    let up = vec3f(0.0, 1.0, 0.0);
    n = normalize(squashNormal(squashNormal(n, up, material.jellyIdle), material.jellyAxis, material.jellyAmount));
    p = squashPosition(squashPosition(p, up, material.jellyIdle), material.jellyAxis, material.jellyAmount);
  }
  return array<vec3f, 2>(p, n);
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let d = deformed(v);
  let world = modelMatrix(v) * vec4f(d[0], 1.0);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.normal = normalMatrix(v) * d[1];
  out.local = d[0];
  out.localNormal = d[1];
  out.uv = vertexUv(v);
  return out;
}

// 보는 쪽을 향하는 정도 (정면 1, 윤곽 0), 프레넬 림 (common.ts)
fn facing(input: VertexOut) -> f32 {
  return clamp(dot(normalize(input.normal), normalize(frame.cameraPosition - input.world)), 0.0, 1.0);
}

fn rim(input: VertexOut, power: f32) -> f32 {
  return pow(1.0 - facing(input), power);
}

// three normalView: 월드 법선을 보기 좌표로
fn viewNormal(input: VertexOut) -> vec3f {
  return normalize((frame.view * vec4f(normalize(input.normal), 0.0)).xyz);
}
`;

/** 정점 단계가 읽는 값 (모든 타입이 같이 갖는다) */
const VERTEX_PARAMS = [
  { name: 'jellyAxis', type: 'vec3f', default: [0, 1, 0] },
  { name: 'jellyIdle', type: 'f32', default: 0 },
  { name: 'jellyAmount', type: 'f32', default: 0 },
  /** 몸을 키워 그리는 배율 (Cathode 겉면) */
  { name: 'shellScale', type: 'f32', default: 1 },
] as const;

const body = (name: string, fragment: string, extra: Partial<MaterialType> = {}): MaterialType => ({
  ...extra,
  name: `materials.${name}`,
  params: [...VERTEX_PARAMS, ...(extra.params ?? [])],
  vertex: ['position', 'normal'],
  optionalVertex: ['uv'],
  defines: ['JELLY'],
  shader: `#import color, noise\n${VERTEX}\n${fragment}`,
});

/** 몸 밖으로 번지는 둘레 빛 껍데기 (createGlowShell): 뒷면만, 더하기 섞기 */
export const SHELL_MATERIAL = body(
  'shell',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let c = clamp(-dot(normalize(input.normal), normalize(frame.cameraPosition - input.world)), 0.0, 1.0);
  let a = pow(clamp(c / 0.6, 0.0, 1.0), material.falloff) * material.strength;
  return vec4f(outputFromLinear(srgbToLinear(material.color)) * a, a);
}`,
  {
    params: [
      { name: 'color', type: 'vec3f', default: [1, 1, 1] },
      { name: 'strength', type: 'f32', default: 1 },
      { name: 'falloff', type: 'f32', default: 1.6 },
    ],
    state: { bucket: 'transparent', blend: 'additive', depthWrite: false, cull: 'front' },
  },
);

/** Frosted Membrane: 뒷배경을 밉 5로 흐려 읽고 푸른 색, 가장자리 밝게 (createFrostedMaterial) */
export const FROSTED_MATERIAL = body(
  'frosted',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let f = rim(input, 2.0);
  let uv = screenUv(input.clip) + viewNormal(input).xy * 0.03;
  let back = sceneColorAt(uv, 5.0);
  let tint = srgbToLinear(vec3f(0.2, 0.55, 1.0));
  let base = mix(back * 0.55 + tint * 0.55, tint * 1.1, 0.25);
  let edge = srgbToLinear(vec3f(0.75, 0.9, 1.0));
  return vec4f(outputFromLinear(mix(base, edge, f * 0.85)), 1.0);
}`,
  { state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, readsScene: true } },
);

/** Jelly Squish: 덜 흐린 뒷배경 + 보라, 가장자리·광택 (createJellyMaterial). 정점은 `JELLY`로 누른다 */
export const JELLY_MATERIAL = body(
  'jelly',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let f = rim(input, 2.4);
  let n = viewNormal(input);
  let uv = screenUv(input.clip) + n.xy * 0.05;
  let back = sceneColorAt(uv, 2.5);
  let purple = srgbToLinear(vec3f(0.72, 0.3, 0.92));
  let base = mix(back * 1.1, purple, 0.42);
  let edge = srgbToLinear(vec3f(1.0, 0.8, 1.0));
  let gloss = smoothstep(0.75, 0.9, dot(n.xy, vec2f(-0.45, 0.8)) + 0.1) * 0.5;
  return vec4f(outputFromLinear(mix(base, edge, f * 0.7) + gloss), 1.0);
}`,
  { state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, readsScene: true } },
);

/** Quicksand Glow: 남색 몸, 흐르는 노이즈가 흔드는 노랑~주황 가장자리 (createQuicksandMaterial) */
export const QUICKSAND_MATERIAL = body(
  'quicksand',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let f = rim(input, 1.5);
  let flow = fbm3(input.local * 1.8 + vec3f(0.0, frame.time * 0.25, frame.time * 0.12));
  let sand = mix(srgbToLinear(vec3f(1.0, 0.42, 0.05)), srgbToLinear(vec3f(1.0, 0.85, 0.25)), smoothstep(0.3, 0.75, flow));
  let edge = smoothstep(0.08, 0.75, f + (flow - 0.5) * 0.4);
  let base = srgbToLinear(vec3f(0.05, 0.04, 0.2));
  return vec4f(outputFromLinear(mix(base, sand * 1.25, edge)), 1.0);
}`,
);

/** Aurora Edge: 검은 몸의 가장자리가 파랑 → 보라 → 분홍 (createAuroraMaterial) */
export const AURORA_MATERIAL = body(
  'aurora',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let f = rim(input, 1.8);
  let t = clamp(smoothstep(0.2, 1.0, f) + sin(frame.time * 0.15) * 0.12, 0.0, 1.0);
  let blue = vec3f(0.15, 0.45, 1.0);
  let violet = vec3f(0.55, 0.3, 1.0);
  let pink = vec3f(1.0, 0.4, 0.8);
  let palette = mix(mix(blue, violet, smoothstep(0.0, 0.5, t)), pink, smoothstep(0.5, 1.0, t));
  let glow = smoothstep(0.15, 1.0, f);
  return vec4f(outputFromLinear(mix(srgbToLinear(vec3f(0.01, 0.01, 0.04)), srgbToLinear(palette) * 1.15, glow)), 1.0);
}`,
);

/** Sunset Neon: 물체 높이로 위 노랑·아래 주황, 휜 경계, 흰 테두리 (createSunsetMaterial) */
export const SUNSET_MATERIAL = body(
  'sunset',
  /* wgsl */ `@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let horizon = -0.12 - input.localNormal.x * input.localNormal.x * 0.12;
  let t = smoothstep(horizon - 0.025, horizon + 0.025, input.local.y);
  let base = mix(srgbToLinear(vec3f(1.0, 0.5, 0.04)), srgbToLinear(vec3f(1.0, 0.88, 0.3)), t);
  let border = rim(input, 3.2) * 0.7;
  return vec4f(outputFromLinear(mix(base * 0.95, srgbToLinear(vec3f(1.0, 1.0, 0.85)), border)), 1.0);
}`,
);

/**
 * Cathode Tube: 겉면(`shellScale`)을 그려 화면 화소 칸마다 칸 가운데 광선을 둥근 큐브 거리장으로 따라가고, 닿지 않은 칸은 버린다.
 * 닿은 점의 깊이를 쓴다 (createCathodeMaterial, docs/content/materials.md "Cathode 계단 윤곽").
 */
export const CATHODE_MATERIAL = body(
  'cathode',
  /* wgsl */ `const MARCH_STEPS = 24;
const HIT_DISTANCE = 0.01;

fn boxDistance(p: vec3f) -> f32 {
  let core = vec3f(material.half - material.radius);
  return length(max(abs(p) - core, vec3f(0.0))) - material.radius;
}

struct CathodeOut {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
}

@fragment
fn fs(input: VertexOut) -> CathodeOut {
  // 물체 좌표의 눈: 월드 역행렬 = 법선 행렬(역전치)의 전치와 옮김
  let inverseLinear = transpose(mat3x3f(object.normalMatrix[0].xyz, object.normalMatrix[1].xyz, object.normalMatrix[2].xyz));
  let eye = inverseLinear * (frame.cameraPosition - object.world[3].xyz);
  let pixel = max(round(material.devicePixelRatio * ${CATHODE_PIXEL}.0), 1.0);
  let coord = input.clip.xy;
  let shell = input.local;
  let dx = dpdx(shell);
  let dy = dpdy(shell);
  let offset = (floor(coord / pixel) + 0.5) * pixel - coord;
  var p = shell + dx * offset.x + dy * offset.y;
  let dir = normalize(p - eye);
  for (var i = 0; i < MARCH_STEPS; i++) {
    p += dir * boxDistance(p);
  }
  let miss = boxDistance(p);
  if (miss > HIT_DISTANCE) {
    discard;
  }
  let core = vec3f(material.half - material.radius);
  let normal = normalize(sign(p) * max(abs(p) - core, vec3f(0.0)));
  let face = clamp(dot(normal, normalize(eye - p)), 0.0, 1.0);
  let edge = pow(1.0 - face, 2.5);
  let cell = fract(coord / pixel);
  let scan = mix(0.35, 1.0, step(0.25, cell.y));
  let gap = mix(0.85, 1.0, step(0.25, cell.x));
  let flicker = sin(frame.time * 41.0) * 0.04 + 0.96;
  let lit = face * 0.45 + 0.55;
  let phosphor = mix(srgbToLinear(vec3f(0.3, 0.95, 0.1)), srgbToLinear(vec3f(0.75, 1.0, 0.45)), edge * 0.7);
  var out: CathodeOut;
  out.color = vec4f(outputFromLinear(phosphor * scan * gap * lit * flicker), 1.0);
  let clip = frame.viewProjection * object.world * vec4f(p, 1.0);
  out.depth = clip.z / clip.w;
  return out;
}`,
  {
    params: [
      { name: 'half', type: 'f32', default: 0.875 },
      { name: 'radius', type: 'f32', default: 0.5 },
      { name: 'devicePixelRatio', type: 'f32', default: 1 },
    ],
  },
);

/**
 * Brushed Titanium: 결 방향으로 늘어나는 GGX 직사광과 방 환경 반사, 결 줄 (createTitaniumMaterial, docs/content/materials.md "티타늄 결").
 * 환경은 큐브 자리 `env`(방 환경 이름표). 톤 매핑은 프레임 `tone`(three 길 `PBR_TONE`·`PBR_TONE_CONTRAST`).
 */
export const TITANIUM_MATERIAL = body(
  'titanium',
  /* wgsl */ `#import pbr
const PI = 3.14159265;

fn brushedDirect(n: vec3f, v: vec3f, l: vec3f, t: vec3f, b: vec3f, base: vec3f, roughness: f32, grain: f32, lightColor: vec3f) -> vec3f {
  let h = normalize(l + v);
  let NoL = max(dot(n, l), 0.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = max(dot(n, h), 0.0);
  let VoH = max(dot(v, h), 0.0);
  let rough = clamp(roughness, 0.04, 1.0);
  let a = rough * rough;
  let along = max(a * (1.0 - grain), 0.002);
  let across = max(a * (grain + 1.0), 0.002);
  let th = dot(t, h) / along;
  let bh = dot(b, h) / across;
  let s = th * th + bh * bh + NoH * NoH;
  let D = 1.0 / (along * across * s * s * PI);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let G = NoV / (NoV * (1.0 - k) + k) * (NoL / (NoL * (1.0 - k) + k));
  let Fr = base + (1.0 - base) * pow(1.0 - VoH, 5.0);
  return Fr * (D * G) / (NoV * 4.0 * max(NoL, 1e-4)) * lightColor * NoL * PI;
}

fn lineHash(x: f32) -> f32 {
  return fract(sin(x * 12.9898) * 43758.5453);
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let v = normalize(frame.cameraPosition - input.world);
  let axis = normalize((object.world * vec4f(0.0, 1.0, 0.0, 0.0)).xyz);
  let ring = cross(axis, n);
  let t = normalize(select(ring, cross(vec3f(1.0, 0.0, 0.0), n), length(ring) < 1e-3));
  let b = cross(n, t);
  let y = input.localNormal.y * ${TITANIUM.lines}.0;
  let id = floor(y);
  let line = mix(lineHash(id), lineHash(id + 1.0), smoothstep(0.0, 1.0, fract(y)));
  let fade = clamp(1.0 - fwidth(y) * 0.8, 0.0, 1.0);
  let streak = (line - 0.5) * ${TITANIUM.lineContrast * 2} * fade + 1.0;
  let base = vec3f(${TITANIUM.baseColor.join(', ')});
  let roughness = ${TITANIUM.roughness} + (line - 0.5) * 0.08 * fade;
  let direct = brushedDirect(n, v, normalize(frame.lightDirection), t, b, base, roughness, ${TITANIUM.grain}, vec3f(${TITANIUM.lightColor.join(', ')}));
  let bentTangent = cross(t, v);
  let bentNormal = cross(bentTangent, t);
  let bent = normalize(mix(n, bentNormal, ${TITANIUM.envStretch} * (1.0 - roughness)));
  let rough = clamp(roughness, 0.04, 1.0);
  let r = reflect(-v, bent);
  let specularLight = textureSampleLevel(envTexture, envSampler, vec3f(-r.x, r.y, r.z), sqrt(rough) * material.envMaxLod).rgb * ${TITANIUM.envIntensity}.0;
  let ambient = pbrAmbientLit(n, v, base, 1.0, roughness, vec3f(0.0), specularLight);
  let color = (direct + ambient) * streak;
  var mapped = acesFilm(color);
  if (frame.tone.x > 0.5) {
    mapped = agxFilm(color * frame.tone.y, frame.tone.z, frame.tone.w);
  }
  return vec4f(outputFromLinear(mapped), 1.0);
}`,
  {
    params: [{ name: 'envMaxLod', type: 'f32', default: 0 }],
    textures: [{ name: 'env', dimension: 'cube', sampler: { filter: 'linear', mipmapFilter: 'linear' } }],
  },
);

/** 이름표: 캔버스 그림(sRGB)을 그대로, 알파 섞기 (createMaterialLabels) */
export const LABEL_MATERIAL: MaterialType = {
  name: 'materials.label',
  params: [],
  vertex: ['position', 'uv'],
  textures: [{ name: 'map' }],
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false },
  shader: /* wgsl */ `struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.uv = vertexUv(v);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let texel = textureSample(mapTexture, mapSampler, input.uv);
  return vec4f(outputFromLinear(texel.rgb), texel.a);
}`,
};

export const MATERIALS_TYPES: readonly MaterialType[] = [
  SHELL_MATERIAL,
  FROSTED_MATERIAL,
  JELLY_MATERIAL,
  QUICKSAND_MATERIAL,
  AURORA_MATERIAL,
  SUNSET_MATERIAL,
  CATHODE_MATERIAL,
  TITANIUM_MATERIAL,
  LABEL_MATERIAL,
];
