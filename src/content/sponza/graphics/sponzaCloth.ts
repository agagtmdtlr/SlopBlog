import { createMeshCloth, flutter, gust, type MeshCloth, type WindField } from '../../../lib/cloth';
import { Matrix4 } from '../../../lib/math/matrix4';
import type { Vec3 } from '../../../lib/math/math';
import type { CameraView } from '../../../runtime/frame';

/**
 * Sponza의 천 메시를 공용 천 시뮬레이션(`lib/cloth`의 `createMeshCloth`, docs/lib/cloth.md)으로 바람에 움직인다
 * (2026-12-14 사용자 요청: 천 시뮬레이션을 공용 모듈로 빼고 Sponza 천 메시에도 적용).
 * 1층 아치 사이에 바닥까지 늘어진 커튼 10장(`hanging`, 맨 윗줄이 걸렸다)과 2층 난간에 걸쳐 늘어진 장식천 8장(`draped`,
 * 난간 위로 넘어간 자락과 뒤쪽 꼬리는 움직이지 않고 아트리움 쪽 앞자락만 흔들린다)이다.
 * 바람은 아트리움을 가로지르는 산들바람 하나다: 방향이 천천히 돌고 세졌다 잦아들며, 천을 타고 오르는 물결로 펄럭인다.
 * 시뮬레이션은 월드 미터 단위의 천 틀(x 아트리움 쪽, y 천 폭, z 위)에서 하고 메시 자리·법선으로 되돌려 쓴다.
 * 카메라가 보는 쪽에 있고 `farthest`보다 가까운 천만 푼다 (나머지는 그 모양 그대로 멈춘다).
 * three.js를 쓰지 않는다: 두 그리기 길(three 길 `SponzaLayer`, gpu 길 `SponzaGpuScene`)이 메시 자리·법선 배열(`ClothSurface`)을 넘긴다.
 */
export const SPONZA_CLOTH = {
  /** glTF 재질 번호 (리소스 `sponza/model`. 이름이 없어 번호로 고른다): 1층 커튼, 2층 장식천 */
  materials: { hanging: [17, 18, 19], draped: [14, 15, 16] },
  /** 성긴 격자 칸 (미터)과 한 걸음 시간 (초: 천이 18장이라 1/30로 아낀다. 장마다 번갈아 걸음을 가 한 프레임에 몰리지 않는다) */
  spacing: 0.2,
  step: 1 / 30,
  iterations: 5,
  /** 천이 모이거나 펴질 때 모델 주름 깊이가 따라 바뀌는 몫 */
  gather: 0.6,
  /**
   * 천 종류별: 바람 빠르기 (m/s), 바람 없는 자리에서 뒤로·앞으로 나갈 수 있는 거리 (미터), 제자리로 돌아가려는 힘 (1/s²).
   * 장식천은 앞자락만 움직이고(가장 앞에서 `front` 미터 안), 맨 위 `pinBand` 미터는 난간에 걸려 있으며, 뒤로는 난간 앞면에 막힌다.
   */
  hanging: { speed: 0.84, back: 0.4, reach: 0.5, memory: 1, memoryUp: 0 },
  draped: { speed: 2.2, back: 0.03, reach: 0.5, memory: 1.5, memoryUp: 3, front: 0.2, pinBand: 0.1 },
  /**
   * 바람: 가장 잔잔할 때 남는 몫, 세졌다 잦아드는 빠르기 (rad/s), 펄럭이는 몫과 그 물결 배율 (미터 → 메인 커튼 판 좌표 9cm),
   * 방향이 도는 빠르기 (rad/s), 아트리움 긴 쪽(월드 x)으로 쏠리는 몫
   */
  wind: { calm: 0.3, gustRate: 0.45, turbulence: 0.45, flutterScale: 11, turn: 0.11, along: 0.3 },
  /** 이보다 먼 천은 풀지 않는다 (미터: 이만큼 떨어지면 20cm 흔들림이 몇 픽셀이다) */
  farthest: 18,
  /** 천이 움직이는 동안 햇빛 그림자를 다시 그리는 가장 짧은 간격 (초) */
  shadowInterval: 0.1,
} as const;

