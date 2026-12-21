import { CanvasTexture, Matrix4, NoColorSpace, type Texture, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { LightMask } from '../../../../lib/shading';
import { POSE } from '../layout';
import { TUNED } from '../tuning';
import { homeNodeShaders, } from './pbr';
import { type ShadowTriangles } from './windowMaskGpu';
import { canvasTexture } from './canvasTexture';

import { WINDOW } from '../look/room';

export { ROOM, WINDOW } from '../look/room';

/**
 * 해가 있는 쪽 (판 좌표, 정규화). 왼쪽 앞에서 낮게(약 22°) 들어와 빛이 책상을 오른쪽 뒤로 비스듬히 가로질러 뒤 벽에 닿는다.
 * 값은 튜닝 `windowSun.direction`(기본 (-0.871, -0.317, 0.375))이고 처음 한 번 읽는다 (가림 그림·그림자를 이 방향으로 맞추므로 바꾸면 다시 불러온다).
 * 월드 방향은 `duskRoom.ts`의 `DUSK.sunDirection`이다.
 */
export const SUN_ON_DESK = new Vector3().fromArray(TUNED.windowSun.direction).normalize();

/** 그림이 덮는 창 면 범위: 창 구멍 둘레에 여백을 두어 커튼 자락이 다 들어오게 한다 */
const MARGIN = 1.5;
const AREA = {
  y: [WINDOW.y[0] - MARGIN, WINDOW.y[1] + MARGIN],
  z: [WINDOW.z[0] - MARGIN, WINDOW.z[1] + MARGIN],
} as const;
const SIZE = 1024;

/** 미닫이 창짝 하나: 두께 가운데 x, 바깥 끝 y·z 범위 (판 좌표), 가운데서 다른 짝과 겹치는 쪽 */
export interface Sash {
  readonly x: number;
  readonly y: readonly [number, number];
  readonly z: readonly [number, number];
  readonly meets: 'front' | 'back';
}

/** 지금 창이 열린 몫 (0 닫힘 ~ 1). 끌어 여닫으면 바뀐다 */
let sashOpen: number = WINDOW.sash.open;

/** 지금 창이 열린 몫 (0 닫힘 ~ 1) */
export function windowOpenAmount(): number {
  return sashOpen;
}

/**
 * 창이 열린 몫을 바꾼다 (끌어 여닫기, `deskWindow.ts`). 트인 자리(`windowOpening`)·바람이 따라가고,
 * 창빛 가림 그림은 움직이는 창짝 막대를 GPU 그늘 층에 다시 그린다 (`renderWindowMask`, 초당 12번까지).
 */
export function setWindowOpenAmount(open: number): void {
  const value = Math.min(1, Math.max(0, open));
  if (value === sashOpen) return;
  sashOpen = value;
  opening = null;
  dirty = true;
}

/**
 * 창짝 두 개: 안쪽 홈에 앞(y 작은 쪽, 화면 왼쪽) 짝, 바깥 홈에 뒤(화면 오른쪽) 짝. 닫히면 둘은 창 가운데서 겹치는 선대 너비만큼 겹친다.
 * 위아래·양옆 끝은 창틀 홈 칸막이 뒤로 들어가 있고, 홈 바닥과는 `tuck`만큼 뜬다.
 * 움직이는 것은 오른쪽 뒤 짝뿐이다 (2026-12-14 사용자 요청: 닫힌 창에서 오른쪽 창을 연다). 열린 몫(기본은 지금 몫 `windowOpenAmount`)만큼
 * 앞으로 밀려 있다: 끝까지 열면 앞 짝 바로 뒤(창 밖 쪽)에 포개지고 창 뒤 절반이 트인다. 돌려주는 순서는 [움직이는 짝, 고정 짝]이다.
 */
export function windowSashes(open: number = sashOpen): readonly [Sash, Sash] {
  const { frame, sash } = WINDOW;
  const inner = WINDOW.wallX - frame.depth[0];
  const outer = WINDOW.wallX - frame.depth[1];
  const channel = (frame.depth[1] - frame.depth[0] - 3 * frame.fin) / 2;
  const z = [WINDOW.z[0] + frame.base + sash.tuck, WINDOW.z[1] - frame.base - sash.tuck] as const;
  const mid = (WINDOW.y[0] + WINDOW.y[1]) / 2;
  const front = [WINDOW.y[0] + frame.base + sash.tuck, mid + sash.meeting / 2] as const;
  const back = [mid - sash.meeting / 2, WINDOW.y[1] - frame.base - sash.tuck] as const;
  const slide = Math.min(1, Math.max(0, open)) * (back[0] - front[0]);
  return [
    { x: outer + frame.fin + channel / 2, y: [back[0] - slide, back[1] - slide], z, meets: 'front' },
    { x: inner - frame.fin - channel / 2, y: front, z, meets: 'back' },
  ];
}

/** 움직이는 짝이 닫힌 자리에서 열린 몫 `open`만큼 밀려 간 거리 (판 좌표 y, 앞쪽이라 음수) */
export function sashSlide(open: number = sashOpen): number {
  return windowSashes(open)[0].y[0] - windowSashes(0)[0].y[0];
}

type Opening = { readonly y: readonly [number, number]; readonly z: readonly [number, number] };
/** 지금 열린 몫의 트인 자리 (열린 몫이 바뀌면 다시 구한다: 바람이 천 점마다 읽는다) */
let opening: Opening | null = null;

/**
 * 열린 창의 트인 자리 (판 좌표 y·z): 밀려 간 움직이는 짝의 뒤 끝부터 창틀 안쪽 가장자리까지. 닫혀 있으면 y 범위가 비어 있다(앞 끝 ≥ 뒤 끝).
 * 바람(`deskCurtain.ts`의 `windAt`)이 이 자리로 든다. 열린 몫을 주지 않으면 지금 몫이다.
 */
export function windowOpening(open?: number): Opening {
  if (open === undefined && opening) return opening;
  const { width } = WINDOW.frame;
  const result: Opening = {
    y: [windowSashes(open)[0].y[1], WINDOW.y[1] - width],
    z: [WINDOW.z[0] + width, WINDOW.z[1] - width],
  };
  if (open === undefined) opening = result;
  return result;
}

/** 창짝 유리가 보이는 자리 (막대 안쪽 y·z 범위) */
export function sashGlass(s: Sash): { y: [number, number]; z: [number, number] } {
  const { stile, top, bottom, meeting } = WINDOW.sash;
  return {
    y: [s.y[0] + (s.meets === 'front' ? meeting : stile), s.y[1] - (s.meets === 'back' ? meeting : stile)],
    z: [s.z[0] + bottom, s.z[1] - top],
  };
}

/** 판 좌표 한 점을 해 쪽으로 거슬러 창 면(x = wallX)에 닿은 y·z */
export function toWindowPlane(point: Vector3, sun: Vector3 = SUN_ON_DESK): [number, number] {
  const s = (WINDOW.wallX - point.x) / sun.x;
  return [point.y + s * sun.y, point.z + s * sun.z];
}

/** 창 면 y·z → 그림 픽셀 (z가 위: 캔버스는 아래로 자라고 텍스처가 뒤집어 읽는다) */
const pixelU = (y: number, size: number) => ((y - AREA.y[0]) / (AREA.y[1] - AREA.y[0])) * size;
const pixelV = (z: number, size: number) => (1 - (z - AREA.z[0]) / (AREA.z[1] - AREA.z[0])) * size;

/**
 * 창 구멍과 창짝 (해 원판만큼 가장자리가 번진다). 커튼·잎 그늘은 GPU에서 따로 그려 흐린 뒤 곱한다 (`windowMaskGpu.ts`).
 * 창틀 안쪽 트인 자리를 밝게 칠한 뒤 창짝마다 막대 테(바깥 끝 − 유리 자리)를 검게 덮는다. 열린 창은 트인 자리에 막대가 없고,
 * 포개진 두 짝은 막대가 각자 그늘을 진다. `moving`이 거짓이면 움직이는 오른쪽 짝 막대는 빼고 그린다 (GPU 그늘 층이 그린다, `sashTriangles`).
 * `canvas`를 주면 그 위에 다시 그린다.
 */
function drawWindowHole(size: number, blur: number, moving: boolean, canvas: HTMLCanvasElement = document.createElement('canvas')): HTMLCanvasElement {
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const px = (y: number) => pixelU(y, size);
  const pz = (z: number) => pixelV(z, size);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.filter = `blur(${blur}px)`;

  // 창틀·창짝마다 벽 안쪽 면에서 들어간 깊이가 달라 그만큼 창 면으로 거슬러 옮긴다
  const rect = (y: readonly [number, number], z: readonly [number, number], [dy, dz]: [number, number]) =>
    [px(y[0] + dy), pz(z[1] + dz), px(y[1] + dy) - px(y[0] + dy), pz(z[0] + dz) - pz(z[1] + dz)] as const;
  /** 바깥 사각 안, 안쪽 사각 밖을 검게 (안쪽 사각이 없으면 그림 전체가 바깥) */
  const ring = (outer: Parameters<typeof rect> | null, inner: Parameters<typeof rect>) => {
    ctx.beginPath();
    if (outer) ctx.rect(...rect(...outer));
    else ctx.rect(0, 0, size, size);
    ctx.rect(...rect(...inner));
    ctx.fill('evenodd');
  };
  // 창틀 안쪽 가장자리 안을 밝게 칠하고 그 밖을 가린다 (창틀 방 쪽 끝과 바깥 끝 둘 다).
  // 그림 끝까지 덮는 검은 테는 흐림에 가장자리가 비쳐도 바탕이 검어 밝아지지 않는다.
  const w = WINDOW.frame.width;
  const clear = { y: [WINDOW.y[0] + w, WINDOW.y[1] - w] as const, z: [WINDOW.z[0] + w, WINDOW.z[1] - w] as const };
  const frameAt = WINDOW.frame.depth.map((depth) => toWindowPlane(new Vector3(WINDOW.wallX - depth, 0, 0)));
  ctx.fillStyle = '#fff';
  ctx.fillRect(...rect(clear.y, clear.z, [(frameAt[0][0] + frameAt[1][0]) / 2, (frameAt[0][1] + frameAt[1][1]) / 2]));
  ctx.fillStyle = '#000';
  for (const at of frameAt) ring(null, [clear.y, clear.z, at]);
  // 창짝 막대 (가운데 겹친 선대 포함)
  for (const sash of moving ? windowSashes() : windowSashes().slice(1)) {
    const glass = sashGlass(sash);
    const at = toWindowPlane(new Vector3(sash.x, 0, 0));
    ring([sash.y, sash.z, at], [glass.y, glass.z, at]);
  }
  // 빛은 벽 구멍의 방 쪽 면과 바깥 면을 둘 다 지나야 든다: 두 구멍 밖을 가린다
  for (const x of [WINDOW.wallX, WINDOW.wallX - WINDOW.thickness]) ring(null, [WINDOW.y, WINDOW.z, toWindowPlane(new Vector3(x, 0, 0))]);
  ctx.filter = 'none';
  return canvas;
}

/**
 * 커튼 그늘을 그릴 자락 한 장: 격자 점의 자리 (판 좌표, x는 `WINDOW.curtain.x`에서 잰 몫, 점 k = j × (columns + 1) + i, j 0 아랫단 ~ rows 봉).
 * 주름마다 비치는 몫은 바람 없는 봉 줄 y(`restY`)를 자락 앞 끝(`from`)에서 주름 간격(`fold`)으로 잰 자리로 정한다 (천과 함께 움직인다).
 */
export interface CurtainShadow {
  readonly columns: number;
  readonly rows: number;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly z: ArrayLike<number>;
  readonly restY: ArrayLike<number>;
  readonly from: number;
  readonly fold: number;
}

/** 바람 없이 늘어진 자락들 (봉 줄과 아랫단 줄만): 커튼이 움직이기 전, 움직임 줄이기일 때의 그늘 */
function restCurtainShadows(): CurtainShadow[] {
  const { rodZ, hemZ, panels } = WINDOW.curtain;
  return panels.map((panel) => {
    const columns = Math.max(1, Math.round((panel.y[1] - panel.y[0]) / 0.5));
    const y: number[] = [];
    const z: number[] = [];
    for (const height of [hemZ, rodZ]) {
      for (let i = 0; i <= columns; i++) {
        y.push(panel.y[0] + ((panel.y[1] - panel.y[0]) * i) / columns);
        z.push(height);
      }
    }
    return { columns, rows: 1, x: new Array(y.length).fill(0), y, z, restY: y, from: panel.y[0], fold: panel.fold };
  });
}

/** 커튼 한 줄을 띠 몇 개로 나눠 그린다 (주름 하나를 고르게 몇 띠로 나누는 수) */
const STRIPS_PER_CELL = 4;

/** 그늘 층 삼각형을 모으는 버퍼 (다시 그릴 때마다 처음부터 채운다) */
const layer = { positions: new Float32Array(4096 * 2), shades: new Float32Array(4096), count: 0 };

/** 창 면 그림 픽셀(1024 기준) → 클립 좌표로 정점 하나를 넣는다 */
function vertex(px: number, pv: number, shade: number): void {
  if (layer.count >= layer.shades.length) {
    const positions = new Float32Array(layer.positions.length * 2);
    positions.set(layer.positions);
    const shades = new Float32Array(layer.shades.length * 2);
    shades.set(layer.shades);
    layer.positions = positions;
    layer.shades = shades;
  }
  const i = layer.count++;
  layer.positions[i * 2] = (px / SIZE) * 2 - 1;
  layer.positions[i * 2 + 1] = 1 - (pv / SIZE) * 2;
  layer.shades[i] = shade;
}

const triangle = (a: [number, number], b: [number, number], c: [number, number], shade: number) => {
  vertex(a[0], a[1], shade);
  vertex(b[0], b[1], shade);
  vertex(c[0], c[1], shade);
};

/**
 * 커튼 그늘 층: 자락마다 빛이 비치는 몫(`transmit`, 주름마다 조금 다르다)으로 덮어 칠할 삼각형을 넣는다.
 * 자락 점을 해 쪽으로 거슬러 창 면에 옮겨, 세로 띠(성긴 칸 하나를 `STRIPS_PER_CELL`개로 나눈)마다 줄 사이를 사각형 둘로 채운다.
 */
function curtainTriangles(panels: readonly CurtainShadow[]): void {
  const size = SIZE;
  const { x: hangX, transmit } = WINDOW.curtain;
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  for (const panel of panels) {
    const stride = panel.columns + 1;
    const top = panel.rows * stride;
    // 격자 줄 j의 가로 자리 u(성긴 칸 단위)를 창 면 그림 픽셀로
    const at = (u: number, j: number): [number, number] => {
      const i0 = Math.min(Math.floor(u), panel.columns - 1);
      const f = u - i0;
      const k = j * stride + i0;
      const x = hangX + panel.x[k] + (panel.x[k + 1] - panel.x[k]) * f;
      const y = panel.y[k] + (panel.y[k + 1] - panel.y[k]) * f;
      const z = panel.z[k] + (panel.z[k + 1] - panel.z[k]) * f;
      // 판 좌표 → 창 면 (`toWindowPlane`과 같다)
      const s = WINDOW.wallX - x;
      return [pixelU(y + a * s, size), pixelV(z + b * s, size)];
    };
    const strips = panel.columns * STRIPS_PER_CELL;
    for (let n = 0; n < strips; n++) {
      const u0 = n / STRIPS_PER_CELL;
      // 띠 사이 이음매가 비치지 않게 다음 띠 쪽으로 조금 겹친다
      const u1 = Math.min((n + 1) / STRIPS_PER_CELL + 0.05, panel.columns);
      const um = (2 * n + 1) / (2 * STRIPS_PER_CELL);
      const i0 = Math.min(Math.floor(um), panel.columns - 1);
      const restY = panel.restY[top + i0] + (panel.restY[top + i0 + 1] - panel.restY[top + i0]) * (um - i0);
      // 8비트 그림에 칠하던 값과 같게 256단계로 맞춘다
      const shade = Math.round(255 * transmit * (0.7 + 0.3 * Math.cos(((restY - panel.from) / panel.fold) * Math.PI * 2))) / 255;
      let left = at(u0, 0);
      let right = at(u1, 0);
      for (let j = 1; j <= panel.rows; j++) {
        const nextLeft = at(u0, j);
        const nextRight = at(u1, j);
        triangle(left, right, nextLeft, shade);
        triangle(right, nextRight, nextLeft, shade);
        left = nextLeft;
        right = nextRight;
      }
    }
  }
}

/**
 * 창밖 나뭇가지·잎 그늘 (`outsideView.ts`, 2026-12-13 사용자 요청: 창밖 나뭇가지의 잎 그림자가 책상·벽에 진다).
 * 잎은 테두리 `leafPoints`점(꼭짓점 판 좌표 xyz씩), 가지는 두 점 마디와 굵기다. 커튼 그늘 그림 위에 곱해 그린다.
 */
export interface LeafShadow {
  readonly leaves: ArrayLike<number>;
  readonly leafPoints: number;
  readonly twigs: ArrayLike<number>;
  readonly twigWidth: ArrayLike<number>;
  /** 잎·가지가 가리는 빛의 몫 (0 ~ 1) */
  readonly opacity: number;
}

/** 잎·가지 점을 해 쪽으로 거슬러 창 면에 옮겨, 곱해 칠할 삼각형을 넣는다 (가지는 굵기만큼의 띠, 잎은 가운데에서 부채꼴) */
function leafTriangles(shadow: LeafShadow): void {
  const size = SIZE;
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  const at = (list: ArrayLike<number>, i: number): [number, number] => {
    const s = WINDOW.wallX - list[i];
    return [pixelU(list[i + 1] + a * s, size), pixelV(list[i + 2] + b * s, size)];
  };
  const shade = Math.round(255 * (1 - shadow.opacity)) / 255;
  const unit = size / (AREA.y[1] - AREA.y[0]);
  for (let i = 0; i < shadow.twigWidth.length; i++) {
    const [x0, y0] = at(shadow.twigs, i * 6);
    const [x1, y1] = at(shadow.twigs, i * 6 + 3);
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length < 1e-6) continue;
    // 끝을 굵기 절반만큼 늘여 둥근 끝 대신 이음매를 메운다
    const half = Math.max(1, shadow.twigWidth[i] * unit) / 2;
    const dx = ((x1 - x0) / length) * half;
    const dy = ((y1 - y0) / length) * half;
    const p0: [number, number] = [x0 - dx - dy, y0 - dy + dx];
    const p1: [number, number] = [x0 - dx + dy, y0 - dy - dx];
    const p2: [number, number] = [x1 + dx + dy, y1 + dy - dx];
    const p3: [number, number] = [x1 + dx - dy, y1 + dy + dx];
    triangle(p0, p1, p2, shade);
    triangle(p0, p2, p3, shade);
  }
  const count = shadow.leafPoints;
  const stride = count * 3;
  const outline: [number, number][] = Array.from({ length: count }, () => [0, 0]);
  for (let i = 0; i + stride <= shadow.leaves.length; i += stride) {
    let cx = 0;
    let cy = 0;
    for (let k = 0; k < count; k++) {
      outline[k] = at(shadow.leaves, i + k * 3);
      cx += outline[k][0] / count;
      cy += outline[k][1] / count;
    }
    for (let k = 0; k < count; k++) triangle([cx, cy], outline[k], outline[(k + 1) % count], shade);
  }
}

