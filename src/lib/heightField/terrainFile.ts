import { FACE_NAMES, type FaceName } from './cubeSphere';
import { SphereHeightField } from './sphereHeightField';

/**
 * 높이 저장 파일 (docs/lib/heightField.md "저장 파일"). 콘텐츠 폴더의 `terrain.json`이고 편집기 값 파일처럼 저장·반영한다.
 * 면마다 (해상도 + 1)² 정점의 높이를 높이 한계(`relief`)로 나눈 16비트 정수로 담아 base64로 적는다.
 * - 형식 1: 정수를 그대로 (작은 쪽 먼저). 압축하지 않는다
 * - 형식 2: 높이를 `steps` 눈금으로 적고, 이웃으로 짐작한 값과의 차이를 deflate로 눌러 담는다 (2026-12-21 사용자 요청: 저장 파일이 너무 크다).
 *   브라우저·Node의 `CompressionStream`을 쓰므로 읽고 쓰기가 비동기다 (`packTerrain`·`unpackTerrain`)
 * 면이 따로 적혀 있어 git 병합은 면 단위로 합친다 (tools/tuning/mergeValues.mjs).
 */
export interface TerrainFile {
  readonly format: 1 | 2;
  /** 한 면의 칸 수 */
  readonly resolution: number;
  /** 높이 한계 (±, 월드 단위) */
  readonly relief: number;
  /** 면 이름 → base64 높이 */
  /** 형식 2만: 높이 한계를 나눈 눈금 수 (`PACK_STEPS`) */
  readonly steps?: number;
  readonly faces: Readonly<Record<FaceName, string>>;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Map([...LETTERS].map((letter, i) => [letter, i]));

/** 바이트를 base64 글로 (DOM의 btoa 없이) */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += LETTERS[(n >> 18) & 63] + LETTERS[(n >> 12) & 63];
    out += i + 1 < bytes.length ? LETTERS[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? LETTERS[n & 63] : '=';
  }
  return out;
}

/** base64 글을 바이트로. 틀린 글자가 있으면 예외 */
export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let n = 0;
  for (const letter of clean) {
    const digit = LOOKUP.get(letter);
    if (digit === undefined) throw new Error(`base64가 아닌 글자: ${letter}`);
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (value >> bits) & 255;
    }
  }
  return out;
}

const STEPS = 32767;

/** 높이 마당을 저장 꼴로 */
export function encodeTerrain(field: SphereHeightField): TerrainFile {
  const { grid, heights, relief } = field;
  const faces = {} as Record<FaceName, string>;
  FACE_NAMES.forEach((name, face) => {
    const bytes = new Uint8Array(grid.perFace * 2);
    const view = new DataView(bytes.buffer);
    for (let k = 0; k < grid.perFace; k++) {
      const value = Math.round((heights[face * grid.perFace + k] / relief) * STEPS);
      view.setInt16(k * 2, Math.min(STEPS, Math.max(-STEPS, value)), true);
    }
    faces[name] = toBase64(bytes);
  });
  return { format: 1, resolution: grid.resolution, relief, faces };
}

/** 저장 꼴을 읽은 결과. 꼴이 틀리면 `field` 대신 `problem`이다 */
export type DecodedTerrain = { readonly field: SphereHeightField; readonly problem?: never } | { readonly field?: never; readonly problem: string };

/** 저장 꼴(형식 1, 압축 없음)을 높이 마당으로. 형식 2는 `unpackTerrain` */
export function decodeTerrain(data: unknown): DecodedTerrain {
  const file = data as Partial<TerrainFile> | null;
  if (!file || typeof file !== 'object') return { problem: '객체가 아니다' };
  if (file.format === 2) return { problem: '형식 2는 unpackTerrain으로 읽는다' };
  if (file.format !== 1) return { problem: `모르는 형식 ${String(file.format)}` };
  const { resolution, relief, faces } = file;
  if (!Number.isInteger(resolution) || resolution! < 1 || resolution! > 512) return { problem: `해상도가 틀렸다: ${String(resolution)}` };
  if (typeof relief !== 'number' || !(relief > 0)) return { problem: `높이 한계가 틀렸다: ${String(relief)}` };
  if (!faces || typeof faces !== 'object') return { problem: '면이 없다' };
  const field = new SphereHeightField(resolution!, relief);
  const { grid } = field;
  for (let face = 0; face < FACE_NAMES.length; face++) {
    const name = FACE_NAMES[face];
    const text = faces[name];
    if (typeof text !== 'string') return { problem: `면 ${name}이 없다` };
    let bytes: Uint8Array;
    try {
      bytes = fromBase64(text);
    } catch (error) {
      return { problem: `면 ${name}: ${(error as Error).message}` };
    }
    if (bytes.length !== grid.perFace * 2) return { problem: `면 ${name}의 길이가 해상도와 다르다` };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let k = 0; k < grid.perFace; k++) field.heights[face * grid.perFace + k] = (view.getInt16(k * 2, true) / STEPS) * relief;
  }
  // 면마다 따로 적힌 모서리가 반올림으로 어긋나도 대표 값으로 맞춘다
  field.sync();
  return { field };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/**
 * 형식 2의 눈금 수: 높이 한계를 이만큼으로 나눠 적는다. 한계 0.25면 한 눈금이 0.00012 (화면에서 한 화소의 수십분의 일)다.
 * 16비트 꽉 채운 형식 1보다 거칠게 적어 압축이 잘 되고, 128칸 땅에서 기울기로 쳐도 0.3°보다 작아 빛에 띠가 지지 않는다
 */
