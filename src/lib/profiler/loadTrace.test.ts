import { describe, expect, it } from 'vitest';
import { LoadTrace } from './loadTrace';

function make(extra: { resources?: { name: string; startTime: number; duration: number; transferSize: number }[] } = {}) {
  let t = 0;
  let heap = 10;
  const trace = new LoadTrace({
    now: () => t,
    heap: () => ({ usedMB: heap, limitMB: 100 }),
    resources: () => extra.resources ?? [],
    sampleEveryMs: 0,
  });
  return {
    trace,
    advance: (ms: number, mb = 0) => {
      t += ms;
      heap += mb;
    },
  };
}

describe('LoadTrace', () => {
  it('단계마다 걸린 시간과 힙 바뀜을 적는다', () => {
    const { trace, advance } = make();
    const end = trace.begin('renderer');
    advance(120, 3.5);
    end();
    end();
    expect(trace.stages).toHaveLength(1);
    expect(trace.stages[0]).toMatchObject({ name: 'renderer', start: 0, end: 120, heapStartMB: 10, heapEndMB: 13.5 });
  });

  it('time은 동기·비동기 일을 재고 던져도 단계를 적는다', async () => {
    const { trace, advance } = make();
    expect(trace.time('a', () => 7)).toBe(7);
    await trace.time('b', async () => advance(30));
    expect(() => trace.time('c', () => { throw new Error('x'); })).toThrow('x');
    await expect(trace.time('d', () => Promise.reject(new Error('y')))).rejects.toThrow('y');
    expect(trace.stages.map((s) => s.name)).toEqual(['a', 'b', 'c', 'd']);
    expect(trace.stages[1].end - trace.stages[1].start).toBe(30);
  });

  it('probe 값을 단계 끝과 표시에 적는다', () => {
    const { trace } = make();
    trace.setProbe(() => ({ geometries: 4, textures: 9 }));
    trace.begin('x')();
    trace.mark('ready');
    expect(trace.stages[0].counters).toEqual({ geometries: 4, textures: 9 });
    expect(trace.marks[0].counters.textures).toBe(9);
  });

  it('겹치는 단계는 다른 줄에 둔다', () => {
    const { trace, advance } = make();
    const a = trace.begin('a');
    advance(10);
    const b = trace.begin('b');
    advance(10);
    a();
    advance(10);
    b();
    const c = trace.begin('c');
    advance(5);
    c();
    expect(trace.lanes()).toEqual([0, 1, 0]);
  });

  it('트레이스 이벤트에 단계·표시·자원이 든다', () => {
    const { trace, advance } = make({ resources: [{ name: 'https://x/y/model.glb?v=1', startTime: 5, duration: 20, transferSize: 2048 }] });
    trace.begin('s')();
    advance(1);
    trace.mark('ready');
    const events = trace.toTraceEvents() as { name: string; ph: string; ts?: number }[];
    expect(events.some((e) => e.ph === 'X' && e.name === 's')).toBe(true);
    expect(events.some((e) => e.ph === 'i' && e.name === 'ready')).toBe(true);
    expect(events.some((e) => e.ph === 'X' && e.name === 'model.glb')).toBe(true);
  });

  it('줄 표시는 오래 걸린 단계를 시작 순서로 보인다', () => {
    const { trace, advance } = make();
    const a = trace.begin('fast');
    advance(5);
    a();
    const b = trace.begin('slow');
    advance(500, 20);
    b();
    trace.mark('ready');
    trace.setInfo('backend', 'WebGL2 대체');
    const lines = trace.formatLines(1);
    expect(lines[0]).toContain('ready');
    expect(lines[0]).toContain('렌더러 WebGL2 대체');
    expect(lines[1]).toContain('slow');
    expect(lines[1]).toContain('+20.0MB');
    expect(lines.join('\n')).not.toContain('fast');
  });

  it('합계(`tally`)는 LOAD 줄과 트레이스 표시에 든다 (예전 노드 빌드 시간 시험에서 옮겼다)', () => {
    const trace = new LoadTrace({ now: () => 0, heap: () => null, resources: () => [], sampleEveryMs: 0 });
    trace.tally('pipeline', 12.4);
    trace.tally('pipeline', 7);
    expect(trace.formatLines().some((l) => l.includes('pipeline') && l.includes('2번') && l.includes('19ms'))).toBe(true);
    const events = trace.toTraceEvents() as { name: string; args?: Record<string, string> }[];
    expect(events.find((e) => e.name === 'tally')?.args?.['pipeline']).toContain('2번');
  });
});
