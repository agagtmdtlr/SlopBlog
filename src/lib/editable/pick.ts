/**
 * 편집 대상 고르기 계산 (docs/tools/editor/objects.md, 결정 C5): 픽셀 고르기의 번호 색·창 행렬, 화면의 한 점에서 나가는 광선(끌기),
 * 표시할 경계 상자. three.js·DOM 없이 수만 다룬다. 실제 고르기는 `gpu/scenePicker.ts`가 한다. 행렬은 three.js `Matrix4.elements`와 같은 열 우선 16개다.
 */

export type Vec3 = readonly [number, number, number];

/** 월드 좌표의 축 정렬 경계 상자 */
export interface Aabb {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * 편집 대상의 경계: 상자 좌표의 축 정렬 상자와, 상자 좌표 → 월드 행렬(열 우선 16개). 행렬이 없으면 상자가 월드 좌표다.
 * 기울어진 판 위의 소품처럼 월드 축과 어긋난 것은 제 좌표의 상자를 주어야 상자가 몸에 붙는다.
 */
export interface Bounds extends Aabb {
  readonly matrix?: readonly number[];
}

export interface Ray {
  readonly origin: Vec3;
  /** 단위 벡터 */
  readonly direction: Vec3;
}

/** 열 우선 4×4 행렬의 역행렬. 풀 수 없으면 `null` */
export function invert4(m: readonly number[]): number[] | null {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det || !Number.isFinite(det)) return null;
  const d = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * d,
    (a02 * b10 - a01 * b11 - a03 * b09) * d,
    (a31 * b05 - a32 * b04 + a33 * b03) * d,
    (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d,
    (a00 * b11 - a02 * b08 + a03 * b07) * d,
    (a32 * b02 - a30 * b05 - a33 * b01) * d,
    (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d,
    (a01 * b08 - a00 * b10 - a03 * b06) * d,
    (a30 * b04 - a31 * b02 + a33 * b00) * d,
    (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d,
    (a00 * b09 - a01 * b07 + a02 * b06) * d,
    (a31 * b01 - a30 * b03 - a32 * b00) * d,
    (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ];
}

/** 점에 열 우선 행렬을 곱한 동차 좌표 `[x, y, z, w]` */
export function transform4(m: readonly number[], p: Vec3): [number, number, number, number] {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ];
}

/**
 * 화면 좌표(NDC, -1~1, y 위)의 한 점에서 장면으로 나가는 광선. `viewProjection`은 투영 × 뷰 행렬이다.
 * 가까운 면과 먼 면의 점을 되돌려 잇는다 (원근·직교 투영 모두).
 */
export function rayFromScreen(viewProjection: readonly number[], ndcX: number, ndcY: number): Ray | null {
  const inverse = invert4(viewProjection);
  if (!inverse) return null;
  const unproject = (z: number): Vec3 | null => {
    const [x, y, w, h] = transform4(inverse, [ndcX, ndcY, z]);
    return h ? [x / h, y / h, w / h] : null;
  };
  const near = unproject(-1);
  const far = unproject(1);
  if (!near || !far) return null;
  const d = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
  const length = Math.hypot(d[0], d[1], d[2]);
  if (!length) return null;
  return { origin: near, direction: [d[0] / length, d[1] / length, d[2] / length] };
}

/** 픽셀 고르기에 쓸 수 있는 가장 큰 번호 (RGB 8비트 셋). 0은 "아무것도 없음" */
export const MAX_PICK_CODE = 0xffffff;

/**
 * 오브젝트 번호를 ID 그림의 색으로 (0~1 네 수, 알파 1). 번호는 1부터다.
 * 8비트 RGBA 렌더 타깃에 그대로 써지고 읽혀야 하므로 셰이더는 색공간 변환·톤 매핑 없이 이 값을 낸다.
 */
export function encodePickCode(code: number): [number, number, number, number] {
  if (!Number.isInteger(code) || code < 1 || code > MAX_PICK_CODE) throw new Error(`고르기 번호는 1~${MAX_PICK_CODE}: ${code}`);
  return [((code >> 16) & 255) / 255, ((code >> 8) & 255) / 255, (code & 255) / 255, 1];
}

/** ID 그림에서 읽은 픽셀(8비트 RGBA)을 번호로. 알파가 0이면(아무것도 안 그려짐) 0 */
export function decodePickCode(pixel: ArrayLike<number>): number {
  if (!pixel[3]) return 0;
  return (pixel[0] << 16) | (pixel[1] << 8) | pixel[2];
}

/**
 * 픽셀 고르기 창 행렬 (열 우선 16개): 투영 행렬 앞에 곱하면 화면의 한 점(NDC) 둘레 한 픽셀이 화면 전체가 된다.
 * `width`, `height`는 그리기 버퍼의 픽셀 크기다. 1×1 렌더 타깃에 그리면 그 픽셀만 그려지고, 좁은 절두체라 나머지는 컬링된다.
 * 클립 좌표에서 옮기므로(`x - ndcX·w`) 원근·직교 투영 모두 맞다.
 */
export function pickWindow(ndcX: number, ndcY: number, width: number, height: number): number[] {
  const sx = Math.max(1, width);
  const sy = Math.max(1, height);
  return [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, -sx * ndcX, -sy * ndcY, 0, 1];
}

/** 화면 좌표(client px)를 캔버스 사각형 안의 NDC(-1~1, y 위)로. 사각형 밖이거나 크기가 없으면 `null` */
export function clientToNdc(rect: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): [number, number] | null {
  if (!rect.width || !rect.height) return null;
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = -(((clientY - rect.top) / rect.height) * 2 - 1);
  return Math.abs(x) <= 1 && Math.abs(y) <= 1 ? [x, y] : null;
}

/**
 * 누를 때마다 무엇을 고를지: 같은 자리(겹친 대상이 같음)를 다시 누르면 지금 고른 것 다음(뒤의 것)으로 넘어간다.
 * 처음이거나 지금 고른 것이 겹친 목록에 없으면 가장 가까운 것. 아무것도 없으면 `null`.
 */
export function nextPick(hits: readonly string[], selected: string | null): string | null {
  if (hits.length === 0) return null;
  const at = selected === null ? -1 : hits.indexOf(selected);
  return at < 0 ? hits[0] : hits[(at + 1) % hits.length];
}

/** 상자의 꼭짓점 여덟 개 (아래 넷 다음 위 넷, `BOX_EDGES`가 이 차례를 쓴다) */
export function boxCorners(box: Aabb): Vec3[] {
  const [x0, y0, z0] = box.min;
  const [x1, y1, z1] = box.max;
  return [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y0, z1],
    [x0, y0, z1],
    [x0, y1, z0],
    [x1, y1, z0],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
}

/** `boxCorners` 차례의 모서리 열두 개 */
export const BOX_EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/** 열 우선 행렬 곱 `a × b` */
export function multiply4(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

/**
 * 경계 상자 모서리를 화면 픽셀 선분으로 (왼쪽 위 원점, y 아래). 카메라 뒤에 걸친 모서리는 뺀다.
 * `width`, `height`는 그릴 캔버스의 픽셀 크기다.
 */
export function projectBoxEdges(
  box: Bounds,
  viewProjection: readonly number[],
  width: number,
  height: number,
): [number, number, number, number][] {
  const matrix = box.matrix ? multiply4(viewProjection, box.matrix) : viewProjection;
  const points = boxCorners(box).map((corner) => {
    const [x, y, , w] = transform4(matrix, corner);
    if (w <= 1e-6) return null;
    return [((x / w + 1) / 2) * width, ((1 - y / w) / 2) * height] as const;
  });
  const lines: [number, number, number, number][] = [];
  for (const [a, b] of BOX_EDGES) {
    const p = points[a];
    const q = points[b];
    if (p && q) lines.push([p[0], p[1], q[0], q[1]]);
  }
  return lines;
}

/** 월드 점 하나를 화면 픽셀로 (왼쪽 위 원점, y 아래). 카메라 뒤면 `null` */
export function projectPoint(viewProjection: readonly number[], point: Vec3, width: number, height: number): [number, number] | null {
  const [x, y, , w] = transform4(viewProjection, point);
  if (w <= 1e-6) return null;
  return [((x / w + 1) / 2) * width, ((1 - y / w) / 2) * height];
}

/** 상자의 크기(상자 좌표)와 가운데(월드 좌표) */
export function boxSize(box: Bounds): { size: Vec3; center: Vec3 } {
  const size: Vec3 = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
  const local: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  if (!box.matrix) return { size, center: local };
  const [x, y, z, w] = transform4(box.matrix, local);
  return { size, center: [x / w, y / w, z / w] };
}
