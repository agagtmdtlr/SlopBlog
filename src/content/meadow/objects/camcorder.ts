import { TUNED } from '../tuning';

const tuned = TUNED.camcorder;

/**
 * 옛날 캠코더로 찍는 것 같은 화면 (2026-11-29 사용자 요청)의 뷰파인더 HUD(모서리 테, 가운데 조준, 노출 눈금, 녹화 시간, 깜빡이는 REC, 배터리, 4K·HD·RAW).
 * 필름 그레인·주사선·비네트·바랜 색과 렌즈 왜곡·빗방울은 공용 스크린 패스 모듈(`lib/shading/post`의 filmLook, lensDistortion, wetLens)이
 * 그리고, 값은 튜닝(`tuning.ts`의 같은 이름 페이지)에 있다 (`graphics/screenPasses.ts`).
 * 이 파일은 HUD 값과 계산만 둔다. 값은 튜닝(`tuning.ts`의 camcorder)을 읽는다. GPU와 DOM에 의존하지 않는다. 그리기는 `graphics/gpu/camcorderHud.ts`가 맡는다.
 */
export const CAMCORDER = {
  /** HUD의 기준 화면 크기. 화면이 이보다 크거나 작으면 HUD 단위를 그만큼 키우고 줄인다. */
  designSize: [1280, 720] as const,
  /** 화면 가장자리에서 모서리 테까지 (HUD 단위) */
  get margin() {
    return tuned.margin;
  },
  /** REC 점이 깜빡이는 주기 (초). 앞 절반에 켜진다. */
  get blinkSeconds() {
    return tuned.blinkSeconds;
  },
  /** 번개가 치면 노출 눈금 표시가 이만큼(HUD 단위) 위로 튄다 */
  get exposureKick() {
    return tuned.exposureKick;
  },
};

/** 녹화 시간 `HH:MM:SS`. 99시간이 넘으면 다시 0부터 센다. */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds)) % (100 * 3600);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** REC 점이 켜져 있는가 */
export function recDotOn(time: number): boolean {
  const t = time / CAMCORDER.blinkSeconds;
  return t - Math.floor(t) < 0.5;
}

/** 화면 픽셀 크기에서 HUD 단위 하나의 픽셀 수. 세로 화면에서도 HUD가 화면 밖으로 나가지 않도록 작은 쪽에 맞춘다. */
export function hudUnit(width: number, height: number): number {
  const [w, h] = CAMCORDER.designSize;
  return Math.max(1e-3, Math.min(width / w, height / h));
}

/** 글자 칸: HUD 단위로 둔 화면 자리 (왼쪽 아래 원점, `[x, y, 폭, 높이]`) */
export type HudRect = readonly [number, number, number, number];

export type HudText = 'timecode' | 'rec' | '4k' | 'hd' | 'raw';

/**
 * 글자 칸의 화면 자리. `w`, `h`는 HUD 단위로 잰 화면 크기다.
 * 녹화 시간은 왼쪽 위, REC는 오른쪽 위, 4K·HD·RAW는 오른쪽 아래에 쌓는다.
 */
export function hudTextRects(w: number, h: number): Record<HudText, HudRect> {
  const m = CAMCORDER.margin;
  const inset = 22;
  const top = h - m - inset;
  const right = w - m - inset;
  const bottom = m + inset;
  return {
    timecode: [m + inset, top - 30, 150, 30],
    rec: [right - 75, top - 30, 75, 30],
    raw: [right - 60, bottom, 60, 26],
    hd: [right - 48, bottom + 26 + 10, 48, 24],
    '4k': [right - 48, bottom + 26 + 10 + 24 + 8, 48, 24],
  };
}
