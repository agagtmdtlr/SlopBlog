import type { MaterialType } from '../../../../lib/render';
import type { Material } from '../../../../lib/scene';
import { TUNED } from '../../tuning';

/**
 * 홀로그래피 천 `holo.cloth` (WGSL, docs/content/holo.md "그리기 길").
 * 옛 홀로그램 들판(구체 들판 안에 있던 무지개빛 호일, 2026-12-05 사용자 요청)의 색 고리·스튜디오 반사·반짝임을 천에 옮겼다 (2026-12-22 사용자 요청).
 *   결: 천 uv의 가는 실 격자를 화면 미분(`surfaceBump`)으로 법선에 새긴다. 화면에서 픽셀보다 잘아지면 뺀다.
 *   무지개빛: 보는 각(1 - N·V), 천이 바닥에서 기운 정도(접힌 자리), 자리, 흐르는 시간이 색 고리(분홍 → 보라 → 하늘 → 민트 → 연노랑)의 자리를 정한다.
 *     그래서 구기면 접힌 비탈마다 다른 색이 돋고, 펴면 넓은 면이 고르게 한 빛으로 돌아간다.
 *   반사: 비칠 것이 없는 어두운 방이라 반사 방향으로 읽는 절차 스튜디오(빛 띠 + 위쪽 밝음)를 둔다.
 *   빛: 직사광의 확산·정반사는 해 그림자(`receivedShadow`)를 받는다. 접힌 겹 아래와 주름 뒤가 어두워진다. 반사는 그늘에서 덜 줄인다.
 * 앞뒤 면을 모두 그린다 (뒤집힌 겹이 보인다).
 */
const CLOTH_SHADER = /* wgsl */ `#import surface, tone
const HOLO_TAU = 6.2831853;
const HOLO_PINK = vec3f(1.0, 0.18, 0.62);
const HOLO_LAVENDER = vec3f(0.45, 0.28, 1.0);
const HOLO_CYAN = vec3f(0.12, 0.7, 1.0);
const HOLO_MINT = vec3f(0.35, 1.0, 0.75);
const HOLO_CREAM = vec3f(1.0, 0.85, 0.6);

// 홀로그램 호일의 색 고리 (0~1 한 바퀴). 노랑·초록은 짧게 지나간다
fn holoHue(t: f32) -> vec3f {
  let x = fract(t) * 5.0;
  let f = smoothstep(0.0, 1.0, fract(x));
  let i = floor(x);
  if (i < 0.5) { return mix(HOLO_PINK, HOLO_LAVENDER, f); }
  if (i < 1.5) { return mix(HOLO_LAVENDER, HOLO_CYAN, f); }
  if (i < 2.5) { return mix(HOLO_CYAN, HOLO_MINT, f); }
  if (i < 3.5) { return mix(HOLO_MINT, HOLO_CREAM, f); }
  return mix(HOLO_CREAM, HOLO_PINK, f);
}

// 반사 방향으로 본 스튜디오: 어두운 바탕에 비스듬한 빛 띠와 위쪽 밝음
fn holoStudio(r: vec3f) -> f32 {
  let stripes = pow(sin(r.y * material.envStripes + r.x * 1.7 + r.z * 0.6) * 0.5 + 0.5, 3.0);
  let top = smoothstep(-0.2, 0.9, dot(r, frame.up));
  let side = pow(max(dot(r, normalize(vec3f(-0.8, 0.1, 0.5))), 0.0), 4.0);
  return stripes * 0.7 + 0.06 + top * 0.55 + side * 0.8;
}

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = modelMatrix(v) * vec4f(v.position, 1.0);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.normal = normalMatrix(v) * vertexNormal(v);
  out.uv = vertexUv(v);
  return out;
}

@fragment
fn fs(input: VertexOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let geometryNormal = select(-normalize(input.normal), normalize(input.normal), front);
  let v = normalize(frame.cameraPosition - input.world);
  let l = normalize(frame.lightDirection);

  // 실 격자 결 (0~1). 화면에서 결이 픽셀보다 잘아지면 뺀다
  let w = input.uv * material.weaveScale;
  let weave = 0.5 + 0.25 * (sin(w.x * HOLO_TAU) + sin(w.y * HOLO_TAU));
  let keep = 1.0 - smoothstep(0.15, 0.5, length(fwidth(w)));
  let n = surfaceBump(geometryNormal, input.world, weave, keep * material.weaveDepth);

  let ndv = clamp(dot(n, v), 0.0, 1.0);
  let tilt = 1.0 - abs(dot(geometryNormal, frame.up));
  let phase = material.filmAngle * (1.0 - ndv)
    + material.filmFold * tilt
    + dot(input.world, vec3f(0.35, 0.0, 0.22)) * material.filmSpread
    + weave * 0.05 * keep
    + material.time * material.filmFlow;
  let film = mix(material.filmSilver, holoHue(phase), material.filmSaturation);

  let shadow = receivedShadow(input.world, geometryNormal);
  let r = reflect(-v, n);
  let fresnel = mix(0.55, 1.0, pow(1.0 - ndv, 5.0));
  var color = film * holoStudio(r) * material.envIntensity * fresnel * mix(material.shadowReflect, 1.0, shadow);
  color += film * material.diffuse * max(dot(n, l), 0.0) * frame.lightColor * shadow;
  // 정반사 반짝임은 흰빛에 가깝게 (조금만 물든다)
  let spec = pow(max(dot(r, l), 0.0), material.specPower) * material.specIntensity * shadow;
  color += mix(vec3f(1.0), film, 0.25) * frame.lightColor * spec;
  return vec4f(outputFromLinear(toneMap(color)), 1.0);
}
`;

