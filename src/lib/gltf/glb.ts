import { Geometry } from '../geometry';
import { Material, Mesh, Node } from '../scene';

/**
 * glTF 2.0 바이너리(GLB) 읽기 (docs/lib/gltf.md). three.js의 `GLTFLoader` 없이 scene 데이터(`lib/scene` 노드·`lib/geometry` 지오메트리)를 짓는다.
 * 지금 읽는 것: 노드 나무(행렬 또는 자리·회전·크기), 메시의 삼각형 프리미티브(자리·법선·uv·색, 색인), 금속성·거칠기 재질 값과 그림 번호.
 * 압축(Draco·meshopt)·스킨·모프·애니메이션·카메라·확장은 읽지 않는다 (만나면 그 부분을 건너뛰고 `skipped`에 적는다).
 * 그림은 바이트만 꺼낸다(`imageBytes`): 그림 풀기(`createImageBitmap`)는 DOM이라 부르는 쪽이 한다. DOM과 three.js를 쓰지 않는다.
 */

/** GLB 머리의 마법 수 `glTF`와 덩어리 종류 */
const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

/** 읽어 둔 GLB: 글(JSON)과 바이너리 덩어리 */
export interface GltfDocument {
  readonly json: GltfJson;
  readonly bin: Uint8Array;
}

/** 쓰는 만큼만 적은 glTF JSON 꼴 */
export interface GltfJson {
  readonly asset?: { readonly version?: string };
  readonly scene?: number;
  readonly scenes?: readonly { readonly nodes?: readonly number[] }[];
  readonly nodes?: readonly GltfNodeJson[];
  readonly meshes?: readonly { readonly name?: string; readonly primitives: readonly GltfPrimitiveJson[] }[];
  readonly accessors?: readonly GltfAccessorJson[];
  readonly buffers?: readonly { readonly byteLength: number; readonly uri?: string }[];
  readonly bufferViews?: readonly { readonly buffer: number; readonly byteOffset?: number; readonly byteLength: number; readonly byteStride?: number }[];
  readonly materials?: readonly GltfMaterialJson[];
  readonly textures?: readonly { readonly source?: number; readonly sampler?: number }[];
  readonly images?: readonly { readonly bufferView?: number; readonly mimeType?: string; readonly uri?: string }[];
  readonly samplers?: readonly { readonly magFilter?: number; readonly minFilter?: number; readonly wrapS?: number; readonly wrapT?: number }[];
  readonly extensionsRequired?: readonly string[];
}

interface GltfNodeJson {
  readonly name?: string;
  readonly children?: readonly number[];
  readonly mesh?: number;
  readonly matrix?: readonly number[];
  readonly translation?: readonly number[];
  readonly rotation?: readonly number[];
  readonly scale?: readonly number[];
}

interface GltfPrimitiveJson {
  readonly attributes: Readonly<Record<string, number>>;
  readonly indices?: number;
  readonly material?: number;
  readonly mode?: number;
  readonly targets?: unknown;
  readonly extensions?: unknown;
}

interface GltfAccessorJson {
  readonly bufferView?: number;
  readonly byteOffset?: number;
  readonly componentType: number;
  readonly normalized?: boolean;
  readonly count: number;
  readonly type: string;
  readonly sparse?: unknown;
}

interface GltfTextureRefJson {
  readonly index: number;
  readonly texCoord?: number;
  readonly scale?: number;
  readonly strength?: number;
}

interface GltfMaterialJson {
  readonly name?: string;
  readonly pbrMetallicRoughness?: {
    readonly baseColorFactor?: readonly number[];
    readonly metallicFactor?: number;
    readonly roughnessFactor?: number;
    readonly baseColorTexture?: GltfTextureRefJson;
    readonly metallicRoughnessTexture?: GltfTextureRefJson;
  };
  readonly normalTexture?: GltfTextureRefJson;
  readonly occlusionTexture?: GltfTextureRefJson;
  readonly emissiveTexture?: GltfTextureRefJson;
  readonly emissiveFactor?: readonly number[];
  readonly alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
  readonly alphaCutoff?: number;
  readonly doubleSided?: boolean;
}

