import type { HandheldControl } from './view';
import { HOME_TITLE_CARD } from '../titleCardStyle';

/**
 * 누를 수 있는 소품에 포인터를 올리면 띄우는 말풍선 안내 (2026-12-13 사용자 요청, docs/content/home/hoverHint.md).
 * 글은 사이트 제목처럼 영어 소문자, 글꼴은 제목 카드 부제의 손글씨(Caveat)다. three.js를 가져오지 않는다.
 */

/** 포인터 아래의 누를 수 있는 것 (`graphics/gpu/homeTouch.ts`의 고른 결과에서 메시만 뺀 것) */
export type HintTarget =
  | { readonly kind: 'handheld'; readonly control: HandheldControl }
  | { readonly kind: 'monitor'; readonly control: HandheldControl; readonly side: boolean }
  | { readonly kind: 'key' }
  | { readonly kind: 'mouse'; readonly button: boolean }
  | { readonly kind: 'speaker' }
  | { readonly kind: 'robot' }
  | { readonly kind: 'fan' }
  | { readonly kind: 'tv' }
  | { readonly kind: 'chair' }
  /** 미닫이 창 (끌어 여닫는다). `open`: 반 넘게 열려 있는지 */
  | { readonly kind: 'window'; readonly open: boolean };

export interface Hint {
  /** 큰 줄: 누르면 일어나는 일 */
  readonly text: string;
  /** 작은 줄: 같은 일을 하는 다른 방법 */
  readonly sub?: string;
}

/** 게임기·모니터 버튼마다 하는 일 (`handheldPage.ts`의 `ACTIONS`와 같다) */
const BUTTON_HINTS: Record<Exclude<HandheldControl, 'screen'>, Hint> = {
  left: { text: 'previous', sub: '← key or scroll up' },
  up: { text: 'previous', sub: '↑ key or scroll up' },
  b: { text: 'previous', sub: '← key or scroll up' },
  right: { text: 'next', sub: '→ key or scroll down' },
  down: { text: 'next', sub: '↓ key or scroll down' },
  a: { text: 'open it', sub: 'or press enter' },
  start: { text: 'open it', sub: 'or press enter' },
  play: { text: 'click to play' },
  select: { text: 'back to the first', sub: 'or press home' },
};

const BROWSE = 'drag sideways to browse';

/** 고른 것에 맞는 안내. `musicOn`은 스피커·라디오 글을, `fanOn`은 선풍기 글을 켜기·끄기로 나눈다 */
export function hintFor(target: HintTarget, musicOn: boolean, fanOn = true): Hint {
  switch (target.kind) {
    case 'speaker':
      return musicOn ? { text: 'click to stop the music' } : { text: 'click to play some lofi' };
    case 'fan':
      return fanOn ? { text: 'click to turn the fan off' } : { text: 'click to turn the fan on' };
    case 'robot':
      return { text: 'click to wake the robot' };
    case 'tv':
      return { text: 'click to open the github repo' };
    // 의자는 끌어서 돌린다 (2026-12-14, `chairSwivel.ts`)
    case 'chair':
      return { text: 'drag to spin the chair' };
    case 'window':
      return { text: target.open ? 'drag to close the window' : 'drag to open the window' };
    // 키보드 키는 눌리는 모양만 있다. 마우스를 끌면 왼쪽 모니터 속 포인터가 움직이고, 버튼을 누른 채 끌면 화면 속 머그를 집어 옮긴다 (2026-12-14)
    case 'key':
      return { text: 'click to press a key' };
    case 'mouse':
      return target.button ? { text: 'click the mouse button', sub: 'hold and drag to grab the mug' } : { text: 'drag to move the pointer' };
    case 'monitor':
      // 주인공 모니터 화면은 PLAY 버튼으로만 연다 (2026-12-14 사용자 결정)
      if (target.control === 'screen') return target.side ? { text: 'click for the next one', sub: BROWSE } : { text: BROWSE, sub: 'click play to open' };
      return BUTTON_HINTS[target.control];
    case 'handheld':
      return target.control === 'screen' ? { text: 'click to open', sub: BROWSE } : BUTTON_HINTS[target.control];
  }
}

export interface HintPlacement {
  readonly left: number;
  readonly top: number;
  /** 꼬리가 위쪽(말풍선이 포인터 아래)인지 */
  readonly below: boolean;
  /** 꼬리가 오른쪽(말풍선이 포인터 왼쪽)인지 */
  readonly flipX: boolean;
}

