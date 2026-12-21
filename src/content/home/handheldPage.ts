import { type LinkedContent, type LinkPreview, loadContents, loadPageTitle, newestFirst, targetLink, youtubeThumbnails } from '../../lib/linkMap';
import { createRansomCanvas } from '../../lib/ransomText';
import { storageKey } from '../../lib/storage/namespace';
import { registerSoundPreviews, type SoundPreview } from '../../lib/tuning';
import { BOOT_TICK_MS, BootCover, StaticVeil, bootTarget, easeProgress, takeBootCover, type Curtain } from './bootCover';
import contentsData from './contents.json';
import type { HandheldControl, HandheldView, HandheldViewOptions } from './handheld/graphics/handheldView';
import { loadTrace, READY_MARK } from '../../lib/profiler';
import { resourceCache } from '../../lib/resourceCache';
import { takeHomeResources } from './homeResources';
import { LCD_TEXEL, lcdBackground, paintLcd } from './handheld/lcdPaint';
import { LCD_HEIGHT, LCD_WIDTH, coverCrop, ditherToLcd } from './lcdDither';
import { previewFileUrl } from './previewMedia';
import { drawPreview } from './drawnPreviews';
import type { Graphics } from '../../runtime/render/graphics';
import { signalCoverage } from './staticScreen';
import { createChairCreak } from './chairCreak';
import { createClickSounds, type ClickKind } from './clickSounds';
import { createFanWind } from './fanWind';
import { createOutsideAmbience } from './outsideAmbience';
import { createLofiMusic } from './music';
import { TUNED } from './handheld/tuning';
import { newCanvas, prefersReducedMotion } from './canvasArt';

/** 마지막으로 화면에 띄운 콘텐츠. 콘텐츠에 들어갔다가 돌아오면 그 콘텐츠에서 다시 시작한다. */
const POSITION_KEY = storageKey('gameblog.handheldIndex');

/** 콘텐츠를 넘길 때 화면이 미끄러지는 시간(ms) */
const SLIDE_MS = 220;

/** 영상 미리 보기를 다시 그리는 간격(ms). 옛 액정처럼 뚝뚝 끊겨 보인다. */
const VIDEO_FRAME_MS = 110;

/** 신호가 잡혀 그림이 자리 잡기까지(ms) */
const SIGNAL_MS = 950;
/** 진행 막대가 다 찬 뒤 신호가 잡히기 전까지 머무는 시간(ms) */
const FULL_HOLD_MS = 60;

/** 화면 양옆에 그리는 넘기기 화살표 (오른쪽 화살표 모양. 왼쪽은 뒤집는다) */
const ARROW_ROWS = ['#', '##', '###', '####', '#####', '####', '###', '##', '#'];

/** 콘텐츠 번호를 목록 안으로 자른다. */
function clampIndex(value: number, count: number): number {
  return Math.min(Math.max(value, 0), Math.max(count - 1, 0));
}

function savedPosition(count: number): number {
  try {
    const value = Number(sessionStorage.getItem(POSITION_KEY));
    return Number.isInteger(value) ? clampIndex(value, count) : 0;
  } catch {
    return 0;
  }
}

function savePosition(index: number): void {
  try {
    sessionStorage.setItem(POSITION_KEY, String(index));
  } catch {
    // 저장소를 못 쓰면 돌아올 때 첫 콘텐츠에서 시작한다.
  }
}

/** 미리 보기 원본 */
type PreviewSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

/**
 * 미리 보기 원본(그림·영상·그린 그림)을 불러온다. 픽셀을 읽으므로 모두 CORS로 받는다 (리소스는 R2, 썸네일은 YouTube에 있다).
 * 그린 미리 보기(`draw`)는 그 자리에서 캔버스에 한 번 그린다 (`drawnPreviews.ts`).
 */
