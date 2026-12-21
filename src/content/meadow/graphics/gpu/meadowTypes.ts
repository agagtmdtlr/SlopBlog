import type { MaterialType } from '../../../../lib/render';
import { MEADOW } from '../../objects/meadowTerrain';
import { SCREEN_CENTER, SCREEN_HALF, STRING_ATTACH } from '../look';

/**
 * 초원의 gpu 길 재질 타입 (docs/content/meadow.md "두 그리기 길", 포팅 단계 6). three 길 TSL판(`shaders/*.ts`)과 같은 식이다.
 * 카메라·빛·하늘·땅·안개·배경은 프레임 uniform(`frame.cameraPosition`·`lightDirection`·`fog`·`background` …, three 길 `MeadowFrame`)에서,
 * 그 밖의 값은 재질 값에서 읽는다. 잔디·비는 인스턴스 버퍼 없이 `v.instanceIndex`로 갈라 그리고(`Mesh.instanceCount`),
 * 하늘 텔레비전·거인은 `InstanceSet`의 `instanceData`·`instanceData1`·`instanceTag`를 쓴다. 번개 마디는 꼭짓점 속성 자리를 빌린다
 * (`normal` 마디 끝, `uv` 모서리, `uv1` 줄기 무게·번짐).
 */

const f = (n: number): string => {
  const s = `${n}`;
  return /[.e]/.test(s) ? s : `${s}.0`;
};

/** 툰 단계·흐린 날 음영·안개 마감 (three 길 `shaders/toon.ts`·`frame.ts`, 공용 `DistanceFogFrame`) */
const MEADOW_SHADING = /* wgsl */ `#import color, hash, fog
const MEADOW_PI = ${f(Math.PI)};

fn meadowAaStep(edge: f32, x: f32) -> f32 {
  let w = max(fwidth(x), 1e-4);
  return smoothstep(edge - w, edge + w, x);
}

fn meadowToonDiffuse(x: f32) -> f32 {
  return dot(vec3f(0.4, 0.35, 0.25), vec3f(meadowAaStep(0.06, x), meadowAaStep(0.32, x), meadowAaStep(0.68, x)));
}

// 흐린 날 빛을 받는 툰 음영 (선형): 해 빛의 툰 단계 + 땅 0.4·하늘 0.6 둘레 빛
fn meadowToonLit(albedo: vec3f, n: vec3f) -> vec3f {
  let NoL = max(dot(n, frame.lightDirection), 0.0);
  let ambient = frame.groundColor * 0.4 + frame.skyColor * 0.6;
  return albedo * (frame.lightColor / MEADOW_PI * meadowToonDiffuse(NoL) + ambient);
}

fn meadowFog(dist: f32) -> f32 {
  return distanceFog(frame.fog, dist);
}

// 선형 색을 톤 매핑해 sRGB로 만들고 거리 안개와 섞어 낸다 (DistanceFogFrame.finish)
fn meadowFinish(color: vec3f, dist: f32, fogScale: f32) -> vec4f {
  let fog = meadowFog(dist) * fogScale;
  return vec4f(outputFromSrgb(mix(toDisplay(color), frame.background, fog)), 1.0);
}

// 화면 출력값(sRGB)을 낸다 (DistanceFogFrame.emit)
fn meadowEmit(srgb: vec3f, alpha: f32) -> vec4f {
  return vec4f(outputFromSrgb(srgb), alpha);
}

fn rotateByQuat(q: vec4f, v: vec3f) -> vec3f {
  return v + cross(q.xyz, cross(q.xyz, v) + v * q.w) * 2.0;
}
`;

/** 땅 높이·너울·땅 위의 점 (three 길 `shaders/terrain.ts`, CPU `meadowTerrain.ts`와 같은 식). 재질 값 `swellTime`·`swellStrength`를 읽는다 */
const TERRAIN = (() => {
  const R = MEADOW.curvature;
  const swell = MEADOW.swells
    .map(([amplitude, wavelength, heading, speed, phase]) => {
      const k = (2 * Math.PI) / wavelength;
      return `  h = h + sin((p.x * ${f(Math.cos(heading))} + p.y * ${f(Math.sin(heading))} - time * ${f(speed)}) * ${f(k)} + ${f(phase)}) * ${f(amplitude)};`;
    })
    .join('\n');
  const waves = MEADOW.waves.map(([amplitude, kx, kz, phase]) => `  h = h + sin(p.x * ${f(kx)} + p.y * ${f(kz)} + ${f(phase)}) * ${f(amplitude)};`).join('\n');
  const { start, end, height } = MEADOW.rim;
  return /* wgsl */ `
const MEADOW_CURVATURE = ${f(R)};

fn meadowSwell(p: vec2f, time: f32) -> f32 {
  var h = 0.0;
${swell}
  return h * material.swellStrength;
}

fn meadowHeight(p: vec2f) -> f32 {
  var h = 0.0;
${waves}
  let s = smoothstep(${f(start)}, ${f(end)}, length(p));
  return h + s * s * ${f(height)};
}

fn meadowSurface(p: vec2f) -> f32 {
  return meadowHeight(p) + meadowSwell(p, material.swellTime);
}

// 수평 좌표 p, 지금 너울 위의 점을 위쪽으로 lift만큼 띄운 자리
fn meadowPoint(p: vec2f, lift: f32) -> vec3f {
  let R = MEADOW_CURVATURE;
  let q = dot(p, p) / (R * R);
  let s = sqrt(max(1.0 - q, 0.0));
  let h = meadowSurface(p) + lift;
  return vec3f(p.x * (h / R + 1.0), h * s - q * R / (s + 1.0), p.y * (h / R + 1.0));
}
`;
})();

