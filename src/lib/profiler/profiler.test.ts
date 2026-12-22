import { describe, expect, it } from 'vitest';
import { detailFlag, parseGroups } from './frameCounter';
import { readJsHeap } from './memory';
import { watchCpuPressure, type CpuPressure } from './pressure';
import { Profiler, type ProfiledRenderer } from './profiler';
import type { MeteredDevice } from './deviceMeter';
import { WorkWindow } from './workWindow';

const FRAME = { fps: 60, averageMs: 16.7, worstMs: 18 };

/** three.js `WebGLRenderer`의 `info.memory`와 그리기 API만 흉내 낸다. GPU 측정 확장은 없다. */
function fakeRenderer() {
  const gl = {
    getExtension: () => null,
    isContextLost: () => false,
    createQuery: () => null,
    drawElements: (_mode: number, _count: number) => {},
    drawElementsInstanced: (_mode: number, _count: number, _type: number, _offset: number, _instances: number) => {},
  };
  const renderer: ProfiledRenderer = {
    info: { memory: { geometries: 12, textures: 3 } },
    getContext: () => gl as unknown as WebGL2RenderingContext,
  };
  return { renderer, gl };
}

/** three.js `WebGPURenderer`의 `info`와 타임스탬프 풀이만 흉내 낸다. 풀이는 손으로 끝낸다. */
function fakeWebGpuRenderer(trackTimestamp: boolean) {
  const render = { drawCalls: 0, triangles: 0, lines: 0, points: 0 };
  const pending: ((ms: number) => void)[] = [];
  const renderer: ProfiledRenderer = {
    isWebGPURenderer: true,
    backend: { trackTimestamp },
    info: {
      memory: { geometries: 5, textures: 2 },
      render,
      reset: () => Object.assign(render, { drawCalls: 0, triangles: 0, lines: 0, points: 0 }),
    },
    resolveTimestampsAsync: () => new Promise<number>((resolve) => pending.push(resolve)),
  };
  return { renderer, render, pending };
}

describe('WorkWindow', () => {
  it('평균·최대·합을 내고 비운다', () => {
    const w = new WorkWindow();
    w.add(2);
    w.add(6);
    w.add(Number.NaN);
    expect(w.take()).toEqual({ averageMs: 4, worstMs: 6, totalMs: 8, samples: 2 });
    expect(w.take()).toBeNull();
  });
});