/**
 * 움직이는 오른쪽 짝의 막대 테 (2026-12-14 끌어 여닫기): 창 구멍 그림(`drawWindowHole`)에 굽지 않고 그늘 층에 검게 곱해 칠한다.
 * 아랫·윗막대와 양쪽 선대 네 사각형이다 (창짝 두께 가운데 x에서 해 쪽으로 거슬러 옮긴다).
 */
function sashTriangles(): void {
  const sash = windowSashes()[0];
  const glass = sashGlass(sash);
  const [dy, dz] = toWindowPlane(new Vector3(sash.x, 0, 0));
  const quad = (y0: number, y1: number, z0: number, z1: number) => {
    const a: [number, number] = [pixelU(y0 + dy, SIZE), pixelV(z0 + dz, SIZE)];
    const b: [number, number] = [pixelU(y1 + dy, SIZE), pixelV(z0 + dz, SIZE)];
    const c: [number, number] = [pixelU(y1 + dy, SIZE), pixelV(z1 + dz, SIZE)];
    const d: [number, number] = [pixelU(y0 + dy, SIZE), pixelV(z1 + dz, SIZE)];
    triangle(a, b, c, 0);
    triangle(a, c, d, 0);
  };
  quad(sash.y[0], sash.y[1], sash.z[0], glass.z[0]);
  quad(sash.y[0], sash.y[1], glass.z[1], sash.z[1]);
  quad(sash.y[0], glass.y[0], glass.z[0], glass.z[1]);
  quad(glass.y[1], sash.y[1], glass.z[0], glass.z[1]);
}

