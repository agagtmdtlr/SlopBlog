import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { CEILING_LIGHT, CEILING_LIGHT_CENTER } from './look/ceilingLight';
import { ROOM } from './look/room';
import { MAIN_CAMERA } from './cameraLayout';
import { POSE } from './layout';

describe('천장 등', () => {
  it('갓이 방 천장 안쪽에 있고 빛 자리는 갓 안이다', () => {
    const { x, y, radius, depth } = CEILING_LIGHT;
    expect(x - radius).toBeGreaterThan(ROOM.left);
    expect(x + radius).toBeLessThan(ROOM.right);
    expect(y - radius).toBeGreaterThan(ROOM.front);
    expect(y + radius).toBeLessThan(ROOM.back);
    expect(CEILING_LIGHT_CENTER.z).toBeLessThan(ROOM.ceiling);
    expect(CEILING_LIGHT_CENTER.z).toBeGreaterThan(ROOM.ceiling - depth);
  });

  it('메인 카메라(4:3)에는 보이지 않는다 (그리기 호출이 늘지 않는다)', () => {
    // 판(책상 좌표)을 기울인 월드로 옮긴다. 책상 윗면 높이(`floorZ`, 1mm 남짓)는 무시해도 된다.
    const plate = new Group();
    plate.rotation.x = -POSE.tiltX;
    plate.updateMatrixWorld();
    const camera = new PerspectiveCamera(MAIN_CAMERA.fovY, 4 / 3, 0.1, 400);
    camera.up.set(0, 0, 1).transformDirection(plate.matrixWorld);
    camera.position.set(...MAIN_CAMERA.position);
    camera.lookAt(...MAIN_CAMERA.target);
    camera.updateMatrixWorld();
    const { x, y, radius } = CEILING_LIGHT;
    for (const dx of [-radius, 0, radius]) {
      for (const dy of [-radius, 0, radius]) {
        for (const z of [ROOM.ceiling, ROOM.ceiling - 1]) {
          const ndc = new Vector3(x + dx, y + dy, z).applyMatrix4(plate.matrixWorld).project(camera);
          // 손떨림 여유를 두고 화면 위쪽 밖
          expect(ndc.y).toBeGreaterThan(1.2);
        }
      }
    }
  });
});
