import { ImageTexture, type TextureOptions } from './texture';

export type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** 그림 그릴 캔버스. 문서가 있으면 `<canvas>`, 없으면(워커) `OffscreenCanvas` */
export function createCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return new OffscreenCanvas(width, height);
}

/**
 * 캔버스로 그린 그림 텍스처 (docs/lib/texture.md). 메인 페이지 소품처럼 코드로 그리는 그림을 한 길로 만든다.
 * `redraw`로 다시 그리면 `version`이 올라 GPU가 다시 올린다.
 */
export class CanvasTexture extends ImageTexture {
  readonly context: Canvas2D;

  constructor(width: number, height: number, draw: (ctx: Canvas2D, width: number, height: number) => void, options: TextureOptions = {}) {
    const canvas = createCanvas(width, height);
    super(canvas, options);
    const context = canvas.getContext('2d') as Canvas2D | null;
    if (!context) throw new Error('2D 캔버스를 만들 수 없습니다');
    this.context = context;
    draw(context, width, height);
  }

  redraw(draw: (ctx: Canvas2D, width: number, height: number) => void): void {
    draw(this.context, this.width, this.height);
    this.needsUpdate();
  }
}
