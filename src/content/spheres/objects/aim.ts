import { add, cross, normalize, scale, sub, type Vec3 } from '../../../lib/math/math';
import type { CameraView } from '../../../runtime/frame';

/** 화면의 한 점(정규 장치 좌표, 가운데 0·오른쪽 위 +1)으로 카메라에서 나가는 단위 방향 */
export function aimDirection(camera: CameraView, x: number, y: number, aspect: number): Vec3 {
  const forward = normalize(sub(camera.target, camera.position));
  const right = normalize(cross(forward, camera.up));
  const up = cross(right, forward);
  const half = Math.tan(camera.fovY / 2);
  return normalize(add(forward, add(scale(right, x * half * aspect), scale(up, y * half))));
}

/**
 * 광선이 처음 닿는 개체(감싸는 구)까지의 거리. `limit`보다 멀거나 닿지 않으면 `null`. 카메라를 감싼 개체는 그리지 않으므로 넘긴다.
 * 클릭할 때 한 번만 부르므로 격자를 쓰지 않고 모두 훑는다.
 * @param bounds 개체마다 (x, y, z, 반지름)
 */
export function nearestHit(bounds: Float32Array, count: number, eye: Vec3, direction: Vec3, limit: number): number | null {
  let best = limit;
  let found = false;
  for (let at = 0; at < count * 4; at += 4) {
    const r = bounds[at + 3];
    const x = bounds[at] - eye[0];
    const y = bounds[at + 1] - eye[1];
    const z = bounds[at + 2] - eye[2];
    const along = x * direction[0] + y * direction[1] + z * direction[2];
    if (along <= 0 || along - r > best) continue;
    const away = x * x + y * y + z * z;
    const gap = away - along * along;
    if (gap > r * r || away <= r * r) continue;
    const t = along - Math.sqrt(r * r - gap);
    if (t > best) continue;
    best = t;
    found = true;
  }
  return found ? best : null;
}