function loadSource(preview: LinkPreview): Promise<PreviewSource> {
  if (preview.kind === 'draw') {
    const canvas = drawPreview(preview.name);
    return canvas ? Promise.resolve(canvas) : Promise.reject(new Error('draw'));
  }
  return new Promise((resolve, reject) => {
    if (preview.kind === 'video') {
      const video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, autoplay: true, playsInline: true });
      video.crossOrigin = 'anonymous';
      video.addEventListener('loadeddata', () => resolve(video), { once: true });
      video.addEventListener('error', () => reject(new Error('video')), { once: true });
      video.src = previewFileUrl(preview.asset);
      void video.play().catch(() => {});
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.crossOrigin = 'anonymous';
    image.addEventListener('load', () => resolve(image), { once: true });
    if (preview.kind === 'youtube') {
      const { large, fallback } = youtubeThumbnails(preview.videoId);
      image.addEventListener(
        'error',
        () => {
          image.addEventListener('error', () => reject(new Error('image')), { once: true });
          image.src = fallback;
        },
        { once: true },
      );
      image.src = large;
    } else {
      image.addEventListener('error', () => reject(new Error('image')), { once: true });
      image.src = previewFileUrl(preview.asset);
    }
  });
}

/** 빈 화면 대신 보여 줄 마스크: 성긴 체크 무늬 */
function placeholderMask(): Uint8Array {
  const mask = new Uint8Array(LCD_WIDTH * LCD_HEIGHT);
  for (let y = 0; y < LCD_HEIGHT; y++)
    for (let x = 0; x < LCD_WIDTH; x++) mask[y * LCD_WIDTH + x] = (x >> 2) % 2 === (y >> 2) % 2 && (x + y) % 2 === 0 ? 1 : 0;
  return mask;
}

/** 그림·영상 한 장면을 액정 해상도로 줄여 어두운/빈 픽셀 마스크로 만든다. */
function sourceToMask(source: PreviewSource, scratch: CanvasRenderingContext2D): Uint8Array {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (!width || !height) return placeholderMask();
  const crop = coverCrop(width, height, LCD_WIDTH, LCD_HEIGHT);
  scratch.clearRect(0, 0, LCD_WIDTH, LCD_HEIGHT);
  scratch.imageSmoothingQuality = 'high';
  scratch.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, LCD_WIDTH, LCD_HEIGHT);
  try {
    return ditherToLcd(scratch.getImageData(0, 0, LCD_WIDTH, LCD_HEIGHT).data, LCD_WIDTH, LCD_HEIGHT);
  } catch {
    // 다른 출처 그림이라 픽셀을 못 읽으면 무늬로 대신한다.
    return placeholderMask();
  }
}

/** 화면에 보이지 않는 버튼. 3D 모델의 버튼과 같은 일을 하며, 스크린 리더와 Tab 키가 쓴다. */
function hiddenButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  return button;
}

/** 게임기 보기를 다루는 손잡이. 실행 틀의 프레임 고리가 `update`·`draw`를 부른다 (`home/index.ts`) */
export interface HandheldHandle {
  /** 프레임마다: 액정 넘기기와 신호가 잡히는 연출을 한 걸음 */
  update(now: number): void;
  /** 프레임마다: 움직인 것이 있으면 3D 장면을 그린다 */
  draw(now: number): void;
  /** 콘텐츠 틀이 덮었다: 그리기·영상·입력을 멈춘다 (리소스는 그대로 둔다) */
  suspend(): void;
  /** 콘텐츠 틀이 닫혔다: 다시 그린다 */
  resume(): void;
  dispose(): void;
}

/**
 * 메인 페이지의 휴대용 게임기 보기: three.js로 만든 게임기 3D 모델(`handheld/graphics/`)을 책상 위에 비스듬히 눕혀 두고,
 * 그 액정에 콘텐츠 미리 보기를 띄운다. 미리 보기는 액정 해상도(160 × 144)로 줄여 어두운 픽셀과 빈 픽셀로만 그린다.
 * 십자 버튼·B·화면 밀기·휠·화살표 키로 콘텐츠를 넘기고, 화면·A·START·Enter로 그 콘텐츠로 간다.
 * 3D 모델 코드는 이 보기를 열 때 따로 내려받고, 실행 틀이 만든 렌더러로 그린다.
 * 렌더러가 없으면(WebGPU·WebGL2를 못 씀) 액정 그림만 평면으로 보여 준다.
 */
