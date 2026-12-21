/**
 * 수학 (docs/lib/math.md). 튜플 도우미(`math.ts`: `Vec3`·`Quat`·`Mat4`)와, 단계 2(docs/plans/webgpuPort.md)에서 three.js 대신 쓰려고 넓힌
 * 클래스들(`Vector2`·`Vector3`·`Matrix4`·`Euler`·`Color`·`Box3`·`Sphere`·`Ray`·`Frustum`). GPU와 DOM에 의존하지 않는다.
 */
export * from './math';
export { Vector2, Vector3 } from './vector';
export { Matrix4, quatFromRotationMatrix, type DepthRange } from './matrix4';
export { Euler, eulerFromQuat, type EulerOrder } from './euler';
export { Color, linearHex, srgbToLinear, linearToSrgb, type ColorSpace } from './color';
export { Box3, Sphere } from './bounds';
export { Ray, inverseViewProjection } from './ray';
export { Frustum, Containment } from './frustum';
export { createRandom } from './random';