export const CLOTH_MATERIAL: MaterialType = {
  name: 'holo.cloth',
  params: [
    { name: 'time', type: 'f32', default: 0 },
    { name: 'weaveScale', type: 'f32', default: 240 },
    { name: 'weaveDepth', type: 'f32', default: 0 },
    { name: 'filmAngle', type: 'f32', default: 0 },
    { name: 'filmFold', type: 'f32', default: 0 },
    { name: 'filmSpread', type: 'f32', default: 0 },
    { name: 'filmFlow', type: 'f32', default: 0 },
    { name: 'filmSaturation', type: 'f32', default: 0 },
    { name: 'filmSilver', type: 'vec3f', default: [0.8, 0.82, 0.86] },
    { name: 'envIntensity', type: 'f32', default: 0 },
    { name: 'envStripes', type: 'f32', default: 0 },
    { name: 'shadowReflect', type: 'f32', default: 1 },
    { name: 'diffuse', type: 'f32', default: 0 },
    { name: 'specPower', type: 'f32', default: 1 },
    { name: 'specIntensity', type: 'f32', default: 0 },
  ],
  vertex: ['position', 'normal', 'uv'],
  state: { cull: 'none' },
  shader: CLOTH_SHADER,
};

/**
 * 어두운 바닥 `holo.floor`: 고운 모래알 얼룩이 있는 무광 면에 해 그림자를 받고, 카메라에서 멀어질수록 배경 색으로 녹아든다 (가장자리가 보이지 않게).
 */
const FLOOR_SHADER = /* wgsl */ `#import tone
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = modelMatrix(v) * vec4f(v.position, 1.0);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  return out;
}

fn floorHash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(123.34, 456.21));
  let s = q + dot(q, q + 45.32);
  return fract(s.x * s.y);
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(frame.up);
  let l = normalize(frame.lightDirection);
  let shadow = receivedShadow(input.world, n);
  let grain = floorHash(floor(input.world.xz * material.grainScale));
  let base = material.color * (1.0 - material.grain + material.grain * 2.0 * grain);
  let lit = base * (material.ambient + max(dot(n, l), 0.0) * frame.lightColor * shadow);
  let shown = linearToSrgb(toneMap(lit));
  let away = distance(input.world, frame.cameraPosition);
  let fade = smoothstep(material.fadeNear, material.fadeFar, away);
  return vec4f(outputFromSrgb(mix(shown, frame.background, fade)), 1.0);
}
`;

export const FLOOR_MATERIAL: MaterialType = {
  name: 'holo.floor',
  params: [
    { name: 'color', type: 'vec3f', default: [0.02, 0.02, 0.025] },
    { name: 'ambient', type: 'f32', default: 0.2 },
    { name: 'grain', type: 'f32', default: 0.1 },
    { name: 'grainScale', type: 'f32', default: 300 },
    { name: 'fadeNear', type: 'f32', default: 2 },
    { name: 'fadeFar', type: 'f32', default: 5 },
  ],
  vertex: ['position'],
  shader: FLOOR_SHADER,
};

export const HOLO_TYPES: readonly MaterialType[] = [CLOTH_MATERIAL, FLOOR_MATERIAL];

/** 튜닝 `holo`·`floor` 값을 재질에 쓴다 (프레임마다, 같은 값이면 다시 올리지 않는다) */
export function applyHoloLook(cloth: Material, floor: Material, time: number): void {
  const h = TUNED.holo;
  cloth
    .set('time', time)
    .set('weaveScale', h.weaveScale)
    .set('weaveDepth', h.weaveDepth)
    .set('filmAngle', h.filmAngle)
    .set('filmFold', h.filmFold)
    .set('filmSpread', h.filmSpread)
    .set('filmFlow', h.filmFlow)
    .set('filmSaturation', h.filmSaturation)
    .set('filmSilver', h.filmSilver)
    .set('envIntensity', h.envIntensity)
    .set('envStripes', h.envStripes)
    .set('shadowReflect', h.shadowReflect)
    .set('diffuse', h.diffuse)
    .set('specPower', h.specPower)
    .set('specIntensity', h.specIntensity);
  const f = TUNED.floor;
  floor
    .set('color', f.color)
    .set('ambient', f.ambient)
    .set('grain', f.grain)
    .set('grainScale', f.grainScale)
    .set('fadeNear', f.fadeNear)
    .set('fadeFar', f.fadeFar);
}