export type SponzaClothKind = 'hanging' | 'draped';

/** glTF 재질 번호로 천 종류를 고른다 (천이 아니면 `null`) */
export function sponzaClothKind(material: number | undefined): SponzaClothKind | null {
  if (material === undefined) return null;
  if ((SPONZA_CLOTH.materials.hanging as readonly number[]).includes(material)) return 'hanging';
  if ((SPONZA_CLOTH.materials.draped as readonly number[]).includes(material)) return 'draped';
  return null;
}

/**
 * 천으로 움직일 메시 하나 (두 그리기 길이 넘긴다): 제 것인 자리·법선 배열(메시 좌표, 다른 메시와 나눠 쓰지 않는다),
 * 메시의 월드 행렬(열 우선 16), 배열을 고쳐 쓴 뒤 부르는 알림(GPU에 다시 올리기)
 */
export interface ClothSurface {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly world: ArrayLike<number>;
  written(): void;
}

interface ClothPiece {
  readonly surface: ClothSurface;
  readonly sim: MeshCloth;
  readonly wind: WindField;
  /** 천 틀 자리·법선 (시뮬레이션이 고친다)과 바람 없는 법선 */
  readonly framePosition: Float32Array;
  readonly frameNormal: Float32Array;
  readonly restNormal: Float32Array;
  /** 천 틀 → 메시 자리: 월드 = 천 틀 축 바꿈, 메시 = 월드 역행렬 */
  readonly toMesh: Float64Array;
  readonly normalToMesh: Float64Array;
  /** 월드 둘레 구 (보이는지 볼 때) */
  readonly center: Vec3;
  readonly radius: number;
  /** 첫 걸음을 늦출 프레임 수 (장마다 번갈아 걸음을 가게) */
  delay: number;
}

export class SponzaCloth {
  /** 개발 콘솔용 수치: 천 장 수, 움직이는 정점 수, 이번 프레임에 푼 장 수, 걸린 시간 (ms) */
  readonly stats = { pieces: 0, vertices: 0, updated: 0, ms: 0 };
  /** 천이 움직였는지. 층이 햇빛 그림자를 다시 그리고 `false`로 되돌린다 */
  changed = false;
  private readonly pieces: ClothPiece[] = [];