export const PACK_STEPS = 2047;

/**
 * 면 하나의 정수 높이를 이웃으로 짐작한 값과의 차이로 바꾼다: 왼쪽 + 위 - 왼쪽 위 (평면이면 0).
 * 첫 줄은 왼쪽, 첫 칸은 위에서 짐작한다. 차이의 아래 바이트를 모두 적은 뒤 위 바이트를 적어 deflate가 잘 누르게 한다
 */
function predicted(values: Int16Array, k: number, side: number): number {
  const x = k % side;
  if (k < side) return x > 0 ? values[k - 1] : 0;
  if (x === 0) return values[k - side];
  return values[k - 1] + values[k - side] - values[k - side - 1];
}

function residuals(values: Int16Array, side: number): Uint8Array {
  const count = values.length;
  const bytes = new Uint8Array(count * 2);
  for (let k = 0; k < count; k++) {
    const r = (values[k] - predicted(values, k, side)) & 0xffff;
    bytes[k] = r & 0xff;
    bytes[count + k] = r >> 8;
  }
  return bytes;
}

function unresiduals(bytes: Uint8Array, side: number): Int16Array {
  const count = bytes.length / 2;
  const values = new Int16Array(count);
  for (let k = 0; k < count; k++) values[k] = predicted(values, k, side) + ((bytes[k] | (bytes[count + k] << 8)) << 16 >> 16);
  return values;
}

/** 높이 마당을 형식 2로. 부르는 순간의 높이를 담는다 (누르는 동안 칠해도 섞이지 않는다) */
export function packTerrain(field: SphereHeightField): Promise<TerrainFile> {
  const { grid, heights, relief } = field;
  const faces = FACE_NAMES.map((_, face) => {
    const values = new Int16Array(grid.perFace);
    for (let k = 0; k < grid.perFace; k++) {
      values[k] = Math.min(PACK_STEPS, Math.max(-PACK_STEPS, Math.round((heights[face * grid.perFace + k] / relief) * PACK_STEPS)));
    }
    return residuals(values, grid.side);
  });
  return (async () => {
    const packed = {} as Record<FaceName, string>;
    for (let face = 0; face < FACE_NAMES.length; face++) {
      packed[FACE_NAMES[face]] = toBase64(await pipe(faces[face], new CompressionStream('deflate-raw')));
    }
    return { format: 2 as const, resolution: grid.resolution, relief, steps: PACK_STEPS, faces: packed };
  })();
}

/** 저장 꼴(형식 1·2)을 높이 마당으로 */
export async function unpackTerrain(data: unknown): Promise<DecodedTerrain> {
  const file = data as Partial<TerrainFile> | null;
  if (file?.format !== 2) return decodeTerrain(data);
  const { resolution, relief, steps, faces } = file;
  if (!Number.isInteger(steps) || steps! < 1 || steps! > STEPS) return { problem: `눈금 수가 틀렸다: ${String(steps)}` };
  if (!Number.isInteger(resolution) || resolution! < 1 || resolution! > 512) return { problem: `해상도가 틀렸다: ${String(resolution)}` };
  if (typeof relief !== 'number' || !(relief > 0)) return { problem: `높이 한계가 틀렸다: ${String(relief)}` };
  if (!faces || typeof faces !== 'object') return { problem: '면이 없다' };
  const field = new SphereHeightField(resolution!, relief);
  const { grid } = field;
  for (let face = 0; face < FACE_NAMES.length; face++) {
    const name = FACE_NAMES[face];
    const text = faces[name];
    if (typeof text !== 'string') return { problem: `면 ${name}이 없다` };
    let bytes: Uint8Array;
    try {
      bytes = await pipe(fromBase64(text), new DecompressionStream('deflate-raw'));
    } catch (error) {
      return { problem: `면 ${name}: ${(error as Error).message}` };
    }
    if (bytes.length !== grid.perFace * 2) return { problem: `면 ${name}의 길이가 해상도와 다르다` };
    const values = unresiduals(bytes, grid.side);
    for (let k = 0; k < grid.perFace; k++) field.heights[face * grid.perFace + k] = (values[k] / steps!) * relief;
  }
  field.sync();
  return { field };
}
