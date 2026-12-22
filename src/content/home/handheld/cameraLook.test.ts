import { describe, expect, it } from 'vitest';
import { CAMERA_LOOK, aimLook, createCameraLook, dragLook, horizontalFov, stepLook } from './cameraLook';

describe('메인 카메라 둘러보기 (cameraLook)', () => {
  it('오른쪽으로 끌면 왼쪽을, 아래로 끌면 위를 본다 (장면이 손가락을 따라간다)', () => {
    const start = { yaw: -0.2, pitch: -0.1 };
    const moved = dragLook(start, 20, 10, 400);
    expect(moved.yaw).toBeCloseTo(-0.2 + 20 / 400);
    expect(moved.pitch).toBeCloseTo(-0.1 + 10 / 400);
  });

  it('범위 밖으로는 돌지 않는다 (오른쪽이 왼쪽보다 넓다, 침대 쪽)', () => {
    const far = dragLook({ yaw: 0, pitch: 0 }, -1e5, 1e5, 400);
    expect(far.yaw).toBe(CAMERA_LOOK.yaw[0]);
    expect(far.pitch).toBe(CAMERA_LOOK.pitch[1]);
    const other = dragLook({ yaw: 0, pitch: 0 }, 1e5, -1e5, 400);
    expect(other.yaw).toBe(CAMERA_LOOK.yaw[1]);
    expect(other.pitch).toBe(CAMERA_LOOK.pitch[0]);
    expect(-CAMERA_LOOK.yaw[0]).toBeGreaterThan(CAMERA_LOOK.yaw[1]);
  });

  it('용수철로 목표에 다다르면 멈춘 것으로 알린다', () => {
    const look = createCameraLook();
    aimLook(look, { yaw: -0.5, pitch: -0.2 }, false);
    expect(stepLook(look, 1 / 60)).toBe(true);
    for (let i = 0; i < 600; i++) stepLook(look, 1 / 60);
    expect(look.yaw.x).toBe(-0.5);
    expect(look.pitch.x).toBe(-0.2);
    expect(stepLook(look, 1 / 60)).toBe(false);
  });

  it('움직임 줄이기면 바로 그 각으로 간다', () => {
    const look = createCameraLook();
    aimLook(look, { yaw: -0.3, pitch: 0.01 }, true);
    expect(look.yaw.x).toBe(-0.3);
    expect(look.pitch.x).toBe(0.01);
  });

  it('가로 시야는 4:3에서 세로보다 넓다', () => {
    const fovY = (39 * Math.PI) / 180;
    expect(horizontalFov(fovY, 4 / 3)).toBeGreaterThan(fovY);
  });
});
