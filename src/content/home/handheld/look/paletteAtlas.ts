import type { Geometry } from '../../../../lib/geometry';
import type { Material } from '../../../../lib/scene';
import type { ImageTexture, TextureColorSpace } from '../../../../lib/texture';
import { newCanvas } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import type { HomeMaterialSpec, WearKind } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';

/** 팔레트 칸 하나: sRGB 색(16진), 거칠기, 금속성 */
export interface Swatch {
  readonly color: number;
  readonly roughness: number;
  readonly metal: number;
}

/** 팔레트의 색 그림과 거칠기·금속성 그림 (glTF 규약: 초록 거칠기, 파랑 금속성) */
export interface PaletteMaps {
  readonly map: ImageTexture;
  readonly metalRoughMap: ImageTexture;
}

export interface PaletteAtlas<K extends string> {
  /** 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
  uv(swatch: K): [number, number];
  /** 지오메트리의 모든 uv를 한 칸 가운데로 찍는다 (그 자리에서 고친다) */
  paint(geometry: Geometry, swatch: K): Geometry;
  /** `paint`와 같고, 색인이 있으면 색인 없는 지오메트리로 바꿔 찍는다 (합치기 좋게) */
  paintFlat(geometry: Geometry, swatch: K): Geometry;
  /** 색 그림과 거칠기·금속성 그림을 새로 그린다 */
  maps(): PaletteMaps;
}

/**
 * 팔레트 그림 한 장 (`grid` × `grid` 칸, 칸 하나가 픽셀 하나). 부품마다 색을 바꾸지 않고 uv를 칸 가운데로 찍어
 * 소품 하나를 메시 하나로 그린다. 칸끼리 섞이지 않게 가장 가까운 픽셀로 읽는다. three 길도 같은 그림(`drawPalette`)을 쓴다.
 */
export function paletteAtlas<K extends string>(palette: Readonly<Record<K, Swatch>>, grid: number): PaletteAtlas<K> {
  const uv = paletteUv(palette, grid);
  const paint = (geometry: Geometry, swatch: K): Geometry => {
    const [u, v] = uv(swatch);
    const attribute = geometry.attribute('uv');
    for (let i = 0; i < attribute.count; i++) {
      attribute.set(i, 0, u);
      attribute.set(i, 1, v);
    }
    attribute.markChanged();
    return geometry;
  };
  return {
    uv,
    paint,
    paintFlat: (geometry, swatch) => paint(geometry.index ? geometry.toNonIndexed() : geometry, swatch),
    maps: () => paletteMaps(palette, grid),
  };
}

/** 칸 가운데의 uv를 내는 함수 */
export function paletteUv<K extends string>(palette: Readonly<Record<K, Swatch>>, grid: number): (swatch: K) => [number, number] {
  const swatches = Object.keys(palette) as K[];
  return (swatch) => {
    const i = swatches.indexOf(swatch);
    return [((i % grid) + 0.5) / grid, 1 - (Math.floor(i / grid) + 0.5) / grid];
  };
}

/** 색 그림과 거칠기·금속성 그림 */
export function paletteMaps<K extends string>(palette: Readonly<Record<K, Swatch>>, grid: number): PaletteMaps {
  const swatches = Object.keys(palette) as K[];
  const draw = (pixel: (swatch: Swatch) => string, colorSpace: TextureColorSpace): ImageTexture => {
    const canvas = newCanvas(grid);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      swatches.forEach((name, i) => {
        ctx.fillStyle = pixel(palette[name]);
        ctx.fillRect(i % grid, Math.floor(i / grid), 1, 1);
      });
    }
    return canvasImage(canvas, { colorSpace, pixelated: true });
  };
  return {
    map: draw((s) => `#${s.color.toString(16).padStart(6, '0')}`, 'srgb'),
    metalRoughMap: draw((s) => `rgb(0, ${Math.round(s.roughness * 255)}, ${Math.round(s.metal * 255)})`, 'linear'),
  };
}

/** 팔레트 그림을 쓰는 재질 값 묶음: 색·거칠기·금속성은 그림이 정하고, 해진 느낌과 방 빛 세기만 소품마다 다르다 */
export function paletteSpec(maps: PaletteMaps, wear: WearKind | undefined, roomBoost?: number): HomeMaterialSpec {
  return { baseColor: [1, 1, 1], roughness: 1, metallic: 1, metersPerUnit: 0.09, map: maps.map, metalRoughMap: maps.metalRoughMap, wear, roomBoost };
}

/** 팔레트 scene 재질 */
export function paletteSceneMaterial(maps: PaletteMaps, wear: WearKind | undefined, roomBoost?: number): Material {
  return homeSceneMaterial(paletteSpec(maps, wear, roomBoost));
}
