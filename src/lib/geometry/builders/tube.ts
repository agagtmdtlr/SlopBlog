/**
 * 관: 3차원 곡선을 따라 원을 감는다 (three.js `TubeGeometry`와 같은 식, MIT, 결정 N5). 전선·케이블·고리에 쓴다.
 * 곡선은 길이로 고르게 나누고, 비틀림 적은 프레네 틀로 원을 놓는다. GPU와 DOM에 의존하지 않는다.
 */
import type { Geometry } from '../geometry';
import { GeometryWriter } from '../writer';
import type { Curve3 } from '../curves/curve';
import { Vector3 } from '../../math/vector';

export interface TubeOptions {
  tubularSegments?: number;
  radius?: number;
  radialSegments?: number;
  /** 닫힌 곡선이면 끝을 처음 원에 잇는다 */
  closed?: boolean;
}

export function tubeGeometry(path: Curve3, { tubularSegments = 64, radius = 1, radialSegments = 8, closed = false }: TubeOptions = {}): Geometry {
  const w = new GeometryWriter();
  const frames = path.computeFrenetFrames(tubularSegments, closed);
  const normal = new Vector3();
  let P = new Vector3();
  const segment = (i: number) => {
    P = path.getPointAt(i / tubularSegments, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v), cos = -Math.cos(v);
      normal.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
      // UV는 아래에서 고리·둘레 차례로 다시 쓴다 (three와 같은 값)
      w.vertex(P.x + radius * normal.x, P.y + radius * normal.y, P.z + radius * normal.z, normal.x, normal.y, normal.z, 0, 0);
    }
  };
  for (let i = 0; i < tubularSegments; i++) segment(i);
  segment(closed ? 0 : tubularSegments);
  w.uvs.length = 0;
  for (let i = 0; i <= tubularSegments; i++) for (let j = 0; j <= radialSegments; j++) w.uvs.push(i / tubularSegments, j / radialSegments);
  for (let j = 1; j <= tubularSegments; j++) {
    for (let i = 1; i <= radialSegments; i++) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1);
      const b = (radialSegments + 1) * j + (i - 1);
      const c = (radialSegments + 1) * j + i;
      const d = (radialSegments + 1) * (j - 1) + i;
      w.triangle(a, b, d);
      w.triangle(b, c, d);
    }
  }
  return w.finish('tube');
}