const TERRAIN_PARAMS = [
  { name: 'swellTime', type: 'f32' },
  { name: 'swellStrength', type: 'f32', default: 1 },
] as const;

/** 카메라 둘레 땅 격자 (three 길 `shaders/ground.ts`): 칸 번호(`position` xy)를 지금 너울 위로 올린다 */
export const GROUND_MATERIAL: MaterialType = {
  name: 'meadow.ground',
  params: [...TERRAIN_PARAMS, { name: 'gridCenter', type: 'vec2f' }, { name: 'spacing', type: 'f32', default: 1 }, { name: 'albedo', type: 'vec3f' }, { name: 'saturation', type: 'f32', default: 1 }],
  vertex: ['position'],
  state: { castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}${TERRAIN}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let xz = (material.gridCenter + v.position.xy) * material.spacing;
  let world = meadowPoint(xz, 0.0);
  // 이웃 높이 차로 법선을 구한다. 땅이 이루는 구는 아주 커서 이 범위에서는 위쪽을 +Y로 본다
  let e = material.spacing;
  let hx = meadowSurface(xz + vec2f(e, 0.0)) - meadowSurface(xz - vec2f(e, 0.0));
  let hz = meadowSurface(xz + vec2f(0.0, e)) - meadowSurface(xz - vec2f(0.0, e));
  var out: VertexOut;
  out.normal = normalize(vec3f(-hx, e * 2.0, -hz));
  out.world = world;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let color = meadowToonLit(material.albedo, normalize(input.normal));
  return meadowFinish(adjustSaturation(color, material.saturation), length(frame.cameraPosition - input.world), 1.0);
}
`,
};

/** 정수 칸에서 0~1 둘 (three 길 `random2`: pcg2d, 소금 × 7919·104729) */
const grassRandom = (cell: string, salt: number): string => `vec2f(pcg2d(vec2u(${cell}) + vec2u(${salt * 7919}u, ${salt * 104729}u))) * (1.0 / 4294967296.0)`;

/**
 * 잔디 한 격자 (three 길 `shaders/grass.ts`). 인스턴스 번호 → 격자 칸 → 해시로 잎을 만들고, 바람과 몸 쪽으로 곡률이 일정한 호로 휜다.
 * 격자 값(`ringSize`·`spacing`·`band`·`widthScale`)은 격자마다 다른 재질 값이다.
 */
export const GRASS_MATERIAL: MaterialType = {
  name: 'meadow.grass',
  params: [
    ...TERRAIN_PARAMS,
    { name: 'band', type: 'vec4f' },
    { name: 'height', type: 'vec4f' },
    { name: 'pusher', type: 'vec4f' },
    { name: 'rootColor', type: 'vec3f' },
    { name: 'ringSize', type: 'f32', default: 1 },
    { name: 'tipColor', type: 'vec3f' },
    { name: 'spacing', type: 'f32', default: 1 },
    { name: 'fadeColor', type: 'vec3f' },
    { name: 'widthScale', type: 'f32', default: 1 },
    { name: 'cameraForward', type: 'vec2f', default: [0, -1] },
    { name: 'gridCenter', type: 'vec2f' },
    { name: 'width', type: 'vec2f' },
    { name: 'colorFade', type: 'vec2f' },
    { name: 'windDir', type: 'vec2f', default: [1, 0] },
    { name: 'tallChance', type: 'f32' },
    { name: 'pushReach', type: 'f32' },
    { name: 'saturation', type: 'f32', default: 1 },
    { name: 'time', type: 'f32' },
    { name: 'windStrength', type: 'f32' },
    { name: 'gustTravel', type: 'f32' },
  ],
  vertex: ['position'],
  state: { cull: 'none', castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}${TERRAIN}
const MAX_BEND = 1.35;
const DRY_TINT = vec3f(1.2, 1.05, 0.7);
const COOL_TINT = vec3f(0.8, 1.0, 1.05);
const FLOWER_WHITE = vec3f(0.95, 0.93, 0.88);
const FLOWER_YELLOW = vec3f(1.0, 0.75, 0.08);
const FLOWER_PINK = vec3f(0.95, 0.38, 0.62);

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) up: vec3f,
  @location(3) t: f32,
  @location(4) seed: f32,
  @location(5) gust: f32,
  @location(6) pressed: f32,
  @location(7) flower: f32,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let size = i32(material.ringSize + 0.5);
  let index = i32(v.instanceIndex);
  let i = index % size;
  let j = index / size;
  let cell = vec2i(material.gridCenter) + vec2i(i, j) - (size / 2);
  let r0 = ${grassRandom('cell', 1)};
  let r1 = ${grassRandom('cell', 2)};
  let r2 = ${grassRandom('cell', 3)};
  let xz = (vec2f(cell) + r0) * material.spacing;

  // 카메라 뒤는 보이지 않고, 격자 몫 밖의 칸은 그리지 않는다
  let fromCamera = xz - frame.cameraPosition.xz;
  let behind = dot(fromCamera, material.cameraForward) < -3.0;
  let dist = length(fromCamera);
  let band = material.band;
  let share = smoothstep(band.x, band.y, dist) * (1.0 - smoothstep(band.z, band.w, dist));
  let hidden = behind || r1.x >= share;

  let seed = r1.y;
  let yaw = r2.x * ${f(2 * Math.PI)};
  let normalHeight = mix(material.height.x, material.height.y, r1.y);
  let tallHeight = mix(material.height.z, material.height.w, r1.y);
  let height = select(normalHeight, tallHeight, r2.y < material.tallChance) * (1.0 - smoothstep(material.colorFade.x, material.colorFade.y + 10.0, dist) * 0.7);
  let width = mix(material.width.x, material.width.y, r0.x) * material.widthScale;

  let root = meadowPoint(xz, -0.06);
  let up = normalize(vec3f(root.x, root.y + MEADOW_CURVATURE, root.z));
  let helper = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(up.y) < 0.9);
  let e1 = normalize(cross(helper, up));
  let e2 = cross(up, e1);
  let side = e1 * cos(yaw) + e2 * sin(yaw);
  let facing = cross(side, up);

  // 바람 방향 (접평면에 맞춘다)
  let wind3 = vec3f(material.windDir.x, 0.0, material.windDir.y);
  let windDir = normalize(wind3 - up * dot(wind3, up));

  // 돌풍 띠: 바람 방향으로 나아가는 물결 두 겹
  let perp = vec2f(-material.windDir.y, material.windDir.x);
  let along = dot(xz, material.windDir) - material.gustTravel;
  let across = dot(xz, perp);
  let wave = sin(along * 0.11 + sin(across * 0.045 + material.gustTravel * 0.02) * 1.6) + sin(along * 0.23 + across * 0.07 + seed * 0.8) * 0.5;
  let gust = smoothstep(0.1, 1.3, wave) * material.windStrength;

  let sway = sin(material.time * (seed * 1.6 + 2.3) + seed * 40.0 + dot(xz, vec2f(0.9, 0.75)) * 1.4);
  let lean = material.windStrength * 0.38 + gust * 0.85 + sway * (material.windStrength * 0.2 + 0.06 + gust * 0.25);
  var bend = windDir * lean + facing * (seed - 0.5) * 0.5;

  // 몸이 지나가면 잎이 바깥으로 눕는다
  var pressed = 0.0;
  let pusher = material.pusher;
  if (pusher.w > 0.0) {
    let d = root - pusher.xyz;
    let vertical = dot(d, up);
    let flat = d - up * vertical;
    let r = length(flat);
    let s = (1.0 - smoothstep(pusher.w * 0.35, pusher.w * material.pushReach, r)) * (1.0 - smoothstep(pusher.w * 1.2, pusher.w * 2.2, abs(vertical)));
    if (s > 0.0) {
      bend = bend + select(side, flat / r, r > 1e-3) * s * 1.6;
      pressed = s;
    }
  }

  let m = min(length(bend), MAX_BEND);
  let bendDir = select(facing, normalize(bend), length(bend) > 1e-4);

  // 곡률이 일정한 호
  let t = v.position.y;
  let mt = m * t;
  let rise = select(t, sin(mt) / m, m > 1e-3);
  let outward = select(0.0, (1.0 - cos(mt)) / m, m > 1e-3);
  let spine = root + (up * rise + bendDir * outward) * height;
  let taper = width * (1.0 - t * t * 0.85);
  let world = spine + side * v.position.x * taper;

  let tangent = up * cos(mt) + bendDir * sin(mt);
  let r3 = ${grassRandom('cell', 4)};
  var out: VertexOut;
  out.normal = normalize(cross(side, tangent));
  out.up = up;
  out.world = world;
  out.t = t;
  out.seed = seed;
  out.gust = gust;
  out.pressed = pressed;
  out.flower = select(0.0, floor(r3.y * 3.0) + 1.0, r3.x < 0.012);
  out.clip = select(frame.viewProjection * vec4f(world, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), hidden);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let p = input.world.xz;
  let patchA = sin(p.x * 0.07 + 0.4) * sin(p.y * 0.06 - 1.2) + sin((p.x + p.y) * 0.13) * 0.5;
  let patchB = sin(p.x * 0.045 - p.y * 0.08 + 2.0);

  var green = mix(material.rootColor, material.tipColor, pow(smoothstep(0.0, 1.0, input.t), 1.7));
  green = green * (input.seed * 0.36 + 0.82);
  green = green * mix(vec3f(1.0), DRY_TINT, smoothstep(0.4, 1.3, patchA) * 0.7);
  green = green * mix(vec3f(1.0), COOL_TINT, smoothstep(0.3, 1.0, patchB) * 0.6);
  let flower = select(select(FLOWER_PINK, FLOWER_YELLOW, input.flower < 2.5), FLOWER_WHITE, input.flower < 1.5);
  let bloom = smoothstep(0.82, 0.9, input.t) * select(0.0, 1.0, input.flower > 0.5);
  var albedo = mix(green, flower, bloom);
  albedo = albedo * mix(0.4, 1.0, smoothstep(0.0, 0.7, input.t));
  albedo = albedo * (1.0 - input.pressed * 0.3);

  // 잎은 얇으므로 면 법선과 위쪽을 섞어 둥근 덤불처럼 빛을 받게 한다
  let V = normalize(frame.cameraPosition - input.world);
  let n = normalize(input.normal);
  let faced = select(n, -n, dot(n, V) < 0.0);
  let N = normalize(mix(input.up, faced, 0.35));
  let L = frame.lightDirection;

  let NoL = max(dot(N, L), 0.0);
  var color = albedo / MEADOW_PI * frame.lightColor * meadowToonDiffuse(NoL);
  color = color + albedo * mix(frame.groundColor, frame.skyColor, 0.6);

  // 역광: 해를 마주 보면 잎 끝이 비쳐 빛난다
  let back = pow(max(dot(-V, L), 0.0), 4.0) * smoothstep(0.4, 1.0, input.t);
  color = color + material.tipColor * frame.lightColor * back * 0.1;

  // 돌풍이 지나는 잎은 옅은 면이 반짝인다
  let sheen = input.gust * smoothstep(0.3, 1.0, input.t);
  color = color + mix(material.tipColor, frame.skyColor, 0.5) * sheen * 0.3;

  let gray = adjustSaturation(color, material.saturation);
  let far = smoothstep(material.colorFade.x, material.colorFade.y, length(input.world.xz - frame.cameraPosition.xz));
  return meadowFinish(mix(gray, material.fadeColor, far), length(frame.cameraPosition - input.world), 1.0);
}
`,
};

