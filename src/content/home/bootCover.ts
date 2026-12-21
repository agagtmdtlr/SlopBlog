import { TITLE_CARD_PARAMS, titleCardRect, type TitleCardValues } from '../../lib/shading/post/passes/titleCard/params';
import { TITLE_CARD_LOOK, drawTitleCard, loadTitleCardFonts } from '../../lib/titleCard';
import contentsData from './contents.json';
import savedTuning from './handheld/tuning.json';
import { STATIC_GRAIN, dissolveStatic, drawStatic } from './staticScreen';
import { drawSunsetSky } from './sunsetSky';
import { HOME_TITLE_CARD, homeTitleFonts } from './titleCardStyle';
import { newCanvas } from './canvasArt';

/** 로딩 화면을 적어도 이만큼(ms) 보여 준다 (빨리 끝나도 제목과 진행 줄이 한 번은 읽히게) */
export const BOOT_MIN_MS = 1200;
/** 로딩 중 진행 줄을 목표 쪽으로 옮기는 간격(ms) */
export const BOOT_TICK_MS = 50;
/** 글꼴을 이만큼(ms)까지만 기다린다. 넘으면 글꼴 몫을 채우고 넘어간다 (장면 제목은 대체 글꼴로 그린다) */
export const FONT_WAIT_MS = 3000;

/**
 * 로딩 진행 몫: 3D 모델 0.45, 지금 콘텐츠 그림 0.35, 제목 글꼴 0.1, 최소 시간 0.1.
 * 글꼴을 기다리는 것은 걷히는 순간 장면 제목이 이미 그려져 있어야 로딩 화면 제목과 이어지기 때문이다.
 */
export function bootTarget(viewReady: boolean, pictureReady: boolean, fontsReady: boolean, elapsed: number): number {
  return (
    (viewReady ? 0.45 : 0) +
    (pictureReady ? 0.35 : 0) +
    (fontsReady || elapsed >= FONT_WAIT_MS ? 0.1 : 0) +
    0.1 * Math.min(1, elapsed / BOOT_MIN_MS)
  );
}

/** 막대에 보이는 몫을 목표 쪽으로 한 걸음 (목표를 천천히 따라간다) */
export function easeProgress(shown: number, target: number): number {
  return Math.min(target, shown + Math.max(0.02, (target - shown) * 0.35));
}

/** 화면 안의 사각형 (CSS 픽셀, 왼쪽 위 원점) */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** 장면을 그리는 4:3 틀 (`.handheld-frame`과 같다): 화면 안에 들어가는 가장 큰 크기로 가운데 */
export function frameBox(width: number, height: number): Box {
  const w = Math.min(width, (height * 4) / 3);
  const h = Math.min(height, (width * 3) / 4);
  return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h };
}

/**
 * 로딩 화면 제목 자리: 장면 위 제목 카드(스크린 패스 `titleCard`)와 같은 자리에 놓아, 로딩 화면이 걷혀도 제목이 제자리에 머문다.
 * 값은 메인 페이지 튜닝의 `titleCard`(`width`, `top`, `offsetX`)다.
 */
export function bootTitleBox(width: number, height: number, values: Pick<TitleCardValues, 'width' | 'top' | 'offsetX'>): Box {
  const frame = frameBox(width, height);
  const [u, v, w, h] = titleCardRect(values, frame.width / Math.max(1, frame.height), TITLE_CARD_LOOK.width / TITLE_CARD_LOOK.height);
  return {
    left: frame.left + u * frame.width,
    top: frame.top + (1 - v - h) * frame.height,
    width: w * frame.width,
    height: h * frame.height,
  };
}

/**
 * 걷히는 동안(`coverage` 1 → 0) 층마다 남는 불투명도: 진행 줄이 먼저 빠지고, 노을 하늘이 걷히고, 제목은 가장 늦게 빠진다.
 * 제목은 밑의 장면 제목과 같은 자리라 늦게 빠질수록 제목이 그대로 있는 것처럼 보인다.
 */
export function revealOpacity(coverage: number): { sky: number; title: number; progress: number } {
  const c = Math.max(0, Math.min(1, coverage));
  return { sky: c, title: Math.sqrt(c), progress: c * c };
}

