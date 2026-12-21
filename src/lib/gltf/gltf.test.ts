import { describe, expect, it } from 'vitest';
import { Mesh as ThreeMesh, type MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Material, Mesh } from '../scene';
import { buildGltfScene, parseGlb, readMaterials, withoutTextures, writeGlb, type GltfJson } from '.';

/** 작은 시험 모델: 노드 셋(자리·회전·크기, 행렬, 자식), 프리미티브 둘인 메시, 끼워 넣은 꼭짓점, 재질 둘 */
function sampleGlb(): ArrayBuffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  // 자리·법선을 끼워 넣은 버퍼 (보폭 24바이트)
  const interleaved = new Float32Array([0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 1]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const indices = new Uint16Array([0, 1, 2, 2, 1, 3]);
  const parts = [positions, interleaved, uvs, indices];
  const bytes: number[] = [];
  const views: { buffer: number; byteOffset: number; byteLength: number; byteStride?: number }[] = [];
  for (const [i, part] of parts.entries()) {
    const u8 = new Uint8Array(part.buffer);
    views.push({ buffer: 0, byteOffset: bytes.length, byteLength: u8.length, ...(i === 1 ? { byteStride: 24 } : {}) });
    bytes.push(...u8);
    while (bytes.length % 4) bytes.push(0);
  }
  const json: GltfJson = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: 'a', mesh: 0, translation: [1, 2, 3], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [2, 2, 2], children: [2] },
      { name: 'b', mesh: 1, matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 5, 0, 0, 1] },
      { name: 'c', mesh: 1, translation: [0, 1, 0] },
    ],
    meshes: [
      {
        name: 'quad',
        primitives: [
          { attributes: { POSITION: 0, TEXCOORD_0: 3 }, indices: 4, material: 0 },
          { attributes: { POSITION: 1, NORMAL: 2 }, material: 1 },
        ],
      },
      { name: 'tri', primitives: [{ attributes: { POSITION: 1, NORMAL: 2 } }] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 1, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, byteOffset: 12, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: bytes.length }],
    materials: [
      { pbrMetallicRoughness: { baseColorFactor: [0.5, 0.25, 0.125, 1], metallicFactor: 0, roughnessFactor: 0.4 }, alphaMode: 'MASK', alphaCutoff: 0.3, doubleSided: true },
      { pbrMetallicRoughness: {} },
    ],
  };
  return writeGlb(json, new Uint8Array(bytes));
}

/** three 속성 값 (끼워 넣은 버퍼도 원소 차례로) */
const values = (a: { count: number; itemSize: number; getComponent(i: number, c: number): number }): number[] =>
  Array.from({ length: a.count * a.itemSize }, (_, k) => a.getComponent(Math.floor(k / a.itemSize), k % a.itemSize));

function threeParse(buffer: ArrayBuffer): Promise<Object3D> {
  return new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', (gltf) => resolve(gltf.scene), reject));
}

describe('glTF 읽기', () => {
  it('three GLTFLoader와 같은 메시·월드 행렬·꼭짓점·색인·재질 값을 짓는다', async () => {
    const buffer = sampleGlb();
    const three = await threeParse(buffer);
    three.updateMatrixWorld(true);
    const threeMeshes: ThreeMesh[] = [];
    three.traverse((o) => {
      if (o instanceof ThreeMesh) threeMeshes.push(o);
    });
    const doc = parseGlb(buffer);
    const materials = readMaterials(doc);
    const ours = buildGltfScene(doc, (i) => new Material('pbr', {}, `m${i}`));
    ours.root.updateWorld();
    expect(ours.parts.length).toBe(threeMeshes.length);
    expect(ours.skipped).toEqual([]);
    ours.parts.forEach((part, k) => {
      const t = threeMeshes[k];
      part.mesh.worldMatrix.elements.forEach((v, i) => expect(v).toBeCloseTo(t.matrixWorld.elements[i], 9));
      const position = part.mesh.geometry.attribute('position');
      expect(Array.from(position.array as Float32Array)).toEqual(values(t.geometry.attributes.position));
      expect(part.mesh.geometry.hasAttribute('normal')).toBe(!!t.geometry.attributes.normal);
      if (t.geometry.attributes.normal) expect(Array.from(part.mesh.geometry.attribute('normal').array as Float32Array)).toEqual(values(t.geometry.attributes.normal));
      if (t.geometry.index) expect(Array.from(part.mesh.geometry.index!)).toEqual(Array.from(t.geometry.index.array));
      else expect(part.mesh.geometry.index).toBeNull();
      if (part.material < 0) return;
      const m = materials[part.material];
      const s = t.material as MeshStandardMaterial;
      expect([m.baseColor[0], m.baseColor[1], m.baseColor[2]]).toEqual([s.color.r, s.color.g, s.color.b]);
      expect(m.metallic).toBe(s.metalness);
      expect(m.roughness).toBeCloseTo(s.roughness, 6);
      expect(m.alphaCutoff).toBe(s.alphaTest);
      expect(m.doubleSided).toBe(s.side === 2);
    });
    expect(ours.parts.every((p) => p.mesh instanceof Mesh)).toBe(true);
  });

  it('그림을 뺀 GLB는 재질의 그림 번호가 없고 꼭짓점은 그대로다', () => {
    const doc = parseGlb(sampleGlb());
    const stripped = parseGlb(withoutTextures(doc));
    expect(stripped.json.images).toBeUndefined();
    expect(Array.from(stripped.bin)).toEqual(Array.from(doc.bin));
    expect(readMaterials(stripped).every((m) => !m.baseColorTexture && !m.normalTexture && !m.metallicRoughnessTexture)).toBe(true);
  });

  it('GLB가 아니면 알린다', () => {
    expect(() => parseGlb(new ArrayBuffer(32))).toThrow(/GLB가 아닙니다/);
  });
});
