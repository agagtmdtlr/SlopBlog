import type { CameraView } from '../../runtime/frame';
import { add, clamp, cross, normalize, scale, sub, type Vec3 } from '../math/math';

/** 도는 카메라 값. 씬마다 `OrbitCamera`의 인자로 바꾼다 */
export const ORBIT = {
  target: [0, 0, 0] as Vec3,
  distance: 5,
  minDistance: 2,
  maxDistance: 10,
  yaw: 0,
  pitch: 0.1,
  minPitch: 0.02,
  maxPitch: 1.2,
  /** 끈 픽셀마다 도는 각 (라디안) */
  dragSensitivity: 0.006,
  /** 바퀴 양(100이 한 칸)마다 거리의 로그가 바뀌는 양 */
  wheelSensitivity: 0.0012,
  /** 목표를 따라가는 빠르기 (1/초) */
  follow: 12,
};

export type OrbitSettings = typeof ORBIT;

/**
 * 한 점을 가운데 두고 도는 카메라. 끌면 돌고 바퀴로 다가간다. 위쪽은 늘 +Y이다.
 * 끈 만큼 목표 각을 바꾸고 화면은 부드럽게 따라간다. GPU와 DOM에 의존하지 않는다.
 */
export class OrbitCamera {
  readonly settings: OrbitSettings;
  /** 좌우 각. 0이면 +Z 쪽에서 본다(물체의 앞). +면 카메라가 +X 쪽으로 돈다 */
  yaw: number;
  pitch: number;
  distance: number;
  private goal: { yaw: number; pitch: number; distance: number };

  constructor(settings: Partial<OrbitSettings> = {}) {
    this.settings = { ...ORBIT, ...settings };
    const { yaw, pitch, distance } = this.settings;
    this.yaw = yaw;
    this.pitch = pitch;
    this.distance = distance;
    this.goal = { yaw, pitch, distance };
  }

  /** 오른쪽으로 끌면 물체가 오른쪽으로 돌아가 보인다 */
  drag(dx: number, dy: number): void {
    const s = this.settings;
    this.goal.yaw -= dx * s.dragSensitivity;
    this.goal.pitch = clamp(this.goal.pitch + dy * s.dragSensitivity, s.minPitch, s.maxPitch);
  }

  /** 좌우로 `yaw`(라디안)만큼 더 돈다 (가만히 두면 저절로 도는 구경 같은 것). +면 카메라가 +X 쪽으로 돈다 */
  turn(yaw: number): void {
    this.goal.yaw += yaw;
  }

  /** 바퀴를 아래로 굴리면 멀어진다 */
  zoom(wheel: number): void {
    const s = this.settings;
    this.goal.distance = clamp(this.goal.distance * Math.exp(wheel * s.wheelSensitivity), s.minDistance, s.maxDistance);
  }

  update(seconds: number): void {
    const t = 1 - Math.exp(-this.settings.follow * seconds);
    this.yaw += (this.goal.yaw - this.yaw) * t;
    this.pitch += (this.goal.pitch - this.pitch) * t;
    this.distance += (this.goal.distance - this.distance) * t;
  }

  get position(): Vec3 {
    const c = Math.cos(this.pitch);
    return add(this.settings.target, scale([Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c], this.distance));
  }

  view(fovDegrees: number, near: number, far: number): CameraView {
    return { position: this.position, target: this.settings.target, up: [0, 1, 0], fovY: (fovDegrees * Math.PI) / 180, near, far };
  }

  /** 화면의 한 점(정규 장치 좌표)을 지나는 시선의 방향 (단위 벡터) */
  ray(x: number, y: number, fovDegrees: number, aspect: number): Vec3 {
    const forward = normalize(sub(this.settings.target, this.position));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const half = Math.tan((fovDegrees * Math.PI) / 360);
    return normalize(add(forward, add(scale(right, x * half * aspect), scale(up, y * half))));
  }
}
