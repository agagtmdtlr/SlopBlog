import { ImageTexture, type TextureOptions } from '../../../../lib/texture';
import { newCanvas } from '../../canvasArt';

/**
 * 캔버스 그림을 three 없는 그림 텍스처로 (`lib/texture` `ImageTexture`, 소품 재질 값 묶음 `look/homeMaterial.ts`의 `map`).
 * 색 공간은 `'srgb'`·`'linear'`이다.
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
