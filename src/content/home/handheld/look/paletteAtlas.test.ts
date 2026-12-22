import { describe, expect, it } from 'vitest';
import { paletteAtlas } from './paletteAtlas';

describe('paletteAtlas', () => {
  it('칸 가운데 uv: 왼쪽 위부터 채우고 위 줄이 v 1 쪽이다', () => {
    const swatch = { color: 0, roughness: 0, metal: 0 };
    const atlas = paletteAtlas({ a: swatch, b: swatch, c: swatch, d: swatch }, 2);
    expect(atlas.uv('a')).toEqual([0.25, 0.75]);
    expect(atlas.uv('b')).toEqual([0.75, 0.75]);
    expect(atlas.uv('c')).toEqual([0.25, 0.25]);
  });
});
