/**
 * gpu 길에서 그리는 모양 셋 (상자·공·바닥 판). three의 `BoxGeometry(1,1,1)`, `SphereGeometry(1, 24, 16)`, `PlaneGeometry`와 같은 꼴이다.
 * 꼭짓점은 자리 3 + 법선 3을 끼워 넣은 `Float32Array`(`SHAPE_STRIDE`), 삼각형은 앞면이 반시계(바깥에서 볼 때)인 `Uint16Array`다.
 * 단계 0판이다. 단계 2에서 공용 지오메트리(`lib/geometry`)로 옮긴다 (docs/plans/webgpuPort.md). GPU와 DOM에 의존하지 않는다.
 */
export interface Shape {
  readonly vertices: Float32Array;
  readonly indices: Uint16Array;
}

/** 꼭짓점 하나의 수 개수 (자리 xyz, 법선 xyz) */
export const SHAPE_STRIDE = 6;

/** 한 변 `size`인 상자. 면마다 꼭짓점 넷 (법선이 면마다 다르다) */
export function boxShape(size = 1): Shape {
  const h = size / 2;
  // 면: 법선과 그 면의 오른쪽(u)·위쪽(v) 방향. u × v = 법선이라 (u,v) 순서로 돌면 바깥에서 반시계다
  const faces: [number[], number[], number[]][] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const [n, u, v] of faces) {
    const base = vertices.length / SHAPE_STRIDE;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) vertices.push((n[k] + su * u[k] + sv * v[k]) * h);
      vertices.push(...n);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

/** 반지름 `radius`인 공. 경도 `widthSegments`, 위도 `heightSegments` 칸 (three `SphereGeometry`와 같은 격자) */
export function sphereShape(radius = 1, widthSegments = 24, heightSegments = 16): Shape {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= heightSegments; y++) {
    const theta = (y / heightSegments) * Math.PI;
    for (let x = 0; x <= widthSegments; x++) {
      const phi = (x / widthSegments) * Math.PI * 2;
      const n = [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
      vertices.push(n[0] * radius, n[1] * radius, n[2] * radius, ...n);
    }
  }
  const row = widthSegments + 1;
  for (let y = 0; y < heightSegments; y++) {
    for (let x = 0; x < widthSegments; x++) {
      const a = y * row + x + 1;
      const b = y * row + x;
      const c = (y + 1) * row + x;
      const d = (y + 1) * row + x + 1;
      if (y !== 0) indices.push(a, b, d);
      if (y !== heightSegments - 1) indices.push(b, c, d);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

/** 한 변 `size`인 바닥 판 (y = 0, 법선 +Y) */
export function groundShape(size: number): Shape {
  const h = size / 2;
  const vertices = new Float32Array([-h, 0, h, 0, 1, 0, h, 0, h, 0, 1, 0, h, 0, -h, 0, 1, 0, -h, 0, -h, 0, 1, 0]);
  return { vertices, indices: new Uint16Array([0, 1, 2, 0, 2, 3]) };
}
