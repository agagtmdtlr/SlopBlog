/**
 * 침대 위 이불·담요·베개 모델 (리소스 `handheld/bed-bedding`, 2026-12-23 사용자 요청: 블렌더 물리 시뮬레이션으로 자연스럽게).
 * `tools/blender/bedBedding.py`가 베개 → 이불 → 체크 담요를 차례로 떨어뜨려 굳은 모양을 GLB로 낸다. 페이지는 굳은 모양만 읽는다.
 * 모델 단위는 미터, 원점·축은 침대 그룹과 같다(Blender z 위가 glTF 읽기 뒤 월드 z 위). three·DOM 없음.
 */
export const BEDDING_MODEL = {
  asset: 'handheld/bed-bedding',
  /** 모델 단위(미터) → 월드 (월드 1 = 9cm) */
  scale: 1 / 0.09,
  /** 메시 이름 (굽는 스크립트의 이름과 같다) */
  meshes: { duvet: 'duvet', lining: 'lining', plaid: 'plaid', pillowA: 'pillow_a', pillowB: 'pillow_b' },
  /** 이불 겉 그림 한 장이 덮는 길이, 담요 그림 한 장이 덮는 길이 (미터, 스크립트의 uv `tile`과 같다) */
  quiltTile: 0.72,
  plaidTile: 0.45,
} as const;

/** 높이 지도: 삼각형들을 위에서 내려다본 가장 높은 면의 z */
export interface HeightField {
  /** 침대 좌표 (x, y)의 높이. 면이 없는 곳은 `floor` */
  readonly at: (x: number, y: number) => number;
}

/**
 * 삼각형 모음을 격자에 눌러 높이 지도를 만든다 (물건을 천 위에 놓는 높이를 잴 때 쓴다).
 * `positions`는 x,y,z가 이어진 점 목록(침대 좌표), `index`는 삼각형 색인(없으면 세 점씩).
 */
export function heightField(
  geometries: readonly { positions: ArrayLike<number>; index: ArrayLike<number> | null }[],
  bounds: { x: readonly [number, number]; y: readonly [number, number] },
  cell: number,
  floor: number,
): HeightField {
  const [x0, x1] = bounds.x;
  const [y0, y1] = bounds.y;
  const nx = Math.ceil((x1 - x0) / cell) + 1;
  const ny = Math.ceil((y1 - y0) / cell) + 1;
  const grid = new Float32Array(nx * ny).fill(-Infinity);
  for (const { positions: p, index } of geometries) {
    const count = index ? index.length : p.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (index ? index[t + k] : t + k) * 3);
      const ax = p[a], ay = p[a + 1], az = p[a + 2];
      const bx = p[b], by = p[b + 1], bz = p[b + 2];
      const cx = p[c], cy = p[c + 1], cz = p[c + 2];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell));
      const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cell));
      const j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by, cy) - y0) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * cell;
          const y = y0 + j * cell;
          const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
          const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const z = u * az + v * bz + w * cz;
          if (z > grid[j * nx + i]) grid[j * nx + i] = z;
        }
    }
  }
  return {
    at(x, y) {
      const i = Math.max(0, Math.min(nx - 1, Math.round((x - x0) / cell)));
      const j = Math.max(0, Math.min(ny - 1, Math.round((y - y0) / cell)));
      const z = grid[j * nx + i];
      return z === -Infinity ? floor : z;
    },
  };
}
