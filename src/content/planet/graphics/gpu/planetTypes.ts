import type { MaterialType } from '../../../../lib/render';
import { pbrCoatMaterial } from '../../../../lib/shading/wgsl';

/**
 * 작은 행성의 재질 타입 (docs/content/planet.md "그리기 길"): 공용 PBR에 콘텐츠 막을 단 땅 `planet.ground`와 바다 `planet.sea`.
 * 막은 땅 색(높이 띠·기울기), 바다 색(깊이·물결·거품), 붓 조각이다. 빛·그림자·톤 매핑은 공용 PBR 그대로다.
 * 텍스처 자리: 높이 그림 `heights`(등장방형, 가로 되풀이·세로 늘이기), 붓결 그림 `strokes`(되풀이, 밉).
 */

/** 붓 조각 (paintCells·paintMix)과 높이 그림 읽기 */
const PAINT = /* wgsl */ `#import color, noise, hash, voronoi
const PLANET_PI = 3.141592653589793;

// 방향(행성 가운데 기준)의 높이 그림 좌표 (equirectUv)
fn equirectUv(direction: vec3f) -> vec2f {
  let d = normalize(direction);
  return vec2f(atan2(d.z, d.x) / (PLANET_PI * 2.0) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PLANET_PI + 0.5);
}

fn groundHeight(direction: vec3f) -> f32 {
  return textureSampleLevel(heightsTexture, heightsSampler, equirectUv(direction), 0.0).r;
}

struct PaintCell {
  height: f32,
  random: vec3f,
  grain: f32,
  /// 물감 두께의 기울기 (붓 방향, 가로지르는 방향)
  slope: vec2f,
}

struct PaintCells {
  first: PaintCell,
  second: PaintCell,
  blend: f32,
  /// 붓 방향과 표면에서 그것을 가로지르는 방향 (월드)
  along: vec3f,
  across: vec3f,
}

fn paintCell(point: vec3f, p: vec3f, along: vec3f, across: vec3f, gx: vec2f, gy: vec2f) -> PaintCell {
  // 칸 난수는 칸 번호(정수)로 낸다 (실수 해시는 한 ulp 차이에 값이 바뀐다, TSL판과 같은 식)
  let random = vec3f(pcg3d(vec3u(vec3i(floor(point)) + vec3i(65536)))) / 4294967296.0;
  let d = p - point;
  // 칸마다 붓결 그림의 다른 곳을 쓴다
  let uv = vec2f(dot(d, along) / material.stretch, dot(d, across)) / material.grainScale + random.xy * 7.31;
  let stroke = textureSampleGrad(strokesTexture, strokesSampler, uv, gx, gy).rgb;
  return PaintCell(groundHeight(point), random, stroke.r, (stroke.gb * 255.0 - 128.0) / 127.0 * vec2f(1.0 / material.stretch, 1.0));
}

// 표면 자리의 붓 조각: 첫째·둘째 칸과 둘째 칸을 섞는 몫 (경계에서 0.5)
fn paintCells(worldPos: vec3f, normal: vec3f) -> PaintCells {
  let up = normalize(worldPos);
  let east = cross(vec3f(0.0, 1.0, 0.0), up);
  // 0이 되지 않게 조금 더한다 (극에서 동쪽이 없다)
  let flow = cross(up, normal) + east * 0.2 + vec3f(0.002, 0.001, 0.003);
  let along = normalize(flow - up * dot(flow, up));
  let across = cross(up, along);
  let q = worldPos * 9.0;
  let shake = (vec3f(fbm3(q), fbm3(q + vec3f(31.7, 5.3, 11.1)), fbm3(q + vec3f(7.9, 23.3, 2.7))) - 0.5) * (material.wobble * 2.0);
  let p = worldPos / material.size + shake;
  let cells = voronoi3(p, flow, material.stretch, 0.85);
  // 칸 경계에서 좌표가 끊겨도 밉맵 단계가 튀지 않게, 끊기지 않는 좌표의 미분으로 고른다
  let flowUv = vec2f(dot(p, along) / material.stretch, dot(p, across)) / material.grainScale;
  let gx = dpdx(flowUv);
  let gy = dpdy(flowUv);
  return PaintCells(paintCell(cells.nearest, p, along, across, gx, gy), paintCell(cells.second, p, along, across, gx, gy), 0.5 * (1.0 - smoothstep(0.0, material.soft, cells.gap)), along, across);
}

// 붓결 노멀: 물감이 두꺼운 털 줄이 도드라지게 음영 법선을 기울기 반대쪽으로 눕힌다. 칸 경계에서는 색과 같은 몫으로 섞는다
fn paintNormal(normal: vec3f, cells: PaintCells, amount: f32) -> vec3f {
  // 칸마다 붓을 누른 쪽이 조금씩 달라 붓칠 하나가 통째로 빛을 달리 받는다
  let press = mix(cells.first.random.xy, cells.second.random.xy, cells.blend) - 0.5;
  let slope = mix(cells.first.slope, cells.second.slope, cells.blend) * material.relief + press * material.press;
  return normalize(normal - (cells.along * slope.x + cells.across * slope.y) * amount);
}

// 칸 색: 칸 난수로 색조(회색 축 둘레로 돌리기)·밝기·채도를 흔들고, 붓결이 짙은 곳은 진하게, 옅은 곳은 종이가 비치게 한다
fn cellColor(color: vec3f, cell: PaintCell) -> vec3f {
  let r = (cell.random - 0.5) * 2.0;
  let k = vec3f(0.57735);
  let theta = r.x * material.hue * PLANET_PI;
  let c = color * cos(theta) + cross(k, color) * sin(theta) + k * dot(k, color) * (1.0 - cos(theta));
  let grey = luminance(c);
  let tinted = max(mix(vec3f(grey), c, r.z * material.saturation + 1.0) * (r.y * material.paintValue + 1.0), vec3f(0.0));
  let g = cell.grain * 2.0 - 1.0;
  let deep = tinted * (1.0 - max(g, 0.0) * material.grain * 0.35);
  return mix(deep, material.paper, max(-g, 0.0) * material.grain * 0.35);
}

fn paintMix(own: vec3f, first: vec3f, second: vec3f, cells: PaintCells) -> vec3f {
  let a = cellColor(first, cells.first);
  let b = cellColor(second, cells.second);
  return mix(own, mix(a, b, cells.blend), material.strength);
}
`;

