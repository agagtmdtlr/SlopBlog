import { FlyCamera } from '../../../src/lib/camera/flyCamera';
import { OrbitCamera } from '../../../src/lib/camera/orbitCamera';
import type { CameraView } from '../../../src/runtime/frame';

/**
 * 콘텐츠가 들고 있는 카메라를 `view`의 자리로 옮긴다. 돌려주는 시점만 바꾸면 콘텐츠가 제 카메라로 셈하는 것
 * (행성의 초점, 거리로 정하는 가까운 면)이 옛 자리에 남는다. 모르는 카메라면 두고 false.
 * 도는 카메라는 자리만 맞춘다: 보는 곳은 늘 제 가운데라 `--look`은 시점에서만 바뀐다.
 */
export function moveCamera(camera: unknown, { position: p, target }: CameraView): boolean {
  if (camera instanceof OrbitCamera) {
    const center = camera.settings.target;
    const [x, y, z] = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
    const distance = Math.hypot(x, y, z);
    if (distance === 0) return false;
    const place = { yaw: Math.atan2(x, z), pitch: Math.asin(y / distance), distance };
    // 따라갈 목표도 함께 옮겨야 다음 프레임에 옛 자리로 돌아가지 않는다
    Object.assign(camera, place, { goal: { ...place } });
    return true;
  }
  if (camera instanceof FlyCamera) {
    const [x, y, z] = [target[0] - p[0], target[1] - p[1], target[2] - p[2]];
    const distance = Math.hypot(x, y, z);
    if (distance === 0) return false;
    Object.assign(camera, { position: [...p], previous: [...p], yaw: Math.atan2(-x, -z), pitch: Math.asin(y / distance) });
    return true;
  }
  return false;
}
