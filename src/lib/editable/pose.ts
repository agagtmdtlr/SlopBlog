/**
 * 3D 자세 끌기 계산 (docs/content/scenes.md "오브젝트"). 편집기에서 만든 씬의 오브젝트는 월드 자리·3축 돌린 각·축마다 크기를
 * 수 아홉 `[x, y, z, rx, ry, rz, sx, sy, sz]`(돌린 각은 °, three.js `Euler`의 `XYZ` 차례)로 둔다.
 * 옮기기는 기즈모(`gizmo.ts`)를 월드 축으로 쓰고, 돌리기는 월드 축 셋의 고리, 크기는 제 축 셋의 손잡이다. three.js·DOM 없이 수만 다룬다.
 */
import type { Vec3 } from './pick';

/** 자세 값 (`lib/tuning`의 `PoseParam`) */
export type Pose = readonly number[];

export type PoseRingHandle = 'rx' | 'ry' | 'rz';
export type PoseScaleHandle = 'sx' | 'sy' | 'sz';

const DEG = Math.PI / 180;

/** 맞춤 (Shift): 옮기기 0.05, 돌리기 15°, 크기 0.05 */
export const POSE_SNAP = { move: 0.05, turn: 15, scale: 0.05 } as const;

type Quat = [number, number, number, number];

const quatMul = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

const axisQuat = (axis: Vec3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};

/** 돌린 각(°, XYZ 차례) → 사원수 (three.js `Quaternion.setFromEuler`와 같다) */
export function eulerQuat(rx: number, ry: number, rz: number): Quat {
  const [c1, c2, c3] = [Math.cos((rx * DEG) / 2), Math.cos((ry * DEG) / 2), Math.cos((rz * DEG) / 2)];
  const [s1, s2, s3] = [Math.sin((rx * DEG) / 2), Math.sin((ry * DEG) / 2), Math.sin((rz * DEG) / 2)];
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}

/** 사원수 → 돌림 행렬의 열 셋 (제 x·y·z 축의 월드 방향) */
function quatAxes([x, y, z, w]: Quat): [Vec3, Vec3, Vec3] {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}

/** 사원수 → 돌린 각(°, XYZ 차례, three.js `Euler.setFromRotationMatrix`와 같다) */
export function quatEuler(q: Quat): [number, number, number] {
  const [c0, c1, c2] = quatAxes(q);
  // 행렬 m(행, 열): m11 = c0[0], m12 = c1[0], m13 = c2[0], m22 = c1[1], m23 = c2[1], m32 = c1[2], m33 = c2[2], m21 = c0[1], m31 = c0[2]
  const m13 = Math.max(-1, Math.min(1, c2[0]));
  const ry = Math.asin(m13);
  let rx: number;
  let rz: number;
  if (Math.abs(m13) < 0.9999999) {
    rx = Math.atan2(-c2[1], c2[2]);
    rz = Math.atan2(-c1[0], c0[0]);
  } else {
    rx = Math.atan2(c1[2], c1[1]);
    rz = 0;
  }
  return [rx / DEG, ry / DEG, rz / DEG];
}

/** 자세의 제 축 셋 (월드 단위 벡터, 크기는 넣지 않는다) */
export const poseAxes = (pose: Pose): [Vec3, Vec3, Vec3] => quatAxes(eulerQuat(pose[3], pose[4], pose[5]));

/** 자세 → 월드 행렬 (열 우선 16개, 자리 × 돌림 × 크기) */
export function poseMatrix(pose: Pose): number[] {
  const [ax, ay, az] = poseAxes(pose);
  const [sx, sy, sz] = [pose[6], pose[7], pose[8]];
  return [ax[0] * sx, ax[1] * sx, ax[2] * sx, 0, ay[0] * sy, ay[1] * sy, ay[2] * sy, 0, az[0] * sz, az[1] * sz, az[2] * sz, 0, pose[0], pose[1], pose[2], 1];
}

const round = (v: number, step: number) => Math.round(v / step) * step;
/** 값 줄이기: 자리·크기 0.0001, 각 0.01° */
export const roundObjectPose = (pose: Pose): number[] => pose.map((v, i) => (i >= 3 && i < 6 ? Math.round(v * 100) / 100 : Math.round(v * 1e4) / 1e4) || 0);

