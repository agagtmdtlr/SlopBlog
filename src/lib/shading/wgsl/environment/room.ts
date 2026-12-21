import { dfgLutWgsl } from './dfgLut';

/**
 * three.js `RoomEnvironment`(r187, MIT)의 방을 광선으로 따라가 그리는 WGSL (gpu 길 환경 큐브 맵의 출처, `EnvironmentCubeFeature`).
 * three 길은 그 방 장면을 `CubeCamera`로 래스터화해 환경 맵을 만든다(`createNodeRoomEnvironment`). 여기서는 같은 상자·빛을 상자 광선 닿기로 찾고
 * `MeshStandardMaterial`(흰색, 거칠기 1)의 점광 직사광(GGX + Lambert, 다중 산란 보정)과 빛 상자의 자체 발광을 그대로 계산한다.
 * 픽셀 가운데 한 점을 보는 것이 래스터화와 같아 면마다 같은 값이 나온다 (그림자·간접광은 three 쪽에도 없다).
 */

/** three `RoomEnvironment`의 상자: 가운데, Y축 돌림(라디안), 크기 */
interface RoomBox {
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  readonly scale: readonly [number, number, number];
}

const ROOM: RoomBox = { position: [-0.757, 13.219, 0.717], rotationY: 0, scale: [31.713, 28.305, 28.591] };

/** 방 안의 흰 상자 여섯 (점광을 받는다) */
const BOXES: readonly RoomBox[] = [
  { position: [-10.906, 2.009, 1.846], rotationY: -0.195, scale: [2.328, 7.905, 4.651] },
  { position: [-5.607, -0.754, -0.758], rotationY: 0.994, scale: [1.97, 1.534, 3.955] },
  { position: [6.167, 0.857, 7.803], rotationY: 0.561, scale: [3.927, 6.285, 3.687] },
  { position: [-2.017, 0.018, 6.124], rotationY: 0.333, scale: [2.002, 4.566, 2.064] },
  { position: [2.291, -0.756, -2.621], rotationY: -0.286, scale: [1.546, 1.552, 1.496] },
  { position: [-2.193, -0.369, -5.547], rotationY: 0.516, scale: [3.875, 3.487, 2.986] },
];

/** 빛 상자 여섯: 자체 발광 세기 (Lambert, 색 검정 + emissive 흰색 × 세기) */
const LIGHTS: readonly (RoomBox & { readonly intensity: number })[] = [
  { position: [-16.116, 14.37, 8.208], rotationY: 0, scale: [0.1, 2.428, 2.739], intensity: 50 },
  { position: [-16.109, 18.021, -8.207], rotationY: 0, scale: [0.1, 2.425, 2.751], intensity: 50 },
  { position: [14.904, 12.198, -1.832], rotationY: 0, scale: [0.15, 4.265, 6.331], intensity: 17 },
  { position: [-0.462, 8.89, 14.52], rotationY: 0, scale: [4.38, 5.441, 0.088], intensity: 43 },
  { position: [3.235, 11.486, -12.541], rotationY: 0, scale: [2.5, 2.0, 0.1], intensity: 20 },
  { position: [0.0, 20.0, 0.0], rotationY: 0, scale: [1.0, 0.1, 1.0], intensity: 100 },
];

/** 점광: 자리, 세기(칸델라), 닿는 거리, 감쇠 지수 */
const POINT_LIGHT = { position: [0.418, 16.199, 0.3], intensity: 900, distance: 28, decay: 2 } as const;

/** `RoomEnvironment` 자체의 자리 (방 전체를 아래로 내린다) */
const ROOM_OFFSET_Y = -3.5;

export interface RoomEnvironmentShaderOptions {
  /** 방을 돌리는 각 (라디안, x·y·z 차례, three `Euler` 'XYZ'). 기본 돌리지 않음 */
  readonly rotation?: readonly [number, number, number];
}

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const v3 = (p: readonly number[]) => `vec3f(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`;

