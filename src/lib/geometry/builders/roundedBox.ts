/**
 * 모서리를 둥글린 상자 (three.js 예제 `RoundedBoxGeometry`와 같은 식, MIT, 결정 N5). 색인 없는 지오메트리다.
 * 칸을 나눈 단위 상자의 꼭짓점을 모서리 구 위로 밀어 만든다. GPU와 DOM에 의존하지 않는다.
 */
import type { Geometry } from '../geometry';
import { Vector3 } from '../../math/vector';
import { boxGeometry } from './primitives';

export interface RoundedBoxOptions {
  width?: number;
  height?: number;
  depth?: number;
  /** 둥근 모서리 한쪽의 칸 수 */
  segments?: number;
  radius?: number;
}

type Axis = 'x' | 'y' | 'z';

const temp = new Vector3();

function arcUv(faceDir: Vector3, normal: Vector3, uvAxis: Axis, projectionAxis: Axis, radius: number, sideLength: number): number {
  const totalArc = (2 * Math.PI * radius) / 4;
  const centerLength = Math.max(sideLength - 2 * radius, 0);
  const halfArc = Math.PI / 4;
  temp.copy(normal);
  temp[projectionAxis] = 0;
  temp.normalize();
  const arcUvRatio = (0.5 * totalArc) / (totalArc + centerLength);
  const arcAngleRatio = 1.0 - temp.angleTo(faceDir) / halfArc;
  if (Math.sign(temp[uvAxis]) === 1) return arcAngleRatio * arcUvRatio;
  const lenUv = centerLength / (totalArc + centerLength);
  return lenUv + arcUvRatio + arcUvRatio * (1.0 - arcAngleRatio);
}

export function roundedBoxGeometry({ width = 1, height = 1, depth = 1, segments = 2, radius = 0.1 }: RoundedBoxOptions = {}): Geometry {
  const total = segments * 2 + 1;
  radius = Math.min(width / 2, height / 2, depth / 2, radius);
  const box = boxGeometry({ width: 1, height: 1, depth: 1, widthSegments: total, heightSegments: total, depthSegments: total });
  if (total === 1) {
    box.label = 'roundedBox';
    return box;
  }
  const geometry = box.toNonIndexed();
  geometry.label = 'roundedBox';
  const positions = geometry.attribute('position').array;
  const normals = geometry.attribute('normal').array;
  const uvs = geometry.attribute('uv').array;
  const position = new Vector3();
  const normal = new Vector3();
  const half = new Vector3(width, height, depth).divideScalar(2);
  half.set(half.x - radius, half.y - radius, half.z - radius);
  const faceTris = positions.length / 6;
  const faceDir = new Vector3();
  const halfSegment = 0.5 / total;
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    position.fromArray(positions, i);
    normal.copy(position);
    normal.x -= Math.sign(normal.x) * halfSegment;
    normal.y -= Math.sign(normal.y) * halfSegment;
    normal.z -= Math.sign(normal.z) * halfSegment;
    normal.normalize();
    positions[i] = half.x * Math.sign(position.x) + normal.x * radius;
    positions[i + 1] = half.y * Math.sign(position.y) + normal.y * radius;
    positions[i + 2] = half.z * Math.sign(position.z) + normal.z * radius;
    normals[i] = normal.x;
    normals[i + 1] = normal.y;
    normals[i + 2] = normal.z;
    switch (Math.floor(i / faceTris)) {
      case 0:
        faceDir.set(1, 0, 0);
        uvs[j] = arcUv(faceDir, normal, 'z', 'y', radius, depth);
        uvs[j + 1] = 1.0 - arcUv(faceDir, normal, 'y', 'z', radius, height);
        break;
      case 1:
        faceDir.set(-1, 0, 0);
        uvs[j] = 1.0 - arcUv(faceDir, normal, 'z', 'y', radius, depth);
        uvs[j + 1] = 1.0 - arcUv(faceDir, normal, 'y', 'z', radius, height);
        break;
      case 2:
        faceDir.set(0, 1, 0);
        uvs[j] = 1.0 - arcUv(faceDir, normal, 'x', 'z', radius, width);
        uvs[j + 1] = arcUv(faceDir, normal, 'z', 'x', radius, depth);
        break;
      case 3:
        faceDir.set(0, -1, 0);
        uvs[j] = 1.0 - arcUv(faceDir, normal, 'x', 'z', radius, width);
        uvs[j + 1] = 1.0 - arcUv(faceDir, normal, 'z', 'x', radius, depth);
        break;
      case 4:
        faceDir.set(0, 0, 1);
        uvs[j] = 1.0 - arcUv(faceDir, normal, 'x', 'y', radius, width);
        uvs[j + 1] = 1.0 - arcUv(faceDir, normal, 'y', 'x', radius, height);
        break;
      case 5:
        faceDir.set(0, 0, -1);
        uvs[j] = arcUv(faceDir, normal, 'x', 'y', radius, width);
        uvs[j + 1] = 1.0 - arcUv(faceDir, normal, 'y', 'x', radius, height);
        break;
    }
  }
  return geometry.markChanged();
}