/**
 * 거인의 캡슐 마디 (three 길 `shaders/giant.ts`). 한 변 1인 캡슐을 마디의 두 끝점 사이로 늘이고 반지름만큼 굵힌다.
 * 인스턴스: `instanceData` (끝점 a, 반지름), `instanceData1` (끝점 b). 안개를 `haze`까지만 받아 실루엣으로 남고 `fadeOut`에서 사라진다.
 */
export const GIANT_MATERIAL: MaterialType = {
  name: 'meadow.giant',
  params: [
    { name: 'albedo', type: 'vec3f' },
    { name: 'haze', type: 'vec2f' },
    { name: 'fadeOut', type: 'vec2f' },
  ],
  vertex: ['position', 'normal'],
  state: { castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let ar = instanceData(v);
  let iA = ar.xyz;
  let radius = ar.w;
  let iB = instanceData1(v).xyz;
  let axis = iB - iA;
  let len = length(axis);
  let Y = select(vec3f(0.0, 1.0, 0.0), axis / len, len > 1e-5);
  let helper = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(Y.y) < 0.95);
  let X = normalize(cross(helper, Y));
  let Z = cross(X, Y);
  let p = v.position;
  // 반구는 늘이지 않는다: 위 반구는 끝점 b 위로, 아래 반구는 a 아래로, 가운데 원기둥만 마디 길이로
  let along = select(select((p.y + 0.5) * len, (p.y + 0.5) * radius, p.y < -0.5), len + (p.y - 0.5) * radius, p.y > 0.5);
  let world = iA + X * (p.x * radius) + Z * (p.z * radius) + Y * along;
  let n = vertexNormal(v);
  var out: VertexOut;
  out.normal = X * n.x + Y * n.y + Z * n.z;
  out.world = world;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let lit = toDisplay(meadowToonLit(material.albedo, normalize(input.normal)));
  let range = frame.fog;
  let d = length(frame.cameraPosition - input.world);
  let inFog = smoothstep(range.x, range.y, d) * material.haze.x + smoothstep(range.y, material.fadeOut.x, d) * (material.haze.y - material.haze.x);
  let fog0 = select(0.0, inFog, range.y > range.x);
  let fog = mix(fog0, 1.0, smoothstep(material.fadeOut.x, material.fadeOut.y, d));
  return meadowEmit(mix(lit, frame.background, fog), 1.0);
}
`,
};

/** 하늘 텔레비전 셋(본체·빛 번짐·줄)이 같이 쓰는 인스턴스 읽기와 둥실거림·방송 빛 */
const SKY_TV_COMMON = /* wgsl */ `
const SCREEN_CENTER = vec3f(${SCREEN_CENTER.map(f).join(', ')});
const SCREEN_HALF = vec2f(${SCREEN_HALF.map(f).join(', ')});
const STRING_ATTACH = vec3f(${STRING_ATTACH.map(f).join(', ')});

