import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { atlasBox, atlasFace, type AtlasRect } from './atlasBox';

const ATLAS = { width: 512, height: 256 };

/** 정리 전 소품 파일들의 three판 판 (비교 기준) */
function threeFace(origin: Vector3, right: Vector3, up: Vector3, rect: AtlasRect): BufferGeometry {
  const b = origin.clone().add(right);
  const c = b.clone().add(up);
  const d = origin.clone().add(up);
  const u0 = rect.x / ATLAS.width;
  const u1 = (rect.x + rect.w) / ATLAS.width;
  const vTop = 1 - rect.y / ATLAS.height;
  const vBottom = 1 - (rect.y + rect.h) / ATLAS.height;
  const n = right.clone().cross(up).normalize();
  const corners = [origin, b, c, origin, c, d];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((p) => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(() => [n.x, n.y, n.z]), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([u0, vBottom, u1, vBottom, u1, vTop, u0, vBottom, u1, vTop, u0, vTop], 2));
  return geometry;
}

const arrays = (g: { getAttribute(n: string): { array: ArrayLike<number> } | undefined }) =>
  ['position', 'normal', 'uv'].map((n) => Array.from(g.getAttribute(n)!.array));

describe('아틀라스 판·상자 (three판과 비트까지 같다)', () => {
  const rect = { x: 8, y: 192, w: 160, h: 48 };

  it('판 하나', () => {
    const cases: [number[], number[], number[]][] = [
      [[0.013, -0.071, 0.2], [0.0731, 0, 0], [0, 0, 0.0123]],
      [[-0.5, 0.25, 0], [0, -0.33, 0], [0, 0, 0.017]],
      [[0.1, 0.2, 0.3], [0.07, 0.01, 0], [0, 0.02, 0.05]],
    ];
    for (const [o, r, u] of cases) {
      const ours = atlasFace(ATLAS, o as [number, number, number], r as [number, number, number], u as [number, number, number], rect);
      const theirs = threeFace(new Vector3(...o), new Vector3(...r), new Vector3(...u), rect);
      expect(arrays(ours)).toEqual(arrays(theirs));
    }
  });

  it('상자 여섯 면을 이은 것이 three mergeGeometries와 같다', () => {
    const [x0, x1, y0, y1, z0, z1] = [-0.041, 0.041, -0.013, 0.027, 0.004, 0.061];
    const [w, d, h] = [x1 - x0, y1 - y0, z1 - z0];
    const X = (s: number) => new Vector3(s, 0, 0);
    const Y = (s: number) => new Vector3(0, s, 0);
    const Z = (s: number) => new Vector3(0, 0, s);
    const theirs = mergeGeometries([
      threeFace(new Vector3(x0, y0, z1), X(w), Y(d), rect),
      threeFace(new Vector3(x0, y1, z0), X(w), Y(-d), rect),
      threeFace(new Vector3(x0, y0, z0), X(w), Z(h), rect),
      threeFace(new Vector3(x1, y1, z0), X(-w), Z(h), rect),
      threeFace(new Vector3(x0, y1, z0), Y(-d), Z(h), rect),
      threeFace(new Vector3(x1, y0, z0), Y(d), Z(h), rect),
    ]);
    const all = { top: rect, bottom: rect, front: rect, back: rect, left: rect, right: rect };
    expect(arrays(atlasBox(ATLAS, [x0, x1], [y0, y1], [z0, z1], all))).toEqual(arrays(theirs));
  });
});