/** 자리를 옮긴다 (월드 `delta`). `snap`이면 움직인 성분만 0.05 격자에 */
export function moveObjectPose(start: Pose, delta: Vec3, snap = false): number[] {
  const next = [...start];
  for (let i = 0; i < 3; i++) {
    if (delta[i] === 0) continue;
    next[i] = snap ? round(start[i] + delta[i], POSE_SNAP.move) : start[i] + delta[i];
  }
  return next;
}

/** 월드 축 둘레로 `angle`(rad, 오른손)만큼 더 돌린다. `snap`이면 돈 각을 15°에 맞춘다 */
export function rotateObjectPose(start: Pose, axis: Vec3, angle: number, snap = false): number[] {
  const turn = snap ? round(angle / DEG, POSE_SNAP.turn) * DEG : angle;
  const q = quatMul(axisQuat(axis, turn), eulerQuat(start[3], start[4], start[5]));
  const [rx, ry, rz] = quatEuler(q);
  return [start[0], start[1], start[2], rx, ry, rz, start[6], start[7], start[8]];
}

/** 크기를 `ratio`배 한다: 축 하나(0·1·2) 또는 모두(`'all'`). `snap`이면 0.05에 맞추고 0.05보다 작아지지 않는다 */
export function scaleObjectPose(start: Pose, axis: 0 | 1 | 2 | 'all', ratio: number, snap = false): number[] {
  const next = [...start];
  for (const i of axis === 'all' ? [0, 1, 2] : [axis]) {
    const value = start[6 + i] * ratio;
    next[6 + i] = snap ? Math.max(POSE_SNAP.scale, round(value, POSE_SNAP.scale)) : value;
  }
  return next;
}

/** 고리 하나의 월드 점 (축 둘레 반지름 `radius`, `segments`개, 처음 점을 끝에 다시 넣어 닫는다) */
export function ringPoints(center: Vec3, axis: Vec3, radius: number, segments = 48): Vec3[] {
  // 축에 수직인 두 방향
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(cross(axis, helper));
  const v = cross(axis, u);
  return Array.from({ length: segments + 1 }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    const [c, s] = [Math.cos(a) * radius, Math.sin(a) * radius];
    return [center[0] + u[0] * c + v[0] * s, center[1] + u[1] * c + v[1] * s, center[2] + u[2] * c + v[2] * s] as Vec3;
  });
}

const WORLD_AXES: readonly [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** 돌리기 고리 셋의 월드 모양 (월드 x·y·z 축 둘레). 고리는 끝을 이어 닫은 선이다 (면 손잡이가 아니다) */
export function poseRingShapes(pose: Pose, radius: number): { handle: PoseRingHandle; points: Vec3[]; closed: false }[] {
  const center: Vec3 = [pose[0], pose[1], pose[2]];
  return (['rx', 'ry', 'rz'] as const).map((handle, i) => ({ handle, points: ringPoints(center, WORLD_AXES[i], radius), closed: false as const }));
}

/** 고리 손잡이가 도는 월드 축 */
export const ringAxis = (handle: PoseRingHandle): Vec3 => WORLD_AXES[handle === 'rx' ? 0 : handle === 'ry' ? 1 : 2];

/** 크기 손잡이 셋의 월드 모양 (제 축을 따라 가운데에서 `reach`까지 선) */
export function poseScaleShapes(pose: Pose, reach: number): { handle: PoseScaleHandle; points: Vec3[]; closed: false }[] {
  const center: Vec3 = [pose[0], pose[1], pose[2]];
  return poseAxes(pose).map((axis, i) => ({
    handle: (['sx', 'sy', 'sz'] as const)[i],
    points: [center, [center[0] + axis[0] * reach, center[1] + axis[1] * reach, center[2] + axis[2] * reach] as Vec3],
    closed: false as const,
  }));
}

/** 크기 손잡이의 축 번호 */
export const scaleAxisOf = (handle: PoseScaleHandle): 0 | 1 | 2 => (handle === 'sx' ? 0 : handle === 'sy' ? 1 : 2);

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
