import { describe, expect, it } from 'vitest';
import { Mesh as ThreeMesh, SkinnedMesh as ThreeSkinnedMesh, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Material, Mesh, SkinnedMesh } from '../scene';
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

/** 뼈 둘·셰이프 키 하나(성긴 접근자)인 시험 모델: 막대 하나가 아래 뼈·위 뼈에 무게를 나눠 단다 */
function skinnedGlb(): ArrayBuffer {
  const positions = new Float32Array([-0.1, 0, 0, 0.1, 0, 0, -0.1, 1, 0, 0.1, 1, 0, -0.1, 2, 0, 0.1, 2, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const joints = new Uint8Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const weights = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const indices = new Uint16Array([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]);
  // 뼈 역행렬: 아래 뼈 단위, 위 뼈 (0, -1, 0) 이동
  const ibm = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1]);
  // 셰이프 키: 꼭짓점 4·5만 x로 0.3 (성긴 번호와 값)
  const sparseIndices = new Uint16Array([4, 5]);
  const sparseValues = new Float32Array([0.3, 0, 0, 0.3, 0, 0]);
  const parts = [positions, normals, joints, weights, indices, ibm, sparseIndices, sparseValues];
  const bytes: number[] = [];
  const views: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  for (const part of parts) {
    const u8 = new Uint8Array(part.buffer);
    views.push({ buffer: 0, byteOffset: bytes.length, byteLength: u8.length });
    bytes.push(...u8);
    while (bytes.length % 4) bytes.push(0);
  }
  const json: GltfJson = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: 'rig', children: [1, 3] },
      { name: 'lower', children: [2] },
      { name: 'upper', translation: [0, 1, 0] },
      { name: 'bar', mesh: 0, skin: 0 },
    ],
    meshes: [
      {
        name: 'bar',
        primitives: [{ attributes: { POSITION: 0, NORMAL: 1, JOINTS_0: 2, WEIGHTS_0: 3 }, indices: 4, targets: [{ POSITION: 6 }] }],
        weights: [0],
        extras: { targetNames: ['Wide'] },
      },
    ],
    skins: [{ joints: [1, 2], inverseBindMatrices: 5 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 6, type: 'VEC3' },
      { bufferView: 2, componentType: 5121, count: 6, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 6, type: 'VEC4' },
      { bufferView: 4, componentType: 5123, count: 12, type: 'SCALAR' },
      { bufferView: 5, componentType: 5126, count: 2, type: 'MAT4' },
      { componentType: 5126, count: 6, type: 'VEC3', sparse: { count: 2, indices: { bufferView: 6, componentType: 5123 }, values: { bufferView: 7 } } },
    ],
    bufferViews: views,
    buffers: [{ byteLength: bytes.length }],
  };
  return writeGlb(json, new Uint8Array(bytes));
}

describe('glTF 뼈와 셰이프 키', () => {
  it('뼈·무게·셰이프 키로 옮긴 월드 꼭짓점이 three SkinnedMesh와 같다 (render 층 스킨 행렬 식)', async () => {
    const buffer = skinnedGlb();
    const three = await threeParse(buffer);
    const doc = parseGlb(buffer);
    const ours = buildGltfScene(doc, () => new Material('pbr'));
    const skinned = ours.parts[0].mesh as SkinnedMesh;
    expect(skinned).toBeInstanceOf(SkinnedMesh);
    expect(ours.parts[0].morphs!.names).toEqual(['Wide']);
    // 같은 자세: 위 뼈를 z로 30도, 셰이프 키 0.5
    const turn: [number, number, number, number] = [0, 0, Math.sin(Math.PI / 12), Math.cos(Math.PI / 12)];
    let threeMesh: ThreeSkinnedMesh | null = null;
    three.traverse((o) => {
      if (o.name === 'upper') o.quaternion.set(...turn);
      if (o instanceof ThreeSkinnedMesh) threeMesh = o;
    });
    const t = threeMesh as unknown as ThreeSkinnedMesh;
    t.morphTargetInfluences![0] = 0.5;
    three.updateMatrixWorld(true);
    t.skeleton.update();
    ours.root.traverse((n) => {
      if (n.name === 'upper') n.setQuaternion(turn);
    });
    ours.parts[0].morphs!.apply([0.5]);
    ours.root.updateWorld();
    const bones = new Float32Array(32);
    skinned.writeBoneMatrices(bones);
    const position = skinned.geometry.attribute('position').array as Float32Array;
    const index = skinned.geometry.attribute('skinIndex').array as Float32Array;
    const weight = skinned.geometry.attribute('skinWeight').array as Float32Array;
    for (let i = 0; i < 6; i++) {
      const expected = t.getVertexPosition(i, new Vector3()).applyMatrix4(t.matrixWorld);
      const out = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const w = weight[i * 4 + k];
        const m = bones.subarray(index[i * 4 + k] * 16, index[i * 4 + k] * 16 + 16);
        const [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
        for (let c = 0; c < 3; c++) out[c] += w * (m[c] * x + m[4 + c] * y + m[8 + c] * z + m[12 + c]);
      }
      expect(out[0]).toBeCloseTo(expected.x, 5);
      expect(out[1]).toBeCloseTo(expected.y, 5);
      expect(out[2]).toBeCloseTo(expected.z, 5);
    }
  });
});
