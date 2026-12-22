import type { Vec3 } from '../../../../../lib/math';
import type { CameraView } from '../../../../../runtime/frame';
import { prefersReducedMotion } from '../../../canvasArt';
import type { MainCamera } from '../../cameraLayout';
import { aimLook, createCameraLook, stepLook, type CameraLook } from '../../cameraLook';
import { FOLLOW_SPRING, followTarget, idleShake, stepSpring, type ShakeParams, type ShakePose, type Spring } from '../../cameraShake';

/** 손에 든 카메라 튜닝 (`TUNED.handheldCamera`): 흔들림 값과 포인터 쪽 고개, 가장자리 여유 */
export interface HandheldCameraParams extends ShakeParams {
  readonly follow: number;
  readonly overscan: number;
}

/** 먼 면 */
const FAR = 400;

/**
 * gpu 길 메인 카메라: 지금 구도(튜닝 `camera`)에 은은한 손떨림·숨과 포인터 쪽 고개를 더한다.
 * 움직임 줄이기면 흔들지도 키우지도 않는다. 화면은 `overscan`만큼 당겨 흔들려도 가장자리가 비지 않게 한다.
 */
export class HomeCamera {
  private readonly follow: { yaw: Spring; pitch: Spring } = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 } };
  private goal = { yaw: 0, pitch: 0 };
  private pose: ShakePose = { yaw: 0, pitch: 0, roll: 0, push: 0 };
  /** 빈 곳을 끌어 돌린 고개 (`../../cameraLook.ts`, 손떨림과 따로 움직임 줄이기에서도 된다) */
  readonly look: CameraLook = createCameraLook();

  constructor(readonly still: boolean = prefersReducedMotion()) {}

  /** 둘러보기 목표 각 (`yaw` +는 왼쪽, `pitch` +는 위). 움직임 줄이기면 바로 그 각으로 */
  lookAt(goal: { readonly yaw: number; readonly pitch: number }): void {
    aimLook(this.look, goal, this.still);
  }

  /** 한 프레임 둘러보기 고개를 목표 쪽으로 (초). 아직 도는 중이면 true */
  stepLook(dt: number): boolean {
    return stepLook(this.look, dt);
  }

  /** 포인터가 있는 쪽(화면 −1~1, 위가 +)으로 고개를 돌릴 목표. 화면을 벗어나면 (0, 0) */
  aim(px: number, py: number, params: HandheldCameraParams): void {
    if (this.still) return;
    this.goal = followTarget(px, py, params.follow);
  }

  /** 한 프레임 (초): 고개 용수철을 목표 쪽으로, 손떨림을 그 시각으로 */
  step(seconds: number, dt: number, params: HandheldCameraParams): void {
    if (this.still) return;
    stepSpring(this.follow.yaw, this.goal.yaw, dt, FOLLOW_SPRING.frequency, FOLLOW_SPRING.damping);
    stepSpring(this.follow.pitch, this.goal.pitch, dt, FOLLOW_SPRING.frequency, FOLLOW_SPRING.damping);
    const idle = idleShake(seconds, params);
    this.pose = { yaw: idle.yaw + this.follow.yaw.x, pitch: idle.pitch + this.follow.pitch.x, roll: idle.roll, push: idle.push };
  }

  /** 지금 카메라 (위쪽 `up`은 책상 면 법선, three `zoom`은 세로 시야를 tan으로 나눈다) */
  view(main: MainCamera, up: Vec3, params: HandheldCameraParams): CameraView {
    const zoom = this.still ? 1 : 1 + params.overscan;
    const fov = (main.fovY * Math.PI) / 180;
    const looked = lookCamera([...main.position] as Vec3, [...main.target] as Vec3, up, this.look.yaw.x, this.look.pitch.x);
    const shaken = shakeCamera([...main.position] as Vec3, looked, up, this.pose);
    return { ...shaken, fovY: 2 * Math.atan(Math.tan(fov / 2) / zoom), near: 0.1, far: FAR };
  }
}