/** 지금 저장된 제목 카드 자리 (메인 페이지 `tuning.json`, 없으면 기본값) */
function titleValues(): Pick<TitleCardValues, 'width' | 'top' | 'offsetX'> {
  const saved: Partial<Record<'width' | 'top' | 'offsetX', number>> = savedTuning.titleCard ?? {};
  return {
    width: saved.width ?? TITLE_CARD_PARAMS.width.default,
    top: saved.top ?? TITLE_CARD_PARAMS.top.default,
    offsetX: saved.offsetX ?? TITLE_CARD_PARAMS.offsetX.default,
  };
}

/** 노을 하늘에 얹는 필름 알갱이 한 장 (회색 알갱이, 반투명). 화면에 바둑판으로 깐다 */
function grainTile(size = 128): string {
  const canvas = newCanvas(size);
  const g = canvas.getContext('2d');
  if (!g) return '';
  const image = g.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.random() * 255;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

const div = (className: string): HTMLDivElement => {
  const element = document.createElement('div');
  element.className = className;
  return element;
};

/** 메인 페이지를 덮는 막 (로딩 화면과 돌아올 때의 노이즈). `coverage`가 있으면 그만큼만 남기고 걷는 중이다 */
export interface Curtain {
  readonly element: HTMLElement;
  paint(now: number, coverage?: number): void;
  remove(): void;
}

/**
 * 메인 페이지의 로딩 화면 (2026-12-13 사용자 요청: 메인 페이지의 해 질 녘 테마에 맞춘 로파이 표지).
 * 창밖과 같은 노을 하늘(`sunsetSky.ts`)에 필름 알갱이를 얹고, 장면 위 제목 카드와 같은 자리·글꼴로 블로그 제목을 띄운다.
 * 아래 지붕 그늘에는 가는 진행 줄과 손글씨 `loading…`. 다 되면 진행 줄, 하늘, 제목 순으로 빠지며 밑의 장면과 장면 제목이 드러난다.
 * 2026-12-06~12-13에는 신호 없는 TV 노이즈였다 (그 노이즈는 콘텐츠에서 돌아올 때의 전환으로 남았다, `StaticVeil`).
 *
 * 실행 틀과 three.js를 내려받기 전에 `main.ts`가 `showBootCover`로 먼저 띄우고, 게임기 보기(`handheldPage.ts`)가
 * `takeBootCover`로 이어받아 진행을 잇는다. 그래서 이 파일과 가져오는 것은 three.js를 쓰지 않는다 (첫 화면 번들이 작게).
 * 글꼴은 여기서 먼저 부르고 장면 제목이 같은 것을 다시 쓴다 (`loadTitleCardFonts`가 한 번만 받는다).
 */
export class BootCover implements Curtain {
  readonly element = div('home-boot');
  /** 로딩을 시작한 때 */
  readonly start = performance.now();
  /** 진행 줄에 보이는 몫 */
  shown = 0;
  /** 제목 글꼴을 다 불렀다 (실패해도 끝나면 참: 대체 글꼴로 그린다) */
  fontsReady = false;
  private readonly backdrop = div('home-boot-backdrop');
  private sky: HTMLCanvasElement = document.createElement('canvas');
  private skySize = '';
  private readonly title = document.createElement('canvas');
  private readonly progress = div('home-boot-progress');
  private readonly fill = div('home-boot-fill');
  private earlyTimer = 0;
  private readonly onResize = () => this.layout();

  constructor() {
    this.element.setAttribute('aria-hidden', 'true');
    const grain = div('home-boot-grain');
    const tile = grainTile();
    if (tile) grain.style.backgroundImage = `url(${tile})`;
    this.backdrop.append(this.sky, grain, div('home-boot-vignette'));
    this.title.className = 'home-boot-title';
    const label = document.createElement('span');
    label.className = 'home-boot-label';
    label.textContent = 'loading…';
    this.progress.append(this.fill, label);
    this.element.append(this.backdrop, this.title, this.progress);
    this.layout();
    window.addEventListener('resize', this.onResize);
    // 제목은 `contents.json`의 `title` (모양은 `contents.test.ts`가 본다). 첫 화면 번들을 작게 두려고 `lib/linkMap`을 거치지 않는다.
    const title = contentsData.title.replace(/\n/g, ' ');
    void loadTitleCardFonts(homeTitleFonts()).then(() => {
      drawTitleCard(this.title, { title, titleUppercase: HOME_TITLE_CARD.titleUppercase, titleFont: HOME_TITLE_CARD.titleFont, subtitleFont: HOME_TITLE_CARD.subtitleFont });
      this.fontsReady = true;
      this.element.classList.add('is-ready');
    });
  }

  /** 화면 크기에 맞춰 하늘을 다시 그리고 제목 자리를 옮긴다 */
  private layout(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    // 하늘은 부드러운 그러데이션이라 반 해상도로 그려 키운다.
    const skyWidth = Math.max(1, Math.min(960, Math.round(width / 2)));
    const skyHeight = Math.max(1, Math.round((skyWidth * height) / width));
    const size = `${skyWidth}x${skyHeight}`;
    if (size !== this.skySize) {
      this.skySize = size;
      const sky = drawSunsetSky(skyWidth, skyHeight, 0.3, 0.3);
      sky.className = 'home-boot-sky';
      this.sky.replaceWith(sky);
      this.sky = sky;
    }
    const box = bootTitleBox(width, height, titleValues());
    Object.assign(this.title.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  }

  /** 진행 줄을 지금 몫으로 그린다. 걷히는 중(`coverage`)이면 층마다 그만큼 남긴다 */
  paint(_now: number, coverage?: number): void {
    this.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, this.shown))})`;
    if (coverage === undefined) return;
    const o = revealOpacity(coverage);
    this.backdrop.style.opacity = String(o.sky);
    this.title.style.opacity = String(o.title);
    this.progress.style.opacity = String(o.progress);
  }

  remove(): void {
    window.removeEventListener('resize', this.onResize);
    this.element.remove();
  }

  /** 이어받기 전까지 혼자 돈다: 아직 준비된 것이 없으니 글꼴과 최소 시간 몫만 채운다 */
  runAlone(): void {
    this.paint(this.start);
    this.earlyTimer = window.setInterval(() => {
      const now = performance.now();
      this.shown = easeProgress(this.shown, bootTarget(false, false, this.fontsReady, now - this.start));
      this.paint(now);
    }, BOOT_TICK_MS);
  }

  /** 혼자 돌던 것을 멈춘다 (이어받은 쪽이 제 박자로 그린다) */
  stopAlone(): void {
    window.clearInterval(this.earlyTimer);
    this.earlyTimer = 0;
  }
}

/**
 * 콘텐츠에서 돌아올 때의 짧은 노이즈 전환 (2026-12-08 사용자 결정): 신호 없는 TV처럼 페이지 전체를 흑백 노이즈로 덮었다가
 * 신호가 잡히며 알갱이째 걷는다 (`staticScreen.ts`). 알갱이 하나를 `STATIC_GRAIN` CSS 픽셀로 키워 보이게 줄인 캔버스다.
 */
export class StaticVeil implements Curtain {
  readonly element = document.createElement('canvas');
  private readonly start = performance.now();
  private readonly context: CanvasRenderingContext2D | null;
  private pixels: ImageData | null = null;

  constructor() {
    this.element.className = 'handheld-static';
    this.element.setAttribute('aria-hidden', 'true');
    this.context = this.element.getContext('2d');
  }

  /** 노이즈 한 장을 그리고, `coverage` 몫만 남기고 걷는다 */
  paint(now: number, coverage = 1): void {
    const context = this.context;
    if (!context) return;
    const width = Math.max(1, Math.ceil(window.innerWidth / STATIC_GRAIN));
    const height = Math.max(1, Math.ceil(window.innerHeight / STATIC_GRAIN));
    if (!this.pixels || this.pixels.width !== width || this.pixels.height !== height) {
      this.element.width = width;
      this.element.height = height;
      this.pixels = context.createImageData(width, height);
    }
    const band = (now - this.start) * 0.04;
    drawStatic(this.pixels.data, width, height, Math.random, band);
    dissolveStatic(this.pixels.data, width, height, coverage, Math.random, band * 3);
    this.element.style.background = 'transparent';
    context.putImageData(this.pixels, 0, 0);
  }

  remove(): void {
    this.element.remove();
  }
}

let early: BootCover | null = null;

/** 메인 페이지를 열 때 가장 먼저 로딩 화면을 띄운다 (`main.ts`) */
export function showBootCover(root: HTMLElement): void {
  early = new BootCover();
  root.replaceChildren(early.element);
  root.hidden = false;
  early.runAlone();
}

/** 먼저 띄운 로딩 화면을 이어받는다. 없으면 `null` (개발 중 콘텐츠를 다시 열 때 등) */
export function takeBootCover(): BootCover | null {
  const cover = early;
  early = null;
  cover?.stopAlone();
  return cover;
}
