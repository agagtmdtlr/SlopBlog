/**
 * 그림 텍스처 (docs/lib/texture.md): 캔버스·이미지와 읽는 방법을 담은 데이터 `ImageTexture`, 캔버스로 그리는 `CanvasTexture`.
 * 포팅 단계 2(docs/plans/webgpuPort.md)의 scene 층이다. three 짝 맞추기는 `graphics/three.ts`, gpu 길 올리기는 gpu 층 `GpuImageTexture`.
 */
export { ImageTexture, type TextureColorSpace, type TextureImage, type TextureOptions, type TextureSampling } from './texture';
export { CanvasTexture, createCanvas, type Canvas2D } from './canvas';
export { DataTexture, toHalf, type DataTextureFormat, type DataTextureOptions } from './dataTexture';
