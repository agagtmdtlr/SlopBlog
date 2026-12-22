import { makeIndex, type Geometry, type IndexArray } from './geometry';

/**
 * 삼각형 지오메트리의 모든 변을 `line-list` 색인으로 (편집기 와이어 렌더 모드, three 재질 `wireframe`과 같은 선).
 * 두 삼각형이 나눠 갖는 변은 한 번만 낸다. 색인이 없으면 꼭짓점 차례로 삼각형을 읽는다. 삼각형이 아니면 빈 색인이다.
 */
export function wireframeIndex(geometry: Geometry): IndexArray {
  if (geometry.topology !== 'triangle-list') return makeIndex([], geometry.vertexCount);
  const index = geometry.index;
  const count = index ? index.length : geometry.vertexCount;
  const seen = new Set<number>();
  const lines: number[] = [];
  const vertices = geometry.vertexCount;
  const add = (a: number, b: number) => {
    const key = a < b ? a * vertices + b : b * vertices + a;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(a, b);
  };
  for (let i = 0; i + 2 < count; i += 3) {
    const a = index ? index[i] : i;
    const b = index ? index[i + 1] : i + 1;
    const c = index ? index[i + 2] : i + 2;
    add(a, b);
    add(b, c);
    add(c, a);
  }
  return makeIndex(lines, vertices);
}
