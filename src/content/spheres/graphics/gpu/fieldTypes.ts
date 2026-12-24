import type { MaterialType } from '../../../../lib/render';
import type { UniformField } from '../../../../lib/gpu';
import { materialTable } from '../../objects/materials';
import { WAKE_SEGMENTS, WAKE_STRIDE } from '../../objects/wake';

/**
 * 구체 들판의 재질 타입 (docs/content/spheres.md "그리기 길"):
 * 임포스터 구 `spheres.sphere`와 인스턴싱 도형 `spheres.shape`, 둘이 같이 쓰는 개체별 재질(음영 갈래 `fieldShade`)과 거리 안개 마감.
 * 빛·하늘·땅·안개·배경은 프레임 uniform에서, 툰 값·무늬 크기·도는 시각은 재질 값에서 읽는다. 다른 음영 갈래를 끼우면 같은 타입 틀을 쓸 수 있다.
 *
 * 인스턴스 속성 (`InstanceSet`): 구는 `instanceData`(가운데 xyz, 반지름)·`instanceTag`(묶은 sRGB 색, 재질 번호),
 * 도형은 `instanceData`(자리 xyz, 크기)·`instanceData1`(처음 자세 쿼터니언)·`instanceTag`(묶은 sRGB 색, 재질 번호 × 256 + 도는 빠르기 바이트).
 * 묶은 색은 바이트 셋을 r × 65536 + g × 256 + b로 담은 정수다 (f32가 정확히 담는다).
 */

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const table = materialTable();

/** 묶은 색 풀기와 거리 안개 마감 (구·도형 타입이 같이 쓰고, 음영 갈래와 무관하다) */
const FIELD_COMMON = /* wgsl */ `#import color, fog
fn unpackSrgb(packed: f32) -> vec3f {
  let c = u32(packed + 0.5);
  return vec3f(f32((c >> 16u) & 255u), f32((c >> 8u) & 255u), f32(c & 255u)) / 255.0;
}

// 톤 매핑 → sRGB에서 배경색 안개 → 출력 (DistanceFogFrame.finish)
fn fieldFinish(color: vec3f, dist: f32) -> vec4f {
  let fog = distanceFog(frame.fog, dist);
  return vec4f(outputFromSrgb(mix(toDisplay(color), frame.background, fog)), 1.0);
}
`;

/** 구체 들판의 음영 갈래: 개체별 재질 표와 음영 (`fieldShade`) */
const FIELD_SHADING = /* wgsl */ `#import toon, pbr, surface
const FIELD_BASE = array<vec3f, ${table.length}>(${table.map((row) => `vec3f(${row.base.map(f).join(', ')})`).join(', ')});
// (거칠기, 금속성, 표면 무늬 번호(-1 없음, -2 툰), 무리 색 몫)
const FIELD_PARAMS = array<vec4f, ${table.length}>(${table.map((row) => `vec4f(${row.params.map(f).join(', ')})`).join(', ')});

// 개체 하나의 선형 색 (FieldMaterialLook.shade). 화면 미분(범프)은 갈래 밖에서 부른다
fn fieldShade(id: i32, clusterSrgb: vec3f, n: vec3f, v: vec3f, worldPos: vec3f, localPos: vec3f, localNormal: vec3f) -> vec3f {
  var bases = FIELD_BASE;
  var rows = FIELD_PARAMS;
  let row = clamp(id, 0, ${table.length - 1});
  let params = rows[row];
  let cluster = srgbToLinear(clusterSrgb);
  let isToon = params.z < -1.5;
  let hasPattern = params.z >= 0.0;
  let kind = select(-1, i32(params.z + 0.5), hasPattern);
  let pattern = surfacePattern(kind, localPos * material.patternScale, normalize(localNormal), vec3f(0.0, 1.0, 0.0));
  let roughness = select(params.x, pattern.roughness, hasPattern);
  let metallic = select(params.y, pattern.metallic, hasPattern);
  let base = mix(bases[row], cluster, params.w) * pattern.tone;
  let bumped = surfaceBump(n, worldPos, pattern.height, pattern.bump / material.patternScale);
  let l = frame.lightDirection;
  if (isToon) {
    let ndl = dot(n, l);
    let shade = toonShade(ndl, material.toonEdges, material.toonLevels);
    let ambient = mix(frame.groundColor, frame.skyColor, n.y * 0.5 + 0.5);
    let lit = cluster * (ambient + frame.lightColor * shade);
    return lit + frame.lightColor * material.rim * toonRim(n, v, ndl, material.rimEdge, 0.0);
  }
  let direct = pbrDirect(bumped, v, l, base, metallic, roughness, frame.lightColor);
  let ambient = pbrAmbient(bumped, v, vec3f(0.0, 1.0, 0.0), base, metallic, roughness, frame.skyColor, frame.groundColor);
  return direct + ambient;
}
`;