struct SkyTvInstance {
  position: vec3f,
  scale: f32,
  rotation: vec4f,
  tint: f32,
  phase: f32,
}

// 인스턴스: instanceData (자리 xyz, 크기), instanceData1 (사원수), instanceTag (몸통 색 몫, 위상)
fn skyTvInstance(v: VertexIn) -> SkyTvInstance {
  let d = instanceData(v);
  let tag = instanceTag(v);
  return SkyTvInstance(d.xyz, d.w, instanceData1(v), tag.x, tag.y);
}

// 위아래로 둥실거리는 높이. 크기가 클수록 느리다
fn tvBob(time: f32, scale: f32, phase: f32) -> f32 {
  return sin(time * ((1.0 / (scale * 0.2 + 0.6)) * 0.9) + phase) * scale * ${f(0.35 * 0.25)};
}

// 텔레비전마다 송출되는 화면의 빛 (선형 RGB). phase는 0~2π
fn tvSignal(time: f32, phase: f32) -> vec3f {
  let k = time * (sinHash(phase * 7.1) * 0.2 + 0.15) + phase * 3.0;
  let id = floor(k);
  let fr = fract(k);
  let h = sinHash(id * 1.37 + phase * 19.3);
  let hue = select(select(select(vec3f(1.0, 0.68, 0.42), vec3f(0.4, 0.95, 0.85), h < 0.82), vec3f(0.82, 0.88, 1.0), h < 0.62), vec3f(0.42, 0.6, 1.0), h < 0.35);
  let level = sinHash(id * 2.71 + phase * 5.3) * 0.6 + 0.4;
  let cut = smoothstep(0.0, 0.02, fr) * (1.0 - smoothstep(0.99, 1.0, fr));
  let flicker = sin(time * 47.0 + phase * 13.0) * sin(time * 11.0 + phase * 3.0) * 0.07 + 0.93;
  return hue * level * cut * flicker;
}
`;

/**
 * 하늘 텔레비전 본체 (three 길 `createSkyTvMaterial`). 부품 번호는 `uv1.x`(0 몸통, 1 테·손잡이, 2 조작판, 3 화면)이고 색은 재질 값이다
 * (three 길은 꼭짓점 색에 칠한다). 검은 플라스틱의 툰 음영·광택, 방송 화면과 앞면에 번지는 빛, 거리 안개.
 */
export const SKY_TV_MATERIAL: MaterialType = {
  name: 'meadow.skyTv',
  params: [
    { name: 'bodyColor', type: 'vec3f' },
    { name: 'time', type: 'f32' },
    { name: 'trimColor', type: 'vec3f' },
    { name: 'saturation', type: 'f32', default: 1 },
    { name: 'darkColor', type: 'vec3f' },
    { name: 'screenGlow', type: 'f32' },
    { name: 'screenColor', type: 'vec3f' },
    { name: 'spill', type: 'f32' },
  ],
  vertex: ['position', 'normal', 'uv1'],
  state: { castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}${SKY_TV_COMMON}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) screen: f32,
  @location(4) local: vec3f,
  @location(5) localNormal: vec3f,
  @location(6) phase: f32,
  @location(7) signal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let tv = skyTvInstance(v);
  let part = vertexUv1(v).x;
  let bob = tvBob(material.time, tv.scale, tv.phase);
  let normal = vertexNormal(v);
  let world = tv.position + rotateByQuat(tv.rotation, v.position * tv.scale) + vec3f(0.0, bob, 0.0);
  let partColor = select(select(select(material.screenColor, material.darkColor, part < 2.5), material.trimColor, part < 1.5), material.bodyColor, part < 0.5);
  var out: VertexOut;
  out.world = world;
  out.normal = rotateByQuat(tv.rotation, normal);
  // 몸통 색만 텔레비전마다 조금씩 다르다
  out.color = partColor * select(1.0, tv.tint, part < 0.5);
  out.screen = step(2.5, part);
  out.local = v.position;
  out.localNormal = normal;
  out.phase = tv.phase;
  out.signal = tvSignal(material.time, tv.phase);
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let isScreen = input.screen > 0.5;
  let V = normalize(frame.cameraPosition - input.world);
  let n0 = normalize(input.normal);
  let N = select(n0, -n0, dot(n0, V) < 0.0);
  let L = frame.lightDirection;

  let albedo = input.color;
  let NoL = max(dot(N, L), 0.0);
  var color = albedo / MEADOW_PI * frame.lightColor * meadowToonDiffuse(NoL);
  color = color + albedo * mix(frame.groundColor, frame.skyColor, 0.6);
  // 검은 플라스틱의 광택: 흐린 하늘 반사와 빛 쪽의 또렷한 하이라이트
  let NoV = max(dot(N, V), 0.0);
  let fresnel = pow(1.0 - NoV, 5.0) * 0.96 + 0.04;
  let gloss = select(1.0, 0.6, isScreen);
  color = color + frame.skyColor * fresnel * 0.55 * gloss;
  let H = normalize(L + V);
  let hx = pow(max(dot(N, H), 0.0), 48.0);
  let highlight = meadowAaStep(0.5, hx);
  color = color + frame.lightColor * highlight * 0.05 * gloss;

  let base = adjustSaturation(color, material.saturation);

  // 방송 화면: 장면 빛에 그림 얼룩, 주사선, 잡음, 흘러내리는 띠, 가장자리 어둡게
  let local = input.local;
  let uv = (local.xy - SCREEN_CENTER.xy) / SCREEN_HALF;
  let cell = floor(local.xy * 90.0);
  let frameNo = floor(material.time * 14.0 + input.phase * 10.0);
  let noise = sinHash2(cell + frameNo);
  let band = smoothstep(0.85, 1.0, sin(local.y * 9.0 + material.time * 1.3 + input.phase));
  let picture = sin(uv.x * 2.6 + input.phase * 4.0 + material.time * 0.4) * sin(uv.y * 2.1 - input.phase * 2.0 - material.time * 0.25) * 0.25 + 0.75;
  let scan = sin(local.y * 520.0) * 0.18 + 0.82;
  let vignette = 1.0 - dot(uv * uv, vec2f(0.7, 0.9)) * 0.35;
  let screenColor = base * 0.4 + input.signal * material.screenGlow * picture * scan * vignette * (noise * 0.2 + 0.8) + input.signal * band * 0.25;

  // 화면 빛이 앞면에 번진다
  let outside = max(abs(local.xy - SCREEN_CENTER.xy) - SCREEN_HALF, vec2f(0.0));
  let falloff = exp(length(outside) * -12.0);
  let front = smoothstep(SCREEN_CENTER.z - 0.05, SCREEN_CENTER.z, local.z);
  let toScreen = normalize(vec3f(SCREEN_CENTER.xy, SCREEN_CENTER.z + 0.08) - local);
  let facing = max(dot(normalize(input.localNormal), toScreen), 0.0) * 0.75 + 0.25;
  let bodyColor = base + input.signal * material.spill * falloff * front * facing;

  return meadowFinish(select(bodyColor, screenColor, isScreen), length(frame.cameraPosition - input.world), select(1.0, 0.8, isScreen));
}
`,
};