/** 포인터와 말풍선 사이 틈 (px) */
const GAP = 14;
/** 포인터 아래로 놓을 때 커서 그림을 비켜 갈 거리 (px) */
const CURSOR = 22;
/** 틀 가장자리에서 띄울 거리 (px) */
const EDGE = 6;
/** 말풍선 모서리에서 꼬리까지 (px). 꼬리 끝이 포인터에 오게 말풍선을 이만큼 옆으로 옮긴다 */
const TAIL = 18;

/**
 * 말풍선 자리 (틀 좌표, px). 처음에는 포인터 오른쪽 위에 꼬리를 포인터로 두고, 위가 모자라면 아래로, 오른쪽이 모자라면 왼쪽으로 뒤집는다.
 * 그래도 틀을 넘으면 틀 안으로 민다.
 */
export function placeHint(x: number, y: number, width: number, height: number, frameWidth: number, frameHeight: number): HintPlacement {
  const below = y - GAP - height < EDGE;
  const flipX = x - TAIL + width > frameWidth - EDGE;
  const left = flipX ? x + TAIL - width : x - TAIL;
  const top = below ? y + CURSOR : y - GAP - height;
  const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max - EDGE));
  return { left: clamp(left, frameWidth - width), top: clamp(top, frameHeight - height), below, flipX };
}

/** 같은 것 위에 이만큼(ms) 머물러야 띄운다 (훑고 지나갈 때 번쩍이지 않게) */
export const SHOW_DELAY_MS = 220;
/**
 * 띄운 뒤 이만큼(ms) 보이고 저절로 사라진다 (2026-12-13 사용자 요청: 계속 띄우지 말고 올렸을 때 잠깐만).
 * 터치로 눌렀을 때도 같다.
 */
export const SHOW_FOR_MS = 1800;
/** 버튼 사이 틈을 지날 때 바로 지우지 않고 기다리는 시간 (ms) */
export const HIDE_DELAY_MS = 140;

export interface HoverHint {
  /** 포인터가 (틀 좌표) `x`, `y`에 있고 그 아래 것이 `target`이다. 없으면 null */
  hover(target: HintTarget | null, x: number, y: number): void;
  /** 터치로 누른 곳의 안내를 잠깐 보인다 (누르기는 막지 않는다) */
  tap(target: HintTarget, x: number, y: number): void;
  /** 음악이 켜졌는지: 스피커·라디오 글이 따라 바뀐다 */
  setMusic(on: boolean): void;
  /** 선풍기가 켜졌는지: 선풍기 글이 따라 바뀐다 */
  setFan(on: boolean): void;
  /** 바로 숨긴다 (누르기·밀기 시작, 틀이 덮음, 포인터가 떠남) */
  hide(): void;
  dispose(): void;
}

export const sameTarget = (a: HintTarget | null, b: HintTarget | null): boolean => {
  if (!a || !b) return a === b;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'monitor' && b.kind === 'monitor') return a.control === b.control && a.side === b.side;
  if (a.kind === 'handheld' && b.kind === 'handheld') return a.control === b.control;
  if (a.kind === 'mouse' && b.kind === 'mouse') return a.button === b.button;
  if (a.kind === 'window' && b.kind === 'window') return a.open === b.open;
  return true;
};

/** 말풍선을 실제로 보이고 숨기는 쪽 (`createHoverHint`의 DOM, 테스트에서는 기록) */
export interface HintView {
  /** `target`의 글로 지금 포인터 자리에 보인다 (이미 보이면 글만 바꾼다) */
  show(target: HintTarget): void;
  /** 보이는 동안 포인터를 따라 옮긴다 */
  move(): void;
  hide(): void;
}

export interface HintTiming {
  hover(target: HintTarget | null): void;
  tap(target: HintTarget): void;
  /** 보이는 중인 것 (없으면 null) */
  readonly shown: HintTarget | null;
  hide(): void;
  dispose(): void;
}

/**
 * 언제 보이고 숨길지 (DOM 없음). 한 대상 위에 `SHOW_DELAY_MS` 머물면 보이고, `SHOW_FOR_MS` 뒤 저절로 사라진다.
 * 사라진 뒤에는 포인터가 그 대상을 떠났다 다시 올 때까지 다시 띄우지 않는다. 보이는 동안 다른 대상으로 옮기면 글을 바꾸고 시간을 다시 잰다.
 */
