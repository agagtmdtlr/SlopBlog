import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../../../lib/math';
import { HomeCamera, shakeCamera, type HandheldCameraParams } from './homeCamera';

const PARAMS: HandheldCameraParams = { amount: 1, speed: 1, roll: 1, breath: 1, drift: 1, follow: 1, overscan: 0.04 };

/** three 길 `handheldView`의 `holdCamera`: rest.quaternion × Euler(pitch, yaw, roll, 'YXZ'), 자리는 보는 쪽으로 push */
function threeShake(position: Vec3, target: Vec3, up: Vec3, pose: { yaw: number; pitch: number; roll: number; push: number }) {
  const rest = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new Vector3(...position), new Vector3(...target), new Vector3(...up)));
  const turned = rest.clone().multiply(new Quaternion().setFromEuler(new Euler(pose.pitch, pose.yaw, pose.roll, 'YXZ')));
  const forward = new Vector3(0, 0, -1).applyQuaternion(rest);
  return {
    position: new Vector3(...position).addScaledVector(forward, pose.push),
    look: new Vector3(0, 0, -1).applyQuaternion(turned),
    up: new Vector3(0, 1, 0).applyQuaternion(turned),
  };
}

describe('gpu 길 손에 든 카메라', () => {
  it('구도 돌림이 three 길(Euler YXZ)과 같다', () => {
    const position: Vec3 = [0.4, -3.1, 2.2];
    const target: Vec3 = [0.1, 0.3, 0.2];
    const up: Vec3 = [0, 0.3, 0.95];
    const pose = { yaw: 0.02, pitch: -0.013, roll: 0.006, push: 0.003 };
    const ours = shakeCamera(position, target, up, pose);
    const three = threeShake(position, target, up, pose);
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