/** 그림 하나를 읽는 방법 (glTF 샘플러를 쉬운 말로) */
export interface GltfSampling {
  readonly repeat: boolean;
  /** 가장 가까운 픽셀로 읽는다 (확대 필터가 NEAREST) */
  readonly nearest: boolean;
  /** 밉맵을 쓴다 (축소 필터가 *_MIPMAP_*이거나 정하지 않았다) */
  readonly mipmaps: boolean;
}

/** 재질이 가리키는 그림 하나 */
export interface GltfTextureInfo {
  /** `images` 번호 */
  readonly image: number;
  readonly sampling: GltfSampling;
}

/** glTF 금속성·거칠기 재질 값 (기본값을 채운 것, three `GLTFLoader`와 같은 기본) */
export interface GltfMaterialInfo {
  readonly index: number;
  readonly name: string;
  /** 바탕색 (선형) */
  readonly baseColor: readonly [number, number, number, number];
  readonly metallic: number;
  readonly roughness: number;
  readonly emissive: readonly [number, number, number];
  readonly alphaMode: 'OPAQUE' | 'MASK' | 'BLEND';
  /** `MASK`일 때 자르는 알파 (아니면 0) */
  readonly alphaCutoff: number;
  readonly doubleSided: boolean;
  readonly normalScale: number;
  readonly baseColorTexture: GltfTextureInfo | null;
  readonly metallicRoughnessTexture: GltfTextureInfo | null;
  readonly normalTexture: GltfTextureInfo | null;
}

/** 지은 메시 하나 (프리미티브 하나): 노드와 그 glTF 재질 번호 (없으면 -1) */
export interface GltfMeshPart {
  readonly mesh: Mesh;
  readonly material: number;
}

export interface GltfScene {
  readonly root: Node;
  readonly parts: readonly GltfMeshPart[];
  /** 읽지 않고 건너뛴 것 (확인용) */
  readonly skipped: readonly string[];
}

/** GLB 바이트를 글과 바이너리로 나눈다. 꼴이 틀리면 예외 */
export function parseGlb(buffer: ArrayBuffer): GltfDocument {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error('GLB가 아닙니다 (머리 마법 수가 다르다)');
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error(`GLB 판 ${version}은 읽지 않습니다 (2만)`);
  const total = Math.min(view.getUint32(8, true), buffer.byteLength);
  let offset = 12;
  let json: GltfJson | null = null;
  let bin = new Uint8Array(0);
  while (offset + 8 <= total) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, length))) as GltfJson;
    else if (type === BIN_CHUNK) bin = new Uint8Array(buffer, start, length);
    offset = start + length;
  }
  if (!json) throw new Error('GLB에 JSON 덩어리가 없습니다');
  const required = json.extensionsRequired ?? [];
  if (required.length > 0) throw new Error(`읽지 못하는 glTF 확장이 꼭 필요합니다: ${required.join(', ')}`);
  return { json, bin };
}

