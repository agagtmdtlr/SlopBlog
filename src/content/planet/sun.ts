import type { Vec3 } from '../../lib/math/math';

/**
 * 행성 축(+Y) 둘레로 `angle`만큼 돈 해 방향 (docs/content/planet.md "도는 해"). 높이(위도)는 그대로다.
 * 가만히 두면 카메라가 도는 쪽과 반대로 돌아, 화면에서 밝은 곳이 옮겨 가는 것이 잘 보인다. GPU와 DOM에 의존하지 않는다.
 */
export function sunAround([x, y, z]: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c * x - s * z, y, s * x + c * z];
}
