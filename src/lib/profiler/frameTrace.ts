/**
 * 튄 프레임 잡기 (docs/lib/profiler.md "튄 프레임"). 평균·최대는 몇 프레임에 한 번 튀는 일을 묻어 버리므로,
 * 최근 프레임마다 간격·일 시간·구간 시간을 고리 버퍼에 그대로 남기고, 간격이 평소(중앙값)보다 크게 길었던 프레임을 골라
 * 그 프레임에서 평소보다 길었던 구간을 원인으로 적는다 (2026-12-14 사용자 요청: 튀는 현상은 평균 집계로 찾기 어렵다).
 * 매 프레임 새 객체를 만들지 않는다 (재는 일이 GC를 부르면 안 된다). DOM·타이머 없음.
 */

/** 남기는 프레임 수 (60fps에서 약 17초) */
export const TRACE_FRAMES = 1024;
/** 프레임마다 남기는 구간 수의 상한. 넘는 구간은 기록에 들지 않는다 (평균 줄에는 든다). */
export const MAX_TRACE_SECTIONS = 32;
/** 튄 프레임과 백분위를 보는 최근 시간 (ms) */
export const HITCH_WINDOW_MS = 10_000;
/** 간격이 중앙값의 이 배 이상이고 */
export const HITCH_RATIO = 1.5;
/** 중앙값보다 이만큼(ms) 이상 길면 튄 프레임 */
export const HITCH_MIN_EXCESS_MS = 8;
/** 원인으로 적는 가장 작은 초과 (ms). 휴대폰 시계는 0.1 ms 안팎으로 거칠다. */
export const CAUSE_MIN_MS = 1;
/** 모바일 목표 30fps의 한 프레임 (ms, 2026-12-14 사용자 결정) */
export const FRAME_BUDGET_MS = 1000 / 30;
/** 이보다 긴 간격은 탭을 가렸다 돌아온 것으로 보고 버린다 (ms) */
const MAX_INTERVAL_MS = 1000;

/**
 * 튄 프레임 하나의 원인 후보: 구간 이름, `js`(구간 밖 자바스크립트 일), `probe`(GPU 어림 표본이 일부러 GPU를 기다린 시간, 프로파일러 자신의 몫),
 * `outside`(프레임 일 밖: GC·브라우저·GPU·화면 갱신 놓침)
 */
export interface HitchCause {
  readonly name: string;
  /** 평소(중앙값)보다 길었던 시간 (ms) */
  readonly excessMs: number;
}

/** 튄 프레임 하나 */
export interface Hitch {
  /** 프레임 시작 시각 (ms, 프로파일러 시계) */
  readonly at: number;
  /** 이 프레임 시작부터 다음 프레임 시작까지 (ms) */
  readonly intervalMs: number;
  /** 평소 간격(중앙값)보다 길었던 시간 (ms) */
  readonly excessMs: number;
  /** 이 프레임의 일(실행 틀 한 프레임) 시간 (ms) */
  readonly workMs: number;
  /** 원인 후보, 큰 차례 */
  readonly causes: readonly HitchCause[];
}

/** 같은 첫째 원인으로 튄 프레임 묶음 */
export interface HitchGroup {
  readonly name: string;
  readonly count: number;
  /** 그 원인의 평균 초과 (ms) */
  readonly averageExcessMs: number;
}

/** 최근 `HITCH_WINDOW_MS`의 프레임 간격 분포와 튄 프레임 */
export interface HitchReport {
  /** 본 프레임 수 */
  readonly frames: number;
  /** 본 시간 (ms) */
  readonly spanMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  /** 간격이 `FRAME_BUDGET_MS`를 넘은 프레임의 몫 (0~1) */
  readonly overBudget: number;
  /** 튄 프레임, 오래된 차례 */
  readonly hitches: readonly Hitch[];
  /** 첫째 원인별 묶음, 많은 차례 */
  readonly groups: readonly HitchGroup[];
}

/** 프레임마다 간격·일·구간 시간을 남기는 고리 버퍼 */
export class FrameTrace {
  private readonly names: string[] = [];
  private readonly index = new Map<string, number>();
  private readonly begin = new Float64Array(TRACE_FRAMES);
  private readonly interval = new Float64Array(TRACE_FRAMES).fill(Number.NaN);
  private readonly work = new Float64Array(TRACE_FRAMES);
  private readonly wait = new Float64Array(TRACE_FRAMES);
  private readonly probe = new Float64Array(TRACE_FRAMES);
  private readonly sectionStart = new Float64Array(TRACE_FRAMES * MAX_TRACE_SECTIONS).fill(Number.NaN);
  private readonly sectionDur = new Float64Array(TRACE_FRAMES * MAX_TRACE_SECTIONS);
  /** 다음에 쓸 칸 */
  private head = 0;
  private count = 0;
  /** 지금 쓰는 프레임의 칸 (없으면 -1) */
  private current = -1;
  private readonly scratch = new Float64Array(TRACE_FRAMES);
  private hitchLine = Number.POSITIVE_INFINITY;

