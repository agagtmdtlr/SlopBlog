import type { BufferGeometry } from 'three';
import { homeMaterial } from './homeMaterial';
import type { PbrMaterial } from './pbr';
import type { WearKind } from '../look/homeMaterial';
import { paletteMaps, paletteSpec, paletteUv, type PaletteMaps, type Swatch } from '../look/paletteAtlas';

export { paletteMaps, paletteSpec, paletteUv, type PaletteMaps, type Swatch } from '../look/paletteAtlas';

/** 팔레트 그림의 three 길 판 (아직 옮기지 않은 소품용. 옮긴 소품은 `look/paletteAtlas.ts`) */
export interface PaletteAtlas<K extends string> {
  /** 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
  uv(swatch: K): [number, number];
  /** 지오메트리의 모든 uv를 한 칸 가운데로 찍는다 (그 자리에서 고친다) */
  paint<G extends BufferGeometry>(geometry: G, swatch: K): G;
  /** `paint`와 같고, index가 있으면 index 없는 지오메트리로 바꿔 찍는다 (합치기 좋게, 옛 지오메트리는 버린다) */
  paintFlat(geometry: BufferGeometry, swatch: K): BufferGeometry;
  /** 색 그림과 거칠기·금속성 그림을 새로 그린다 */
  maps(): PaletteMaps;
}

export function paletteAtlas<K extends string>(palette: Readonly<Record<K, Swatch>>, grid: number): PaletteAtlas<K> {
  const uv = paletteUv(palette, grid);
  const paint = <G extends BufferGeometry>(geometry: G, swatch: K): G => {
    const [u, v] = uv(swatch);
    const attribute = geometry.attributes.uv;
    for (let i = 0; i < attribute.count; i++) attribute.setXY(i, u, v);
    return geometry;
  };
  return {
    uv,
    paint,
    paintFlat(geometry, swatch) {
      const flat = geometry.index ? geometry.toNonIndexed() : geometry;
      if (flat !== geometry) geometry.dispose();
      return paint(flat, swatch);
    },
    maps: () => paletteMaps(palette, grid),
  };
}

/** 팔레트 재질 (three 길) */
export function paletteMaterial(maps: PaletteMaps, wear: WearKind | undefined, roomBoost?: number): PbrMaterial {
  return homeMaterial(paletteSpec(maps, wear, roomBoost));
}
