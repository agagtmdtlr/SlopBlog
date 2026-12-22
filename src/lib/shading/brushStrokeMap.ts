/**
 * (three.js·DOM 없음: 워커도 부른다)
 * 붓결 그림 (docs/lib/shading/modules.md "붓결 그림", 2026-12-21 사용자 요청: "붓칠한 느낌(선 느낌이 나는) 이 아는 텍스처 마스크").
 * 그림 파일 없이 코드로 그리는 이어 붙는(타일) 한 채널 그림이다. 털 결이 보이는 휜 붓자국을 여러 번 겹쳐 칠한다:
 * 붓자국 하나는 폭만큼의 털 줄이고, 털마다 진하기·시작·끝이 조금씩 달라 끝이 들쭉날쭉하고, 마른 붓처럼 군데군데 끊긴다.
 * 붓자국은 대체로 가로(+u) 방향으로 흐른다 (셰이더가 칸이 늘어난 방향에 가로를 맞춘다). 값 0 종이 ~ 1 물감이 짙은 곳.
 */

/** 붓결 그림의 기본 크기 (픽셀). 512²이면 RGBA 밉맵까지 약 1.3MB다 */
export const BRUSH_MAP_SIZE = 512;
/** 기본 씨앗 */
export const BRUSH_SEED = 20261221;
/** 붓자국 사이 바탕 (종이에 묽게 남은 물감) */
const BASE = 0.22;

/** 같은 씨앗이면 같은 수열 (mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1D 값 노이즈 (털 하나를 따라 끊기는 곳) */
function lineNoise(table: Float32Array, x: number): number {
  const n = table.length;
  const i = Math.floor(x);
  const f = x - i;
  const a = table[((i % n) + n) % n];
  const b = table[(((i + 1) % n) + n) % n];
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

/** 붓결 값 (0~1), 행 우선 `size × size`. 가장자리가 이어진다 */
export function drawBrushStrokeValues(size = BRUSH_MAP_SIZE, seed = BRUSH_SEED): Float32Array {
  const rand = random(seed);
  const paint = new Float32Array(size * size);
  const plot = (x: number, y: number, value: number) => {
    const ix = ((Math.round(x) % size) + size) % size;
    const iy = ((Math.round(y) % size) + size) % size;
    const k = iy * size + ix;
    // 겹칠수록 짙어지되 1을 넘지 않는다 (물감을 덧칠한 듯)
    paint[k] = paint[k] + value * (1 - paint[k]);
  };
  const strokes = Math.round(size / 12);
  for (let s = 0; s < strokes; s++) {
    // 큰 원의 호: 가운데에서 가로로 흐르고 ±35°까지 기운다
    const width = size * (0.07 + rand() * 0.13);
    const length = size * (0.35 + rand() * 0.45);
    const radius = size * (0.4 + rand() * 1.6) * (rand() < 0.5 ? -1 : 1);
    const tilt = (rand() - 0.5) * 1.2; // ±35°
    const cx = rand() * size;
    const cy = rand() * size;
    const strength = 0.25 + rand() * 0.45;
    const bristles = Math.max(4, Math.round(width));
    const sweep = length / Math.abs(radius);
    for (let b = 0; b < bristles; b++) {
      const offset = (b / (bristles - 1) - 0.5) * width;
      const ink = strength * (0.45 + rand() * 0.55);
      // 털마다 시작과 끝이 다르다 (들쭉날쭉한 끝)
      const start = rand() * 0.18;
      const end = 1 - rand() * 0.3;
      const gaps = Float32Array.from({ length: 64 }, () => rand());
      const dry = 0.05 + rand() * 0.35;
      const r = radius + offset;
      const steps = Math.ceil(Math.abs(sweep * r) * 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        if (t < start || t > end) continue;
        // 마른 붓: 털을 따라 노이즈가 문턱보다 낮은 곳은 비운다
        const g = lineNoise(gaps, t * 24);
        if (g < dry * (0.4 + 0.6 * t)) continue;
        // 끝으로 갈수록 물감이 빠진다
        const fade = 1 - 0.55 * t;
        // 붓 쪽 좌표: 가운데에서 가로(along)로 흐르고 호를 따라 세로(across)로 휜다. 털은 반지름을 offset만큼 달리한다
        const theta = (t - 0.5) * sweep;
        const along = Math.sin(theta) * r;
        const across = (1 - Math.cos(theta)) * r - offset;
        const x = cx + along * Math.cos(tilt) - across * Math.sin(tilt);
        const y = cy + along * Math.sin(tilt) + across * Math.cos(tilt);
        plot(x, y, ink * fade * 0.32);
      }
    }
  }
  // 털 줄이 한 픽셀로 너무 딱딱하지 않게 세로로만 살짝 번지게 한다
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const up = ((y - 1 + size) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const v = paint[y * size + x] * 0.6 + (paint[up + x] + paint[down + x]) * 0.2;
      out[y * size + x] = BASE + (1 - BASE) * Math.min(1, v * 1.25);
    }
  }
  return out;
}

/** 기울기 채널의 눈금: 이웃 픽셀 차이에 곱해 -1~1로 자른다 */
const SLOPE_SCALE = 8;
/** 기울기를 뽑기 전 두께를 고르는 반폭 (픽셀, 가로·세로). 털 한 올이 아니라 털 다발이 도드라져 점 잡티가 없다 */
const BUNDLE = [5, 2] as const;

/** 가로·세로로 평균 낸 그림 (가장자리가 이어진다) */
function smooth(values: Float32Array, size: number, [rx, ry]: readonly [number, number]): Float32Array {
  const pass = (from: Float32Array, radius: number, step: 'x' | 'y') => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let i = -radius; i <= radius; i++) {
          const px = step === 'x' ? (x + i + size) % size : x;
          const py = step === 'y' ? (y + i + size) % size : y;
          // 가운데가 무거운 세모 무게
          sum += from[py * size + px] * (radius + 1 - Math.abs(i));
        }
        out[y * size + x] = sum / ((radius + 1) * (radius + 1));
      }
    return out;
  };
  return pass(pass(values, rx, 'x'), ry, 'y');
}

/**
 * RGBA 8비트 픽셀 (`DataTexture`로 올린다). R은 붓결 값, G·B는 물감 두께(붓결 값)의 가로(u)·세로(v) 기울기다 (128이 평평, 붓결 노멀).
 * 기울기는 밉맵에서 저절로 평평해져 멀리서 반짝이지 않는다.
 */
export function drawBrushStrokeMap(size = BRUSH_MAP_SIZE, seed = BRUSH_SEED): Uint8Array {
  const values = drawBrushStrokeValues(size, seed);
  const thickness = smooth(values, size, BUNDLE);
  const pixels = new Uint8Array(size * size * 4);
  for (let k = 0; k < values.length; k++) {
    const x = k % size;
    const y = (k - x) / size;
    const at = (px: number, py: number) => thickness[((py + size) % size) * size + ((px + size) % size)];
    const slope = (difference: number) => 128 + Math.round(Math.max(-1, Math.min(1, difference * 0.5 * SLOPE_SCALE)) * 127);
    pixels.set([Math.round(values[k] * 255), slope(at(x + 1, y) - at(x - 1, y)), slope(at(x, y + 1) - at(x, y - 1)), 255], k * 4);
  }
  return pixels;
}
