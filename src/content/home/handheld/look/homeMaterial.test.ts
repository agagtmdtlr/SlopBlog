import { describe, expect, it } from 'vitest';
import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { linearHex } from '../../../../lib/math/color';
import { HOME_METERS_PER_UNIT, homeMaterialSpec, wearKindFor } from './homeMaterial';

describe('소품 재질 값 묶음', () => {
  it('해진 느낌은 고른 묶음이 먼저이고, 없으면 표면 무늬로 고른다', () => {
    expect(wearKindFor(SURFACE_KINDS.plastic)).toBe('plasticMatte');
    expect(wearKindFor(SURFACE_KINDS.metal, 'painted')).toBe('painted');
    expect(wearKindFor(-1)).toBeUndefined();
    expect(wearKindFor(undefined)).toBeUndefined();
  });

  it('색은 선형 > 16진 sRGB > 기본값 차례이고, 잣대는 기본 9cm다', () => {
    expect(homeMaterialSpec({ color: [0.1, 0.2, 0.3], srgb: 0xffffff }).baseColor).toEqual([0.1, 0.2, 0.3]);
    expect(homeMaterialSpec({ srgb: 0x804020 }).baseColor).toEqual(linearHex(0x804020));
    expect(homeMaterialSpec({}, [0.5, 0.5, 0.5]).baseColor).toEqual([0.5, 0.5, 0.5]);
    expect(homeMaterialSpec({}).metersPerUnit).toBe(HOME_METERS_PER_UNIT);
    expect(homeMaterialSpec({ metersPerUnit: 1 }).metersPerUnit).toBe(1);
  });

  it('묶음에 얹은 값(`extra`)은 그대로 두고, 무늬로 고른 묶음은 이름으로 남긴다', () => {
    const curtain = homeMaterialSpec({ wear: { kind: 'fabric', extra: { uvScale: 2 } } });
    expect(curtain.wear).toEqual({ kind: 'fabric', extra: { uvScale: 2 } });
    expect(homeMaterialSpec({ surface: SURFACE_KINDS.glass }).wear).toBe('glass');
  });
});
