/**
 * 그리기 정렬 키 (docs/plans/webgpuPort.md "데이터 구조"). 64비트를 32비트 둘(`hi`, `lo`)로 나눠 `Uint32Array`에 둔다.
 * 통(bucket)이 먼저, 그다음 패스. 불투명 통은 상태(파이프라인 → 재질)로 묶은 뒤 앞→뒤, 반투명 통은 깊이가 먼저라 뒤→앞이다.
 * render 층의 `RenderQueue`(`lib/render`)가 쓴다. 파이프라인·재질 번호는 캐시가 붙인 작은 수다.
 *
 * | 통 | hi (32) | lo (32) |
 * |---|---|---|
 * | 불투명·잘라내기 | 통 4 · 패스 4 · 파이프라인 12 · 재질 12 | 깊이 24 · 0 8 |
 * | 반투명·덧그리기 | 통 4 · 패스 4 · (최대 − 깊이) 24 | 파이프라인 12 · 재질 12 · 0 8 |
 */
export const SortBucket = { opaque: 0, cutout: 1, transparent: 2, overlay: 3 } as const;
export type SortBucket = (typeof SortBucket)[keyof typeof SortBucket];

export const MAX_DEPTH_BITS = 0xffffff;
const MAX_12 = 0xfff;
const MAX_4 = 0xf;

/** 깊이가 먼저인 통 (뒤→앞) */
export const depthFirst = (bucket: SortBucket): boolean => bucket >= SortBucket.transparent;

/** 카메라에서 떨어진 거리를 24비트로 (가까움 0). `near`~`far` 밖은 끝으로 붙인다 */
export function depthBits(distance: number, near: number, far: number): number {
  const t = (distance - near) / Math.max(1e-6, far - near);
  return Math.round(Math.min(1, Math.max(0, t)) * MAX_DEPTH_BITS);
}

export interface SortKeyParts {
  readonly bucket: SortBucket;
  readonly pass?: number;
  readonly pipeline: number;
  readonly material: number;
  /** `depthBits`의 값 */
  readonly depth: number;
}

function check(value: number, max: number, name: string): number {
  if (!(value >= 0 && value <= max && Number.isInteger(value))) throw new Error(`정렬 키의 ${name}이 범위(0~${max}) 밖입니다: ${value}`);
  return value;
}

/** 키를 `out[2i]`(hi), `out[2i+1]`(lo)에 쓴다 */
export function writeSortKey(out: Uint32Array, index: number, parts: SortKeyParts): void {
  const bucket = check(parts.bucket, MAX_4, '통');
  const pass = check(parts.pass ?? 0, MAX_4, '패스');
  const pipeline = check(parts.pipeline, MAX_12, '파이프라인');
  const material = check(parts.material, MAX_12, '재질');
  const depth = check(parts.depth, MAX_DEPTH_BITS, '깊이');
  const head = ((bucket << 28) | (pass << 24)) >>> 0;
  if (depthFirst(parts.bucket)) {
    out[index * 2] = (head | (MAX_DEPTH_BITS - depth)) >>> 0;
    out[index * 2 + 1] = ((pipeline << 20) | (material << 8)) >>> 0;
  } else {
    out[index * 2] = (head | (pipeline << 12) | material) >>> 0;
    out[index * 2 + 1] = (depth << 8) >>> 0;
  }
}

/** 키 둘을 견준다 (`a`가 앞이면 음수) */
export function compareSortKeys(keys: Uint32Array, a: number, b: number): number {
  return keys[a * 2] - keys[b * 2] || keys[a * 2 + 1] - keys[b * 2 + 1];
}

/**
 * `count`개 그리기의 순서를 키대로 `order`에 채운다 (그리기 번호 배열). 키가 같으면 넣은 차례를 지킨다.
 * 지금은 비교 정렬이다. 그리기가 수천 개가 되면 기수 정렬로 바꾼다 (프로파일러 `prep` 구간으로 본다).
 */
export function sortDraws(keys: Uint32Array, count: number, order: Uint32Array): Uint32Array {
  const view = order.subarray(0, count);
  for (let i = 0; i < count; i++) view[i] = i;
  view.sort((a, b) => compareSortKeys(keys, a, b) || a - b);
  return view;
}
