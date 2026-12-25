import { describe, expect, it } from 'vitest';
import { barKind } from './frameGraph';
import { FrameTrace, groupHitches, selectNth, TRACE_FRAMES, type Hitch } from './frameTrace';
import { Profiler } from './profiler';

interface FakeFrame {
  interval: number;
  work: number;
  sections?: Record<string, number>;
  probe?: number;
}

/** 프레임을 차례로 넣고 마지막 프레임 다음 시각을 돌려준다 */
function feed(trace: FrameTrace, frames: FakeFrame[], start = 0): number {
  let t = start;
  for (const frame of frames) {
    trace.startFrame(t);
    let at = t;
    for (const [name, dur] of Object.entries(frame.sections ?? {})) {
      trace.addSection(trace.sectionIndex(name), at, dur);
      at += dur;
    }
    trace.endFrame(frame.work, 0, frame.probe ?? 0);
    t += frame.interval;
  }
  // 마지막 프레임의 간격을 닫는다.
  trace.startFrame(t);
  trace.endFrame(0, 0);
  return t;
}

const steady = (n: number, extra: Partial<FakeFrame> = {}): FakeFrame[] =>
  Array.from({ length: n }, () => ({ interval: 16.7, work: 6, sections: { cloth: 2, winlight: 0 }, ...extra }));

describe('FrameTrace', () => {
  it('평소보다 길었던 구간을 튄 프레임의 원인으로 적는다', () => {
    const trace = new FrameTrace();
    const frames = [...steady(50), { interval: 33.4, work: 22, sections: { cloth: 2, winlight: 16 } }, ...steady(50)];
    const now = feed(trace, frames);
    const report = trace.report(now)!;
    expect(report.hitches).toHaveLength(1);
    const [hitch] = report.hitches;
    expect(hitch.intervalMs).toBeCloseTo(33.4, 5);
    expect(hitch.causes[0].name).toBe('winlight');
    expect(hitch.causes[0].excessMs).toBeCloseTo(16, 5);
    expect(report.groups).toEqual([{ name: 'winlight', count: 1, averageExcessMs: 16 }]);
  });

  it('일은 평소인데 간격만 길면 프레임 일 밖(outside)으로 적는다', () => {
    const trace = new FrameTrace();
    const now = feed(trace, [...steady(40), { interval: 50, work: 6, sections: { cloth: 2 } }, ...steady(40)]);
    const [hitch] = trace.report(now)!.hitches;
    expect(hitch.causes.map((c) => c.name)).toEqual(['outside']);
    expect(hitch.causes[0].excessMs).toBeCloseTo(50 - 16.7, 5);
  });

  it('구간 밖 자바스크립트 일은 js, GPU 어림 표본의 기다림은 probe로 가른다', () => {
    const trace = new FrameTrace();
    const now = feed(trace, [
      ...steady(40),
      { interval: 26.7, work: 16, sections: { cloth: 2 } },
      ...steady(40),
      { interval: 40, work: 6, sections: { cloth: 2 }, probe: 20 },
      ...steady(40),
    ]);
    const [js, probe] = trace.report(now)!.hitches;
    expect(js.causes[0]).toEqual({ name: 'js', excessMs: 10 });
    expect(probe.causes[0]).toEqual({ name: 'probe', excessMs: 20 });
  });

  it('작은 흔들림은 튄 프레임으로 세지 않고, 백분위와 30fps 넘은 몫을 낸다', () => {
    const trace = new FrameTrace();
    const frames: FakeFrame[] = [];
    for (let i = 0; i < 100; i++) frames.push({ interval: i % 10 === 0 ? 20 : 16.7, work: 6 });
    frames[50] = { interval: 40, work: 6 };
    const now = feed(trace, frames);
    const report = trace.report(now)!;
    expect(report.frames).toBe(100);
    expect(report.hitches).toHaveLength(1);
    expect(report.p50Ms).toBeCloseTo(16.7, 5);
    expect(report.maxMs).toBe(40);
    expect(report.overBudget).toBeCloseTo(0.01, 5);
  });

  it('딱 30fps로 도는 화면은 간격이 조금 흔들려도 30fps를 못 맞춘 것으로 세지 않는다', () => {
    const trace = new FrameTrace();
    const now = feed(trace, Array.from({ length: 60 }, (_, i): FakeFrame => ({ interval: i % 2 ? 33.5 : 33.2, work: 6 })));
    expect(trace.report(now)!.overBudget).toBe(0);
  });

  it('최근 시간 밖과 탭을 가렸다 돌아온 간격은 버린다', () => {
    const trace = new FrameTrace();
    let t = feed(trace, steady(10));
    t = feed(trace, [{ interval: 5000, work: 6 }, ...steady(10)], t + 20_000);
    const report = trace.report(t, 1000)!;
    expect(report.frames).toBe(10);
    expect(report.hitches).toEqual([]);
  });

  it('고리 버퍼는 가장 오래된 프레임부터 덮는다', () => {
    const trace = new FrameTrace();
    const now = feed(trace, steady(TRACE_FRAMES + 100));
    expect(trace.report(now, Number.POSITIVE_INFINITY)!.frames).toBe(TRACE_FRAMES - 1);
  });

  it('크롬 트레이스로 프레임·구간·튄 프레임을 마이크로초로 낸다', () => {
    const trace = new FrameTrace();
    feed(trace, [...steady(20), { interval: 40, work: 20, sections: { cloth: 2, winlight: 14 } }, ...steady(5)]);
    const { traceEvents, metadata } = trace.toTraceEvents({ version: 'v1' });
    expect(metadata).toEqual({ version: 'v1' });
    const names = traceEvents.map((e) => (e as { name: string }).name);
    expect(names.filter((n) => n === 'frame')).toHaveLength(27);
    const hitch = traceEvents.find((e) => (e as { name: string }).name === 'hitch') as { ts: number; args: { causes: string } };
    expect(hitch.ts).toBe(Math.round(20 * 16.7 * 1000));
    expect(hitch.args.causes).toContain('winlight +14');
    const winlight = traceEvents.find((e) => (e as { name: string; dur: number }).name === 'winlight' && (e as { dur: number }).dur > 0) as { dur: number };
    expect(winlight.dur).toBe(14_000);
  });
});