  /** 마지막 `report`가 정한 튄 프레임 문턱 (ms): 이 간격 이상이면 튄 프레임. 아직 없으면 무한대 (실시간 그래프가 색을 고른다) */
  get hitchThresholdMs(): number {
    return this.hitchLine;
  }

  /**
   * 간격이 닫힌 최근 프레임의 간격을 `out`에 오래된 차례로 채우고 채운 수를 돌려준다 (실시간 그래프, 새 객체를 만들지 않음).
   * 버린 간격(탭을 가렸다 돌아옴)은 NaN이다.
   */
  recentIntervals(out: Float64Array): number {
    // 맨 끝 칸은 아직 간격이 닫히지 않은 지금 프레임이다.
    const closed = Math.max(0, this.count - 1);
    const n = Math.min(out.length, closed);
    for (let i = 0; i < n; i++) {
      const slot = (this.head - 1 - n + i + 2 * TRACE_FRAMES) % TRACE_FRAMES;
      out[i] = this.interval[slot];
    }
    return n;
  }

  /** 구간 이름의 번호. 처음 보면 매기고, 상한을 넘으면 -1 */
  sectionIndex(name: string): number {
    const known = this.index.get(name);
    if (known !== undefined) return known;
    if (this.names.length >= MAX_TRACE_SECTIONS) return -1;
    const i = this.names.length;
    this.names.push(name);
    this.index.set(name, i);
    return i;
  }

  sectionNames(): readonly string[] {
    return this.names;
  }

  /** 프레임 처음. 앞 프레임의 간격을 닫는다. */
  startFrame(at: number): void {
    if (this.count > 0) {
      const prev = (this.head - 1 + TRACE_FRAMES) % TRACE_FRAMES;
      const gap = at - this.begin[prev];
      this.interval[prev] = gap > 0 && gap <= MAX_INTERVAL_MS ? gap : Number.NaN;
    }
    const slot = this.head;
    this.begin[slot] = at;
    this.interval[slot] = Number.NaN;
    this.work[slot] = 0;
    this.wait[slot] = 0;
    this.probe[slot] = 0;
    this.sectionStart.fill(Number.NaN, slot * MAX_TRACE_SECTIONS, (slot + 1) * MAX_TRACE_SECTIONS);
    this.sectionDur.fill(0, slot * MAX_TRACE_SECTIONS, (slot + 1) * MAX_TRACE_SECTIONS);
    this.current = slot;
    this.head = (slot + 1) % TRACE_FRAMES;
    this.count = Math.min(this.count + 1, TRACE_FRAMES);
  }

  /** 지금 프레임의 구간 하나 (`start`는 프로파일러 시계 시각). 한 프레임에 같은 구간을 여러 번 돌면 시간을 더한다. */
  addSection(index: number, start: number, durMs: number): void {
    if (this.current < 0 || index < 0) return;
    const k = this.current * MAX_TRACE_SECTIONS + index;
    if (Number.isNaN(this.sectionStart[k])) this.sectionStart[k] = start;
    this.sectionDur[k] += durMs;
  }

  /**
   * 프레임 끝. `workMs`는 실행 틀 한 프레임 일(어림 표본 기다림을 뺀 것), `waitMs`는 그중 GPU를 기다린 시간,
   * `probeMs`는 GPU 어림 표본이 일부러 기다린 시간이다.
   */
  endFrame(workMs: number, waitMs: number, probeMs = 0): void {
    if (this.current < 0) return;
    this.work[this.current] = workMs;
    this.wait[this.current] = waitMs;
    this.probe[this.current] = probeMs;
    this.current = -1;
  }

  /** 간격이 닫힌 프레임의 칸들, 오래된 차례 (`now`부터 `windowMs` 안) */
  private slots(now: number, windowMs: number): number[] {
    const out: number[] = [];
    for (let n = this.count; n >= 1; n--) {
      const slot = (this.head - n + TRACE_FRAMES) % TRACE_FRAMES;
      if (Number.isNaN(this.interval[slot])) continue;
      if (now - this.begin[slot] > windowMs) continue;
      out.push(slot);
    }
    return out;
  }