/** 붓 조각 값 (튜닝 `brush`) */
const PAINT_PARAMS = [
  { name: 'size', type: 'f32', default: 0.035 },
  { name: 'stretch', type: 'f32', default: 2.4 },
  { name: 'soft', type: 'f32', default: 0.35 },
  { name: 'wobble', type: 'f32', default: 0.45 },
  { name: 'strength', type: 'f32', default: 0.85 },
  { name: 'hue', type: 'f32', default: 0.06 },
  { name: 'paintValue', type: 'f32', default: 0.08 },
  { name: 'saturation', type: 'f32', default: 0.12 },
  { name: 'grain', type: 'f32', default: 0.5 },
  { name: 'grainScale', type: 'f32', default: 2 },
  /** 붓결 노멀: 털 줄의 도드라짐, 붓칠마다 기우는 정도 */
  { name: 'relief', type: 'f32', default: 0 },
  { name: 'press', type: 'f32', default: 0 },
  /** 붓결이 옅은 곳에 비치는 종이 색 (선형) */
  { name: 'paper', type: 'vec3f', default: [0.85, 0.82, 0.76] },
] as const;

/** 높이 그림은 가로(경도) 되풀이·세로 늘이기, 붓결 그림은 되풀이·밉 */
const PAINT_TEXTURES = [
  { name: 'heights', sampler: { wrapU: 'repeat', wrapV: 'clamp-to-edge', filter: 'linear' } },
  { name: 'strokes', sampler: { wrap: 'repeat', filter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 } },
] as const satisfies MaterialType['textures'];

