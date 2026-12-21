import { FACE_NAMES, type FaceName } from './cubeSphere';
import { SphereHeightField } from './sphereHeightField';

/**
 * 높이 저장 파일 (docs/lib/heightField.md "저장 파일"). 콘텐츠 폴더의 `terrain.json`이고 편집기 값 파일처럼 저장·반영한다.
 * 면마다 (해상도 + 1)² 정점의 높이를 높이 한계(`relief`)로 나눈 16비트 정수(작은 쪽 먼저)로 담아 base64로 적는다.
 * 면이 따로 적혀 있어 git 병합은 면 단위로 합친다 (tools/tuning/mergeValues.mjs).
 */
export interface TerrainFile {
  readonly format: 1;
  /** 한 면의 칸 수 */
  readonly resolution: number;
  /** 높이 한계 (±, 월드 단위) */
  readonly relief: number;
  /** 면 이름 → base64 높이 */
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

/** 저장 꼴(JSON 값)을 높이 마당으로 */
export function decodeTerrain(data: unknown): DecodedTerrain {
  const file = data as Partial<TerrainFile> | null;
  if (!file || typeof file !== 'object') return { problem: '객체가 아니다' };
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
