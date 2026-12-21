import { CanvasTexture, LinearFilter, NearestFilter, type NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { newCanvas } from '../../canvasArt';
import { ImageTexture, type TextureOptions } from '../../../../lib/texture';

/** 캔버스 그림 설정. 비우면 sRGB 색 그림에 밉맵, 가장자리 늘이기다 (three.js 기본) */
export interface CanvasTextureOptions {
  /** 색 그림은 sRGB(기본). 거칠기·금속성이나 가림처럼 값을 담은 그림은 `NoColorSpace` */
  readonly colorSpace?: typeof SRGBColorSpace | typeof NoColorSpace;
  /** 비스듬히 볼 때 또렷하게 (기본 1) */
  readonly anisotropy?: number;
  /** 칸끼리 섞이지 않게 가장 가까운 픽셀로 읽고 밉맵이 없다 (팔레트 그림, 도트 화면) */
  readonly pixelated?: boolean;
  /** `false`면 밉맵 없이 선형으로만 읽는다 (화면 크기 그대로 쓰거나 자주 다시 그리는 그림) */
  readonly mipmaps?: boolean;
  /** uv 0~1 밖에서 그림을 되풀이한다 */
  readonly repeat?: boolean;
}

/** 캔버스로 그린 그림을 텍스처로 (소품마다 되풀이하던 설정을 한곳에 모았다) */
export function canvasTexture(canvas: HTMLCanvasElement, options: CanvasTextureOptions = {}): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = options.colorSpace ?? SRGBColorSpace;
  if (options.anisotropy !== undefined) texture.anisotropy = options.anisotropy;
  if (options.pixelated) {
    texture.magFilter = texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
  } else if (options.mipmaps === false) {
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
  }
  if (options.repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** 크기를 정한 캔버스에 그림을 그려 텍스처로 (아틀라스 그림처럼 한 번 그리고 마는 그림) */
export function drawnTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, options: CanvasTextureOptions = {}): CanvasTexture {
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return canvasTexture(canvas, options);
}

/**
 * 캔버스 그림을 three 없는 그림 텍스처로 (`lib/texture` `ImageTexture`, 소품 재질 값 묶음 `look/homeMaterial.ts`의 `map`).
 * 설정 낱말은 `canvasTexture`와 같다 (색 공간만 `'srgb'`·`'linear'`). three 길은 재질을 만들 때 `linkThreeTexture`로 짝을 짓는다.
 */
export function canvasImage(canvas: HTMLCanvasElement, options: TextureOptions = {}): ImageTexture {
  return new ImageTexture(canvas, options);
}

/** 크기를 정한 캔버스에 그림을 그려 그림 텍스처로 (`drawnTexture`의 three 없는 짝) */
export function drawnImage(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, options: TextureOptions = {}): ImageTexture {
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return canvasImage(canvas, options);
}