/** 포인터 반응: 개체 가운데를 옮길 월드 벡터 (docs/content/spheres.md "포인터 반응") */
const FIELD_WAKE = /* wgsl */ `
fn fieldWake(center: vec3f, radius: f32) -> vec3f {
  let width = material.wakeShape.x;
  let toCenter = center - frame.cameraPosition;
  let dist = max(length(toCenter), 1e-4);
  let off = toCenter / dist - material.wakeHover.xyz;
  let rest = max(1.0 - length(off) / width, 0.0);
  var moved = off * (rest * rest * material.wakeShape.y * material.wakeHover.w * dist);
  for (var i = 0; i < ${WAKE_SEGMENTS}; i++) {
    let head = material.wakeSegments[i * 3];
    if (head.w <= 0.0) {
      continue;
    }
    let a = material.wakeSegments[i * 3 + 1].xyz;
    let sweep = material.wakeSegments[i * 3 + 2].xyz - a;
    let toHere = center - head.xyz;
    let away = max(length(toHere), 1e-4);
    let p = toHere / away - a;
    let t = clamp(dot(p, sweep) / dot(sweep, sweep), 0.0, 1.0);
    let q = length(p - sweep * t) / width;
    if (q < 1.0) {
      let fade = 1.0 - q * q;
      moved += sweep * (fade * fade * (1.0 - 1.5 * q * q) * head.w * material.wakeShape.z * away);
    }
  }
  moved = moved / (1.0 + radius * 0.15);
  let ratio = length(moved) / max(material.wakeShape.w * dist, 1e-4);
  return moved / sqrt(1.0 + ratio * ratio);
}
`;

/** 구·도형 타입이 늘 받는 재질 값: 도형이 도는 시각(초, 음영 갈래의 물결 시각이기도 하다)과 가장 빠른 각속도, 포인터 반응 */
const SHARED_PARAMS: readonly UniformField[] = [
  { name: 'time', type: 'f32', default: 0 },
  { name: 'spinMax', type: 'f32', default: 0 },
  // 포인터 반응 (objects/wake.ts): (포인터 방향, 세기), (폭, 벌어짐, 흐름, 가장 멀리 옮기는 각), 물살 토막. 안 넣으면 개체가 제자리에 있다
  { name: 'wakeHover', type: 'vec4f', default: [0, 0, -1, 0] },
  { name: 'wakeShape', type: 'vec4f', default: [1, 0, 0, 1] },
  { name: 'wakeSegments', type: 'vec4f', count: (WAKE_SEGMENTS * WAKE_STRIDE) / 4 },
];

/** 구체 들판 갈래의 재질 값: 툰 단계·가장자리 빛·무늬 크기 (튜닝 `sphere`) */
const FIELD_PARAMS: readonly UniformField[] = [
  { name: 'toonEdges', type: 'vec2f', default: [0.45, 0.05] },
  { name: 'toonLevels', type: 'vec3f', default: [1, 0.7, 0.45] },
  { name: 'rim', type: 'f32', default: 0 },
  { name: 'rimEdge', type: 'f32', default: 0.7 },
  { name: 'patternScale', type: 'f32', default: 1 },
];

/**
 * 구·도형 층의 음영 갈래 (WGSL): `fieldShade(id, clusterSrgb, n, v, worldPos, localPos, localNormal) -> vec3f`(선형 색)를 정의하는 코드와
 * 그 코드가 읽는 재질 값. 구체 들판은 개체별 재질 표(`FIELD_LOOK_SHADER`)다 (옛 홀로그램 들판의 무지개빛 호일 갈래는 2026-12-22 천 씬 `content/holo`로 떼어 냈다).
 */
export interface FieldShaderLook {
  /** 재질 타입 이름 앞자리 (`<prefix>.sphere`, `<prefix>.shape`) */
  readonly prefix: string;
  readonly shading: string;
  readonly params: readonly UniformField[];
}

export const FIELD_LOOK_SHADER: FieldShaderLook = { prefix: 'spheres', shading: FIELD_SHADING, params: FIELD_PARAMS };

/**
 * 임포스터 구: 카메라를 보는 사각형(꼭짓점 `position`의 xy가 −1~1)을 원근 윤곽 크기로 키우고, 픽셀마다 광선-구 교차로 면·법선·깊이를 만든다.
 * 카메라가 구 안이면 그리지 않는다. 깊이를 조각에서 쓴다.
 */