/** 하늘 텔레비전 화면 앞의 빛 번짐 (three 길 `createSkyTvGlowMaterial`, 가산 혼합) */
export const SKY_TV_GLOW_MATERIAL: MaterialType = {
  name: 'meadow.skyTvGlow',
  params: [
    { name: 'time', type: 'f32' },
    { name: 'glow', type: 'f32' },
  ],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'additive', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}${SKY_TV_COMMON}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) strength: f32,
  @location(2) dist: f32,
  @location(3) signal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let corner = v.position.xy;
  let tv = skyTvInstance(v);
  let center = tv.position + rotateByQuat(tv.rotation, (SCREEN_CENTER + vec3f(0.0, 0.0, 0.06)) * tv.scale) + vec3f(0.0, tvBob(material.time, tv.scale, tv.phase), 0.0);
  let toCamera = normalize(frame.cameraPosition - center);
  let screenNormal = rotateByQuat(tv.rotation, vec3f(0.0, 0.0, 1.0));
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), toCamera));
  let up = cross(toCamera, right);
  let size = tv.scale * 1.5;
  let world = center + (right * corner.x + up * corner.y * 0.85) * size;
  var out: VertexOut;
  out.uv = corner;
  out.strength = smoothstep(-0.15, 0.8, dot(screenNormal, toCamera));
  out.dist = length(frame.cameraPosition - center);
  out.signal = tvSignal(material.time, tv.phase);
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let r2 = dot(input.uv, input.uv);
  let falloff = max(exp(r2 * -3.2) - ${f(Math.exp(-3.2))}, 0.0);
  let fog = meadowFog(input.dist);
  let glow = input.signal * falloff * input.strength * material.glow * (1.0 - fog * 0.7);
  if (max(glow.r, max(glow.g, glow.b)) < 0.002) {
    discard;
  }
  return meadowEmit(glow, 1.0);
}
`,
};

/** 하늘 텔레비전을 매단 줄 (three 길 `createSkyTvStringMaterial`): 카메라를 향한 얇은 띠, 멀면 최소 픽셀 폭으로 넓히고 옅게 */
export const SKY_TV_STRING_MATERIAL: MaterialType = {
  name: 'meadow.skyTvString',
  params: [
    { name: 'stringColor', type: 'vec3f' },
    { name: 'time', type: 'f32' },
    { name: 'stringLength', type: 'f32' },
    { name: 'stringWidth', type: 'f32' },
    { name: 'stringMinPixels', type: 'f32' },
    { name: 'pixelSize', type: 'f32', default: 0.001 },
  ],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}${SKY_TV_COMMON}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) across: f32,
  @location(2) coverage: f32,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let corner = v.position.xy;
  let tv = skyTvInstance(v);
  let attach = tv.position + rotateByQuat(tv.rotation, STRING_ATTACH * tv.scale) + vec3f(0.0, tvBob(material.time, tv.scale, tv.phase), 0.0);
  let up = vec3f(0.0, 1.0, 0.0);
  let center = attach + up * (corner.y * material.stringLength);
  let toCamera = frame.cameraPosition - center;
  let dist = length(toCamera);
  let side = normalize(cross(up, toCamera / max(dist, 1e-4)));
  let minWidth = material.stringMinPixels * material.pixelSize * dist;
  let width = max(material.stringWidth, minWidth);
  let world = center + side * (corner.x * width * 0.5);
  var out: VertexOut;
  out.world = world;
  out.across = corner.x;
  out.coverage = material.stringWidth / width;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let color = linearToSrgb(material.stringColor * (frame.skyColor + frame.lightColor / MEADOW_PI));
  let fogged = mix(color, frame.background, meadowFog(length(frame.cameraPosition - input.world)));
  let edge = 1.0 - smoothstep(0.4, 1.0, abs(input.across));
  return meadowEmit(fogged, edge * sqrt(clamp(input.coverage, 0.0, 1.0)));
}
`,
};