/** 땅: 높이 띠(모래 → 풀 → 높은 풀 → 바위 → 눈)와 기울기로 칠하고 붓 조각으로 나눈다 (terrainCoat) */
export const GROUND_MATERIAL = pbrCoatMaterial({
  name: 'planet.ground',
  params: [
    ...PAINT_PARAMS,
    { name: 'radius', type: 'f32', default: 1 },
    { name: 'seaLevel', type: 'f32', default: 0 },
    { name: 'beach', type: 'f32', default: 0.012 },
    { name: 'forestLine', type: 'f32', default: 0.07 },
    { name: 'rockLine', type: 'f32', default: 0.13 },
    { name: 'snowLine', type: 'f32', default: 0.19 },
    { name: 'blend', type: 'f32', default: 0.012 },
    { name: 'cliff', type: 'f32', default: 0.82 },
    { name: 'groundRoughness', type: 'f32', default: 0.85 },
    { name: 'sand', type: 'vec3f', default: [0, 0, 0] },
    { name: 'grass', type: 'vec3f', default: [0, 0, 0] },
    { name: 'forest', type: 'vec3f', default: [0, 0, 0] },
    { name: 'rock', type: 'vec3f', default: [0, 0, 0] },
    { name: 'snow', type: 'vec3f', default: [0, 0, 0] },
  ],
  textures: PAINT_TEXTURES,
  coat: /* wgsl */ `${PAINT}
fn band(height: f32, edge: f32) -> f32 {
  return smoothstep(edge - material.blend, edge + material.blend, height);
}

// 높이·기울기(1이 평지)의 땅 색
fn bandColor(height: f32, slope: f32) -> vec3f {
  let shore = material.seaLevel + material.beach;
  var color = material.sand;
  color = mix(color, material.grass, band(height, shore));
  color = mix(color, material.forest, band(height, material.forestLine));
  color = mix(color, material.rock, band(height, material.rockLine));
  // 가파른 비탈 (모래톱 위만)
  let steep = (1.0 - smoothstep(material.cliff - 0.05, material.cliff + 0.05, slope)) * band(height, shore);
  color = mix(color, material.rock, steep);
  // 눈은 평평한 곳에 먼저 앉는다
  let snow = band(height, material.snowLine) * smoothstep(material.cliff - 0.12, material.cliff + 0.04, slope);
  return mix(color, material.snow, snow);
}

fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface {
  let up = normalize(world);
  // 띠 경계가 줄자로 그은 듯하지 않게 높이를 조금 흔든다
  let wobble = (fbm3(world * 7.0) - 0.5) * material.blend * 1.6;
  let height = length(world) - material.radius + wobble;
  let slope = dot(normal, up);
  let own = bandColor(height, slope);
  let cells = paintCells(world, normal);
  let base = paintMix(own, bandColor(cells.first.height, slope), bandColor(cells.second.height, slope), cells);
  return CoatSurface(base, material.groundRoughness, surface.metallic, paintNormal(surface.normal, cells, 1.0));
}`,
});

/** 바다: 높이 그림으로 바로 아래 땅까지 깊이를 읽어 얕은 곳·깊은 곳, 물결 무늬와 물가 거품 (seaCoat) */
export const SEA_MATERIAL = pbrCoatMaterial({
  name: 'planet.sea',
  params: [
    ...PAINT_PARAMS,
    { name: 'seaLevel', type: 'f32', default: 0 },
    { name: 'deep', type: 'vec3f', default: [0, 0, 0] },
    { name: 'shallow', type: 'vec3f', default: [0, 0, 0] },
    { name: 'shallowDepth', type: 'f32', default: 0.03 },
    { name: 'foam', type: 'vec3f', default: [1, 1, 1] },
    { name: 'foamWidth', type: 'f32', default: 0.008 },
    { name: 'waves', type: 'f32', default: 0.3 },
    { name: 'waveScale', type: 'f32', default: 9 },
    { name: 'seaRoughness', type: 'f32', default: 0.2 },
    { name: 'time', type: 'f32', default: 0 },
  ],
  textures: PAINT_TEXTURES,
  coat: /* wgsl */ `${PAINT}
fn depthColor(d: f32) -> vec3f {
  return mix(material.shallow, material.deep, smoothstep(0.0, material.shallowDepth, d));
}

fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface {
  // 행성 가운데가 원점이라 월드 자리가 곧 방향이다
  let depth = max(material.seaLevel - groundHeight(world), 0.0);
  let cells = paintCells(world, normal);
  var color = paintMix(depthColor(depth), depthColor(max(material.seaLevel - cells.first.height, 0.0)), depthColor(max(material.seaLevel - cells.second.height, 0.0)), cells);
  // 물결: 천천히 흐르는 노이즈의 높은 곳을 밝은 줄로
  let t = material.time;
  let drift = vec3f(t * 0.02, t * -0.013, t * 0.017);
  let ripple = fbm3(world * material.waveScale + drift);
  color = mix(color, material.shallow * 1.25 + 0.04, smoothstep(0.58, 0.74, ripple) * material.waves);
  // 거품: 물가에 붙은 띠와, 바다 쪽에서 밀려오는 줄 (노이즈로 끊는다). 폭 0이면 거품이 없다
  let width = max(material.foamWidth, 1e-5);
  let on = step(1e-5, material.foamWidth);
  let shore = (1.0 - smoothstep(0.0, width * 0.6, depth)) * on;
  let phase = fract(depth / (width * 1.5) + t * 0.18);
  let lineBand = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.14, 0.38, phase));
  let reach = (1.0 - smoothstep(width, width * 3.0, depth)) * on;
  let breakup = smoothstep(0.42, 0.62, fbm3(world * (material.waveScale * 4.0) + drift * 3.0));
  let foam = max(shore, lineBand * reach * breakup);
  return CoatSurface(mix(color, material.foam, foam), mix(material.seaRoughness, 0.9, foam), surface.metallic, paintNormal(surface.normal, cells, 1.0 - foam));
}`,
});

