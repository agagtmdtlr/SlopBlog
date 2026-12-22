import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIDE_DELAY_MS, SHOW_DELAY_MS, SHOW_FOR_MS, createHintTiming, hintFor, placeHint, sameTarget, type HintTarget } from './hoverHint';
import type { HandheldControl } from './view';

const CONTROLS: HandheldControl[] = ['left', 'right', 'up', 'down', 'a', 'b', 'select', 'start', 'screen', 'play'];

describe('hintFor', () => {
  it('모든 버튼·화면에 글이 있다', () => {
    for (const control of CONTROLS) {
      expect(hintFor({ kind: 'handheld', control }, false).text).not.toBe('');
      expect(hintFor({ kind: 'monitor', control, side: false }, false).text).not.toBe('');
      expect(hintFor({ kind: 'monitor', control, side: true }, false).text).not.toBe('');
    }
  });

  it('버튼 글은 하는 일(handheldPage의 ACTIONS)을 따른다', () => {
    const text = (control: HandheldControl) => hintFor({ kind: 'handheld', control }, false).text;
    expect(new Set(['left', 'up', 'b'].map((c) => text(c as HandheldControl)))).toEqual(new Set(['previous']));
    expect(new Set(['right', 'down'].map((c) => text(c as HandheldControl)))).toEqual(new Set(['next']));
    expect(text('a')).toBe(text('start'));
  });

  it('옆 모니터 화면은 다음으로, 주인공 모니터·게임기 화면은 열기다', () => {
    expect(hintFor({ kind: 'monitor', control: 'screen', side: true }, false).text).toContain('next');
    // 주인공 모니터 화면은 PLAY 버튼으로만 연다
    expect(hintFor({ kind: 'monitor', control: 'screen', side: false }, false).text).toContain('browse');
    expect(hintFor({ kind: 'monitor', control: 'screen', side: false }, false).text).not.toContain('open');
    expect(hintFor({ kind: 'handheld', control: 'screen' }, false).text).toContain('open');
    expect(hintFor({ kind: 'monitor', control: 'play', side: false }, false).text).toBe('click to play');
  });

  it('스피커·라디오 글은 음악 상태를 따른다', () => {
    const speaker: HintTarget = { kind: 'speaker' };
    expect(hintFor(speaker, false).text).toContain('play');
    expect(hintFor(speaker, true).text).toContain('stop');
  });

  it('마우스 버튼은 누르기와 끌기를, 몸체는 끌기를 알린다', () => {
    expect(hintFor({ kind: 'mouse', button: true }, false)).toEqual({ text: 'click the mouse button', sub: 'hold and drag to grab the mug' });
    expect(hintFor({ kind: 'mouse', button: false }, false).text).toContain('drag');
    expect(sameTarget({ kind: 'mouse', button: true }, { kind: 'mouse', button: false })).toBe(false);
  });

  it('의자는 끌어서 돌린다고 알린다', () => {
    expect(hintFor({ kind: 'chair' }, false).text).toContain('drag');
  });

  it('선풍기 글은 켜졌는지를 따른다', () => {
    const fan: HintTarget = { kind: 'fan' };
    expect(hintFor(fan, false, true).text).toContain('off');
    expect(hintFor(fan, false, false).text).toContain('on');
    expect(hintFor(fan, false).text).toContain('off');
  });

  it('창은 열려 있으면 닫기, 닫혀 있으면 열기를 끌어서 한다고 알린다', () => {
    expect(hintFor({ kind: 'window', open: true }, false).text).toBe('drag to close the window');
    expect(hintFor({ kind: 'window', open: false }, false).text).toBe('drag to open the window');
  });

  it('글은 영어 소문자다', () => {
    const all: HintTarget[] = [
      ...CONTROLS.map((control): HintTarget => ({ kind: 'handheld', control })),
      ...CONTROLS.map((control): HintTarget => ({ kind: 'monitor', control, side: true })),
      { kind: 'key' },
      { kind: 'mouse', button: true },
      { kind: 'mouse', button: false },
      { kind: 'fan' },
      { kind: 'robot' },
      { kind: 'chair' },
      { kind: 'speaker' },
      { kind: 'window', open: true },
      { kind: 'window', open: false },
    ];
    for (const target of all)
      for (const on of [false, true]) {
        const hint = hintFor(target, on);
        for (const line of [hint.text, hint.sub ?? '']) expect(line).toBe(line.toLowerCase());
      }
  });
});

