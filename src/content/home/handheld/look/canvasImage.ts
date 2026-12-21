import { ImageTexture, type TextureOptions } from '../../../../lib/texture';
import { newCanvas } from '../../canvasArt';

/**
 * 캔버스 그림을 three 없는 그림 텍스처로 (`lib/texture` `ImageTexture`, 소품 재질 값 묶음 `look/homeMaterial.ts`의 `map`).
 * 설정 낱말은 `graphics/canvasTexture.ts`의 `canvasTexture`와 같다 (색 공간만 `'srgb'`·`'linear'`). three 길은 재질을 만들 때 `linkThreeTexture`로 짝을 짓는다.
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