/** three `Euler`('XYZ') 회전 행렬의 열 셋 (`Matrix4.makeRotationFromEuler`와 같다) */
function eulerColumns([x, y, z]: readonly [number, number, number]): [number[], number[], number[]] {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), g = Math.sin(z);
  const ae = a * e, af = a * g, be = b * e, bf = b * g;
  // 행 우선 m11..m33
  const m = [
    [c * e, -c * g, d],
    [af + be * d, ae - bf * d, -b * c],
    [bf - ae * d, be + af * d, a * c],
  ];
  return [0, 1, 2].map((col) => [m[0][col], m[1][col], m[2][col]]) as [number[], number[], number[]];
}

/**
 * `fn environmentRadiance(dir: vec3f) -> vec3f`를 담은 WGSL: 원점(큐브 카메라 자리)에서 월드 방향 `dir`로 본 방의 선형 밝기.
 * 방을 돌리면 방 좌표로 광선을 돌려 같은 계산을 한다.
 */
export function roomEnvironmentWgsl(options: RoomEnvironmentShaderOptions = {}): string {
  const rotation = options.rotation ?? [0, 0, 0];
  const [c0, c1, c2] = eulerColumns(rotation);
  const box = (b: RoomBox) => `Box(${v3(b.position)}, ${f(b.rotationY)}, ${v3(b.scale)})`;
  return /* wgsl */ `// three.js RoomEnvironment (r187, MIT)를 광선으로 따라간다 (lib/shading/wgsl/environment/room.ts)
${dfgLutWgsl()}

struct Box {
  center: vec3f,
  rotationY: f32,
  size: vec3f,
}

struct BoxHit {
  t: f32,
  normal: vec3f,
}

const ROOM_BOX = ${box(ROOM)};
const ROOM_BOXES = array<Box, ${BOXES.length}>(${BOXES.map(box).join(', ')});
const ROOM_LIGHTS = array<Box, ${LIGHTS.length}>(${LIGHTS.map(box).join(', ')});
const ROOM_LIGHT_POWER = array<f32, ${LIGHTS.length}>(${LIGHTS.map((l) => f(l.intensity)).join(', ')});
const ROOM_POINT = ${v3(POINT_LIGHT.position)};
const ROOM_ROTATION = mat3x3f(${v3(c0)}, ${v3(c1)}, ${v3(c2)});
const ROOM_FAR = 1.0e9;

fn rotateY(v: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

// 상자(단위 상자를 돌리고 키운 것)와 광선: 들어가는 면(바깥) 또는 나가는 면(안, 방 벽)
fn hitBox(b: Box, origin: vec3f, dir: vec3f, inside: bool) -> BoxHit {
  let o = rotateY(origin - b.center, -b.rotationY) / b.size;
  let d = rotateY(dir, -b.rotationY) / b.size;
  let inv = 1.0 / d;
  let t0 = (vec3f(-0.5) - o) * inv;
  let t1 = (vec3f(0.5) - o) * inv;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  let tNear = max(max(lo.x, lo.y), lo.z);
  let tFar = min(min(hi.x, hi.y), hi.z);
  var hit = BoxHit(ROOM_FAR, vec3f(0.0));
  if (tFar < max(tNear, 0.0)) {
    return hit;
  }
  if (inside) {
    // 방은 뒷면(BackSide)만 그린다: 나가는 면, 법선은 안쪽
    var n = vec3f(0.0);
    if (hi.x <= hi.y && hi.x <= hi.z) { n = vec3f(sign(d.x), 0.0, 0.0); }
    else if (hi.y <= hi.z) { n = vec3f(0.0, sign(d.y), 0.0); }
    else { n = vec3f(0.0, 0.0, sign(d.z)); }
    hit = BoxHit(tFar, -rotateY(n, b.rotationY));
  } else if (tNear > 0.0) {
    var n = vec3f(0.0);
    if (lo.x >= lo.y && lo.x >= lo.z) { n = vec3f(-sign(d.x), 0.0, 0.0); }
    else if (lo.y >= lo.z) { n = vec3f(0.0, -sign(d.y), 0.0); }
    else { n = vec3f(0.0, 0.0, -sign(d.z)); }
    hit = BoxHit(tNear, rotateY(n, b.rotationY));
  }
  return hit;
}

// three F_Schlick (Epic 근사)
fn roomFresnel(f0: vec3f, f90: f32, dotVH: f32) -> vec3f {
  let fresnel = exp2((-5.55473 * dotVH - 6.98316) * dotVH);
  return f0 * (1.0 - fresnel) + f90 * fresnel;
}

// MeshStandardMaterial(흰색, 금속 0, 거칠기 1)의 점광 직사광 (three PhysicalLightingModel.direct)
fn roomStandardLit(p: vec3f, n: vec3f, v: vec3f) -> vec3f {
  let toLight = ROOM_POINT - p;
  let distance = length(toLight);
  let l = toLight / distance;
  let falloff = 1.0 / max(pow(distance, ${f(POINT_LIGHT.decay)}), 0.01);
  let window = pow(clamp(1.0 - pow(distance / ${f(POINT_LIGHT.distance)}, 4.0), 0.0, 1.0), 2.0);
  let lightColor = vec3f(${f(POINT_LIGHT.intensity)}) * falloff * window;
  let dotNL = clamp(dot(n, l), 0.0, 1.0);
  let irradiance = dotNL * lightColor;
  let h = normalize(l + v);
  let dotVH = clamp(dot(v, h), 0.0, 1.0);
  let dotNV = clamp(dot(n, v), 0.0, 1.0);
  let dotNH = clamp(dot(n, h), 0.0, 1.0);
  let f0 = vec3f(0.04);
  let fresnel = roomFresnel(f0, 1.0, dotVH);
  // BRDF_GGX: alpha = max(거칠기, 0.045)^2, V_GGX_SmithCorrelated, D_GGX
  let alpha = 1.0;
  let a2 = alpha * alpha;
  let gv = dotNL * sqrt(a2 + (1.0 - a2) * dotNV * dotNV);
  let gl = dotNV * sqrt(a2 + (1.0 - a2) * dotNL * dotNL);
  let visibility = 0.5 / max(gv + gl, 1.0e-6);
  let denom = 1.0 - dotNH * dotNH * (1.0 - a2);
  let distribution = a2 / (denom * denom) * (1.0 / 3.141592653589793);
  let specular = fresnel * visibility * distribution;
  let dfg = dfgLut(1.0, dotNV);
  let compensation = f0 * (1.0 / (dfg.x + dfg.y) - 1.0) + 1.0;
  let diffuse = vec3f(1.0 / 3.141592653589793) * (1.0 - fresnel);
  return irradiance * diffuse + irradiance * specular * compensation;
}

fn environmentRadiance(worldDir: vec3f) -> vec3f {
  // 방 좌표: RoomEnvironment는 (0, ${ROOM_OFFSET_Y}, 0)에 놓이고 돌릴 수 있다
  let inverseRotation = transpose(ROOM_ROTATION);
  let origin = inverseRotation * vec3f(0.0, ${f(-ROOM_OFFSET_Y)}, 0.0);
  let dir = inverseRotation * worldDir;
  var best = hitBox(ROOM_BOX, origin, dir, true);
  var emit = -1.0;
  for (var i = 0u; i < ${BOXES.length}u; i++) {
    let hit = hitBox(ROOM_BOXES[i], origin, dir, false);
    if (hit.t < best.t) {
      best = hit;
    }
  }
  for (var i = 0u; i < ${LIGHTS.length}u; i++) {
    let hit = hitBox(ROOM_LIGHTS[i], origin, dir, false);
    if (hit.t < best.t) {
      best = hit;
      emit = ROOM_LIGHT_POWER[i];
    }
  }
  if (emit >= 0.0) {
    return vec3f(emit);
  }
  if (best.t >= ROOM_FAR) {
    return vec3f(0.0);
  }
  let p = origin + dir * best.t;
  return roomStandardLit(p, best.normal, -dir);
}
`;
}
