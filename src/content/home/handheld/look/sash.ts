import { WINDOW } from './room';

/**
 * 미닫이 창짝 자리와 열린 몫 (판 좌표, three 없음). 창 모양(`look/window.ts`)·창빛 가림 그림(`graphics/windowLight.ts`)·바람(`deskCurtain.ts`)이 함께 읽는다.
 */

/** 미닫이 창짝 하나: 두께 가운데 x, 바깥 끝 y·z 범위 (판 좌표), 가운데서 다른 짝과 겹치는 쪽 */
export interface Sash {
  readonly x: number;
  readonly y: readonly [number, number];
  readonly z: readonly [number, number];
  readonly meets: 'front' | 'back';
}

/** 열린 몫이 바뀌면 부를 것 (창빛 가림 그림, `graphics/windowLight.ts`) */
const listeners: (() => void)[] = [];

/** 열린 몫이 바뀔 때 부른다 */
export function watchWindowOpen(listener: () => void): void {
  listeners.push(listener);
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
  for (const listener of listeners) listener();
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