/** 움직이는 짝 막대 테의 삼각형 정점 수 (`sashTriangles`) */
export const SASH_VERTICES = 4 * 2 * 3;

/**
 * 그늘 층 삼각형: 커튼(덮어 칠하기, 앞쪽)과 잎·가지, 움직이는 오른쪽 짝 막대(곱하기, 뒤쪽. 막대는 맨 끝 `SASH_VERTICES`개).
 * 커튼이 아직 안 움직였으면 늘어진 자락으로 그린다.
 */
export function shadowTriangles(panels: readonly CurtainShadow[] | null, leaves: LeafShadow | null): ShadowTriangles {
  layer.count = 0;
  curtainTriangles(panels ?? restCurtainShadows());
  const curtain = layer.count;
  if (leaves) leafTriangles(leaves);
  sashTriangles();
  return { positions: layer.positions, shades: layer.shades, curtain, count: layer.count };
}

let mask: LightMask | null = null;
/** 그림을 그리는 쪽: GLSL판은 `WindowMaskRenderer`, WebGPU판(단계 8c)은 같은 쓰임의 `WindowMaskNodeRenderer` */
let gpuMask: { readonly texture: Texture; render(renderer: never, triangles: ShadowTriangles): void } | null = null;
let behindCurtain: LightMask | null = null;
/** 커튼 뒤쪽 빛 그림을 그린 열린 몫과 시각 (창을 여닫으면 다시 그린다) */
let behindOpen = sashOpen;
let behindAt = Number.NEGATIVE_INFINITY;
/** 커튼 뒤쪽 빛 그림을 다시 그리는 가장 짧은 간격 (초): 작은 캔버스지만 흐림 필터·올리기가 있어 여닫는 동안 드물게 */
const BEHIND_INTERVAL = 1 / 4;
/** 마지막으로 받은 커튼 자락과 창밖 잎 (그늘 그림은 둘을 함께 다시 그린다), 그림을 다시 그려야 하는지, 마지막으로 그린 시각 */
let curtainPanels: readonly CurtainShadow[] | null = null;
let leafShadow: LeafShadow | null = null;
let leavesPending = false;
let dirty = true;
let drawnAt = Number.NEGATIVE_INFINITY;

