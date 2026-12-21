import { CanvasTexture, Matrix4, NoColorSpace, type Texture, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { LightMask } from '../../../../lib/shading';
import { homeNodeShaders, } from './pbr';
import { WINDOW_MASK_SIZE, drawWindowHole, shadowTriangles, type CurtainShadow, type LeafShadow, type ShadowTriangles } from '../look/windowMask';
import { canvasTexture } from './canvasTexture';

import { WINDOW } from '../look/room';
import { SUN_ON_DESK as LOOK_SUN, windowMaskMatrix } from '../look/homeLights';
import { watchWindowOpen, windowOpenAmount } from '../look/sash';

export { ROOM, WINDOW } from '../look/room';
export { SASH_VERTICES, shadowTriangles, toWindowPlane, type CurtainShadow, type LeafShadow } from '../look/windowMask';
export { sashGlass, sashSlide, setWindowOpenAmount, windowOpenAmount, windowOpening, windowSashes, type Sash } from '../look/sash';

/**
 * 해가 있는 쪽 (판 좌표, 정규화). 왼쪽 앞에서 낮게(약 22°) 들어와 빛이 책상을 오른쪽 뒤로 비스듬히 가로질러 뒤 벽에 닿는다.
 * 값은 튜닝 `windowSun.direction`(기본 (-0.871, -0.317, 0.375))이고 처음 한 번 읽는다 (가림 그림·그림자를 이 방향으로 맞추므로 바꾸면 다시 불러온다).
 * 월드 방향은 `duskRoom.ts`의 `DUSK.sunDirection`이다.
 */
export const SUN_ON_DESK = new Vector3(...LOOK_SUN);

/** 창 구멍 그림 크기 (`look/windowMask.ts`) */
const SIZE = WINDOW_MASK_SIZE;

// 창짝 자리·열린 몫은 `look/sash.ts`에 있다. 열린 몫이 바뀌면 움직이는 창짝 막대를 다시 그린다
watchWindowOpen(() => {
  dirty = true;
});

let mask: LightMask | null = null;
/** 그림을 그리는 쪽: GLSL판은 `WindowMaskRenderer`, WebGPU판(단계 8c)은 같은 쓰임의 `WindowMaskNodeRenderer` */
let gpuMask: { readonly texture: Texture; render(renderer: never, triangles: ShadowTriangles): void } | null = null;
let behindCurtain: LightMask | null = null;
/** 커튼 뒤쪽 빛 그림을 그린 열린 몫과 시각 (창을 여닫으면 다시 그린다) */
let behindOpen = windowOpenAmount();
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
  return (dirty && gpuMask !== null) || (behindCurtain !== null && behindOpen !== windowOpenAmount());
}

/** 창을 여닫았으면 커튼 뒤쪽 빛 그림(창짝 막대가 커튼에 비친다)을 초당 4번까지 다시 그린다 */
function redrawBehindCurtain(seconds: number): void {
  if (!behindCurtain || behindOpen === windowOpenAmount() || Math.abs(seconds - behindAt) < BEHIND_INTERVAL) return;
  behindOpen = windowOpenAmount();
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
  behindOpen = windowOpenAmount();
  behindCurtain = { texture: maskTexture(drawWindowHole(size, size * WINDOW.curtain.behindBlur, true)), matrix: windowLightMask().matrix };
  return behindCurtain;
}

/** 커튼 뒤쪽 빛 그림 크기 */
const BEHIND_SIZE = 256;

/** 월드 자리 → 창빛 그림 자리 (xy 0~1) */
function maskMatrix(): Matrix4 {
  return new Matrix4().fromArray(windowMaskMatrix().elements);
}