  private median(slots: readonly number[], read: (slot: number) => number): number {
    const n = slots.length;
    if (n === 0) return 0;
    const values = this.scratch.subarray(0, n);
    for (let i = 0; i < n; i++) values[i] = read(slots[i]);
    // 다 정렬하지 않고 가운데 값만 고른다 (구간마다 부르므로)
    const hi = selectNth(values, n >> 1);
    if (n % 2) return hi;
    let lo = values[0];
    for (let i = 1; i < n >> 1; i++) if (values[i] > lo) lo = values[i];
    return (lo + hi) / 2;
  }

  /** 최근 `windowMs`의 간격 분포와 튄 프레임을 낸다. 간격이 닫힌 프레임이 없으면 null. 간격마다(초당 몇 번) 부른다. */
  report(now: number, windowMs = HITCH_WINDOW_MS): HitchReport | null {
    const slots = this.slots(now, windowMs);
    const n = slots.length;
    if (n === 0) return null;
    const sorted = Float64Array.from(slots, (slot) => this.interval[slot]).sort();
    const pick = (q: number) => sorted[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
    let over = 0;
    let span = 0;
    for (const v of sorted) {
      if (v > FRAME_BUDGET_MS) over++;
      span += v;
    }
    // 간격 중앙값은 이미 정렬한 값에서 꺼낸다 (`median`과 같은 값). 디버그 패널이 기본이라 0.25초마다 모든 방문자에게 돈다
    const baseInterval = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    this.hitchLine = Math.max(baseInterval * HITCH_RATIO, baseInterval + HITCH_MIN_EXCESS_MS);
    const isHitch = (slot: number) => {
      const interval = this.interval[slot];
      return interval >= baseInterval * HITCH_RATIO && interval - baseInterval >= HITCH_MIN_EXCESS_MS;
    };
    // 일·구간의 중앙값(구간 수만큼 정렬)은 튄 프레임이 있을 때만 구한다. 대개 없어서 정렬 한 번으로 끝난다.
    const any = slots.some(isHitch);
    const baseWork = any ? this.median(slots, (slot) => this.work[slot]) : 0;
    const baseSections = any ? this.names.map((_, i) => this.median(slots, (slot) => this.sectionDur[slot * MAX_TRACE_SECTIONS + i])) : [];
    const hitches: Hitch[] = [];
    for (const slot of slots) {
      if (!isHitch(slot)) continue;
      const interval = this.interval[slot];
      const excess = interval - baseInterval;
      const causes: HitchCause[] = [];
      let sectionExcess = 0;
      for (let i = 0; i < this.names.length; i++) {
        const over = this.sectionDur[slot * MAX_TRACE_SECTIONS + i] - baseSections[i];
        if (over <= 0) continue;
        sectionExcess += over;
        if (over >= CAUSE_MIN_MS) causes.push({ name: this.names[i], excessMs: over });
      }
      const workExcess = this.work[slot] - baseWork;
      const js = workExcess - sectionExcess;
      if (js >= CAUSE_MIN_MS) causes.push({ name: 'js', excessMs: js });
      const probe = this.probe[slot];
      if (probe >= CAUSE_MIN_MS) causes.push({ name: 'probe', excessMs: probe });
      const outside = excess - Math.max(0, workExcess) - probe;
      if (outside >= CAUSE_MIN_MS) causes.push({ name: 'outside', excessMs: outside });
      causes.sort((a, b) => b.excessMs - a.excessMs);
      hitches.push({ at: this.begin[slot], intervalMs: interval, excessMs: excess, workMs: this.work[slot], causes });
    }
    return {
      frames: n,
      spanMs: span,
      p50Ms: pick(0.5),
      p95Ms: pick(0.95),
      p99Ms: pick(0.99),
      maxMs: sorted[n - 1],
      overBudget: over / n,
      hitches,
      groups: groupHitches(hitches),
    };
  }

  /**
   * 남은 프레임을 크롬 트레이스 형식(Trace Event Format JSON)으로 낸다. Perfetto(ui.perfetto.dev)·크롬 `chrome://tracing`에서 연다.
   * 프레임은 `frame`, 구간은 그 안의 이름, 튄 프레임은 `hitch` 표시로 적는다. 시각은 마이크로초.
   */
  toTraceEvents(meta: Record<string, string> = {}): { traceEvents: object[]; metadata: Record<string, string> } {
    const events: object[] = [
      { ph: 'M', pid: 1, tid: 1, name: 'process_name', args: { name: 'GameBlog' } },
      { ph: 'M', pid: 1, tid: 1, name: 'thread_name', args: { name: 'main (frames)' } },
    ];
    const last = this.count > 0 ? this.begin[(this.head - 1 + TRACE_FRAMES) % TRACE_FRAMES] : 0;
    const report = this.report(last + 1, Number.POSITIVE_INFINITY);
    const hitchAt = new Map((report?.hitches ?? []).map((h) => [h.at, h]));
    const us = (ms: number) => Math.round(ms * 1000);
    for (let n = this.count; n >= 1; n--) {
      const slot = (this.head - n + TRACE_FRAMES) % TRACE_FRAMES;
      const begin = this.begin[slot];
      events.push({
        ph: 'X', pid: 1, tid: 1, name: 'frame', ts: us(begin), dur: us(this.work[slot]),
        args: { intervalMs: round(this.interval[slot]), waitMs: round(this.wait[slot]), probeMs: round(this.probe[slot]) },
      });
      for (let i = 0; i < this.names.length; i++) {
        const k = slot * MAX_TRACE_SECTIONS + i;
        if (Number.isNaN(this.sectionStart[k])) continue;
        events.push({ ph: 'X', pid: 1, tid: 1, name: this.names[i], ts: us(this.sectionStart[k]), dur: us(this.sectionDur[k]) });
      }
      const hitch = hitchAt.get(begin);
      if (hitch) {
        events.push({
          ph: 'i', s: 't', pid: 1, tid: 1, name: 'hitch', ts: us(begin),
          args: { intervalMs: round(hitch.intervalMs), excessMs: round(hitch.excessMs), causes: hitch.causes.map((c) => `${c.name} +${round(c.excessMs)}`).join(', ') },
        });
      }
    }
    return { traceEvents: events, metadata: meta };
  }
}

const round = (ms: number) => (Number.isFinite(ms) ? Math.round(ms * 100) / 100 : null);

/** 튄 프레임을 첫째 원인으로 묶는다 (원인을 못 찾았으면 `?`) */
export function groupHitches(hitches: readonly Hitch[]): HitchGroup[] {
  const groups = new Map<string, { count: number; excess: number }>();
  for (const hitch of hitches) {
    const top = hitch.causes[0];
    const name = top?.name ?? '?';
    const group = groups.get(name) ?? { count: 0, excess: 0 };
    group.count++;
    group.excess += top?.excessMs ?? hitch.excessMs;
    groups.set(name, group);
  }
  return [...groups]
    .map(([name, g]) => ({ name, count: g.count, averageExcessMs: g.excess / g.count }))
    .sort((a, b) => b.count - a.count || b.averageExcessMs - a.averageExcessMs);
}

/**
 * 자세한 표시 줄. 예:
 * `HITCH 6 in 10s  p50 16.7  p95 33.4  p99 50.1  max 66.8  >33ms 4%`
 * `  winlight x3 +14.1  outside x2 +21.0`
 * `  last 50.1 ms: winlight +14.1  drape +3.2`
 */
export function formatHitchLines(report: HitchReport | null | undefined): string[] {
  if (!report) return [];
  const f = (ms: number) => ms.toFixed(1);
  const secs = Math.round(report.spanMs / 1000);
  const lines = [
    `HITCH ${report.hitches.length} in ${secs}s  p50 ${f(report.p50Ms)}  p95 ${f(report.p95Ms)}  p99 ${f(report.p99Ms)}  max ${f(report.maxMs)}  >${Math.round(FRAME_BUDGET_MS)}ms ${Math.round(report.overBudget * 100)}%`,
  ];
  if (report.groups.length > 0) {
    lines.push(`  ${report.groups.slice(0, 4).map((g) => `${g.name} x${g.count} +${f(g.averageExcessMs)}`).join('  ')}`);
  }
  const last = report.hitches[report.hitches.length - 1];
  if (last) {
    const causes = last.causes.slice(0, 3).map((c) => `${c.name} +${f(c.excessMs)}`).join('  ');
    lines.push(`  last ${f(last.intervalMs)} ms: ${causes || '?'}`);
  }
  return lines;
}

/**
 * `values`를 제자리에서 바꿔 `k`번째(0부터) 작은 값을 돌려준다. 그 앞 칸은 모두 그 값 이하가 된다 (퀵셀렉트, 평균 O(n)).
 * NaN은 넣지 않는다.
 */
export function selectNth(values: Float64Array, k: number): number {
  let left = 0;
  let right = values.length - 1;
  while (right > left) {
    const pivot = values[(left + right) >> 1];
    let i = left;
    let j = right;
    while (i <= j) {
      while (values[i] < pivot) i++;
      while (values[j] > pivot) j--;
      if (i <= j) {
        const t = values[i];
        values[i] = values[j];
        values[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) right = j;
    else if (k >= i) left = i;
    else return values[k];
  }
  return values[k];
}
