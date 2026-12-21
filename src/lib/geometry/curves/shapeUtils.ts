/** 2차원 윤곽 도우미: 넓이·감김 방향·삼각형 나누기 (three.js `ShapeUtils`와 같은 식, MIT, 결정 N5). GPU와 DOM에 의존하지 않는다. */
import type { Vector2 } from '../../math/vector';
import earcut from './earcut';

/** 부호 있는 넓이 (반시계면 양수) */
export function contourArea(contour: readonly Vector2[]): number {
  const n = contour.length;
  let a = 0;
  for (let p = n - 1, q = 0; q < n; p = q++) a += contour[p].x * contour[q].y - contour[q].x * contour[p].y;
  return a * 0.5;
}

export const isClockWise = (points: readonly Vector2[]): boolean => contourArea(points) < 0;

/** 끝점이 처음과 같으면 뺀다 (제자리에서) */
function removeDuplicateEnd(points: Vector2[]): void {
  const l = points.length;
  if (l > 2 && points[l - 1].equals(points[0])) points.pop();
}

/** 윤곽과 구멍을 삼각형 색인 `[a, b, c]` 목록으로. 색인은 윤곽 뒤에 구멍들을 이은 차례다 */
export function triangulateShape(contour: Vector2[], holes: Vector2[][]): [number, number, number][] {
  const vertices: number[] = [];
  const holeIndices: number[] = [];
  removeDuplicateEnd(contour);
  for (const p of contour) vertices.push(p.x, p.y);
  let holeIndex = contour.length;
  holes.forEach(removeDuplicateEnd);
  for (const hole of holes) {
    holeIndices.push(holeIndex);
    holeIndex += hole.length;
    for (const p of hole) vertices.push(p.x, p.y);
  }
  const triangles: number[] = earcut(vertices, holeIndices);
  const faces: [number, number, number][] = [];
  for (let i = 0; i < triangles.length; i += 3) faces.push([triangles[i], triangles[i + 1], triangles[i + 2]]);
  return faces;
}