  /**
   * 메시 하나를 천으로 더한다. 바람에 밀려 나갈 수 있는 거리(메시 단위)를 돌려준다: 부르는 쪽이 경계 구를 그만큼 넓혀
   * 흔들린 천이 화면 밖으로 잘려 나가지 않게 한다.
   */
  add(surface: ClothSurface, kind: SponzaClothKind): number {
    const position = surface.positions;
    const normal = surface.normals;
    const count = position.length / 3;
    const world = new Matrix4().fromArray(surface.world);
    const w = world.elements;
    const normalMatrix = normalMatrixOf(w);
    const worldPoints = new Float32Array(count * 3);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < count; k++) {
      const p = applyPoint(w, position[k * 3], position[k * 3 + 1], position[k * 3 + 2]);
      worldPoints.set(p, k * 3);
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], p[c]);
        max[c] = Math.max(max[c], p[c]);
      }
    }
    const center: Vec3 = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
    // 천 면에 수직인 축: 수평 두 축 가운데 짧은 쪽. 앞(+x)은 아트리움 가운데(월드 원점) 쪽이다
    const normalAxis = max[2] - min[2] < max[0] - min[0] ? 2 : 0;
    const widthAxis = normalAxis === 2 ? 0 : 2;
    const sign = center[normalAxis] > 0 ? -1 : 1;
    // 월드 → 천 틀 (x = sign × 수직 축, y = 폭 축, z = 위)
    const toFrame = new Matrix4();
    const e = toFrame.elements;
    e.fill(0);
    e[normalAxis * 4] = sign;
    e[widthAxis * 4 + 1] = 1;
    e[1 * 4 + 2] = 1;
    e[15] = 1;
    const frameToWorld = toFrame.clone().invert();
    const worldInverse = world.clone().invert();
    const toMesh = worldInverse.clone().multiply(frameToWorld);
    const normalToMesh = multiply3(normalMatrixOf(worldInverse.elements), upper3(frameToWorld.elements));

    const framePosition = new Float32Array(count * 3);
    const restNormal = new Float32Array(count * 3);
    const frameNormalMatrix = multiply3(upper3(toFrame.elements), normalMatrix);
    let floor = Infinity;
    for (let k = 0; k < count; k++) {
      const p = applyPoint(toFrame.elements, worldPoints[k * 3], worldPoints[k * 3 + 1], worldPoints[k * 3 + 2]);
      framePosition.set(p, k * 3);
      floor = Math.min(floor, p[2]);
      restNormal.set(applyNormal(frameNormalMatrix, normal[k * 3], normal[k * 3 + 1], normal[k * 3 + 2]), k * 3);
    }

    const c = SPONZA_CLOTH;
    const look = c[kind];
    const sim = createMeshCloth({
      positions: framePosition,
      spacing: c.spacing,
      metersPerUnit: 1,
      front: kind === 'draped' ? c.draped.front : undefined,
      pinBand: kind === 'draped' ? c.draped.pinBand : undefined,
      back: look.back,
      reach: look.reach,
      // 바닥까지 늘어진 커튼은 아랫단 아래로 가지 못한다
      floor: kind === 'hanging' ? floor - 0.01 : undefined,
      gather: c.gather,
      physics: { memory: look.memory, memoryUp: look.memoryUp, iterations: c.iterations },
      step: c.step,
    });
    const seed = this.pieces.length * 1.7 + 0.4;
    const wf = c.wind;
    const wind: WindField = (_x, y, z, seconds, out) => {
      // 아트리움을 가로지르는 바람 (월드 z 몫이 천을 앞뒤로 민다, 방향이 천천히 돈다)
      const across = Math.cos(wf.turn * seconds + 0.6 * Math.sin(0.031 * seconds));
      const v = look.speed * (wf.calm + (1 - wf.calm) * gust(seconds, wf.gustRate)) * flutter(z, y, seconds, seed, wf.turbulence, wf.flutterScale);
      const worldAcross = across * v;
      const worldAlong = wf.along * v;
      // 월드 (along: x, across: z) → 천 틀 (x = sign × 수직 축, y = 폭 축)
      out[0] = sign * (normalAxis === 2 ? worldAcross : worldAlong);
      out[1] = widthAxis === 0 ? worldAlong : worldAcross;
      out[2] = 0;
    };
    const size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;

    this.pieces.push({
      surface,
      sim,
      wind,
      framePosition: Float32Array.from(framePosition),
      frameNormal: Float32Array.from(restNormal),
      restNormal,
      toMesh: Float64Array.from(toMesh.elements),
      normalToMesh,
      center,
      radius: size + look.reach,
      delay: this.pieces.length % 2,
    });
    this.stats.pieces++;
    this.stats.vertices += sim.moving;
    return look.reach / (world.getMaxScaleOnAxis() || 1);
  }

  /** 시각(초)까지 바람에 움직인다. `camera`가 보는 쪽 천만 푼다 */
  update(seconds: number, camera: CameraView | null): void {
    const started = performance.now();
    let updated = 0;
    for (const piece of this.pieces) {
      if (camera && !inView(camera, piece.center, piece.radius, SPONZA_CLOTH.farthest)) continue;
      if (piece.delay > 0) {
        piece.delay--;
        continue;
      }
      if (!piece.sim.update(seconds, piece.wind, piece.framePosition, { source: piece.restNormal, target: piece.frameNormal })) continue;
      writeBack(piece);
      updated++;
      this.changed = true;
    }
    this.stats.updated = updated;
    this.stats.ms = performance.now() - started;
  }
}