/** 빗줄기 (three 길 `shaders/rain.ts`): 인스턴스 번호의 해시 자리, 카메라 둘레 상자로 되감기, 속도 방향으로 늘인 반투명 사각형 */
export const RAIN_MATERIAL: MaterialType = {
  name: 'meadow.rain',
  params: [
    { name: 'boxMin', type: 'vec3f' },
    { name: 'fall', type: 'f32' },
    { name: 'boxSize', type: 'vec3f' },
    { name: 'fallJitter', type: 'f32' },
    { name: 'velocity', type: 'vec3f' },
    { name: 'streakSeconds', type: 'f32' },
    { name: 'color', type: 'vec3f' },
    { name: 'width', type: 'f32' },
    { name: 'drift', type: 'vec2f' },
    { name: 'opacity', type: 'f32' },
  ],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `${MEADOW_SHADING}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) alpha: f32,
  @location(1) across: f32,
}

fn floorMod(x: vec3f, y: vec3f) -> vec3f {
  return x - y * floor(x / y);
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let corner = v.position.xy;
  let id = v.instanceIndex;
  let seed = vec3f(pcg3d(vec3u(id, id * 7u + 3u, 1898u))) / 4294967296.0;
  // 떨어지는 빠르기 몫은 1/60 단위로 끊는다
  let jitter = fract(seed.x * 37.0 + seed.z * 11.0) * 2.0 - 1.0;
  let speed = floor(jitter * material.fallJitter * 60.0 + 0.5) / 60.0 + 1.0;

  let raw = seed * material.boxSize + vec3f(material.drift.x, -(material.fall * speed), material.drift.y);
  let origin = frame.cameraPosition + material.boxMin;
  let local = floorMod(raw - origin, material.boxSize);
  let head = origin + local;

  let velocity = vec3f(material.velocity.x, material.velocity.y * speed, material.velocity.z);
  let tail = head - velocity * material.streakSeconds;
  var world = mix(head, tail, corner.y);

  let toCamera = frame.cameraPosition - head;
  let dist = length(toCamera);
  let sideRaw = cross(velocity, toCamera);
  let side = sideRaw / max(length(sideRaw), 1e-4);
  let widen = dist * 0.03 + 1.0;
  world = world + side * corner.x * material.width * widen;

  // 카메라 바로 앞과 상자 가장자리·위아래의 줄기는 흐리게
  let horizontal = length(head.xz - frame.cameraPosition.xz);
  let radius = material.boxSize.x * 0.5;
  var out: VertexOut;
  out.alpha = smoothstep(1.5, 5.0, dist) * (1.0 - smoothstep(radius * 0.5, radius * 0.95, horizontal)) * smoothstep(0.0, 4.0, local.y)
    * (1.0 - smoothstep(material.boxSize.y - 6.0, material.boxSize.y, local.y)) / widen;
  out.across = corner.x;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let alpha = material.opacity * input.alpha * (1.0 - input.across * input.across);
  if (alpha < 0.003) {
    discard;
  }
  return meadowEmit(material.color, alpha);
}
`,
};

