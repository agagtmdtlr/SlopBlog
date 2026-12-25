import { describe, expect, it } from 'vitest';
import { FlyCamera } from '../../../src/lib/camera/flyCamera.ts';
import { OrbitCamera } from '../../../src/lib/camera/orbitCamera.ts';
import { moveCamera } from './camera.ts';

const close = (actual, expected) => actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6));

describe('콘텐츠의 카메라 옮기기', () => {
  it('도는 카메라가 고른 자리에 서고, 다음 프레임에도 옛 자리로 돌아가지 않는다', () => {
    const camera = new OrbitCamera({ target: [1, 2, 3], distance: 8, yaw: 2 });
    const position = [-2, 3.5, 1];
    expect(moveCamera(camera, { position, target: [0, 0, 0] })).toBe(true);
    close(camera.position, position);
    camera.update(0.5);
    close(camera.position, position);
    expect(camera.distance).toBeCloseTo(Math.hypot(3, 1.5, 2), 6);
  });

  it('나는 카메라가 고른 자리에서 고른 곳을 본다', () => {
    const camera = new FlyCamera([0, 0, 50]);
    const view = { position: [4, 1, -2], target: [1, 3, 5] };
    expect(moveCamera(camera, view)).toBe(true);
    const length = Math.hypot(3, 2, 7);
    close(camera.look, [-3 / length, 2 / length, 7 / length]);
    close(camera.interpolated(0.3), view.position);
  });

  it('모르는 카메라는 건드리지 않는다', () => {
    const camera = { position: [0, 0, 0] };
    expect(moveCamera(camera, { position: [1, 1, 1], target: [0, 0, 0] })).toBe(false);
    expect(moveCamera(undefined, { position: [1, 1, 1], target: [0, 0, 0] })).toBe(false);
    expect(camera.position).toEqual([0, 0, 0]);
  });
});
