import { describe, expect, it } from 'vitest';
import { boxShape, groundShape, SHAPE_STRIDE, sphereShape, type Shape } from './shapes';

/** 삼각형마다 (b-a)×(c-a)가 꼭짓점 법선 쪽을 보면 앞면이 바깥이다 (반시계, gpu 길의 `cullMode: 'back'`) */
function facesOutward(shape: Shape): boolean {
  const v = shape.vertices;
  const at = (i: number, k: number) => v[i * SHAPE_STRIDE + k];
  for (let t = 0; t < shape.indices.length; t += 3) {
    const [a, b, c] = [shape.indices[t], shape.indices[t + 1], shape.indices[t + 2]];
    const e1 = [0, 1, 2].map((k) => at(b, k) - at(a, k));
    const e2 = [0, 1, 2].map((k) => at(c, k) - at(a, k));
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const normal = [0, 1, 2].map((k) => at(a, 3 + k) + at(b, 3 + k) + at(c, 3 + k));
    if (n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] <= 0) return false;
  }
  return true;
}

describe('gpu 길의 모양', () => {
  it('three 빌더와 꼭짓점·삼각형 수가 같다', () => {
    expect(boxShape().vertices.length / SHAPE_STRIDE).toBe(24);
    expect(boxShape().indices.length).toBe(36);
    // SphereGeometry(1, 24, 16): (24+1)×(16+1) 꼭짓점, 극 두 줄은 삼각형 하나씩
    expect(sphereShape().vertices.length / SHAPE_STRIDE).toBe(25 * 17);
    expect(sphereShape().indices.length / 3).toBe(24 * 16 * 2 - 24 * 2);
  });

  it('앞면이 모두 바깥을 본다', () => {
    expect(facesOutward(boxShape(2))).toBe(true);
    expect(facesOutward(sphereShape(1.5))).toBe(true);
    expect(facesOutward(groundShape(80))).toBe(true);
  });

  it('상자는 한 변 크기 안에 있다', () => {
    const v = boxShape(2).vertices;
    for (let i = 0; i < v.length; i += SHAPE_STRIDE) for (let k = 0; k < 3; k++) expect(Math.abs(v[i + k])).toBeCloseTo(1, 6);
  });
});
