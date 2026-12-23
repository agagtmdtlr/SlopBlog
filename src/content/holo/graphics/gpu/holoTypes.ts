import type { MaterialType } from '../../../../lib/render';
import type { Material } from '../../../../lib/scene';
import { TUNED } from '../../tuning';

/**
 * 홀로그래피 천 `holo.cloth` (WGSL, docs/content/holo.md "그리기 길").
 * 옛 홀로그램 들판(구체 들판 안에 있던 무지개빛 호일, 2026-12-05 사용자 요청)의 색 고리·스튜디오 반사·반짝임을 천에 옮겼다 (2026-12-22 사용자 요청).
 *   물결: 옛 홀로그램 들판의 녹아 흐르는 물결(`holoRipple`)을 천 면(uv)에 깔아 천천히 흐르게 하고, 그 높이로 법선을 구기고 색을 민다 (2026-12-23 사용자 요청: "이전처럼 홀로그래피 효과가 애님처리되서 자연스레 흐르고").
 *   결: 천 uv의 가는 실 격자를 화면 미분(`surfaceBump`)으로 법선에 새긴다. 화면에서 픽셀보다 잘아지면 뺀다.
 *   무지개빛: 보는 각(1 - N·V), 천이 바닥에서 기운 정도(접힌 자리), 자리, 흐르는 시간이 색 고리(분홍 → 보라 → 하늘 → 민트 → 연노랑)의 자리를 정한다.
 *     그래서 구기면 접힌 비탈마다 다른 색이 돋고, 펴면 넓은 면이 고르게 한 빛으로 돌아간다.
 *   반사: 비칠 것이 없는 어두운 방이라 반사 방향으로 읽는 절차 스튜디오(빛 띠 + 위쪽 밝음)를 둔다.
 *   반짝이: 천 uv의 아주 잘은 칸 몇 개가 시간과 보는 각에 따라 반짝 빛난다. 흰색으로 포화해 렌즈 플레어·블룸(스크린 패스)이 이 점을 고른다.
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

// 녹아 흐른 듯한 물결 높이 (대략 -1.5 ~ 1.5)
fn holoRipple(p: vec3f, t: f32) -> f32 {
  let q0 = p + vec3f(sin(p.y * 1.3 + t), sin(p.z * 1.1 - t * 0.7), sin(p.x * 1.7 + t * 0.5)) * 0.55;
  let q = q0 + vec3f(sin(q0.z * 2.3 - t * 0.6), sin(q0.x * 2.1 + t * 0.4), sin(q0.y * 1.9 + t * 0.8)) * 0.35;
  return sin(q.x * 1.6 + q.y * 0.7) * cos(q.y * 1.4 - q.z * 0.9) + sin(q.z * 2.7 + q.x * 1.1) * 0.5;
}

fn holoHash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(123.34, 456.21));
  let s = q + dot(q, q + 45.32);
  return fract(s.x * s.y);
}

// 반사 방향으로 본 스튜디오: 어두운 바탕에 비스듬한 빛 띠와 위쪽 밝음
fn holoStudio(r: vec3f) -> f32 {
  let stripes = pow(sin(r.y * material.envStripes + r.x * 1.7 + r.z * 0.6) * 0.5 + 0.5, 6.0);
  let top = smoothstep(0.6, 1.0, dot(r, frame.up));
  let side = pow(max(dot(r, normalize(vec3f(-0.8, 0.1, 0.5))), 0.0), 6.0);
  return stripes * 1.1 + 0.03 + top * 0.3 + side * 0.9;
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

  // 흐르는 물결: 천 면을 따라 붙어 구겨도 천과 함께 움직인다. 물결이 화면에서 픽셀보다 잘아지면 뺀다
  let rp = vec3f(input.uv * material.rippleScale, 0.37);
  let ripple = holoRipple(rp, material.time * material.rippleFlow);
  let rippleKeep = 1.0 - smoothstep(0.25, 0.9, length(fwidth(rp)));
  let rippled = surfaceBump(geometryNormal, input.world, ripple * 0.33 + 0.5, rippleKeep * material.rippleDepth);
  // 실 격자 결 (0~1). 화면에서 결이 픽셀보다 잘아지면 뺀다
  let w = input.uv * material.weaveScale;
  let weave = 0.5 + 0.25 * (sin(w.x * HOLO_TAU) + sin(w.y * HOLO_TAU));
  let keep = 1.0 - smoothstep(0.15, 0.5, length(fwidth(w)));
  let n = surfaceBump(rippled, input.world, weave, keep * material.weaveDepth);

  let ndv = clamp(dot(n, v), 0.0, 1.0);
  let tilt = 1.0 - abs(dot(geometryNormal, frame.up));
  let phase = material.filmAngle * (1.0 - ndv)
    + material.filmFold * tilt
    + dot(input.world, vec3f(0.35, 0.0, 0.22)) * material.filmSpread
    + weave * 0.05 * keep
    + material.filmRipple * ripple * rippleKeep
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
  // 반짝이: 칸마다 하나의 점이 저마다의 박자와 보는 각으로 반짝인다. 칸이 화면에서 너무 잘아지면 뺀다
  let su = input.uv * material.sparkleScale;
  let cell = floor(su);
  let pick = holoHash(cell);
  let beat = holoHash(cell + vec2f(17.3, 5.1));
  let spot = 1.0 - smoothstep(0.08, 0.3, length(fract(su) - 0.5));
  let glint = pow(max(sin(material.time * (1.2 + beat * 2.5) + pick * 40.0 + dot(v, vec3f(pick, beat, 0.5)) * 18.0), 0.0), 24.0);
  let sparkleKeep = 1.0 - smoothstep(0.35, 0.7, length(fwidth(su)));
  let sparkle = step(1.0 - material.sparkleAmount, pick) * spot * glint * sparkleKeep * mix(0.3, 1.0, shadow);
  color += mix(vec3f(1.0), film, 0.15) * sparkle * material.sparkleIntensity;
  return vec4f(outputFromLinear(toneMap(color)), 1.0);
}
`;

export const CLOTH_MATERIAL: MaterialType = {
  name: 'holo.cloth',
  params: [
    { name: 'time', type: 'f32', default: 0 },
    { name: 'rippleScale', type: 'f32', default: 1 },
    { name: 'rippleDepth', type: 'f32', default: 0 },
    { name: 'rippleFlow', type: 'f32', default: 0 },
    { name: 'filmRipple', type: 'f32', default: 0 },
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
    { name: 'sparkleScale', type: 'f32', default: 500 },
    { name: 'sparkleAmount', type: 'f32', default: 0 },
    { name: 'sparkleIntensity', type: 'f32', default: 0 },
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
    .set('rippleScale', h.rippleScale)
    .set('rippleDepth', h.rippleDepth)
    .set('rippleFlow', h.rippleFlow)
    .set('filmRipple', h.filmRipple)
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
    .set('specIntensity', h.specIntensity)
    .set('sparkleScale', h.sparkleScale)
    .set('sparkleAmount', h.sparkleAmount)
    .set('sparkleIntensity', h.sparkleIntensity);
  const f = TUNED.floor;
  floor
    .set('color', f.color)
    .set('ambient', f.ambient)
    .set('grain', f.grain)
    .set('grainScale', f.grainScale)
    .set('fadeNear', f.fadeNear)
    .set('fadeFar', f.fadeFar);
}
