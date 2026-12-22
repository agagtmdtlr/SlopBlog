import { add, cross, dot, scale, type Vec3 } from '../../../../lib/math';
import { POSE } from '../layout';
import { ROOM, WINDOW } from './room';

/**
 * 해 질 녘 방 환경 큐브 맵의 방 (three 없음, docs/plans/webgpuPort/homePort.md "빛"): 실제 방(`ROOM`)과 같은 상자를 판 좌표로 만들어 판 기울기만큼 눕힌 것.
 * 벽·천장·바닥 색, 노을 하늘 그림을 비친 창, 뒤 벽의 노을빛 자국, 화면 렌즈의 사선 반사띠 판. 밝기는 선형 값이고 환경 세기 1로 그대로 쓴다.
 * three 길은 이 값으로 장면을 지어 `CubeCamera`로 굽고(`graphics/duskRoom.ts`), gpu 길은 같은 판을 광선으로 찾는 WGSL(`duskEnvironmentWgsl`)로 굽는다.
 */
export const DUSK_ROOM_LIGHT = {
  wall: [0.09, 0.06, 0.065],
  ceiling: [0.07, 0.05, 0.06],
  floor: [0.07, 0.04, 0.025],
  /** 창 밝기 (노을 하늘 그림에 곱한다) */
  window: 3,
  /** 뒤 벽에 든 노을빛 자국: 색, 가운데 (판 x·z), 크기 */
  sunPatch: [1.1, 0.5, 0.2],
  patch: { x: 7, z: 6, width: 12, height: 6 },
} as const;

/** 창에 비친 노을 하늘 그림 크기 (`drawSunsetSky`) */
export const DUSK_SKY_SIZE = 64;

/** 화면 렌즈의 사선 반사띠 (창빛이 비친 자국, 선형 밝기) */
export const REFLECTION_STRIP = { length: 16, width: 3, angle: 0.6, color: [0.35, 0.5, 0.9] } as const;

/** 환경 맵 안 반사띠 판까지의 거리 (환경 맵은 방향만 쓰므로 방 벽 안쪽이면 된다. 방 벽은 8 넘게 떨어져 있다) */
const DISTANCE = 3;

/** 반사띠 판 (월드): 가운데, 긴 변 방향(`edge`)·짧은 변 방향(`across`)과 그 길이, 판이 보는 쪽(`facing`) */
export interface StripFrame {
  readonly center: Vec3;
  readonly edge: Vec3;
  readonly across: Vec3;
  readonly length: number;
  readonly width: number;
  readonly facing: Vec3;
  /** 판 밝기 (선형) */
  readonly color: readonly number[];
}

/** 반사띠 방향을 구할 때 쓰는 카메라 거리 (가로로 넓은 화면에서의 거리. 화면 비율이 바뀌어도 반사 방향은 거의 같다) */
const NOMINAL_CAMERA_DISTANCE = 4.6;

/**
 * 게임기 액정 가운데(`center`, 월드)에서 카메라 시선이 반사되는 방향 (`normal`은 액정 앞쪽 월드 방향). 두 길이 반사띠 판을 이 방향에 놓는다.
 * 카메라는 정면 거리 `NOMINAL_CAMERA_DISTANCE`의 눈으로 본다 (실제 구도가 바뀌어도 띠는 한 번 굽는다)
 */
export function reflectionDirection(center: Vec3, normal: Vec3): Vec3 {
  const n = unit(normal);
  const toEye = unit([0 - center[0], -0.06 - center[1], NOMINAL_CAMERA_DISTANCE - center[2]]);
  return add(scale(n, 2 * dot(n, toEye)), scale(toEye, -1));
}

/**
 * 화면 렌즈에 사선 반사띠를 만드는 밝은 판의 자리. 판의 한 가장자리가 화면 가운데의 반사 방향 `direction`(월드)을 사선으로 지나게 놓아,
 * 렌즈의 한쪽은 밝게 비치고 다른 쪽은 액정이 그대로 보인다.
 */
export function reflectionStripFrame(
  direction: Vec3,
  strip: { readonly length: number; readonly width: number; readonly angle: number; readonly color: readonly number[] } = REFLECTION_STRIP,
): StripFrame {
  const d = unit(direction);
  // 반사 방향에 수직인 두 축: 하나는 수평에 가깝게, 하나는 그에 수직
  let e1 = cross([0, 1, 0], d);
  if (dot(e1, e1) < 1e-6) e1 = [1, 0, 0];
  e1 = unit(e1);
  const e2 = unit(cross(d, e1));
  const c = Math.cos(strip.angle);
  const s = Math.sin(strip.angle);
  const edge = add(scale(e1, c), scale(e2, s));
  const across = add(scale(e1, -s), scale(e2, c));
  const k = DISTANCE / 8;
  // 판 가운데를 가장자리에서 짧은 변 절반만큼 옆으로 옮겨, 가장자리가 반사 방향을 지나게 한다
  const center = add(scale(d, DISTANCE), scale(across, (strip.width * k) / 2));
  return { center, edge, across, length: strip.length * k, width: strip.width * k, facing: scale(d, -1), color: strip.color };
}

