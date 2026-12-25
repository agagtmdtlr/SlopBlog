/**
 * 사진용 시계 (docs/dev/shot.md "구조"). 페이지가 보는 시각(`performance.now`, `Date`, `requestAnimationFrame`, 타이머)을 손으로 밀어,
 * 소프트웨어 그리기가 몇 초 걸려도 페이지에는 고른 프레임이 흐르고 같은 명령이 같은 그림을 낸다.
 * Vite도 같은 프로세스에서 돌므로 전역 `setTimeout`은 그대로 두고, `window.` 쪽 타이머만 이 시계를 쓴다.
 */
interface Timer {
  at: number;
  every: number | null;
  run: () => void;
}

export class VirtualClock {
  /** 페이지가 열린 뒤 흐른 ms */
  now = 0;
  private nextId = 1;
  private readonly timers = new Map<number, Timer>();
  private frames = new Map<number, (now: number) => void>();

  /** `epoch`: 페이지가 열린 때의 달력 시각 (ms) */
  constructor(readonly epoch: number) {}

  readonly setTimeout = (run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): number => this.add(ms, null, () => run(...args));
  readonly setInterval = (run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): number => this.add(ms, Math.max(1, ms), () => run(...args));
  readonly clearTimer = (id?: number): void => {
    if (id !== undefined) this.timers.delete(id);
  };
  readonly requestFrame = (run: (now: number) => void): number => {
    this.frames.set(this.nextId, run);
    return this.nextId++;
  };
  readonly cancelFrame = (id: number): void => {
    this.frames.delete(id);
  };

  private add(ms: number, every: number | null, run: () => void): number {
    this.timers.set(this.nextId, { at: this.now + Math.max(0, ms), every, run });
    return this.nextId++;
  }

  /** 시각을 `ms`만큼 밀며 때가 된 타이머를 차례로 부르고, 이번 프레임을 돌린다 */
  step(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      let due: [number, Timer] | null = null;
      for (const entry of this.timers) if (entry[1].at <= end && (!due || entry[1].at < due[1].at)) due = entry;
      if (!due) break;
      const [id, timer] = due;
      this.now = Math.max(this.now, timer.at);
      if (timer.every === null) this.timers.delete(id);
      else timer.at += timer.every;
      timer.run();
    }
    this.now = end;
    const frames = [...this.frames.values()];
    this.frames.clear();
    for (const run of frames) run(this.now);
  }

  /** 전역 `performance.now`와 `Date`를 이 시계로 바꾼다 */
  install(): void {
    const clock = this;
    Object.defineProperty(performance, 'now', { value: () => clock.now, configurable: true });
    const RealDate = Date;
    globalThis.Date = class extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(clock.epoch + clock.now);
        else super(...(args as [number]));
      }
      static override now(): number {
        return clock.epoch + clock.now;
      }
    } as DateConstructor;
  }
}

/** 씨앗이 정해진 `Math.random` (mulberry32) */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