/**
 * 배가 남긴 물결: 물에 붙은 네모(xz -1~1, -z가 배가 가던 쪽) 위에 붓으로 그은 듯한 휜 거품 줄 하나. 바다 위에 덧그린다.
 * `instanceData`는 (나이 0~1, 난수, 0, 0)이고, 나이 들수록 옅어지고 끊긴다. 빛은 바다 거품과 같은 식이라 밤에는 함께 어두워진다
 */
export const RIPPLE_MATERIAL: MaterialType = {
  name: 'planet.ripple',
  params: [{ name: 'foam', type: 'vec3f', default: [1, 1, 1] }],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'premultiplied', depthWrite: false, castShadow: false },
  shader: /* wgsl */ `#import color, noise, tone, pbr
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) spot: vec2f,
  @location(2) data: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = modelMatrix(v) * vec4f(v.position, 1.0);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.spot = v.position.xz;
  out.data = instanceData(v).xy;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let age = input.data.x;
  let x = input.spot.x;
  // 손으로 그은 듯 조금 흔든 활 모양: 가운데가 앞서고 양 끝이 뒤로 처진다
  let shake = (fbm2(input.spot * 2.6 + input.data.y * 37.0) - 0.5) * 0.3;
  let bow = abs(input.spot.y + 0.55 - 1.1 * x * x + shake);
  let reach = 1.0 - smoothstep(0.55, 0.92, abs(x));
  let thick = mix(0.3, 0.17, age) * (0.35 + 0.65 * reach);
  let stroke = (1.0 - smoothstep(thick * 0.55, thick, bow)) * reach;
  // 나이 들수록 줄이 끊기며 스민다
  let gaps = smoothstep(age * 0.6 - 0.25, age * 0.6, valueNoise2(vec2f(x * 4.0 + input.data.y * 91.0, input.data.y * 13.0)));
  let alpha = stroke * gaps * smoothstep(0.0, 0.08, age) * (1.0 - age * age);
  let n = normalize(input.world);
  let v = normalize(frame.cameraPosition - input.world);
  let sun = frame.lightColor * receivedShadow(input.world, n);
  let lit = pbrDirect(n, v, frame.lightDirection, material.foam, 0.0, 0.9, sun) + pbrAmbient(n, v, frame.up, material.foam, 0.0, 0.9, frame.skyColor, frame.groundColor);
  // 바다(반투명 PBR)와 같은 색 내기 (docs/lib/shading/wgsl.md "색")
  return vec4f(outputFromLinear(linearToSrgb(toneMap(lit))) * alpha, alpha);
}
`,
};

export const PLANET_TYPES: readonly MaterialType[] = [GROUND_MATERIAL, SEA_MATERIAL, RIPPLE_MATERIAL];
