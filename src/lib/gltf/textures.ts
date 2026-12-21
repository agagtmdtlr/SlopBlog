import { ImageTexture, type TextureImage } from '../texture';
import { imageBytes, type GltfDocument, type GltfMaterialInfo, type GltfTextureInfo } from './glb';

/** 그림 바이트를 그림으로 푼다. 풀 수 없으면 `null` (그 그림 없이 그린다) */
export type ImageDecoder = (bytes: Uint8Array, mimeType: string) => Promise<TextureImage | null>;

/**
 * 브라우저의 그림 풀기 (`createImageBitmap`, three `GLTFLoader`의 `ImageBitmapLoader`와 같은 설정: 알파를 미리 곱하지 않고 색 공간을 바꾸지 않는다).
 * 그림 풀기가 없는 곳(Node)에서는 `null`이다.
 */
export const decodeImage: ImageDecoder = async (bytes, mimeType) => {
  if (typeof createImageBitmap !== 'function') return null;
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return createImageBitmap(new Blob([copy], { type: mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
};

/**
 * 재질이 쓰는 glTF 그림을 모두 풀어 텍스처로 (같은 그림은 한 번, docs/lib/gltf.md). 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 풀므로
 * 그림은 모두 그대로(`linear`) 올린다 (three 길 `NoColorSpace`). 그림 번호 → 텍스처.
 */
export async function gltfTextures(
  doc: GltfDocument,
  materials: readonly GltfMaterialInfo[],
  decode: ImageDecoder | null,
  options: { readonly anisotropy?: number; readonly label?: string; readonly slots?: readonly ('baseColor' | 'normal' | 'metallicRoughness')[] } = {},
): Promise<Map<number, ImageTexture>> {
  const out = new Map<number, ImageTexture>();
  if (!decode) return out;
  const slots = options.slots ?? ['baseColor', 'normal', 'metallicRoughness'];
  const used = new Map<number, GltfTextureInfo>();
  for (const m of materials) {
    const infos = { baseColor: m.baseColorTexture, normal: m.normalTexture, metallicRoughness: m.metallicRoughnessTexture };
    for (const slot of slots) {
      const info = infos[slot];
      if (info) used.set(info.image, info);
    }
  }
  await Promise.all(
    [...used].map(async ([image, info]) => {
      const bytes = imageBytes(doc, image);
      const picture = bytes ? await decode(bytes.bytes, bytes.mimeType) : null;
      if (!picture) return;
      out.set(
        image,
        new ImageTexture(picture, {
          colorSpace: 'linear',
          flipY: false,
          repeat: info.sampling.repeat,
          pixelated: info.sampling.nearest,
          mipmaps: info.sampling.mipmaps,
          anisotropy: options.anisotropy ?? 1,
          label: `${options.label ?? 'gltf'} image ${image}`,
        }),
      );
    }),
  );
  return out;
}
