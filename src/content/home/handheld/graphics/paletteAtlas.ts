import type { BufferGeometry } from 'three';
import type { ImageTexture, TextureColorSpace } from '../../../../lib/texture';
import { canvasImage } from './canvasTexture';
import { homeMaterial } from './homeMaterial';
import type { PbrMaterial } from './pbr';
import type { HomeMaterialSpec, WearKind } from '../look/homeMaterial';
import { newCanvas } from '../../canvasArt';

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
  paint<G extends BufferGeometry>(geometry: G, swatch: K): G;
  /** `paint`와 같고, index가 있으면 index 없는 지오메트리로 바꿔 찍는다 (합치기 좋게, 옛 지오메트리는 버린다) */
  paintFlat(geometry: BufferGeometry, swatch: K): BufferGeometry;
  /** 색 그림과 거칠기·금속성 그림을 새로 그린다 */
  maps(): PaletteMaps;
}

/**
 * 팔레트 그림 한 장 (`grid` × `grid` 칸, 칸 하나가 픽셀 하나). 부품마다 색을 바꾸지 않고 uv를 칸 가운데로 찍어
 * 소품 하나를 메시 하나로 그린다. 칸끼리 섞이지 않게 가장 가까운 픽셀로 읽는다.
 */
export function paletteAtlas<K extends string>(palette: Readonly<Record<K, Swatch>>, grid: number): PaletteAtlas<K> {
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
  const uv = (swatch: K): [number, number] => {
    const i = swatches.indexOf(swatch);
    return [((i % grid) + 0.5) / grid, 1 - (Math.floor(i / grid) + 0.5) / grid];
  };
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
    maps: () => ({
      map: draw((s) => `#${s.color.toString(16).padStart(6, '0')}`, 'srgb'),
      metalRoughMap: draw((s) => `rgb(0, ${Math.round(s.roughness * 255)}, ${Math.round(s.metal * 255)})`, 'linear'),
    }),
  };
}

/** 팔레트 그림을 쓰는 재질 값 묶음: 색·거칠기·금속성은 그림이 정하고, 해진 느낌과 방 빛 세기만 소품마다 다르다 */
export function paletteSpec(maps: PaletteMaps, wear: WearKind | undefined, roomBoost?: number): HomeMaterialSpec {
  return { baseColor: [1, 1, 1], roughness: 1, metallic: 1, metersPerUnit: 0.09, map: maps.map, metalRoughMap: maps.metalRoughMap, wear, roomBoost };
}

/** 팔레트 재질 (three 길) */
export function paletteMaterial(maps: PaletteMaps, wear: WearKind | undefined, roomBoost?: number): PbrMaterial {
  return homeMaterial(paletteSpec(maps, wear, roomBoost));
}