describe('튄 프레임 묶기', () => {
  const hitch = (name: string | null, excess: number): Hitch => ({
    at: 0,
    intervalMs: 16.7 + excess,
    excessMs: excess,
    workMs: 6,
    causes: name ? [{ name, excessMs: excess }] : [],
  });

  it('첫째 원인으로 묶어 많은 차례로 낸다', () => {
    expect(groupHitches([hitch('winlight', 10), hitch('outside', 30), hitch('winlight', 20), hitch(null, 9)])).toEqual([
      { name: 'winlight', count: 2, averageExcessMs: 15 },
      { name: 'outside', count: 1, averageExcessMs: 30 },
      { name: '?', count: 1, averageExcessMs: 9 },
    ]);
  });
});

describe('1% 최저 FPS', () => {
  it('가장 느린 1% 프레임(올림, 적어도 하나)의 평균 간격으로 낸다', () => {
    const trace = new FrameTrace();
    const now = feed(trace, Array.from({ length: 151 }, (_, i) => ({ interval: i === 20 ? 60 : i === 90 ? 40 : 10, work: 1 })));
    // 간격이 닫힌 150프레임의 1%는 둘: (60 + 40) / 2 = 50 ms
    expect(trace.report(now)!.low1Fps).toBeCloseTo(20);
  });
});

describe('Profiler 튄 프레임', () => {
  it('자세히 재기를 켜면 구간 시간을 프레임마다 남겨 튄 프레임을 낸다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => () => {}, () => null);
    profiler.enable();
    const frame = (winlight: number) => {
      profiler.beginFrame();
      profiler.time('cloth', () => (now += 2));
      profiler.time('winlight', () => (now += winlight));
      profiler.endFrame();
    };
    for (let i = 0; i < 60; i++) {
      const start = now;
      frame(i === 30 ? 20 : 0);
      now = start + (i === 30 ? 36.7 : 16.7);
    }
    profiler.beginFrame();
    profiler.endFrame();
    const stats = profiler.collect({ fps: 58, averageMs: 17, worstMs: 36.7 });
    expect(stats.hitches?.hitches).toHaveLength(1);
    expect(stats.hitches?.hitches[0].causes[0].name).toBe('winlight');
    const exported = profiler.exportTrace();
    expect(exported.traceEvents.some((e) => (e as { name: string }).name === 'hitch')).toBe(true);
  });

  it('자세히 재기를 끄면 남기지 않는다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => () => {}, () => null);
    for (let i = 0; i < 5; i++) {
      profiler.beginFrame();
      now += 4;
      profiler.endFrame();
      now += 12;
    }
    expect(profiler.collect({ fps: 60, averageMs: 16, worstMs: 16 }).hitches).toBeNull();
  });
});

describe('실시간 그래프', () => {
  it('간격이 닫힌 최근 프레임을 오래된 차례로 채우고, report가 튄 프레임 문턱을 정한다', () => {
    const trace = new FrameTrace();
    expect(trace.hitchThresholdMs).toBe(Number.POSITIVE_INFINITY);
    const now = feed(trace, [...steady(10), { interval: 40, work: 6 }, { interval: 20, work: 6 }]);
    const out = new Float64Array(4);
    expect(trace.recentIntervals(out)).toBe(4);
    expect([...out].map((v) => Math.round(v * 10) / 10)).toEqual([16.7, 16.7, 40, 20]);
    expect(trace.recentIntervals(new Float64Array(100))).toBe(12);
    trace.report(now);
    expect(trace.hitchThresholdMs).toBeCloseTo(16.7 * 1.5, 5);
  });

  it('막대 색: 문턱 이상은 튄 프레임, 30fps를 못 맞추면 느림, 나머지는 보통', () => {
    expect(barKind(40, 24.7)).toBe('hitch');
    expect(barKind(16.7, 24.7)).toBe('ok');
    expect(barKind(20, Number.POSITIVE_INFINITY)).toBe('ok');
    expect(barKind(36, Number.POSITIVE_INFINITY)).toBe('slow');
    expect(barKind(33.4, Number.POSITIVE_INFINITY)).toBe('ok');
  });
});

describe('selectNth', () => {
  it('정렬했을 때 k번째 값을 고르고 그 앞은 모두 그 값 이하다', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 40;
    for (const n of [1, 2, 3, 10, 101, 600]) {
      const values = Float64Array.from({ length: n }, () => Math.round(random() * 4) / 4);
      const sorted = Float64Array.from(values).sort();
      for (const k of [0, n >> 1, n - 1]) {
        const copy = Float64Array.from(values);
        const picked = selectNth(copy, k);
        expect(picked).toBe(sorted[k]);
        for (let i = 0; i < k; i++) expect(copy[i] <= picked).toBe(true);
      }
    }
  });
});
