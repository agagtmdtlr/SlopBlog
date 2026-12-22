import { describe, expect, it } from 'vitest';
import { Vector3, type Vec3 } from '../../../../../lib/math';
import { HomeCamera, shakeCamera, type HandheldCameraParams } from './homeCamera';

const PARAMS: HandheldCameraParams = { amount: 1, speed: 1, roll: 1, breath: 1, drift: 1, follow: 1, overscan: 0.04 };

/**
 * 예전 three 길 `handheldView`의 `holdCamera`(rest.quaternion × Euler(pitch, yaw, roll, 'YXZ'), 자리는 보는 쪽으로 push)가
 * 아래 시험의 자리·바라보는 점·위쪽·자세로 낸 값 (WebGPU 포팅 8e에 three를 지우기 전 기록)
 */
const THREE_SHAKE = {
  position: [0.3997724979373755, -3.097421643290256, 2.1984833195825035],
  look: [-0.09552299736003789, 0.8511489553679759, -0.5161596775721228],
  up: [-0.02458567984993206, 0.516355292545619, 0.8560214694775155],
} as const;

describe('gpu 길 손에 든 카메라', () => {
  it('구도 돌림이 three 길(Euler YXZ)과 같다', () => {
    const position: Vec3 = [0.4, -3.1, 2.2];
    const target: Vec3 = [0.1, 0.3, 0.2];
    const up: Vec3 = [0, 0.3, 0.95];
    const pose = { yaw: 0.02, pitch: -0.013, roll: 0.006, push: 0.003 };
    const ours = shakeCamera(position, target, up, pose);
    const three = { position: new Vector3(...THREE_SHAKE.position), look: new Vector3(...THREE_SHAKE.look), up: new Vector3(...THREE_SHAKE.up) };
    const look = new Vector3(...ours.target).sub(new Vector3(...ours.position)).normalize();
    expect(new Vector3(...ours.position).distanceTo(three.position)).toBeLessThan(1e-9);
    expect(look.distanceTo(three.look)).toBeLessThan(1e-9);
    expect(new Vector3(...ours.up).distanceTo(three.up)).toBeLessThan(1e-9);
    expect(new Vector3(...ours.target).distanceTo(new Vector3(...ours.position))).toBeCloseTo(new Vector3(...target).distanceTo(new Vector3(...position)), 9);
  });

  it('움직임 줄이기면 구도 그대로, 확대도 없다', () => {
    const camera = new HomeCamera(true);
    camera.aim(1, 1, PARAMS);
    camera.step(12.3, 0.016, PARAMS);
    const main = { position: [1, -4, 2], target: [0, 0, 0], fovY: 40 } as never;
    const view = camera.view(main, [0, 0, 1], PARAMS);
    expect(view.position).toEqual([1, -4, 2]);
    expect(view.fovY).toBeCloseTo((40 * Math.PI) / 180, 9);
  });

  it('포인터 쪽으로 천천히 고개를 돌린다', () => {
    const camera = new HomeCamera(false);
    const main = { position: [0, -4, 0], target: [0, 0, 0], fovY: 40 } as never;
    const calm = { ...PARAMS, amount: 0, breath: 0, drift: 0, roll: 0 };
    camera.aim(1, 0, calm);
    for (let i = 0; i < 300; i++) camera.step(0, 1 / 60, calm);
    const view = camera.view(main, [0, 0, 1], calm);
    // 오른쪽(+x)을 가리키면 오른쪽으로 돈다
    expect(view.target[0]).toBeGreaterThan(0);
  });
});