/** 번개 줄기와 구름 속 번쩍임이 같이 쓰는 값: 심·번짐 폭, 빛 색 (sRGB), 밝기, 번쩍임 자리·크기·세기 */
const LIGHTNING_PARAMS = [
  { name: 'color', type: 'vec3f' },
  { name: 'flash', type: 'f32' },
  { name: 'center', type: 'vec3f' },
  { name: 'size', type: 'f32' },
  { name: 'width', type: 'vec2f' },
  { name: 'glow', type: 'f32' },
] as const;

const LIGHTNING_STATE = { bucket: 'transparent', blend: 'additive', depthWrite: false, cull: 'none', castShadow: false } as const;

/** 번개 줄기 (three 길 `createBoltMaterial`): 마디마다 카메라를 향한 사각형, 심과 번짐 두 벌. 꼭짓점: `position` 마디 시작, `normal` 끝, `uv` 모서리, `uv1` (무게, 번짐) */
export const BOLT_MATERIAL: MaterialType = {
  name: 'meadow.bolt',
  params: [...LIGHTNING_PARAMS],
  vertex: ['position', 'normal', 'uv', 'uv1'],
  state: LIGHTNING_STATE,
  shader: /* wgsl */ `${MEADOW_SHADING}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) across: f32,
  @location(1) glow: f32,
  @location(2) weight: f32,
  @location(3) dist: f32,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let start = v.position;
  let end = vertexNormal(v);
  let corner = vertexUv(v);
  let tag = vertexUv1(v);
  var world = mix(start, end, corner.y);
  let toCamera = frame.cameraPosition - world;
  let sideRaw = cross(end - start, toCamera);
  let side = sideRaw / max(length(sideRaw), 1e-4);
  let width = mix(material.width.x, material.width.y, tag.y) * mix(0.55, 1.0, tag.x);
  world = world + side * corner.x * width;
  var out: VertexOut;
  out.across = corner.x;
  out.glow = tag.y;
  out.weight = tag.x;
  out.dist = length(toCamera);
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let edge = 1.0 - input.across * input.across;
  let core = edge * edge;
  let halo = edge * edge * edge * 0.22;
  let shape = mix(core, halo, input.glow);
  let tint = mix(vec3f(1.0), material.color, input.glow * 0.8 + 0.2);
  let light = tint * shape * material.flash * mix(0.6, 1.0, input.weight) * (1.0 - meadowFog(input.dist) * 0.35);
  if (max(light.r, max(light.g, light.b)) < 0.002) {
    discard;
  }
  return meadowEmit(light, 1.0);
}
`,
};