const COMPONENTS: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT_BYTES: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/** 접근자 하나를 제 배열로 꺼낸다 (끼워 넣은 버퍼도 풀어 낸다). 정규화한 정수는 0~1(-1~1) 실수로 바꾼다 */
export function readAccessor(doc: GltfDocument, index: number): { array: Float32Array | Uint16Array | Uint32Array; itemSize: number } {
  const accessor = doc.json.accessors?.[index];
  if (!accessor) throw new Error(`glTF 접근자 ${index}가 없습니다`);
  if (accessor.sparse) throw new Error(`glTF 접근자 ${index}: 성긴(sparse) 접근자는 읽지 않습니다`);
  const itemSize = COMPONENTS[accessor.type];
  const bytes = COMPONENT_BYTES[accessor.componentType];
  if (!itemSize || !bytes) throw new Error(`glTF 접근자 ${index}: 모르는 꼴 ${accessor.type}/${accessor.componentType}`);
  const n = accessor.count * itemSize;
  const float = accessor.componentType === 5126 || accessor.normalized === true;
  const out: Float32Array | Uint16Array | Uint32Array = float ? new Float32Array(n) : accessor.componentType === 5125 ? new Uint32Array(n) : new Uint16Array(n);
  if (accessor.bufferView === undefined) return { array: out, itemSize };
  const bufferView = doc.json.bufferViews?.[accessor.bufferView];
  if (!bufferView) throw new Error(`glTF 접근자 ${index}: 버퍼 보기 ${accessor.bufferView}가 없습니다`);
  const data = new DataView(doc.bin.buffer, doc.bin.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0));
  const stride = bufferView.byteStride ?? itemSize * bytes;
  const scale = normalizedScale(accessor);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < itemSize; c++) {
      const at = i * stride + c * bytes;
      let value: number;
      switch (accessor.componentType) {
        case 5126:
          value = data.getFloat32(at, true);
          break;
        case 5125:
          value = data.getUint32(at, true);
          break;
        case 5123:
          value = data.getUint16(at, true);
          break;
        case 5122:
          value = data.getInt16(at, true);
          break;
        case 5121:
          value = data.getUint8(at);
          break;
        default:
          value = data.getInt8(at);
      }
      out[i * itemSize + c] = scale ? Math.max(value * scale, -1) : value;
    }
  }
  return { array: out, itemSize };
}

/** 정규화한 정수 접근자의 배율 (아니면 0) */
function normalizedScale(accessor: GltfAccessorJson): number {
  if (!accessor.normalized) return 0;
  return { 5120: 1 / 127, 5121: 1 / 255, 5122: 1 / 32767, 5123: 1 / 65535 }[accessor.componentType as 5120] ?? 0;
}

/** glTF 재질 값을 기본값과 함께 읽는다 (재질이 없는 프리미티브는 glTF 기본 재질: 흰색, 금속성 1, 거칠기 1) */
export function readMaterials(doc: GltfDocument): GltfMaterialInfo[] {
  return (doc.json.materials ?? []).map((m, index) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const c = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const e = m.emissiveFactor ?? [0, 0, 0];
    const alphaMode = m.alphaMode ?? 'OPAQUE';
    return {
      index,
      name: m.name ?? '',
      baseColor: [c[0], c[1], c[2], c[3] ?? 1],
      metallic: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      emissive: [e[0], e[1], e[2]],
      alphaMode,
      alphaCutoff: alphaMode === 'MASK' ? (m.alphaCutoff ?? 0.5) : 0,
      doubleSided: m.doubleSided === true,
      normalScale: m.normalTexture?.scale ?? 1,
      baseColorTexture: textureInfo(doc, pbr.baseColorTexture),
      metallicRoughnessTexture: textureInfo(doc, pbr.metallicRoughnessTexture),
      normalTexture: textureInfo(doc, m.normalTexture),
    };
  });
}

/** WebGL 필터·반복 상수 */
const NEAREST = 9728;
const LINEAR_FILTERS_WITHOUT_MIPS = new Set([9728, 9729]);
const REPEAT = 10497;

function textureInfo(doc: GltfDocument, ref: GltfTextureRefJson | undefined): GltfTextureInfo | null {
  if (!ref || (ref.texCoord ?? 0) !== 0) return null;
  const texture = doc.json.textures?.[ref.index];
  if (texture?.source === undefined) return null;
  const sampler = texture.sampler === undefined ? undefined : doc.json.samplers?.[texture.sampler];
  return {
    image: texture.source,
    sampling: {
      repeat: (sampler?.wrapS ?? REPEAT) === REPEAT && (sampler?.wrapT ?? REPEAT) === REPEAT,
      nearest: sampler?.magFilter === NEAREST,
      mipmaps: sampler?.minFilter === undefined || !LINEAR_FILTERS_WITHOUT_MIPS.has(sampler.minFilter),
    },
  };
}

