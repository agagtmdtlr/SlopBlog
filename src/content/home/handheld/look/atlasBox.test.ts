import { describe, expect, it } from 'vitest';
import { atlasBox, atlasFace } from './atlasBox';
import REFERENCE from './atlasBox.reference.json';

const ATLAS = { width: 512, height: 256 };

/**
 * 정리 전 소품 파일들의 three판 판(`BufferGeometry` 판 하나, 상자는 three `mergeGeometries`)이 낸 값 (`atlasBox.reference.json`).
 * WebGPU 포팅 8e에 three를 지우기 전에 Float32 값을 9자리로 적었다: `Math.fround`로 되돌리면 비트까지 같다.
 */
const float32 = (arrays: readonly (readonly number[])[]) => arrays.map((a) => a.map((v) => Math.fround(v)));

const arrays = (g: { attribute(n: string): { array: ArrayLike<number> } }) => ['position', 'normal', 'uv'].map((n) => Array.from(g.attribute(n).array));

describe('아틀라스 판·상자 (three판과 비트까지 같다)', () => {
  const rect = { x: 8, y: 192, w: 160, h: 48 };

  it('판 하나', () => {
    const cases: [number[], number[], number[]][] = [
      [[0.013, -0.071, 0.2], [0.0731, 0, 0], [0, 0, 0.0123]],
      [[-0.5, 0.25, 0], [0, -0.33, 0], [0, 0, 0.017]],
      [[0.1, 0.2, 0.3], [0.07, 0.01, 0], [0, 0.02, 0.05]],
    ];
    cases.forEach(([o, r, u], i) => {
      const ours = atlasFace(ATLAS, o as [number, number, number], r as [number, number, number], u as [number, number, number], rect);
      expect(arrays(ours)).toEqual(float32(REFERENCE.faces[i]));
    });
  });

  it('상자 여섯 면을 이은 것이 three mergeGeometries와 같다', () => {
    const [x0, x1, y0, y1, z0, z1] = [-0.041, 0.041, -0.013, 0.027, 0.004, 0.061];
    const all = { top: rect, bottom: rect, front: rect, back: rect, left: rect, right: rect };
    expect(arrays(atlasBox(ATLAS, [x0, x1], [y0, y1], [z0, z1], all))).toEqual(float32(REFERENCE.box));
  });
});