/** 번개가 친 구름 속 번쩍임 (three 길 `createCloudGlowMaterial`): 구름 자리에 카메라를 향한 큰 사각형 */
export const CLOUD_GLOW_MATERIAL: MaterialType = {
  name: 'meadow.cloudGlow',
  params: [...LIGHTNING_PARAMS],
  vertex: ['position'],
  state: LIGHTNING_STATE,
  shader: /* wgsl */ `${MEADOW_SHADING}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let corner = v.position.xy;
  let toCamera = normalize(frame.cameraPosition - material.center);
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), toCamera));
  let up = cross(toCamera, right);
  // 구름 속 빛은 옆으로 넓게 퍼진다
  let world = material.center + (right * corner.x * 1.4 + up * corner.y * 0.8) * material.size;
  var out: VertexOut;
  out.uv = corner;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let r2 = dot(input.uv, input.uv);
  let falloff = max(exp(r2 * -2.5) - ${f(Math.exp(-2.5))}, 0.0);
  let light = material.color * falloff * material.flash * material.glow;
  if (max(light.r, max(light.g, light.b)) < 0.002) {
    discard;
  }
  return meadowEmit(light, 1.0);
}
`,
};

/** 초원의 재질 타입 모두 (확인 도구가 셰이더를 컴파일해 본다) */
export const MEADOW_TYPES: readonly MaterialType[] = [
  GROUND_MATERIAL,
  GRASS_MATERIAL,
  GIANT_MATERIAL,
  SKY_TV_MATERIAL,
  SKY_TV_GLOW_MATERIAL,
  SKY_TV_STRING_MATERIAL,
  RAIN_MATERIAL,
  BOLT_MATERIAL,
  CLOUD_GLOW_MATERIAL,
];
