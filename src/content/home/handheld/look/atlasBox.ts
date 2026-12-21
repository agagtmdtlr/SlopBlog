import { Geometry } from '../../../../lib/geometry';

/**
 * 그림 한 장(아틀라스)의 칸을 면마다 붙인 판과 상자 (three 없음, `lib/geometry`의 `Geometry`).
 * 명함꽂이·카세트·다이어리·메모지가 파일마다 따로 짓던 같은 판을 한곳에 모았다 (2026-12-21 정리).
 * three 길은 `toThreeGeometry`로 바꿔 쓰고, gpu 길은 그대로 메시에 단다. 꼭짓점은 index 없이 면마다 삼각형 둘(6개)이다.
 */

/** 그림의 칸 (캔버스 픽셀, 왼쪽 위 기준) */
export interface AtlasRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 그림 한 장의 픽셀 크기 */
export interface AtlasSize {
  readonly width: number;
  readonly height: number;
}

type V3 = readonly [number, number, number];

/** 상자의 면 이름 */
export type BoxFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

/** 면마다 그림 칸. 없는 면은 만들지 않는다 */
export type BoxFaces = Partial<Record<BoxFace, AtlasRect>>;

/** 기본 면 순서 (윗면 → 밑면 → 앞 → 뒤 → 왼쪽 → 오른쪽) */
export const BOX_FACE_ORDER: readonly BoxFace[] = ['top', 'bottom', 'front', 'back', 'left', 'right'];

/** 모든 면에 같은 칸 */
export const allFaces = (rect: AtlasRect): Record<BoxFace, AtlasRect> => ({ top: rect, bottom: rect, front: rect, back: rect, left: rect, right: rect });

/**
 * 판 하나: `origin`에서 `right`·`up` 방향 네모. 그림 칸의 왼쪽 아래가 origin, 위가 up 쪽이다.
 * 셈은 three `Vector3`(더하기, `cross`, `normalize`)와 같은 차례라 꼭짓점 값이 비트까지 같다.
 */
export function atlasFace(atlas: AtlasSize, origin: V3, right: V3, up: V3, rect: AtlasRect): Geometry {
  const [ox, oy, oz] = origin;
  const b = [ox + right[0], oy + right[1], oz + right[2]];
  const c = [b[0] + up[0], b[1] + up[1], b[2] + up[2]];
  const d = [ox + up[0], oy + up[1], oz + up[2]];
  const u0 = rect.x / atlas.width;
  const u1 = (rect.x + rect.w) / atlas.width;
  const vTop = 1 - rect.y / atlas.height;
  const vBottom = 1 - (rect.y + rect.h) / atlas.height;
  let nx = right[1] * up[2] - right[2] * up[1];
  let ny = right[2] * up[0] - right[0] * up[2];
  let nz = right[0] * up[1] - right[1] * up[0];
  const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
  nx *= scale;
  ny *= scale;
  nz *= scale;
  const corners = [origin, b, c, origin, c, d];
  const geometry = new Geometry();
  geometry.setAttribute('position', new Float32Array(corners.flatMap((p) => [p[0], p[1], p[2]])), 3);
  geometry.setAttribute('normal', new Float32Array(corners.flatMap(() => [nx, ny, nz])), 3);
  geometry.setAttribute('uv', new Float32Array([u0, vBottom, u1, vBottom, u1, vTop, u0, vBottom, u1, vTop, u0, vTop]), 2);
  return geometry;
}

/**
 * 축 정렬 상자 x [x0, x1], y [y0, y1], z [z0, z1]의 면들 (`order` 차례, 칸이 없는 면은 뺀다).
 * 앞(−y)·뒤(+y)·옆면은 그림 위가 +z, 윗면·밑면은 그림 위가 +y(뒤)다. 앞면은 앞에서 보면 오른쪽이 +x다.
 */
export function atlasBoxFaces(
  atlas: AtlasSize,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
  faces: BoxFaces,
  order: readonly BoxFace[] = BOX_FACE_ORDER,
): Geometry[] {
  const w = x1 - x0;
  const d = y1 - y0;
  const h = z1 - z0;
  const place: Record<BoxFace, readonly [V3, V3, V3]> = {
    top: [[x0, y0, z1], [w, 0, 0], [0, d, 0]],
    bottom: [[x0, y1, z0], [w, 0, 0], [0, -d, 0]],
    front: [[x0, y0, z0], [w, 0, 0], [0, 0, h]],
    back: [[x1, y1, z0], [-w, 0, 0], [0, 0, h]],
    left: [[x0, y1, z0], [0, -d, 0], [0, 0, h]],
    right: [[x1, y0, z0], [0, d, 0], [0, 0, h]],
  };
  const out: Geometry[] = [];
  for (const name of order) {
    const rect = faces[name];
    if (rect) out.push(atlasFace(atlas, ...place[name], rect));
  }
  return out;
}

/** 판들을 한 지오메트리로 잇는다 (index 없는 판을 차례대로 이어 붙인다: three `mergeGeometries`와 같은 꼭짓점 순서) */
export function joinFaces(parts: readonly Geometry[]): Geometry {
  const out = new Geometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const arrays = parts.map((p) => p.getAttribute(name)!.array as Float32Array);
    const joined = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of arrays) {
      joined.set(a, at);
      at += a.length;
    }
    out.setAttribute(name, joined, size);
  }
  return out;
}

/** 축 정렬 상자 한 지오메트리 (`atlasBoxFaces`를 잇는다) */
export function atlasBox(
  atlas: AtlasSize,
  x: readonly [number, number],
  y: readonly [number, number],
  z: readonly [number, number],
  faces: BoxFaces,
  order: readonly BoxFace[] = BOX_FACE_ORDER,
): Geometry {
  return joinFaces(atlasBoxFaces(atlas, x, y, z, faces, order));
}