/** 가림 그림을 다시 그리는 가장 짧은 간격 (초): 커튼과 잎이 따로 움직여도 초당 12번을 넘지 않는다 */
const REDRAW_INTERVAL = 1 / 12;
/** GPU 가림 그림 크기 (그림 픽셀). 2026-12-14 휴대폰 최적화 때 512였다가 2026-12-18 사용자 요청으로 창 구멍 그림과 같은 1024로 되돌렸다 */
const GPU_SIZE = 1024;

/** 책상 장면이 함께 쓰는 창빛 가림 그림 (처음 부를 때 만든다). 행렬은 월드 자리 → 그림 자리. 그림은 `renderWindowMask`가 그린다 */
export function windowLightMask(): LightMask {
  if (mask) return mask;
  // 창 구멍은 커튼 그늘과 함께 한 번 더 흐렸던 예전 그림과 같게 √2배 흐린다 (가우스 흐림 두 번 = √2배 한 번). 한 번 그려 한 번 올린다
  // 움직이는 오른쪽 짝 막대는 빼고 그린다 (그늘 층이 그린다)
  const hole = maskTexture(drawWindowHole(SIZE, WINDOW.blur * Math.SQRT2, false));
  const blurPixels = (WINDOW.blur * GPU_SIZE) / SIZE;
  gpuMask = new (homeNodeShaders().windowMask.WindowMaskNodeRenderer)(GPU_SIZE, hole, blurPixels);
  mask = { texture: gpuMask.texture, matrix: maskMatrix() };
  return mask;
}

