import { describe, expect, it } from 'vitest';
import { createTvPartGeometries } from './tvGraphics';
import { createTvParts } from './tvParts';

describe('텔레비전 부품 (three 없는 판)', () => {
  it('three판과 같은 꼭짓점 자리·법선을 같은 차례로 짓는다', () => {
    for (const legs of [true, false]) {
      const ours = createTvParts({ legs });
      const theirs = createTvPartGeometries({ legs });
      for (const part of ['wood', 'trim', 'dark', 'screen'] as const) {
        for (const name of ['position', 'normal'] as const) {
          const a = ours[part].attribute(name);
          const b = theirs[part].getAttribute(name);
          expect(a.count, `${part} ${name}`).toBe(b.count);
          for (let i = 0; i < b.count; i++) for (let c = 0; c < 3; c++) expect(a.get(i, c)).toBeCloseTo(b.getComponent(i, c), 5);
        }
        expect(ours[part].index).toBeNull();
        expect(ours[part].hasAttribute('uv')).toBe(false);
      }
    }
  });
});