/**
 * 3D 장면(보기)을 짓는 길: 장면이 들어갈 상자, 코드로 만드는 그림이 다 준비될 때, 보기 선택지를 받아 보기를 돌려준다.
 * three 길은 `threeHandheldView`, gpu 길은 `graphics/gpu/homeGpuView.ts`의 것이다
 */
export type HandheldViewFactory = (box: HTMLElement, resources: Promise<unknown>, options: HandheldViewOptions) => Promise<HandheldView>;

/** three 길 보기: three.js 장면 모듈·재질 셰이더를 내려받고, 그림이 준비되면 실행 틀의 렌더러로 짓는다 */
export function threeHandheldView(renderer: Graphics['webgpu']): HandheldViewFactory {
  return async (box, resources, options) => {
    const { createHandheldView } = await loadTrace.time('home:view-import', () => import('./handheld/graphics/handheldView'));
    if (!renderer) throw new Error('렌더러를 쓸 수 없습니다');
    // 재질·셰이더(TSL판) 모듈을 먼저 내려받는다
    const { usePbrBackend } = await loadTrace.time('home:pbr-import', () => import('./handheld/graphics/pbr'));
    await loadTrace.time('home:pbr-modules', () => usePbrBackend());
    await loadTrace.time('home:resources', () => resources);
    // 던져도 단계를 적는다 (`time`)
    return loadTrace.time('home:create-view', () => createHandheldView(box, renderer, options));
  };
}