/**
 * 바람에 움직인 커튼으로 창빛 가림 그림의 커튼 그늘을 다시 그리게 한다 (`deskCurtain.ts`, 2026-12-13 휘날리는 커튼).
 * 그림을 함께 쓰는 재질·먼지가 다 따라간다.
 */
export function animateCurtainShadow(panels: readonly CurtainShadow[]): void {
  curtainPanels = panels;
  dirty = true;
}

/** 창밖 잎·가지가 움직였다 (`outsideView.ts`). 그림은 `flushWindowMask` 뒤 `renderWindowMask`에서 커튼과 함께 한 번에 다시 그린다 */
export function animateLeafShadow(shadow: LeafShadow): void {
  leafShadow = shadow;
  leavesPending = true;
}

/** 잎 그늘이 바뀌었으면 창빛 가림 그림을 다시 그리게 한다 */
export function flushWindowMask(): void {
  if (leavesPending) dirty = true;
  leavesPending = false;
}

/**
 * 바뀐 커튼·잎 그늘이 있으면 창빛 가림 그림을 GPU에서 다시 그린다 (장면을 그리기 전에 부른다, `handheldView.ts`).
 * 프로파일러 구간 `winlight`(docs/lib/profiler.md "구간 시간")가 이것을 잰다. 끄면 그늘 그림이 멈춘다. 다시 그렸으면 true.
 */
