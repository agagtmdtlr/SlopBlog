/**
 * 책상·방 표면 그림의 픽셀 (three.js·DOM 없음). 워커(`paintWorker.ts`)와 메인 스레드(`look/studentDesk.ts`)가 같은 함수를 부른다.
 * 이 파일을 고치면 저장본이 옛 것이 된다 (`tools/dev/resourceHash.mjs`).
 */

/** 되풀이해도 이음매가 없는 값 노이즈 (격자 주기 가로 `px`, 세로 `py`. 그림 한 장에 넣는 배율과 같게 준다) */
export function tileNoise(seed: number, px: number, py: number) {
  const hash = (x: number, y: number) => {
    const ix = ((x % px) + px) % px;
    const iy = ((y % py) + py) % py;
    let h = (ix * 374761393 + iy * 668265263 + seed * 144665) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    // 모서리 네 값을 한 번씩만 구한다 (한 장에 백만 번 부르므로 같은 값을 다시 구하지 않는다)
    const h00 = hash(x0, y0);
    const h10 = hash(x0 + 1, y0);
    const h01 = hash(x0, y0 + 1);
    const h11 = hash(x0 + 1, y0 + 1);
    const a = h00 + (h10 - h00) * sx;
    const b = h01 + (h11 - h01) * sx;
    return a + (b - a) * sy;
  };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export type Rgb = readonly [number, number, number];

/** 불투명 RGBA 픽셀 (크기 size², 행 0이 위) */
function paintPixels(size: number, pixel: (u: number, v: number) => Rgb): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const i = (y * size + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

/**
 * 참나무 무늬를 인쇄한 라미네이트 (결 방향 x). 널 여섯 장 폭의 판결에 늦재 띠와 옅은 물관 점을 그린다.
 * 인쇄 무늬라 널 사이 홈은 거의 없고 결이 고르다.
 */
export function laminatePixels(size: number): Uint8ClampedArray<ArrayBuffer> {
  const boards = 6;
  const light: Rgb = [218, 180, 132];
  const dark: Rgb = [178, 132, 86];
  const warp = tileNoise(25, 3, 4 * boards);
  const figure = tileNoise(37, 2, 3 * boards);
  const pores = tileNoise(51, 40, 260 * boards);
  const streak = tileNoise(55, 6, 160 * boards);
  const sway = tileNoise(67, 3, boards);
  return paintPixels(size, (u, v) => {
    const board = Math.floor(v * boards);
    const across = v * boards - board;
    const tone = board % 2 ? 0.95 : 1.02;
    const center = board % 2 ? -0.7 : 1.6;
    const rings = board % 2 ? 19 : 22;
    const bend = 0.25 * (0.12 * Math.sin(2 * Math.PI * (u + board * 0.37)) + 0.22 * (sway(u * 3, board) - 0.5));
    const t = Math.abs(across - center + bend + 0.1 * (warp(u * 3, v * 4 * boards) - 0.5)) * rings + 0.9 * figure(u * 2, v * 3 * boards);
    const ring = t - Math.floor(t);
    const late = smooth(0.7, 0.93, ring) * (1 - smooth(0.96, 1, ring));
    const pore = smooth(0.8, 0.9, pores(u * 40, v * 260 * boards));
    const line = streak(u * 6, v * 160 * boards);
    const k = Math.min(1, Math.max(0, 0.12 + 0.28 * late + 0.3 * (line - 0.5) + 0.075 * pore));
    const seam = 0.05 * (1 - smooth(0, 0.008, Math.min(across, 1 - across)));
    const shade = (c: number) => mix(light[c], dark[c], k) * tone * (1 - 0.75 * seam);
    return [shade(0), shade(1), shade(2)];
  });
}

/** 뒤 벽 널: 그림 한 장이 덮는 길이(월드)와 거기 드는 널 수 (널 한 장 약 7.2cm) */
export const PANELING = { tile: 8, boards: 10, size: 1024 } as const;

/**
 * 세로로 붙인 나무 널 벽 (모니터 뒤 벽, `look/deskRoom.ts`). 널마다 색과 결이 조금씩 다르고, 사이 홈은 짙고 홈 곁 모서리는 살짝 밝다.
 * 가끔 옹이가 있다. 네 변이 이어진다.
 */
export function panelingPixels(size: number): Uint8ClampedArray<ArrayBuffer> {
  const { boards } = PANELING;
  // 붉은 노을 방 빛이 색을 크게 물들이므로(채도 2배 톤 매핑) 그림은 벽지처럼 옅은 황갈색으로 둔다. 진한 나무색을 넣으면 벽이 빨갛게 나온다
  const light: Rgb = [222, 212, 182];
  const dark: Rgb = [150, 134, 104];
  const warp = tileNoise(211, 4 * boards, 3);
  const figure = tileNoise(223, 3 * boards, 5);
  const streak = tileNoise(227, 26 * boards, 7);
  const pores = tileNoise(229, 40 * boards, 24);
  const tones = tileNoise(233, boards, 1);
  return paintPixels(size, (u, v) => {
    const at = u * boards;
    const board = Math.floor(at);
    const across = at - board;
    // 옹이: 널 셋에 하나쯤, 결이 둘레로 휘고 가운데가 짙다
    const knotted = (board * 7) % 3 === 0;
    const kv = ((board * 0.377 + 0.21) % 1) - v;
    const ky = kv - Math.round(kv);
    const kx = across - (0.35 + 0.3 * ((board * 0.618) % 1));
    const knot = knotted ? Math.exp(-(kx * kx * 26 + ky * ky * 2600)) : 0;
    const t = (across + 0.22 * (warp(u * 4 * boards, v * 3) - 0.5) + knot * 0.5) * 7 + 1.4 * figure(u * 3 * boards, v * 5) + board * 0.37;
    const ring = t - Math.floor(t);
    const late = smooth(0.62, 0.92, ring) * (1 - smooth(0.95, 1, ring));
    const line = streak(u * 26 * boards, v * 7);
    const pore = smooth(0.78, 0.9, pores(u * 40 * boards, v * 24));
    const k = Math.min(1, Math.max(0, 0.16 + 0.3 * late + 0.34 * (line - 0.5) + 0.1 * pore + 0.75 * knot * knot));
    const edge = Math.min(across, 1 - across);
    const groove = 1 - smooth(0.012, 0.045, edge);
    const bevel = smooth(0.045, 0.06, edge) * (1 - smooth(0.06, 0.11, edge));
    const tone = (0.93 + 0.14 * tones(board, 0)) * (1 - 0.8 * groove) * (1 + 0.08 * bevel);
    const shade = (c: number) => Math.min(255, mix(light[c], dark[c], k) * tone);
    return [shade(0), shade(1), shade(2)];
  });
}

/** 단색 면 그림 한 장의 값. `seed`는 그림마다 다르다 (저장본 이름이 된다) */
export interface Speckle {
  /** 바탕색 (sRGB 0~255) */
  readonly base: Rgb;
  /** 큰 얼룩, 고운 점 세기 */
  readonly mottle: number;
  readonly speckle: number;
  readonly seed: number;
  /** 세로 줄무늬 세기 */
  readonly stripes: number;
  readonly size: number;
}

/** 메인 페이지의 단색 면 그림 전부 */
export const SPECKLES = {
  wallpaper: { base: [214, 206, 186], mottle: 0.04, speckle: 0.1, seed: 71, stripes: 0.05, size: 512 },
  floor: { base: [150, 104, 58], mottle: 0.12, speckle: 0.2, seed: 83, stripes: 0, size: 512 },
  ceiling: { base: [226, 222, 212], mottle: 0.03, speckle: 0.08, seed: 97, stripes: 0, size: 512 },
  /** 창틀·창짝 칠의 바탕 */
  windowPaint: { base: [231, 224, 207], mottle: 0.035, speckle: 0.05, seed: 131, stripes: 0, size: 512 },
  chairFabric: { base: [70, 96, 108], mottle: 0.12, speckle: 0.25, seed: 113, stripes: 0, size: 512 },
  /** 침대 이불 (옅은 잿빛에 아주 옅은 줄, `look/bed.ts`) */
  bedQuilt: { base: [184, 184, 192], mottle: 0.08, speckle: 0.14, seed: 151, stripes: 0.05, size: 512 },
} as const satisfies Record<string, Speckle>;

/** 고운 점과 큰 얼룩이 섞인 단색 면 (벽지·장판·천) */
export function specklePixels({ base, mottle, speckle, seed, stripes, size }: Speckle): Uint8ClampedArray<ArrayBuffer> {
  const big = tileNoise(seed, 6, 6);
  const mid = tileNoise(seed + 7, 24, 24);
  const fine = tileNoise(seed + 13, 160, 160);
  return paintPixels(size, (u, v) => {
    const m = (big(u * 6, v * 6) - 0.5) * mottle + (mid(u * 24, v * 24) - 0.5) * mottle * 0.5;
    const f = fine(u * 160, v * 160);
    const dot = smooth(0.78, 0.86, f) * speckle - smooth(0, 0.12, 0.14 - f) * speckle * 0.6;
    const stripe = stripes * smooth(0.35, 0.5, Math.abs(((u * 16) % 1) - 0.5));
    const k = 1 + m - dot - stripe;
    return [Math.min(255, base[0] * k), Math.min(255, base[1] * k), Math.min(255, base[2] * k)];
  });
}