export function showHandheld(root: HTMLElement, makeView: HandheldViewFactory): HandheldHandle {
  const contents: LinkedContent[] = newestFirst(loadContents(contentsData));
  const count = contents.length;

  const stage = document.createElement('nav');
  stage.className = 'handheld-stage';
  stage.setAttribute('aria-label', '콘텐츠');

  const titleText = loadPageTitle(contentsData).replace(/\n/g, ' ');
  const heading = document.createElement('h1');
  heading.className = 'handheld-a11y';
  heading.textContent = titleText;
  const titleCanvas = createRansomCanvas(titleText, { letterSize: 72 });

  // 스크린 리더·키보드용: 지금 콘텐츠로 가는 링크와 버튼들 (보이지 않는다)
  const screenLink = document.createElement('a');
  const controls = {
    prev: hiddenButton('이전 콘텐츠'),
    next: hiddenButton('다음 콘텐츠'),
    first: hiddenButton('처음 콘텐츠'),
    music: hiddenButton('배경 음악'),
  };
  const a11y = document.createElement('div');
  a11y.className = 'handheld-a11y';
  a11y.append(heading, screenLink, controls.prev, controls.next, controls.first, controls.music);

  // 배경 음악 (2026-12-13 사용자 요청, `music.ts`): 책상 스피커나 나무 라디오를 누르면 켜고 끈다. 스피커 음량 손잡이가 돌고 라디오 눈금판에 불이 들어온다.
  const music = createLofiMusic();
  const showMusic = () => {
    controls.music.setAttribute('aria-pressed', String(music.on));
    view?.setMusic(music.on);
  };
  music.onChange(showMusic);
  controls.music.setAttribute('aria-pressed', String(music.on));
  stage.append(a11y);
  // 책상 위 키보드 키·마우스·게임기·모니터 버튼의 효과음 (2026-12-13 사용자 요청, `clickSounds.ts`)
  const clickSounds = createClickSounds();
  // 의자를 돌릴 때의 "끼익끼익" (2026-12-14 사용자 요청, `chairCreak.ts`)
  const chairCreak = createChairCreak();
  // 책상 밑 선풍기가 도는 동안의 바람 소리 (2026-12-14 사용자 요청, `fanWind.ts`). 선풍기는 켜진 채 열고, 첫 누르기·키 입력에 바람이 인다.
  const fanWind = createFanWind();
  const outside = createOutsideAmbience();
  // 편집기 소리 탭의 미리 듣기 (개발 서버 전용, docs/content/home/sound.md "조정하기")
  let stopPreviews = () => {};
  if (import.meta.env.DEV) {
    const click = (kind: ClickKind): SoundPreview[] => [
      {
        label: '누르고 떼기',
        play: () => {
          clickSounds.play(kind, true);
          window.setTimeout(() => clickSounds.play(kind, false), 130);
        },
      },
    ];
    stopPreviews = registerSoundPreviews('home', {
      soundMusic: [{ label: '틀어 두기', help: '스피커를 켜지 않아도 들린다', hold: (on) => music.audition(on) }],
      soundKey: click('key'),
      soundMouse: click('mouse'),
      soundButton: click('button'),
      soundMonitor: click('monitor'),
      soundRobot: [{ label: '위융위융', play: () => clickSounds.playRobot() }],
      soundChair: [
        { label: '천천히 돌릴 때', play: () => chairCreak.preview(TUNED.soundChair.minSpeed) },
        { label: '빨리 돌릴 때', play: () => chairCreak.preview(TUNED.soundChair.fullSpeed) },
      ],
      soundFan: [{ label: '틀어 두기', help: '선풍기가 꺼져 있어도 들린다', hold: (on) => fanWind.audition(on) }],
      soundOutside: [{ label: '틀어 두기', help: '창을 다 연 것처럼 들린다. 켜면 차 한 대가 곧 지나간다', hold: (on) => outside.audition(on) }],
    });
  }

  // PC 화면 전용 (2026-12-12 사용자 결정): 장면은 늘 4:3 틀(`.handheld-frame`, 옛 CRT 비율)에 그리고, 비율이 다른 화면은 둘레를 어둡게 둔다.
  const frameBox = document.createElement('div');
  frameBox.className = 'handheld-frame';
  stage.append(frameBox);

  // 액정 텍스처: 픽셀 하나를 LCD_TEXEL 칸으로 키워 격자와 그림자를 넣는다.
  const lcd = newCanvas(LCD_WIDTH * LCD_TEXEL, LCD_HEIGHT * LCD_TEXEL);
  const lcdContext = lcd.getContext('2d');
  const pixels = lcdContext?.createImageData(lcd.width, lcd.height);
  const background = lcdBackground(LCD_WIDTH, LCD_HEIGHT);

  const scratchCanvas = newCanvas(LCD_WIDTH, LCD_HEIGHT);
  const scratch = scratchCanvas.getContext('2d', { willReadFrequently: true });

  const masks = new Map<number, Uint8Array>();
  const sources = new Map<number, Promise<PreviewSource | null>>();
  const blank = new Uint8Array(LCD_WIDTH * LCD_HEIGHT);

  let view: HandheldView | null = null;
  let index = count > 0 ? savedPosition(count) : 0;
  let slide: { from: number; direction: number; startTime: number } | null = null;
  /** 액정을 다시 칠할 것이 있다 (다음 프레임에 칠한다) */
  let lcdDirty = false;
  let videoTimer = 0;
  let disposed = false;
  /** 콘텐츠 틀이 화면을 덮은 동안 (`suspend`~`resume`): 그리기·영상·입력을 멈춘다. */
  let suspended = false;
  // 로딩 화면 (2026-12-13 사용자 요청: 노을 표지): 3D 모델, 지금 콘텐츠 미리 보기, 제목 글꼴이 준비될 때까지 노을 하늘에
  // 블로그 제목과 진행 줄을 띄운 표지로 페이지 전체를 덮는다. 다 되면 표지가 걷히고 밑의 3D 장면이 나온다 (`bootCover.ts`).
  // 카메라는 처음부터 지금 구도에 있다.
  let booting = true;
  // 로딩 화면: `main.ts`가 실행 틀을 받기 전에 먼저 띄운 것을 이어받는다.
  const cover = takeBootCover() ?? new BootCover();
  /** 지금 페이지를 덮은 막: 첫 로딩은 노을 표지, 콘텐츠에서 돌아올 때는 노이즈(`veil`) */
  let curtain: Curtain = cover;
  let veil: StaticVeil | null = null;
  const bootStart = cover.start;
  let bootTimer = 0;
  /** 막대가 다 찬 때 */
  let bootFullAt = 0;
  /** 신호가 잡히기 시작한 때 (0이면 아직 로딩 중) */
  let signalStart = 0;
  let signalTimer = 0;
  let viewSettled = false;
  const reduceMotion = prefersReducedMotion();
  const paintCurtain = (now: number, coverage?: number) => curtain.paint(now, coverage);

  const setPixel = (mask: Uint8Array, x: number, y: number, dark: boolean) => {
    if (x >= 0 && x < LCD_WIDTH && y >= 0 && y < LCD_HEIGHT) mask[y * LCD_WIDTH + x] = dark ? 1 : 0;
  };
  /** 넘길 콘텐츠가 있는 쪽에 화살표를 얹는다. 둘레는 빈 픽셀로 비워 그림 위에서도 보이게 한다. */
  const drawArrows = (mask: Uint8Array) => {
    const top = Math.round(LCD_HEIGHT / 2 - ARROW_ROWS.length / 2);
    const sides: [boolean, number][] = [
      [index > 0, -1],
      [index < count - 1, 1],
    ];
    for (const [show, side] of sides) {
      if (!show) continue;
      for (const pass of ['clear', 'ink'] as const) {
        ARROW_ROWS.forEach((row, r) => {
          for (let c = 0; c < row.length; c++) {
            const x = side > 0 ? LCD_WIDTH - 4 - row.length + c : 3 + row.length - 1 - c;
            if (pass === 'ink') setPixel(mask, x, top + r, true);
            else for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setPixel(mask, x + dx, top + r + dy, false);
          }
        });
      }
    }
  };

  /** 지금 화면(넘기는 중이면 옛 화면과 새 화면을 나란히)을 액정 텍스처로 칠한다. */
  const paint = (now: number) => {
    if (!lcdContext || !pixels) return;
    const current = masks.get(index) ?? blank;
    let composed: Uint8Array;
    if (slide) {
      const t = Math.min(1, (now - slide.startTime) / SLIDE_MS);
      const eased = 1 - (1 - t) ** 3;
      const previous = masks.get(slide.from) ?? blank;
      const shift = Math.round(eased * LCD_WIDTH);
      composed = new Uint8Array(current.length);
      for (let y = 0; y < LCD_HEIGHT; y++) {
        for (let x = 0; x < LCD_WIDTH; x++) {
          // 다음 콘텐츠는 오른쪽에서, 이전 콘텐츠는 왼쪽에서 들어온다.
          const sx = slide.direction > 0 ? x + shift : x - shift;
          composed[y * LCD_WIDTH + x] =
            sx >= 0 && sx < LCD_WIDTH
              ? previous[y * LCD_WIDTH + sx]
              : current[y * LCD_WIDTH + (slide.direction > 0 ? sx - LCD_WIDTH : sx + LCD_WIDTH)];
        }
      }
      if (t >= 1) slide = null;
    } else {
      composed = Uint8Array.from(current);
    }
    drawArrows(composed);
    paintLcd(composed, LCD_WIDTH, LCD_HEIGHT, background, pixels.data);
    lcdContext.putImageData(pixels, 0, 0);
    view?.lcdChanged();
  };

  const redraw = () => {
    lcdDirty = true;
  };

  /**
   * CRT 모니터 화면에 지금 콘텐츠의 미리 보기를 컬러 그대로 띄운다 (아직 안 왔으면 온 뒤에).
   * 왼쪽 옆 모니터는 2026-12-13부터 로파이 반복 그림을 띄운다 (`lofiLoop.ts`, 사용자 요청). 전에는 다음 콘텐츠였다.
   */
  const showOnMonitor = () => {
    const shown = index;
    const loading = sources.get(shown);
    if (!loading) view?.showOnMonitor(null);
    else
      void loading.then((source) => {
        if (!disposed && shown === index) view?.showOnMonitor(source);
      });
  };

  /** 지금 화면이 영상이면 일정한 간격으로 장면을 다시 읽어 그린다. */
  const playVideo = () => {
    window.clearInterval(videoTimer);
    videoTimer = 0;
    const shown = index;
    void sources.get(shown)?.then((source) => {
      if (disposed || suspended || shown !== index || !(source instanceof HTMLVideoElement) || !scratch) return;
      void source.play().catch(() => {});
      videoTimer = window.setInterval(() => {
        masks.set(shown, sourceToMask(source, scratch));
        view?.monitorFrameChanged();
        redraw();
      }, VIDEO_FRAME_MS);
    });
  };

  /** 그 콘텐츠의 미리 보기를 불러와 마스크를 만든다. 한 번 불러온 것은 다시 쓴다. */
  const prepare = (i: number) => {
    if (i < 0 || i >= count || sources.has(i) || !scratch) return;
    const loading = loadSource(contents[i].preview)
      .then((source) => {
        if (disposed) return null;
        masks.set(i, sourceToMask(source, scratch));
        if (i === index) {
          bootStep();
          redraw();
          if (source instanceof HTMLVideoElement) playVideo();
        }
        return source;
      })
      .catch(() => {
        masks.set(i, placeholderMask());
        if (i === index) {
          bootStep();
          redraw();
        }
        return null;
      });
    sources.set(i, loading);
  };

  const updateLink = () => {
    const content = contents[index];
    if (!content) {
      screenLink.removeAttribute('href');
      screenLink.textContent = '';
      return;
    }
    const { href, external } = targetLink(content.open);
    screenLink.href = href;
    screenLink.textContent = content.title;
    if (external) {
      screenLink.target = '_blank';
      screenLink.rel = 'noopener noreferrer';
    } else {
      screenLink.removeAttribute('target');
      screenLink.removeAttribute('rel');
    }
  };

  /** 로딩 중 한 번 (타이머와 준비가 하나 끝날 때마다): 진행 줄을 목표 쪽으로 채운다. 다 차면 잠깐 머문 뒤 표지를 걷는다. */
  function bootStep(): void {
    if (disposed || !booting || signalStart) return;
    const now = performance.now();
    const pictureReady = count === 0 || masks.has(index);
    const target = bootTarget(viewSettled, pictureReady, cover.fontsReady, now - bootStart);
    cover.shown = easeProgress(cover.shown, target);
    if (target >= 1 && cover.shown >= 0.999) {
      cover.shown = 1;
      bootFullAt ||= now;
      if (now - bootFullAt >= FULL_HOLD_MS) {
        startSignal(now);
        return;
      }
    }
    paintCurtain(now);
  }

  /** 막을 걷기 시작한다: 장면은 제자리에 둔 채 표지(돌아올 때는 노이즈)가 걷힌다 (움직임 줄이기면 바로 장면). */
  function startSignal(now: number): void {
    window.clearInterval(bootTimer);
    view?.setPaused(suspended);
    if (reduceMotion) {
      endSignal();
      return;
    }
    signalStart = now;
    // 프레임이 넘어가지 않는 기기에서도 덮개는 반드시 걷는다.
    signalTimer = window.setTimeout(endSignal, SIGNAL_MS + 400);
  }

  /** 걷는 중이면 한 프레임: 막을 그만큼 걷는다 */
  function stepSignal(time: number): void {
    if (disposed || !signalStart) return;
    const t = (time - signalStart) / SIGNAL_MS;
    if (t >= 1) {
      endSignal();
      return;
    }
    paintCurtain(time, signalCoverage(t));
  }

  /** 장면이 자리 잡았다: 막을 치우고 입력을 받는다. */
  function endSignal(): void {
    if (!booting) return;
    signalStart = 0;
    booting = false;
    window.clearTimeout(signalTimer);
    curtain.remove();
    if (Number.isNaN(loadTrace.readyAt)) loadTrace.mark(READY_MARK);
    settleResourceCache();
  }

  /** 첫 화면이 자리 잡은 뒤: 새로 만든 그림을 저장하고 쓰이지 않는 옛 항목을 지운다 (docs/lib/resourceCache.md "정리") */
  function settleResourceCache(): void {
    const cache = resourceCache();
    const summary = () => `맞음 ${cache.hits}(${cache.hitMs.toFixed(0)}ms) / 빗나감 ${cache.misses}(${cache.missMs.toFixed(0)}ms)`;
    loadTrace.setInfo('resourceCache', cache.enabled ? summary() : 'off');
    console.info(`[resourceCache] ${cache.enabled ? summary() : 'off'}`);
    if (!cache.enabled) return;
    window.setTimeout(() => {
      void cache.settle('home').then((report) => loadTrace.setInfo('resourceCache', `${summary()}, 저장 ${report.written}, 지움 ${report.removed}, 합 ${(report.bytes / 1024).toFixed(0)}KB`));
    }, 1500);
  }

  const goTo = (next: number) => {
    const clamped = clampIndex(next, count);
    if (booting || count === 0 || clamped === index) return;
    slide = { from: index, direction: Math.sign(clamped - index), startTime: performance.now() };
    index = clamped;
    savePosition(index);
    updateLink();
    prepare(index);
    prepare(index + 1);
    prepare(index - 1);
    playVideo();
    showOnMonitor();
    redraw();
  };
  const open = () => {
    if (!booting && count > 0) screenLink.click();
  };

  /** 게임기의 각 버튼이 하는 일 */
  const ACTIONS: Record<HandheldControl, () => void> = {
    left: () => goTo(index - 1),
    up: () => goTo(index - 1),
    b: () => goTo(index - 1),
    right: () => goTo(index + 1),
    down: () => goTo(index + 1),
    select: () => goTo(0),
    a: open,
    start: open,
    screen: open,
    play: open,
  };

  controls.prev.addEventListener('click', () => {
    view?.flash('left');
    ACTIONS.left();
  });
  controls.next.addEventListener('click', () => {
    view?.flash('right');
    ACTIONS.right();
  });
  controls.music.addEventListener('click', () => music.toggle());
  controls.first.addEventListener('click', () => {
    view?.flash('select');
    ACTIONS.select();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (suspended) return;
    const keys: Record<string, [HandheldControl, () => void]> = {
      ArrowLeft: ['left', ACTIONS.left],
      ArrowUp: ['up', ACTIONS.up],
      ArrowRight: ['right', ACTIONS.right],
      ArrowDown: ['down', ACTIONS.down],
      Home: ['select', ACTIONS.select],
      End: ['right', () => goTo(count - 1)],
    };
    const entry = keys[event.key];
    if (entry) {
      event.preventDefault();
      view?.flash(entry[0]);
      entry[1]();
      return;
    }
    // 링크나 버튼에 포커스가 없을 때 Enter는 A 버튼이다.
    const focused = document.activeElement;
    if (event.key === 'Enter' && !(focused instanceof HTMLButtonElement) && focused !== screenLink) {
      event.preventDefault();
      view?.flash('a');
      open();
    }
  };

  // 휠: 한 칸에 하나씩. 트랙패드처럼 잘게 오는 값은 모아서 넘긴다.
  let wheelSum = 0;
  let wheelLock = 0;
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1;
    wheelSum += (Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit;
    if (Math.abs(wheelSum) < 50 || performance.now() < wheelLock) return;
    goTo(index + Math.sign(wheelSum));
    wheelSum = 0;
    wheelLock = performance.now() + SLIDE_MS;
  };

  stage.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  // 로딩이 끝날 때까지 페이지 전체를 로딩 화면으로 가린다.
  paintCurtain(bootStart);
  bootTimer = window.setInterval(bootStep, BOOT_TICK_MS);

  root.replaceChildren(stage, cover.element);
  root.hidden = false;
  updateLink();
  prepare(index);
  prepare(index + 1);
  prepare(index - 1);
  playVideo();
  redraw();

  // 코드로 만드는 그림: 저장본 읽기와 워커로 미리 그리기를 `main.ts`가 모듈을 받는 동안 먼저 시작해 두었다
  const resourcesReady = takeHomeResources();

  // 3D 장면은 고른 길(three 길 `threeHandheldView`, gpu 길 `graphics/gpu/homeGpuView.ts`)이 따로 내려받아 짓는다. 못 그리면 액정 그림만 평면으로 보여 준다.
  void makeView(frameBox, resourcesReady, {
    lcdCanvas: lcd,
    titleCanvas,
    title: titleText,
    onPress: (control) => ACTIONS[control](),
    onSwipe: (direction) => goTo(index - direction),
    onSideScreen: () => goTo(index + 1),
    onSpeaker: () => {
      if (!booting && !suspended) music.toggle();
    },
    onRobot: () => {
      if (!booting && !suspended) clickSounds.playRobot();
    },
    onDeskClick: (kind, down) => {
      if (!booting && !suspended) clickSounds.play(kind, down);
    },
    onChairGrab: () => {
      if (!booting && !suspended) chairCreak.unlock();
    },
    onChairTurn: (delta, dt) => {
      if (!booting && !suspended) chairCreak.turn(delta, dt);
    },
    onFan: (on) => fanWind.set(on),
    onWindowOpen: (open) => outside.set(open),
  })
    .then(async (made) => {
      if (disposed) {
        made.dispose();
        return;
      }
      view = made;
      // 덮개가 가린 동안 재질을 미리 컴파일한다 (로딩 단계로 재어 첫 그리기와 견준다). 컴파일 중에는 그리지 않는다
      // (`warmUp`이 오래 걸리면 스스로 포기한다).
      view.setPaused(true);
      await loadTrace.time('home:compile', () => view?.warmUp() ?? Promise.resolve());
      if (disposed || !view) return;
      view.lcdChanged();
      showMusic();
      showOnMonitor();
      // 덮개가 다 가린 동안은 첫 장면 한 장만 그리고 멈춘다 (신호가 잡힐 때 다시 그린다).
      view.setPaused(booting || suspended);
      viewSettled = true;
      loadTrace.mark('home:view-ready');
      bootStep();
      // 점진 공개의 2단: 막이 걷히는 동안·걷힌 뒤 작은 소품을 하나씩 컴파일해 나타낸다 (docs/plans/progressiveLoad.md)
      void view.revealRest();
    })
    .catch(() => {
      if (disposed) return;
      lcd.className = 'handheld-flat';
      lcd.addEventListener('click', open);
      stage.append(lcd);
      viewSettled = true;
      bootStep();
    });

  const pauseVideos = () => {
    for (const loading of sources.values())
      void loading.then((source) => {
        if (source instanceof HTMLVideoElement) source.pause();
      });
  };

  /** 콘텐츠 틀이 덮었다: 3D 그리기와 영상만 멈추고 모델·텍스처·미리 보기는 메모리에 둔다. */
  const suspend = () => {
    if (suspended) return;
    suspended = true;
    music.setCovered(true);
    fanWind.setCovered(true);
    outside.setCovered(true);
    view?.setPaused(true);
    window.clearInterval(videoTimer);
    videoTimer = 0;
    pauseVideos();
  };

  /**
   * 콘텐츠에서 돌아왔다: 리소스는 그대로라 로딩 없이, 로딩 끝의 "신호가 잡히는" 연출만 다시 보여 주며 장면을 드러낸다
   * (2026-12-08 사용자 결정: 짧은 노이즈 전환). 첫 로딩이 아직 안 끝났으면 그 로딩을 그대로 잇는다.
   */
  const resume = () => {
    if (!suspended) return;
    suspended = false;
    music.setCovered(false);
    fanWind.setCovered(false);
    outside.setCovered(false);
    playVideo();
    if (booting) {
      // 첫 로딩 중: 덮개가 다 가린 동안은 멈춘 채, 신호가 잡히는 중이면 다시 그린다.
      view?.setPaused(signalStart === 0);
      return;
    }
    booting = true;
    curtain = veil ??= new StaticVeil();
    const now = performance.now();
    root.append(curtain.element);
    paintCurtain(now, signalCoverage(0));
    startSignal(now);
  };

  const dispose = () => {
    disposed = true;
    window.removeEventListener('keydown', onKeyDown);
    window.clearInterval(videoTimer);
    window.clearInterval(bootTimer);
    window.clearTimeout(signalTimer);
    cover.remove();
    veil?.remove();
    lcdDirty = false;
    view?.dispose();
    view = null;
    pauseVideos();
    stopPreviews();
    music.dispose();
    clickSounds.dispose();
    chairCreak.dispose();
    fanWind.dispose();
    outside.dispose();
  };

  const update = (now: number) => {
    stepSignal(now);
    if (!lcdDirty) return;
    paint(now);
    lcdDirty = slide !== null;
  };
  const draw = (now: number) => view?.draw(now);

  return { update, draw, dispose, suspend, resume };
}