/** 길이 1로 (three `Vector3.normalize`와 같은 셈) */
function unit([x, y, z]: Vec3): Vec3 {
  const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
  return [x * k, y * k, z * k];
}

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const v3 = (v: readonly number[]) => `vec3f(${v.map(f).join(', ')})`;

/**
 * `fn environmentRadiance(dir: vec3f) -> vec3f` (gpu 길 `EnvironmentCubeFeature`의 밝기 식): 원점(큐브 카메라 자리)에서 월드 방향으로 본 노을 방의 선형 밝기.
 * 판 좌표로 돌려 방 상자 안쪽 면·창·노을빛 자국을, 월드 그대로 반사띠 판을 광선으로 찾아 가장 가까운 것을 낸다 (래스터화와 같다).
 * 창은 그림 `skyTexture`(sRGB, 0번 줄이 그림 아래)를 읽는다. `strip`이 없으면 반사띠를 넣지 않는다.
 */
export function duskEnvironmentWgsl(strip: StripFrame | null): string {
  const L = DUSK_ROOM_LIGHT;
  const { patch } = L;
  return /* wgsl */ `const TILT: f32 = ${f(POSE.tiltX)};
const ROOM_MIN = ${v3([ROOM.left, ROOM.front, ROOM.floor])};
const ROOM_MAX = ${v3([ROOM.right, ROOM.back, ROOM.ceiling])};

/// 평면 x·y·z = c에 닿는 거리 (닿지 않으면 큰 값)
fn planeHit(origin: f32, dir: f32, c: f32) -> f32 {
  if (abs(dir) < 1e-8) {
    return 1e9;
  }
  let t = (c - origin) / dir;
  return select(1e9, t, t > 0.05);
}

fn environmentRadiance(worldDir: vec3f) -> vec3f {
  // 월드 → 판 좌표: 판은 x축으로 −TILT 눕혀 있으니 +TILT 돌린다
  let c = cos(TILT);
  let s = sin(TILT);
  let d = vec3f(worldDir.x, worldDir.y * c - worldDir.z * s, worldDir.y * s + worldDir.z * c);
  // 방 상자 안쪽 면: 나가는 면
  let tx = select(ROOM_MIN.x / d.x, ROOM_MAX.x / d.x, d.x > 0.0);
  let ty = select(ROOM_MIN.y / d.y, ROOM_MAX.y / d.y, d.y > 0.0);
  let tz = select(ROOM_MIN.z / d.z, ROOM_MAX.z / d.z, d.z > 0.0);
  var t = 1e9;
  var color = vec3f(0.0);
  if (abs(d.x) > 1e-8 && tx < t) { t = tx; color = ${v3(L.wall)}; }
  if (abs(d.y) > 1e-8 && ty < t) { t = ty; color = ${v3(L.wall)}; }
  if (abs(d.z) > 1e-8 && tz < t) { t = tz; color = select(${v3(L.floor)}, ${v3(L.ceiling)}, d.z > 0.0); }
  // 왼쪽 벽의 창 (벽에서 조금 안쪽, 양면): 노을 하늘 그림 × 밝기
  let tw = planeHit(0.0, d.x, ${f(WINDOW.wallX + 0.05)});
  if (tw < t) {
    let p = d * tw;
    let u = (p.y - ${f(WINDOW.y[0])}) / ${f(WINDOW.y[1] - WINDOW.y[0])};
    let v = (p.z - ${f(WINDOW.z[0])}) / ${f(WINDOW.z[1] - WINDOW.z[0])};
    if (u >= 0.0 && u <= 1.0 && v >= 0.0 && v <= 1.0) {
      t = tw;
      color = textureSampleLevel(skyTexture, skySampler, vec2f(u, v), 0.0).rgb * ${f(L.window)};
    }
  }
  // 뒤 벽의 노을빛 자국
  let tp = planeHit(0.0, d.y, ${f(ROOM.back - 0.05)});
  if (tp < t) {
    let p = d * tp;
    if (abs(p.x - ${f(patch.x)}) <= ${f(patch.width / 2)} && abs(p.z - ${f(patch.z)}) <= ${f(patch.height / 2)}) {
      t = tp;
      color = ${v3(L.sunPatch)};
    }
  }
  ${
    strip
      ? `// 반사띠 판 (월드, 양면)
  let facing = ${v3(strip.facing)};
  let denom = dot(worldDir, facing);
  if (abs(denom) > 1e-8) {
    let ts = dot(${v3(strip.center)}, facing) / denom;
    if (ts > 0.05) {
      let q = worldDir * ts - ${v3(strip.center)};
      // 판 거리는 월드, 방 면 거리 t는 판 좌표 (돌림만이라 길이가 같다)
      if (ts < t && abs(dot(q, ${v3(strip.edge)})) <= ${f(strip.length / 2)} && abs(dot(q, ${v3(strip.across)})) <= ${f(strip.width / 2)}) {
        color = ${v3(strip.color)};
      }
    }
  }`
      : ''
  }
  return color;
}
`;
}
