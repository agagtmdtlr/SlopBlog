import { Geometry } from '../geometry';

/**
 * 모서리 선: 이웃한 두 삼각형의 면 법선이 `thresholdAngle`(도)보다 더 꺾인 변과 짝 없는 변을 `line-list` 선분으로 낸다.
 * three `EdgesGeometry`와 같은 식·같은 차례다 (MIT, 결정 N5, `THIRD_PARTY.md`).
 */
export function edgesGeometry(geometry: Geometry, thresholdAngle = 1): Geometry {
  const precision = 10 ** 4;
  const thresholdDot = Math.cos((thresholdAngle * Math.PI) / 180);
  const position = geometry.attribute('position');
  const index = geometry.index;
  const count = index ? index.length : position.count;
  const point = (i: number): [number, number, number] => [position.get(i, 0), position.get(i, 1), position.get(i, 2)];
  const key = (p: readonly number[]) => `${Math.round(p[0] * precision)},${Math.round(p[1] * precision)},${Math.round(p[2] * precision)}`;
  const edges = new Map<string, { index0: number; index1: number; normal: [number, number, number] } | null>();
  const vertices: number[] = [];
  for (let i = 0; i < count; i += 3) {
    const ids = index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2];
    const tri = ids.map(point);
    const [a, b, c] = tri;
    // three Triangle.getNormal: (c - b) × (a - b), 정규화
    const u = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n);
    n = length > 0 ? [n[0] / length, n[1] / length, n[2] / length] : [0, 0, 0];
    const hashes = tri.map(key);
    if (hashes[0] === hashes[1] || hashes[1] === hashes[2] || hashes[2] === hashes[0]) continue;
    for (let j = 0; j < 3; j++) {
      const next = (j + 1) % 3;
      const hash = `${hashes[j]}_${hashes[next]}`;
      const reverse = `${hashes[next]}_${hashes[j]}`;
      const sibling = edges.get(reverse);
      if (sibling) {
        if (n[0] * sibling.normal[0] + n[1] * sibling.normal[1] + n[2] * sibling.normal[2] <= thresholdDot) vertices.push(...tri[j], ...tri[next]);
        edges.set(reverse, null);
      } else if (!edges.has(hash)) {
        edges.set(hash, { index0: ids[j], index1: ids[next], normal: n });
      }
    }
  }
  for (const edge of edges.values()) if (edge) vertices.push(...point(edge.index0), ...point(edge.index1));
  const out = new Geometry(geometry.label ? `${geometry.label} edges` : 'edges');
  out.setAttribute('position', new Float32Array(vertices), 3);
  out.topology = 'line-list';
  return out;
}