describe('Profiler', () => {
  it('CPU 시간은 늘 재고, 차지한 몫을 낸다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => null, () => null);
    for (let i = 0; i < 4; i++) {
      profiler.beginFrame();
      now += 4;
      profiler.endFrame();
      now += 12;
    }
    const stats = profiler.collect(FRAME);
    expect(stats.cpu).toEqual({ averageMs: 4, worstMs: 4, totalMs: 16, samples: 4 });
    expect(stats.cpuBusy).toBeCloseTo(16 / 64, 5);
    expect(stats.gpuState).toBe('off');
    expect(stats.renderer).toBeNull();
    expect(stats.jsHeap).toBeNull();
  });

  it('켜면 그리기 호출을 프레임 단위로 세고, 측정 확장이 없으면 GPU를 n/a로 둔다', () => {
    let now = 0;
    let pressure: ((s: CpuPressure) => void) | null = null;
    const profiler = new Profiler(
      () => now,
      (on) => {
        pressure = on;
        return () => {};
      },
      () => ({ usedMB: 40, limitMB: 4096 }),
    );
    const { renderer, gl } = fakeRenderer();
    profiler.attach(renderer);
    profiler.enable();
    // 프레임 밖의 그리기는 세지 않는다.
    gl.drawElements(4, 999);
    for (const instances of [10, 30]) {
      profiler.beginFrame();
      profiler.beginGpu();
      gl.drawElements(4, 300);
      gl.drawElementsInstanced(4, 36, 0x1403, 0, instances);
      profiler.endGpu();
      now += 5;
      profiler.endFrame();
    }
    pressure!('fair');
    const stats = profiler.collect(FRAME);
    // 프레임 평균: 호출 2, 인스턴싱 1번에 20개, 정점 300 + 36×20, 삼각형 100 + 12×20
    expect(stats.renderer).toEqual({
      calls: 2,
      instancedCalls: 1,
      instances: 20,
      vertices: 300 + 720,
      triangles: 100 + 240,
      lines: 0,
      points: 0,
      geometries: 12,
      textures: 3,
    });
    expect(stats.gpuState).toBe('unsupported');
    expect(stats.gpuEstimate).toBeNull();
    expect(stats.cpuPressure).toBe('fair');
    expect(stats.jsHeap).toEqual({ usedMB: 40, limitMB: 4096 });
  });

  it('측정 확장이 없고 finish·readPixels가 있으면 GPU를 어림하고, 기다린 시간은 CPU에서 뺀다', () => {
    let now = 0;
    let backlog = 0;
    const profiler = new Profiler(() => now, () => null, () => null);
    const { renderer, gl } = fakeRenderer();
    Object.assign(gl, {
      FRAMEBUFFER: 1,
      FRAMEBUFFER_BINDING: 2,
      RGBA: 3,
      UNSIGNED_BYTE: 4,
      finish: () => {
        now += backlog;
        backlog = 0;
      },
      readPixels: () => {},
      bindFramebuffer: () => {},
      getParameter: () => null,
    });
    profiler.attach(renderer);
    profiler.enable();
    profiler.beginFrame();
    now += 1; // 콘텐츠 갱신
    profiler.beginGpu();
    now += 2; // 그리기 명령 보내기
    backlog = 5;
    profiler.endGpu();
    profiler.endFrame();
    const stats = profiler.collect(FRAME);
    expect(stats.gpuState).toBe('estimating');
    expect(stats.gpuEstimate).toEqual({ lowMs: 5, highMs: 7 });
    expect(stats.gpu).toBeNull();
    expect(stats.cpu?.averageMs).toBe(3);
    // 일부러 기다린 표본은 대기로 세지 않는다: 갱신 1 + 보내기 2
    expect(stats.cpuSplit?.wait.averageMs).toBe(0);
    expect(stats.cpuSplit?.update.averageMs).toBe(1);
    expect(stats.cpuSplit?.send.averageMs).toBe(2);
  });

  it('오래 걸린 WebGL 호출은 GPU 대기로 나누고, 갱신·보내기에서 뺀다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => null, () => null);
    const { renderer, gl } = fakeRenderer();
    Object.assign(gl, {
      bufferData: (ms: number) => {
        now += ms;
      },
    });
    const g = gl as unknown as { bufferData(ms: number): void };
    profiler.attach(renderer);
    profiler.enable();
    profiler.beginFrame();
    now += 1; // 갱신
    g.bufferData(2); // 갱신 중 텍스처를 올리다 멈춤
    profiler.beginGpu();
    g.bufferData(0.1); // 보통 호출
    now += 3;
    g.bufferData(4); // 명령 버퍼가 차서 멈춤
    profiler.endGpu();
    profiler.endFrame();
    const split = profiler.collect(FRAME).cpuSplit!;
    expect(split.wait.averageMs).toBe(6);
    expect(split.update.averageMs).toBe(1);
    expect(split.send.averageMs).toBeCloseTo(3.1, 5);
    expect(split.gl.averageMs).toBeCloseTo(6.1, 5);
  });

  it('구간마다 시간·WebGL 호출 시간·대기를 재고, 끈 구간은 돌리지 않고 0으로 센다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => null, () => null);
    const { renderer, gl } = fakeRenderer();
    Object.assign(gl, {
      bufferData: (ms: number) => {
        now += ms;
      },
    });
    const g = gl as unknown as { bufferData(ms: number): void };
    // 자세히 재기 전에는 구간을 모으지 않고 그냥 돌린다.
    let ran = 0;
    expect(profiler.time('cloth', () => ran++)).toBe(true);
    expect(profiler.sectionNames()).toEqual([]);
    profiler.attach(renderer);
    profiler.enable();
    for (let i = 0; i < 2; i++) {
      profiler.beginFrame();
      profiler.time('cloth', () => {
        now += 2;
        ran++;
        // 안쪽 구간은 바깥에 들어가고 따로 세지 않는다.
        profiler.time('inner', () => (now += 1));
      });
      profiler.beginGpu();
      profiler.time('post', () => {
        now += 1;
        g.bufferData(0.2);
        g.bufferData(3);
      });
      profiler.endGpu();
      profiler.endFrame();
    }
    let stats = profiler.collect(FRAME);
    expect(ran).toBe(3);
    expect(stats.sections!.map((s) => s.name)).toEqual(['cloth', 'post']);
    const [cloth, post] = stats.sections!;
    expect(cloth.total.averageMs).toBeCloseTo(3, 5);
    expect(cloth.gl.averageMs).toBe(0);
    expect(post.total.averageMs).toBeCloseTo(4.2, 5);
    expect(post.gl.averageMs).toBeCloseTo(3.2, 5);
    expect(post.wait.averageMs).toBeCloseTo(3, 5);
    expect(post.on).toBe(true);

    profiler.setSection('cloth', false);
    profiler.beginFrame();
    expect(profiler.time('cloth', () => ran++)).toBe(false);
    profiler.endFrame();
    stats = profiler.collect(FRAME);
    expect(ran).toBe(3);
    expect(stats.sections![0]).toMatchObject({ name: 'cloth', on: false, total: { averageMs: 0 } });
    expect(profiler.sectionOn('cloth')).toBe(false);
    profiler.setSection('cloth', true);
    expect(profiler.sectionOn('cloth')).toBe(true);
  });

  it('콘텐츠가 적은 줄은 자세히 재기를 켰을 때만 담고, null이면 지운다', () => {
    const profiler = new Profiler(() => 0, () => null, () => null);
    profiler.note('BATCH', '23  mesh 206  saved 183');
    expect(profiler.collect(FRAME).notes).toEqual([]);
    profiler.enable();
    expect(profiler.collect(FRAME).notes).toEqual([['BATCH', '23  mesh 206  saved 183']]);
    profiler.note('BATCH', null);
    expect(profiler.collect(FRAME).notes).toEqual([]);
  });

  it('렌더러 없이 연 콘텐츠는 GPU를 none으로 둔다', () => {
    const profiler = new Profiler(() => 0, () => null, () => null);
    profiler.attach(null);
    profiler.enable();
    expect(profiler.collect(FRAME).gpuState).toBe('none');
  });
});