export function renderWindowMask(renderer: WebGPURenderer, seconds: number): boolean {
  redrawBehindCurtain(seconds);
  if (!gpuMask || !dirty || Math.abs(seconds - drawnAt) < REDRAW_INTERVAL) return false;
  dirty = false;
  drawnAt = seconds;
  gpuMask.render(renderer as never, shadowTriangles(curtainPanels, leafShadow));
  return true;
}

/** 창빛 그림을 아직 다시 그려야 하는지 (여닫은 뒤 그림이 따라오기 전에 그리기를 멈추지 않게, `handheldView.ts`) */
export function windowMaskPending(): boolean {
  return (dirty && gpuMask !== null) || (behindCurtain !== null && behindOpen !== sashOpen);
}

/** 창을 여닫았으면 커튼 뒤쪽 빛 그림(창짝 막대가 커튼에 비친다)을 초당 4번까지 다시 그린다 */
function redrawBehindCurtain(seconds: number): void {
  if (!behindCurtain || behindOpen === sashOpen || Math.abs(seconds - behindAt) < BEHIND_INTERVAL) return;
  behindOpen = sashOpen;
  behindAt = seconds;
  const texture = behindCurtain.texture as CanvasTexture;
  const size = BEHIND_SIZE;
  drawWindowHole(size, size * WINDOW.curtain.behindBlur, true, texture.image as HTMLCanvasElement);
  texture.needsUpdate = true;
}

