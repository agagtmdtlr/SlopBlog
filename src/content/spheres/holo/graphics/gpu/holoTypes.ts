import type { UniformField } from '../../../../../lib/gpu';
import type { Material } from '../../../../../lib/scene';
import { fieldMaterialTypes, type FieldShaderLook } from '../../../graphics/gpu/fieldTypes';
import { TUNED } from '../../tuning';

/**
 * 홀로그램 들판의 음영 갈래 (WGSL, docs/content/spheres.md "홀로그램 들판"). 구체 들판의 구·도형 타입에 이 `fieldShade`를 끼워 `holo.sphere`·`holo.shape`를 만든다.
 * 모든 개체가 녹은 호일 같은 무지개빛 크롬이다 (2026-12-05 사용자 요청, 홀로그래픽 호일 참고 그림). WebGPU 포팅 단계 8b2에서 TSL판을 옮겼다.
 *   물결: 개체 자기 좌표의 비틀린 사인 물결이 높이가 되고, 화면 미분(`surfaceBump`)으로 법선을 구긴다. 물결은 천천히 흐른다.
 *   무지개빛: 보는 각(1 - N·V)과 물결 높이가 색 고리(분홍 → 보라 → 하늘 → 민트 → 연노랑)의 자리를 정한다 (얇은 막 간섭 흉내).
 *   반사: 검은 우주라 비칠 것이 없어서, 반사 방향으로 읽는 절차 스튜디오(빛 띠 + 위쪽 밝음)를 둔다.
 *   반짝임: 직사광의 날카로운 정반사. 톤 매핑에서 흰색으로 포화해 렌즈 플레어(스크린 패스)가 이 점을 고른다.
 * 재질 번호와 무리 색은 개체마다 색 자리를 흩는 데만 쓴다. 빛 방향·색은 프레임 빛(`holoEnvironment`)에서 읽는다.
 */
const HOLO_SHADING = /* wgsl */ `#import surface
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

// 반사 방향으로 본 스튜디오: 어두운 바탕에 비스듬한 빛 띠와 위쪽 밝음
fn holoStudio(r: vec3f) -> f32 {
  let stripes = pow(sin(r.y * material.envStripes + r.x * 1.7 + r.z * 0.6) * 0.5 + 0.5, 3.0);
  let top = smoothstep(-0.2, 0.9, r.y);
  let side = pow(max(dot(r, normalize(vec3f(-0.8, 0.1, 0.5))), 0.0), 4.0);
  return stripes * 0.7 + 0.06 + top * 0.55 + side * 0.8;
}

// 개체 하나의 점의 선형 색
fn fieldShade(id: i32, clusterSrgb: vec3f, n0: vec3f, v: vec3f, worldPos: vec3f, localPos: vec3f, localNormal: vec3f) -> vec3f {
  let l = normalize(frame.lightDirection);
  let p = localPos * material.rippleScale;
  let h = holoRipple(p, material.time * material.rippleFlow);
  // 물결이 화면에서 픽셀보다 잘아지면(멀거나 작은 개체) 구김을 빼서 반짝이가 깜빡이지 않게 한다
  let footprint = length(fwidth(p));
  let keep = 1.0 - smoothstep(0.25, 0.9, footprint);
  let n = surfaceBump(n0, worldPos, h, keep * material.rippleDepth / material.rippleScale);

  let ndv = clamp(dot(n, v), 0.0, 1.0);
  let seed = dot(clusterSrgb, vec3f(0.31, 0.53, 0.71)) + f32(id) * 0.137;
  let phase = material.filmAngle * (1.0 - ndv) + material.filmRipple * h * keep + seed + material.time * 0.02;
  let film = mix(material.filmSilver, holoHue(phase), material.filmSaturation);

  let r = reflect(-v, n);
  let fresnel = mix(0.55, 1.0, pow(1.0 - ndv, 5.0));
  var color = film * holoStudio(r) * material.envIntensity * fresnel;
  color += film * material.diffuse * max(dot(n, l), 0.0) * frame.lightColor;
  // 정반사 반짝임은 흰빛에 가깝게 (조금만 물든다)
  let spec = pow(max(dot(r, l), 0.0), material.specPower) * material.specIntensity;
  color += mix(vec3f(1.0), film, 0.25) * frame.lightColor * spec;
  return color;
}
`;

/** 갈래가 읽는 재질 값 (튜닝 `holo`) */
const HOLO_PARAMS: readonly UniformField[] = [
  { name: 'rippleScale', type: 'f32', default: 1 },
  { name: 'rippleDepth', type: 'f32', default: 0 },
  { name: 'rippleFlow', type: 'f32', default: 0 },
  { name: 'filmAngle', type: 'f32', default: 0 },
  { name: 'filmRipple', type: 'f32', default: 0 },
  { name: 'filmSaturation', type: 'f32', default: 0 },
  { name: 'filmSilver', type: 'vec3f', default: [0.8, 0.82, 0.86] },
  { name: 'envIntensity', type: 'f32', default: 0 },
  { name: 'envStripes', type: 'f32', default: 0 },
  { name: 'specPower', type: 'f32', default: 1 },
  { name: 'specIntensity', type: 'f32', default: 0 },
  { name: 'diffuse', type: 'f32', default: 0 },
];

export const HOLO_LOOK_SHADER: FieldShaderLook = { prefix: 'holo', shading: HOLO_SHADING, params: HOLO_PARAMS };
export const HOLO_TYPES = fieldMaterialTypes(HOLO_LOOK_SHADER);

/** 튜닝 `holo` 값을 구·도형 재질에 쓴다 (프레임마다) */
export function applyHoloLook(material: Material): void {
  const h = TUNED.holo;
  material
    .set('rippleScale', h.rippleScale)
    .set('rippleDepth', h.rippleDepth)
    .set('rippleFlow', h.rippleFlow)
    .set('filmAngle', h.filmAngle)
    .set('filmRipple', h.filmRipple)
    .set('filmSaturation', h.filmSaturation)
    .set('filmSilver', h.filmSilver)
    .set('envIntensity', h.envIntensity)
    .set('envStripes', h.envStripes)
    .set('specPower', h.specPower)
    .set('specIntensity', h.specIntensity)
    .set('diffuse', h.diffuse);
}