describe('parseGroups', () => {
  it('참·거짓만 남기고, 망가진 값은 빈 기억으로 읽는다', () => {
    expect(parseGroups('{"cpu":false,"draw":true,"x":1}')).toEqual({ cpu: false, draw: true });
    for (const bad of [null, '', '{', 'null', '3']) expect(parseGroups(bad)).toEqual({});
  });
});

describe('detailFlag', () => {
  it('기본은 켬이고, ?profile=0으로 끄고 기억하고, ?profile로 다시 켜고 끈 기억을 지운다', () => {
    expect(detailFlag('', null)).toEqual({ show: true, store: undefined });
    expect(detailFlag('?profile=0', null)).toEqual({ show: false, store: '0' });
    expect(detailFlag('?profile=off', '1')).toEqual({ show: false, store: '0' });
    expect(detailFlag('?content=meadow', '0')).toEqual({ show: false, store: undefined });
    expect(detailFlag('?content=meadow&profile', '0')).toEqual({ show: true, store: null });
    // 옛 기억(켬)
    expect(detailFlag('?content=meadow', '1')).toEqual({ show: true, store: undefined });
  });
});

describe('브라우저가 주는 값', () => {
  it('performance.memory가 없으면 null', () => {
    expect(readJsHeap({})).toBeNull();
    expect(readJsHeap({ memory: { usedJSHeapSize: 2 * 1024 * 1024, jsHeapSizeLimit: 8 * 1024 * 1024 } })).toEqual({ usedMB: 2, limitMB: 8 });
  });

  it('PressureObserver가 없으면 null, 있으면 마지막 단계를 넘긴다', () => {
    expect(watchCpuPressure(() => {}, {})).toBeNull();
    let callback: ((records: { state: string }[]) => void) | null = null;
    let disconnected = false;
    class FakeObserver {
      constructor(cb: (records: { state: string }[]) => void) {
        callback = cb;
      }
      observe() {
        return Promise.resolve();
      }
      disconnect() {
        disconnected = true;
      }
    }
    const seen: string[] = [];
    const stop = watchCpuPressure((s) => seen.push(s), { PressureObserver: FakeObserver });
    callback!([{ state: 'nominal' }, { state: 'serious' }]);
    callback!([{ state: 'bogus' }]);
    expect(seen).toEqual(['serious']);
    stop!();
    expect(disconnected).toBe(true);
  });
});