const maskTexture = (canvas: HTMLCanvasElement): CanvasTexture => {
  return canvasTexture(canvas, { colorSpace: NoColorSpace, mipmaps: false });
};

/**
 * 커튼이 받는 뒤쪽 빛의 가림 그림: 창 구멍과 창짝만 있고 커튼은 없다 (천이 제 뒤에서 든 빛을 비쳐 낸다, `deskCurtain.ts`의 비침).
 * 커튼 뒤가 창이면 밝고 벽이면 어둡다. 가장자리만 보면 되어 작게(256²) 그린다. 행렬은 `windowLightMask`와 같은 자리다.
 */
export function curtainLightMask(): LightMask {
  if (behindCurtain) return behindCurtain;
  const size = BEHIND_SIZE;
  behindOpen = sashOpen;
  behindCurtain = { texture: maskTexture(drawWindowHole(size, size * WINDOW.curtain.behindBlur, true)), matrix: windowLightMask().matrix };
  return behindCurtain;
}

/** 커튼 뒤쪽 빛 그림 크기 */
const BEHIND_SIZE = 256;

/** 월드 자리 → 창빛 그림 자리 (xy 0~1) */
function maskMatrix(): Matrix4 {
  // 판 좌표 p: 창 면 y = p.y + a (wallX − p.x), z = p.z + b (wallX − p.x) (a = sun.y / sun.x, b = sun.z / sun.x)
  const sun = SUN_ON_DESK;
  const a = sun.y / sun.x;
  const b = sun.z / sun.x;
  const w = WINDOW.wallX;
  const ku = 1 / (AREA.y[1] - AREA.y[0]);
  const kv = 1 / (AREA.z[1] - AREA.z[0]);
  const onDesk = new Matrix4().set(
    -a * ku, ku, 0, (a * w - AREA.y[0]) * ku,
    -b * kv, 0, kv, (b * w - AREA.z[0]) * kv,
    0, 0, 0, 0,
    0, 0, 0, 1,
  );
  // 월드 → 판 좌표: 책상 판은 x축으로 −tiltX 눕혀 있다 (`deskScene.ts`)
  return onDesk.multiply(new Matrix4().makeRotationX(POSE.tiltX));
}