describe('placeHint', () => {
  const W = 800;
  const H = 600;

  it('넓으면 포인터 위에, 꼬리 쪽이 포인터에 오게 놓는다', () => {
    const spot = placeHint(400, 300, 120, 40, W, H);
    expect(spot.below).toBe(false);
    expect(spot.flipX).toBe(false);
    expect(spot.top + 40).toBeLessThan(300);
    expect(spot.left).toBeLessThan(400);
    expect(spot.left + 120).toBeGreaterThan(400);
  });

  it('위가 모자라면 아래로, 오른쪽이 모자라면 왼쪽으로 뒤집는다', () => {
    const top = placeHint(400, 10, 120, 40, W, H);
    expect(top.below).toBe(true);
    expect(top.top).toBeGreaterThan(10);
    const right = placeHint(790, 300, 120, 40, W, H);
    expect(right.flipX).toBe(true);
    expect(right.left + 120).toBeLessThanOrEqual(W);
  });

  it('어디에 있어도 틀 안이다', () => {
    for (const [x, y] of [
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
      [5, 300],
    ]) {
      const spot = placeHint(x, y, 200, 50, W, H);
      expect(spot.left).toBeGreaterThanOrEqual(0);
      expect(spot.top).toBeGreaterThanOrEqual(0);
      expect(spot.left + 200).toBeLessThanOrEqual(W);
      expect(spot.top + 50).toBeLessThanOrEqual(H);
    }
  });
});

describe('createHintTiming', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const radio: HintTarget = { kind: 'speaker' };
  const next: HintTarget = { kind: 'handheld', control: 'right' };
  const setup = () => {
    const log: string[] = [];
    const timing = createHintTiming({
      show: (target) => log.push(`show ${target.kind}`),
      move: () => log.push('move'),
      hide: () => log.push('hide'),
    });
    return { log, timing };
  };

  it('머물면 잠깐 보였다가 저절로 사라진다', () => {
    const { log, timing } = setup();
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS - 1);
    expect(timing.shown).toBeNull();
    vi.advanceTimersByTime(1);
    expect(timing.shown).toEqual(radio);
    vi.advanceTimersByTime(SHOW_FOR_MS);
    expect(timing.shown).toBeNull();
    expect(log).toEqual(['show speaker', 'hide']);
  });

  it('사라진 뒤에는 떠났다 다시 올 때까지 다시 띄우지 않는다', () => {
    const { timing } = setup();
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS + SHOW_FOR_MS);
    for (let i = 0; i < 20; i++) {
      timing.hover(radio);
      vi.advanceTimersByTime(100);
    }
    expect(timing.shown).toBeNull();
    timing.hover(null);
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS);
    expect(timing.shown).toEqual(radio);
  });

  it('훑고 지나가면 띄우지 않는다', () => {
    const { timing } = setup();
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS / 2);
    timing.hover(null);
    vi.advanceTimersByTime(SHOW_DELAY_MS * 2);
    expect(timing.shown).toBeNull();
  });

  it('보이는 동안 다른 것으로 옮기면 그 글로 바꾸고 다시 잰다', () => {
    const { timing } = setup();
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS + SHOW_FOR_MS - 100);
    timing.hover(next);
    expect(timing.shown).toEqual(next);
    vi.advanceTimersByTime(SHOW_FOR_MS - 1);
    expect(timing.shown).toEqual(next);
    vi.advanceTimersByTime(1);
    expect(timing.shown).toBeNull();
  });

  it('보이는 동안 떠나면 잠깐 뒤 숨긴다', () => {
    const { timing } = setup();
    timing.hover(radio);
    vi.advanceTimersByTime(SHOW_DELAY_MS);
    timing.hover(null);
    vi.advanceTimersByTime(HIDE_DELAY_MS);
    expect(timing.shown).toBeNull();
  });

  it('터치는 바로 보였다가 같은 시간 뒤 사라진다', () => {
    const { timing } = setup();
    timing.tap(next);
    expect(timing.shown).toEqual(next);
    vi.advanceTimersByTime(SHOW_FOR_MS);
    expect(timing.shown).toBeNull();
  });
});