describe('Profiler (WebGPU 렌더러)', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('three.js가 센 그리기 세기를 프레임마다 지우고 읽는다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => () => {}, () => null);
    const { renderer, render } = fakeWebGpuRenderer(false);
    profiler.attach(renderer);
    profiler.enable();
    for (let i = 0; i < 2; i++) {
      profiler.beginFrame();
      profiler.beginGpu();
      render.drawCalls += 7;
      render.triangles += 100;
      profiler.endGpu();
      now += 5;
      profiler.endFrame();
    }
    const stats = profiler.collect(FRAME);
    expect(stats.renderer).toMatchObject({ calls: 7, triangles: 100, instances: 0, geometries: 5, textures: 2 });
    expect(stats.gpuState).toBe('unsupported');
  });

  it('타임스탬프 풀이 하나를 그동안 그린 프레임 수로 나눠 넣는다', async () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => () => {}, () => null);
    const { renderer, pending } = fakeWebGpuRenderer(true);
    profiler.attach(renderer);
    profiler.enable();
    const frame = () => {
      profiler.beginFrame();
      profiler.beginGpu();
      profiler.endGpu();
      now += 5;
      profiler.endFrame();
    };
    frame(); // 첫 풀이 시작 (1프레임)
    frame(); // 풀이 중이라 미룬다
    frame();
    pending.shift()!(4);
    await flush();
    frame(); // 미룬 2프레임 + 이번 = 3프레임 풀이
    pending.shift()!(9);
    await flush();
    const stats = profiler.collect(FRAME);
    expect(stats.gpuState).toBe('measuring');
    expect(stats.gpu).toEqual({ averageMs: 3.25, worstMs: 4, totalMs: 13, samples: 4 });
  });
});