/**
 * 구도(자리·보는 곳·위)에 카메라 좌표의 돌림(three `Euler(pitch, yaw, roll, 'YXZ')`)과 보는 쪽으로 밀기를 더한다.
 * `rest.quaternion × Euler`로 돌리고 자리를 보는 쪽으로 `push`만큼 민다. 보는 곳까지의 거리는 그대로다.
 */
export function shakeCamera(position: Vec3, target: Vec3, up: Vec3, pose: ShakePose): { position: Vec3; target: Vec3; up: Vec3 } {
  const forward = unit(sub(target, position));
  const right = unit(cross(forward, up));
  const top = cross(right, forward);
  const distance = Math.hypot(...sub(target, position));
  // 카메라 좌표 축: x 오른쪽, y 위, z 뒤 (보는 쪽은 −z). R = Ry(yaw)·Rx(pitch)·Rz(roll)
  const rotate = (v: Vec3): Vec3 => ry(pose.yaw, rx(pose.pitch, rz(pose.roll, v)));
  const toWorld = ([x, y, z]: Vec3): Vec3 => [right[0] * x + top[0] * y - forward[0] * z, right[1] * x + top[1] * y - forward[1] * z, right[2] * x + top[2] * y - forward[2] * z];
  const moved: Vec3 = [position[0] + forward[0] * pose.push, position[1] + forward[1] * pose.push, position[2] + forward[2] * pose.push];
  const look = toWorld(rotate([0, 0, -1]));
  return { position: moved, target: [moved[0] + look[0] * distance, moved[1] + look[1] * distance, moved[2] + look[2] * distance], up: toWorld(rotate([0, 1, 0])) };
}

/**
 * 둘러보기: 카메라 자리에서 보는 곳을 `up`(책상 면 법선) 둘레로 `yaw`(+는 왼쪽), 그다음 카메라 가로축 둘레로 `pitch`(+는 위)만큼 돌린 새 보는 곳.
 * 좌우를 화면 위쪽이 아니라 책상 면 법선 둘레로 돌려 벽 세로선이 기울지 않는다. 보는 곳까지의 거리는 그대로다.
 */
export function lookCamera(position: Vec3, target: Vec3, up: Vec3, yaw: number, pitch: number): Vec3 {
  if (yaw === 0 && pitch === 0) return target;
  const offset = sub(target, position);
  const distance = Math.hypot(...offset);
  const axis = unit(up);
  let forward = rotateAbout(unit(offset), axis, yaw);
  const right = unit(cross(forward, axis));
  forward = rotateAbout(forward, right, pitch);
  return [position[0] + forward[0] * distance, position[1] + forward[1] * distance, position[2] + forward[2] * distance];
}

/** 단위 축 `axis` 둘레로 `angle`만큼 돌린 벡터 (로드리게스, 오른손 방향) */
function rotateAbout(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, v);
  const d = (axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) * (1 - c);
  return [v[0] * c + k[0] * s + axis[0] * d, v[1] * c + k[1] * s + axis[1] * d, v[2] * c + k[2] * s + axis[2] * d];
}

/** 창 전체의 포인터를 따라 카메라 고개를 돌린다. 돌려준 함수로 뗀다 */
export function followPointer(camera: HomeCamera, container: HTMLElement, params: () => HandheldCameraParams): () => void {
  const onPointer = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    camera.aim(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1), params());
  };
  const onLeave = () => camera.aim(0, 0, params());
  window.addEventListener('pointermove', onPointer);
  window.addEventListener('pointerdown', onPointer);
  document.documentElement.addEventListener('mouseleave', onLeave);
  window.addEventListener('blur', onLeave);
  return () => {
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('pointerdown', onPointer);
    document.documentElement.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('blur', onLeave);
  };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
const rx = (a: number, [x, y, z]: Vec3): Vec3 => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const ry = (a: number, [x, y, z]: Vec3): Vec3 => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rz = (a: number, [x, y, z]: Vec3): Vec3 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