/** 그림 하나의 바이트와 종류 (GLB 안 버퍼 보기만: 바깥 주소 그림은 `null`) */
export function imageBytes(doc: GltfDocument, image: number): { bytes: Uint8Array; mimeType: string } | null {
  const entry = doc.json.images?.[image];
  if (entry?.bufferView === undefined) return null;
  const view = doc.json.bufferViews?.[entry.bufferView];
  if (!view) return null;
  return { bytes: doc.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), mimeType: entry.mimeType ?? 'image/png' };
}

/** glTF 속성 이름 → 지오메트리 속성 이름 */
const ATTRIBUTES: readonly (readonly [gltf: string, name: 'position' | 'normal' | 'uv' | 'color'])[] = [
  ['POSITION', 'position'],
  ['NORMAL', 'normal'],
  ['TEXCOORD_0', 'uv'],
  ['COLOR_0', 'color'],
];

/**
 * 기본 장면(`scene`, 없으면 첫 장면)의 노드 나무를 scene 노드로 짓는다. 메시 노드는 프리미티브마다 `Mesh`를 자식으로 단다
 * (three `GLTFLoader`처럼 프리미티브가 둘 이상이면 노드 아래 메시 여럿, 하나면 그 노드 아래 메시 하나).
 * 재질은 `material(glTF 재질 번호)`가 짓는다 (번호가 없으면 -1). 프리미티브가 같은 접근자를 쓰면 배열을 나눠 쓴다.
 */
export function buildGltfScene(doc: GltfDocument, material: (index: number) => Material, name = 'gltf'): GltfScene {
  const json = doc.json;
  const skipped: string[] = [];
  const accessors = new Map<number, { array: Float32Array | Uint16Array | Uint32Array; itemSize: number }>();
  const accessor = (index: number) => {
    let found = accessors.get(index);
    if (!found) {
      found = readAccessor(doc, index);
      accessors.set(index, found);
    }
    return found;
  };
  const parts: GltfMeshPart[] = [];
  const root = new Node(name);
  const build = (index: number): Node => {
    const def = json.nodes?.[index];
    const node = new Node(def?.name ?? `node ${index}`);
    if (!def) return node;
    if (def.matrix) node.setLocalMatrix(def.matrix);
    else {
      if (def.translation) node.setPosition(def.translation[0], def.translation[1], def.translation[2]);
      if (def.rotation) node.setQuaternion([def.rotation[0], def.rotation[1], def.rotation[2], def.rotation[3]]);
      if (def.scale) node.setScale(def.scale[0], def.scale[1], def.scale[2]);
    }
    if (def.mesh !== undefined) {
      const mesh = json.meshes?.[def.mesh];
      mesh?.primitives.forEach((primitive, p) => {
        const label = `${mesh.name ?? `mesh ${def.mesh}`} #${p}`;
        if ((primitive.mode ?? 4) !== 4) {
          skipped.push(`${label}: 삼각형이 아닌 프리미티브 (mode ${primitive.mode})`);
          return;
        }
        if (primitive.extensions || primitive.targets) skipped.push(`${label}: 확장·모프는 읽지 않음`);
        const geometry = new Geometry(label);
        for (const [key, attribute] of ATTRIBUTES) {
          const at = primitive.attributes[key];
          if (at === undefined) continue;
          const { array, itemSize } = accessor(at);
          geometry.setAttribute(attribute, array as Float32Array, itemSize);
        }
        if (primitive.indices !== undefined) geometry.setIndex(accessor(primitive.indices).array);
        const index = primitive.material ?? -1;
        const part = new Mesh(geometry, material(index), label);
        node.add(part);
        parts.push({ mesh: part, material: index });
      });
    }
    for (const child of def.children ?? []) node.add(build(child));
    return node;
  };
  const scene = json.scenes?.[json.scene ?? 0];
  for (const index of scene?.nodes ?? []) root.add(build(index));
  return { root, parts, skipped };
}