/** 열 우선 4×4의 점 변환 (아핀) */
function applyPoint(m: ArrayLike<number>, x: number, y: number, z: number): Vec3 {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

/** 열 우선 3×3으로 법선을 옮기고 정규화한다 */
function applyNormal(m: ArrayLike<number>, x: number, y: number, z: number): Vec3 {
  const ox = m[0] * x + m[3] * y + m[6] * z;
  const oy = m[1] * x + m[4] * y + m[7] * z;
  const oz = m[2] * x + m[5] * y + m[8] * z;
  const len = Math.hypot(ox, oy, oz) || 1;
  return [ox / len, oy / len, oz / len];
}

/** 4×4의 위 3×3 (열 우선 9) */
function upper3(m: ArrayLike<number>): Float64Array {
  return Float64Array.from([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}

/** 3×3 곱 a · b (열 우선) */
function multiply3(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const out = new Float64Array(9);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      out[col * 3 + row] = a[row] * b[col * 3] + a[3 + row] * b[col * 3 + 1] + a[6 + row] * b[col * 3 + 2];
    }
  }
  return out;
}

/** 4×4 월드 행렬의 법선 행렬: 위 3×3의 역전치 (three `Matrix3.getNormalMatrix`) */
function normalMatrixOf(m: ArrayLike<number>): Float64Array {
  const [a, b, c, d, e, f, g, h, i] = upper3(m);
  // 열 우선 [a d g; b e h; c f i]
  const det = a * (e * i - h * f) - d * (b * i - h * c) + g * (b * f - e * c);
  const inv = det === 0 ? 0 : 1 / det;
  // 역행렬의 전치 = 여인수 행렬 / det
  return Float64Array.from([
    (e * i - f * h) * inv,
    (g * f - d * i) * inv,
    (d * h - g * e) * inv,
    (h * c - b * i) * inv,
    (a * i - g * c) * inv,
    (g * b - a * h) * inv,
    (b * f - e * c) * inv,
    (d * c - a * f) * inv,
    (a * e - d * b) * inv,
  ]);
}

/** 천 틀 자리·법선을 메시 속성으로 되돌려 쓴다 */
function writeBack(piece: ClothPiece): void {
  const m = piece.toMesh;
  const r = piece.normalToMesh;
  const src = piece.framePosition;
  const srcN = piece.frameNormal;
  const pos = piece.surface.positions;
  const nor = piece.surface.normals;
  for (let k = 0; k < pos.length; k += 3) {
    const x = src[k];
    const y = src[k + 1];
    const z = src[k + 2];
    pos[k] = m[0] * x + m[4] * y + m[8] * z + m[12];
    pos[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    pos[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = srcN[k];
    const ny = srcN[k + 1];
    const nz = srcN[k + 2];
    const ox = r[0] * nx + r[3] * ny + r[6] * nz;
    const oy = r[1] * nx + r[4] * ny + r[7] * nz;
    const oz = r[2] * nx + r[5] * ny + r[8] * nz;
    const len = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
    nor[k] = ox / len;
    nor[k + 1] = oy / len;
    nor[k + 2] = oz / len;
  }
  piece.surface.written();
}

/**
 * 카메라가 보는 쪽에 구가 조금이라도 드는지. 화면 비율을 몰라 세로 시야각을 넓은 화면(가로 2.4배)까지 덮는 원뿔로 본다.
 * `farthest`보다 먼 구는 보이지 않는 것으로 친다.
 */
export function inView(camera: CameraView, center: Vec3, radius: number, farthest = Number.POSITIVE_INFINITY): boolean {
  const [px, py, pz] = camera.position;
  const [tx, ty, tz] = camera.target;
  let fx = tx - px;
  let fy = ty - py;
  let fz = tz - pz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const cx = center[0] - px;
  const cy = center[1] - py;
  const cz = center[2] - pz;
  const distance = Math.hypot(cx, cy, cz);
  if (distance <= radius) return true;
  if (distance - radius > farthest) return false;
  const angle = Math.acos(Math.max(-1, Math.min(1, (cx * fx + cy * fy + cz * fz) / distance)));
  const half = Math.min(Math.PI / 2, Math.atan(Math.tan(camera.fovY / 2) * 2.4));
  return angle - Math.asin(Math.min(1, radius / distance)) <= half;
}
