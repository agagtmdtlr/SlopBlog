import { describe, expect, it } from 'vitest';
import { OrbitCamera } from './orbitCamera';
import { dot, normalize, sub } from '../math/math';

const settle = (camera: OrbitCamera) => {
  for (let i = 0; i < 200; i++) camera.update(1 / 60);
};

describe('도는 카메라', () => {
  it('yaw 0이면 +Z 쪽, 끌면 목표 거리를 지키며 돈다', () => {
    const camera = new OrbitCamera({ target: [0, 1, 0], distance: 4, pitch: 0.2 });
    expect(camera.position[2]).toBeGreaterThan(3.8);
    camera.drag(-200, 0);
    settle(camera);
    expect(camera.yaw).toBeCloseTo(1.2, 3);
    expect(camera.position[0]).toBeGreaterThan(3);
    expect(Math.hypot(...sub(camera.position, [0, 1, 0]))).toBeCloseTo(4, 5);
  });

  it('turn은 좌우 목표 각에 더하고, 끌기와 겹쳐도 함께 쌓인다', () => {
    const camera = new OrbitCamera({ yaw: 0.5 });
    camera.turn(0.3);
    camera.drag(-50, 0);
    settle(camera);
    expect(camera.yaw).toBeCloseTo(0.5 + 0.3 + 50 * camera.settings.dragSensitivity, 4);
  });

  it('위아래 각과 거리는 범위를 넘지 않는다', () => {
    const camera = new OrbitCamera({ distance: 4, minDistance: 2, maxDistance: 6 });
    camera.drag(0, 1e5);
    camera.zoom(1e5);
    settle(camera);
    expect(camera.pitch).toBeCloseTo(camera.settings.maxPitch, 5);
    expect(camera.distance).toBeCloseTo(6, 5);
    camera.drag(0, -1e5);
    camera.zoom(-1e5);
    settle(camera);
    expect(camera.pitch).toBeCloseTo(camera.settings.minPitch, 5);
    expect(camera.distance).toBeCloseTo(2, 5);
  });

  it('화면 가운데의 시선은 목표를 향하고 오른쪽 점은 화면 오른쪽으로 벌어진다', () => {
    const camera = new OrbitCamera({ target: [0, 1, 0], distance: 4 });
    const center = camera.ray(0, 0, 40, 1.6);
    expect(dot(center, normalize(sub([0, 1, 0], camera.position)))).toBeCloseTo(1, 6);
    expect(camera.ray(1, 0, 40, 1.6)[0]).toBeGreaterThan(0.3);
    expect(camera.ray(0, 1, 40, 1.6)[1]).toBeGreaterThan(center[1]);
  });
});
