import type { GltfDocument, GltfJson } from './glb';

/**
 * GLB 바이트를 짓는다 (docs/lib/gltf.md "쓰기"): 글(JSON)과 바이너리 덩어리를 4바이트에 맞춰 잇는다. 확인 도구와 시험이 작은 모델을 만들 때 쓴다.
 */
export function writeGlb(json: GltfJson, bin: Uint8Array = new Uint8Array(0)): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = align4(text.length);
  const binLength = align4(bin.length);
  const total = 12 + 8 + jsonLength + (bin.length > 0 ? 8 + binLength : 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  // JSON 덩어리는 빈칸으로 채운다 (glTF 규격)
  out.fill(0x20, 20 + text.length, 20 + jsonLength);
  if (bin.length > 0) {
    const at = 20 + jsonLength;
    view.setUint32(at, binLength, true);
    view.setUint32(at + 4, 0x004e4942, true);
    out.set(bin, at + 8);
  }
  return out.buffer;
}

/**
 * 그림을 모두 뺀 GLB (재질의 그림 번호·텍스처·그림·샘플러를 지운다, 바이너리는 그대로). 그림을 풀 수 없는 곳(Node 확인 도구)에서
 * 두 그리기 길이 같은 모델을 그림 없이 그려 견줄 때 쓴다.
 */
export function withoutTextures(doc: GltfDocument): ArrayBuffer {
  const json = JSON.parse(JSON.stringify(doc.json)) as Record<string, unknown> & { materials?: Record<string, unknown>[] };
  for (const material of json.materials ?? []) {
    const pbr = material.pbrMetallicRoughness as Record<string, unknown> | undefined;
    if (pbr) {
      delete pbr.baseColorTexture;
      delete pbr.metallicRoughnessTexture;
    }
    delete material.normalTexture;
    delete material.occlusionTexture;
    delete material.emissiveTexture;
  }
  delete json.textures;
  delete json.images;
  delete json.samplers;
  return writeGlb(json as GltfJson, doc.bin);
}

const align4 = (n: number): number => (n + 3) & ~3;