export function createHintTiming(view: HintView): HintTiming {
  /** 포인터 아래 대상 */
  let under: HintTarget | null = null;
  /** 보이는 대상 */
  let shown: HintTarget | null = null;
  /** 이미 보였다 사라진 대상: 떠날 때까지 다시 띄우지 않는다 */
  let spent: HintTarget | null = null;
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  let lifeTimer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const clear = () => {
    clearTimeout(showTimer);
    clearTimeout(lifeTimer);
    clearTimeout(hideTimer);
    showTimer = lifeTimer = hideTimer = undefined;
  };
  /** 다 보였다: 숨기고 떠날 때까지 다시 띄우지 않는다 */
  const expire = () => {
    clear();
    spent = shown;
    shown = null;
    view.hide();
  };
  const reveal = (target: HintTarget) => {
    clear();
    shown = target;
    view.show(target);
    lifeTimer = setTimeout(expire, SHOW_FOR_MS);
  };
  const hide = () => {
    clear();
    shown = null;
    under = null;
    view.hide();
  };

  return {
    hover(target) {
      if (!target) {
        clearTimeout(showTimer);
        showTimer = undefined;
        under = null;
        spent = null;
        if (shown && hideTimer === undefined) hideTimer = setTimeout(hide, HIDE_DELAY_MS);
        return;
      }
      clearTimeout(hideTimer);
      hideTimer = undefined;
      const changed = !sameTarget(target, under);
      under = target;
      if (changed) spent = null;
      if (shown) {
        if (changed) reveal(target);
        else view.move();
        return;
      }
      if (sameTarget(target, spent)) return;
      if (changed || showTimer === undefined) {
        clearTimeout(showTimer);
        showTimer = setTimeout(() => {
          showTimer = undefined;
          if (under) reveal(under);
        }, SHOW_DELAY_MS);
      }
    },
    tap(target) {
      under = target;
      reveal(target);
    },
    get shown() {
      return shown;
    },
    hide,
    dispose: clear,
  };
}

/**
 * 말풍선 하나를 틀(`container`) 안에 두고 옮긴다. 누르기를 막지 않고(`pointer-events: none`) 스크린 리더에는 숨긴다
 * (같은 일은 보이지 않는 링크·버튼 `.handheld-a11y`가 알린다). 글이 바뀔 때만 크기를 재고, 움직일 때는 `transform`만 바꾼다.
 */
export function createHoverHint(container: HTMLElement): HoverHint {
  const bubble = document.createElement('div');
  bubble.className = 'home-hint';
  bubble.setAttribute('aria-hidden', 'true');
  bubble.style.fontFamily = `'${HOME_TITLE_CARD.subtitleFont}', 'Segoe Print', 'Comic Sans MS', cursive`;
  const main = document.createElement('span');
  main.className = 'home-hint-text';
  const sub = document.createElement('span');
  sub.className = 'home-hint-sub';
  bubble.append(main, sub);
  container.append(bubble);

  let shownText = '';
  let musicOn = false;
  let fanOn = true;
  let size = { width: 0, height: 0 };
  let last = { x: 0, y: 0 };

  /** 글을 넣고 크기를 잰다 (글이 바뀔 때만) */
  const write = (target: HintTarget) => {
    const hint = hintFor(target, musicOn, fanOn);
    const key = `${hint.text}\n${hint.sub ?? ''}`;
    if (key === shownText) return;
    shownText = key;
    main.textContent = hint.text;
    sub.textContent = hint.sub ?? '';
    sub.hidden = !hint.sub;
    size = { width: bubble.offsetWidth, height: bubble.offsetHeight };
  };

  const place = () => {
    const spot = placeHint(last.x, last.y, size.width, size.height, container.clientWidth, container.clientHeight);
    bubble.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
    bubble.classList.toggle('is-below', spot.below);
    // 꼬리는 포인터 바로 위(아래)에. 틀 가장자리에서 밀렸어도 포인터를 가리킨다
    bubble.style.setProperty('--tail', `${Math.round(Math.max(12, Math.min(size.width - 12, last.x - spot.left)))}px`);
  };

  const timing = createHintTiming({
    show(target) {
      write(target);
      place();
      bubble.classList.add('is-visible');
    },
    move: place,
    hide() {
      bubble.classList.remove('is-visible');
    },
  });

  return {
    hover(target, x, y) {
      last = { x, y };
      timing.hover(target);
    },
    tap(target, x, y) {
      last = { x, y };
      timing.tap(target);
    },
    setMusic(on) {
      musicOn = on;
      const shown = timing.shown;
      if (shown?.kind === 'speaker') {
        write(shown);
        place();
      }
    },
    setFan(on) {
      fanOn = on;
      const shown = timing.shown;
      if (shown?.kind === 'fan') {
        write(shown);
        place();
      }
    },
    hide: timing.hide,
    dispose() {
      timing.dispose();
      bubble.remove();
    },
  };
}