describe('Profiler와 gpu 층 (순수 WebGPU 길)', () => {
  /** gpu 층 `GpuContext`가 프로파일러에 내주는 모양만 흉내 낸다 */
  function fakeGpuLayer(supported: boolean) {
    const totals = { calls: 0, instancedCalls: 0, instances: 0, vertices: 0, triangles: 0, lines: 0, points: 0 };
    let listener: Parameters<Extract<ProfiledRenderer, { isGpuLayer: true }>['setGpuTimeListener']>[0] = null;
    let frame = 0;
    const send = (times: number[], untimed = 0) => listener?.(times.reduce((sum, ms) => sum + ms, 0), ['scene', 'blur', 'blur'].slice(0, times.length), times, { frame, untimed });
    const renderer: ProfiledRenderer = {
      isGpuLayer: true,
      info: { memory: { geometries: 6, textures: 2, bytes: 3 * 1048576 } },
      resetFrameStats: () => Object.assign(totals, { calls: 0, instancedCalls: 0, instances: 0, vertices: 0, triangles: 0 }),
      frameTotals: totals,
      setGpuTimeListener: (next) => {
        listener = next;
        return supported;
      },
      gpuTimeState: supported ? 'measuring' : 'unsupported',
    };
    return { renderer, totals, send,
      nextFrame: () => frame++,
      /** 새 프레임을 열어 한 번에 보낸다. 다음 `emit`이 이 프레임을 닫는다 */
      emit: (...times: number[]) => {
        frame++;
        send(times);
      }, listening: () => listener !== null };
  }

  it('이름이 같은 패스는 더하고, 한 간격 동안 돌지 않은 패스는 목록에서 뺀다', () => {
    const profiler = new Profiler(() => 0, () => () => {}, () => null);
    const layer = fakeGpuLayer(true);
    profiler.attach(layer.renderer);
    profiler.enable();
    layer.emit(2, 1, 1);
    layer.emit(4);
    layer.emit(4); // 아직 닫히지 않은 프레임 (다음 결과가 와야 센다)
    const passes = profiler.collect(FRAME).gpuPasses!;
    expect(passes.map((p) => [p.name, p.total.averageMs, p.total.worstMs])).toEqual([['scene', 3, 4], ['blur', 1, 2]]);
    layer.emit(4);
    expect(profiler.collect(FRAME).gpuPasses!.map((p) => p.name)).toEqual(['scene']);
  });

  it('한 프레임에 여러 번 보내도 한 프레임으로 더하고, 재지 못한 패스 수를 알린다', () => {
    const profiler = new Profiler(() => 0, () => () => {}, () => null);
    const layer = fakeGpuLayer(true);
    profiler.attach(layer.renderer);
    profiler.enable();
    layer.nextFrame();
    layer.send([3]);
    layer.send([2, 1], 2);
    layer.emit(1);
    let stats = profiler.collect(FRAME);
    expect(stats.gpu).toEqual({ averageMs: 6, worstMs: 6, totalMs: 6, samples: 1 });
    expect(stats.gpuPasses!.map((p) => [p.name, p.total.averageMs])).toEqual([['scene', 5], ['blur', 1]]);
    expect(stats.untimedPasses).toBe(2);
    layer.emit(1);
    stats = profiler.collect(FRAME);
    expect(stats.untimedPasses).toBe(0);
  });

  it('캔버스 크기, 프레임마다 올린 바이트, 로딩 뒤에 만든 파이프라인을 낸다', () => {
    let loaded = false;
    const profiler = new Profiler(() => 0, () => () => {}, () => null, () => loaded);
    const device = {
      queue: { writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {} },
      createRenderPipelineAsync: () => Promise.resolve({}),
    } as unknown as MeteredDevice;
    const layer = fakeGpuLayer(true);
    profiler.attach({ ...layer.renderer, device, canvas: { width: 1920, height: 1080 } } as ProfiledRenderer);
    profiler.enable();
    const frame = (bytes: number, label?: string) => {
      profiler.beginFrame();
      device.queue.writeBuffer({} as GPUBuffer, 0, new Uint8Array(bytes));
      if (label) void device.createRenderPipelineAsync({ label } as GPURenderPipelineDescriptor);
      profiler.endFrame();
    };
    frame(100, 'early');
    // 로딩이 끝났다는 표시가 없으면 0이 아니라 모름이다
    expect(profiler.collect(FRAME).device!.latePipelines).toBeNull();
    frame(100, 'early 2');
    loaded = true;
    frame(300);
    let stats = profiler.collect(FRAME);
    expect(stats.resolution).toEqual({ width: 1920, height: 1080 });
    expect(stats.device).toEqual({ uploadAverageBytes: 200, uploadWorstBytes: 300, latePipelines: 0, lastLatePipeline: '' });
    frame(0, 'late toon');
    stats = profiler.collect(FRAME);
    expect(stats.device).toMatchObject({ latePipelines: 1, lastLatePipeline: 'late toon' });
    // 장치가 없는 렌더러(WebGL2 대체)는 재지 못한다
    profiler.attach(fakeRenderer().renderer);
    expect(profiler.collect(FRAME).device).toBeNull();
  });

  it('그리기 세기·메모리 바이트·타임스탬프 GPU 시간을 읽는다', () => {
    let now = 0;
    const profiler = new Profiler(() => now, () => () => {}, () => null);
    const layer = fakeGpuLayer(true);
    profiler.attach(layer.renderer);
    expect(layer.listening()).toBe(false);
    profiler.enable();
    expect(layer.listening()).toBe(true);
    for (let i = 0; i < 2; i++) {
      profiler.beginFrame();
      profiler.beginGpu();
      Object.assign(layer.totals, { calls: 3, instancedCalls: 2, instances: 40, vertices: 1500, triangles: 500 });
      profiler.endGpu();
      now += 5;
      profiler.endFrame();
    }
    layer.emit(2);
    layer.emit(4);
    layer.emit(9); // 아직 닫히지 않은 프레임
    const stats = profiler.collect(FRAME);
    expect(stats.renderer).toEqual({ calls: 3, instancedCalls: 2, instances: 40, vertices: 1500, triangles: 500, lines: 0, points: 0, geometries: 6, textures: 2, gpuBytes: 3 * 1048576 });
    expect(stats.gpuState).toBe('measuring');
    expect(stats.gpu).toEqual({ averageMs: 3, worstMs: 4, totalMs: 6, samples: 2 });
    // 다른 렌더러로 바꾸면 듣기를 그만둔다
    profiler.attach(null);
    expect(layer.listening()).toBe(false);
  });

  it('타임스탬프가 없는 장치면 GPU를 n/a로 둔다', () => {
    const profiler = new Profiler(() => 0, () => () => {}, () => null);
    profiler.attach(fakeGpuLayer(false).renderer);
    profiler.enable();
    expect(profiler.collect(FRAME).gpuState).toBe('unsupported');
  });
});