function sphereType(look: FieldShaderLook): MaterialType {
  return {
  name: `${look.prefix}.sphere`,
  params: [...SHARED_PARAMS, ...look.params],
  vertex: ['position'],
  state: { cull: 'none' },
  shader: /* wgsl */ `${FIELD_COMMON}${look.shading}${FIELD_WAKE}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) @interpolate(flat) sphere: vec4f,
  @location(2) @interpolate(flat) color: vec3f,
  @location(3) @interpolate(flat) materialId: f32,
  @location(4) @interpolate(flat) home: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let s = instanceData(v);
  let tag = instanceTag(v);
  let radius = s.w;
  let center = s.xyz + fieldWake(s.xyz, radius);
  let toCamera = frame.cameraPosition - center;
  let dist = length(toCamera);
  let forward = toCamera / dist;
  let helper = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(forward.y) > 0.99);
  let right = normalize(cross(helper, forward));
  let up = cross(forward, right);
  // 윤곽 원뿔이 가운데 평면을 자르는 원의 반지름
  let size = radius * dist / sqrt(dist * dist - radius * radius);
  let world = center + (right * v.position.x + up * v.position.y) * size;
  var out: VertexOut;
  out.clip = select(frame.viewProjection * vec4f(world, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), dist <= radius * 1.001);
  out.world = world;
  out.sphere = vec4f(center, radius);
  out.home = s.xyz;
  out.color = unpackSrgb(tag.x);
  out.materialId = tag.y;
  return out;
}

struct SphereOut {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
}

@fragment
fn fs(input: VertexOut) -> SphereOut {
  let cameraPos = frame.cameraPosition;
  let dir = normalize(input.world - cameraPos);
  let oc = cameraPos - input.sphere.xyz;
  let b = dot(oc, dir);
  let c = dot(oc, oc) - input.sphere.w * input.sphere.w;
  let h = b * b - c;
  let t = -b - sqrt(max(h, 0.0));
  let hit = cameraPos + dir * t;
  if (h < 0.0) {
    discard;
  }
  let n = (hit - input.sphere.xyz) / input.sphere.w;
  // 구는 돌지 않으므로 개체 좌표는 가운데에서 본 자리다. 구마다 (밀리기 전 자리로) 옮겨 무늬가 겹치지 않게 한다
  let localPos = hit - input.sphere.xyz + input.home * 0.37;
  let color = fieldShade(i32(input.materialId + 0.5), input.color, n, -dir, hit, localPos, n);
  var out: SphereOut;
  out.color = fieldFinish(color, t);
  let clipHit = frame.viewProjection * vec4f(hit, 1.0);
  out.depth = clipHit.z / clipHit.w;
  return out;
}`,
  };
}

/** 인스턴싱 도형: 자기 Y축으로 돈 뒤 처음 자세로 놓인다 (감싸는 구 반지름 1인 기본 메시를 `instanceData.w`배) */
function shapeType(look: FieldShaderLook): MaterialType {
  return {
  name: `${look.prefix}.shape`,
  params: [...SHARED_PARAMS, ...look.params],
  vertex: ['position', 'normal'],
  shader: /* wgsl */ `${FIELD_COMMON}${look.shading}${FIELD_WAKE}
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) localPos: vec3f,
  @location(3) localNormal: vec3f,
  @location(4) @interpolate(flat) color: vec3f,
  @location(5) @interpolate(flat) materialId: f32,
}

fn rotateByQuat(q: vec4f, v: vec3f) -> vec3f {
  return v + cross(q.xyz, cross(q.xyz, v) + v * q.w) * 2.0;
}

fn spinY(angle: f32, v: vec3f) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let offset = instanceData(v);
  let rotation = instanceData1(v);
  let tag = instanceTag(v);
  let packed = u32(tag.y + 0.5);
  let spin = f32(packed & 255u) / 255.0;
  let angle = material.time * (spin * 2.0 - 1.0) * material.spinMax;
  let normal = vertexNormal(v);
  let world = offset.xyz + fieldWake(offset.xyz, offset.w) + rotateByQuat(rotation, spinY(angle, v.position)) * offset.w;
  var out: VertexOut;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  out.world = world;
  out.normal = rotateByQuat(rotation, spinY(angle, normal));
  // 개체 자신의 좌표(돌기 전, 월드 단위). 개체마다 옮겨 무늬가 겹치지 않게 한다
  out.localPos = v.position * offset.w + offset.xyz * 0.37;
  out.localNormal = normal;
  out.color = unpackSrgb(tag.x);
  out.materialId = f32(packed >> 8u);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let toCamera = frame.cameraPosition - input.world;
  let dist = length(toCamera);
  let color = fieldShade(i32(input.materialId + 0.5), input.color, n, toCamera / dist, input.world, input.localPos, input.localNormal);
  return fieldFinish(color, dist);
}`,
  };
}

/** 음영 갈래 하나의 구·도형 재질 타입 */
export function fieldMaterialTypes(look: FieldShaderLook): { sphere: MaterialType; shape: MaterialType } {
  return { sphere: sphereType(look), shape: shapeType(look) };
}

const FIELD_LOOK_TYPES = fieldMaterialTypes(FIELD_LOOK_SHADER);
export const SPHERE_MATERIAL = FIELD_LOOK_TYPES.sphere;
export const SHAPE_MATERIAL = FIELD_LOOK_TYPES.shape;
export const FIELD_TYPES: readonly MaterialType[] = [SPHERE_MATERIAL, SHAPE_MATERIAL];

/** sRGB 바이트 셋을 `instanceTag`에 담을 정수로 */
export function packSrgb(r: number, g: number, b: number): number {
  return r * 65536 + g * 256 + b;
}
