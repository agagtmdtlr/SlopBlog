import { DrawCounter, type DrawTotals } from './drawCounter';
import { DeviceMeter, type MeteredDevice } from './deviceMeter';
import { FrameTrace, type HitchReport } from './frameTrace';
import { GpuSampler, type GpuSample, type SyncContext } from './gpuSampler';
import { GlWaitMeter } from './glWait';
import { GpuTimer, type GpuTimerState, type TimerQueryContext } from './gpuTimer';
import type { FrameStats } from './meter';
import { readJsHeap, type JsHeapStats } from './memory';
import { watchCpuPressure, type CpuPressure } from './pressure';
import { WorkWindow, type WorkStats } from './workWindow';

/** 캔버스에서 읽는 것: 그리는 버퍼의 픽셀 크기 */
export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

/**
 * 프로파일러가 읽는 렌더러의 모습. three.js `WebGLRenderer`가 그대로 맞는다
 * (`lib/`은 three.js를 가져오지 않으므로 필요한 것만 적었다).
 */
export interface WebGlProfiledRenderer {
  /** 그리는 캔버스 (렌더 해상도) */
  readonly domElement?: CanvasSize;
  getContext(): WebGLRenderingContext | WebGL2RenderingContext;
  readonly info: {
    readonly memory: { readonly geometries: number; readonly textures: number };
  };
}

/**
 * `three/webgpu`의 `WebGPURenderer`에서 프로파일러가 읽는 것 (docs/engine/rendering.md).
 * 그리기 세기는 three.js가 센 `info.render`(인스턴스·정점 수는 없다), GPU 시간은 타임스탬프 쿼리(`trackTimestamp`로 만든 렌더러만)다.
 * WebGL 함수를 감싸 재는 것(GPU 대기, WebGL 호출 시간)은 없다.
 */
export interface WebGpuProfiledRenderer {
  readonly isWebGPURenderer: true;
  readonly domElement?: CanvasSize;
  /** WebGPU 백엔드면 `device`가 있고 WebGL2 대체 백엔드면 없다 */
  readonly backend: object;
  readonly info: {
    readonly memory: { readonly geometries: number; readonly textures: number };
    readonly render: { readonly drawCalls: number; readonly triangles: number; readonly lines: number; readonly points: number };
    reset(): void;
  };
  resolveTimestampsAsync(type?: 'render'): Promise<number | undefined>;
}

/**
 * 순수 WebGPU 길의 gpu 층(`lib/gpu`의 `GpuContext`)에서 프로파일러가 읽는 것 (docs/lib/gpu.md "재기").
 * 그리기 세기는 gpu 층의 렌더 패스가 센 값(인스턴스·정점 수까지), GPU 시간은 타임스탬프 쿼리(장치에 `timestamp-query`가 있을 때만),
 * 메모리는 우리가 만든 버퍼·텍스처의 수와 바이트다. WebGL 함수를 감싸 재는 것(GPU 대기, WebGL 호출 시간)은 없다.
 */
export interface GpuLayerProfiledRenderer {
  readonly isGpuLayer: true;
  readonly canvas?: CanvasSize;
  readonly device?: MeteredDevice;
  readonly info: {
    readonly memory: { readonly geometries: number; readonly textures: number; readonly bytes: number };
  };
  /** 실행 틀 프레임 처음에 이번 프레임 세기를 지운다 */
  resetFrameStats(): void;
  readonly frameTotals: Readonly<DrawTotals>;
  /** GPU 시간(ms)과 패스마다의 이름·시간을 받을 곳을 정한다. 잴 수 있으면 `true`. 한 프레임에 여러 번 보내면 같은 `info.frame`으로 여러 번 부른다. 받은 배열은 다시 쓰이므로 담아 두지 않는다 */
  setGpuTimeListener(
    listener: ((ms: number, passNames: readonly string[], passMs: readonly number[], info: { readonly frame: number; readonly untimed: number }) => void) | null,
  ): boolean;
  readonly gpuTimeState: GpuTimerState;
}

export type ProfiledRenderer = WebGlProfiledRenderer | WebGpuProfiledRenderer | GpuLayerProfiledRenderer;

const isWebGpu = (renderer: ProfiledRenderer): renderer is WebGpuProfiledRenderer =>
  (renderer as Partial<WebGpuProfiledRenderer>).isWebGPURenderer === true;

const isGpuLayer = (renderer: ProfiledRenderer): renderer is GpuLayerProfiledRenderer =>
  (renderer as Partial<GpuLayerProfiledRenderer>).isGpuLayer === true;

/**
 * 그리기 세기. 호출·정점·도형 수는 실행 틀 한 프레임의 평균(`DrawTotals`, 인스턴스 수를 곱함),
 * 지오메트리·텍스처는 지금 three.js가 GPU에 올려 둔 수다.
 */
export interface RendererStats extends Readonly<DrawTotals> {
  readonly geometries: number;
  readonly textures: number;
  /** 만든 버퍼·텍스처의 바이트 합 (gpu 층만 안다, 아니면 없음) */
  readonly gpuBytes?: number;
}

/**
 * GPU 시간 측정 상태. `off`: 자세히 재기를 켜지 않음, `none`: 렌더러 없이 연 콘텐츠,
 * `unsupported`: 측정 확장도 어림도 쓸 수 없음, `lost`: 컨텍스트를 잃음, `measuring`: 확장으로 재는 중,
 * `estimating`: 확장이 없어 동기 표본으로 어림하는 중 (`gpuEstimate`)
 */
export type GpuState = GpuTimerState | 'estimating' | 'off' | 'none';

/**
 * 실행 틀 한 프레임의 CPU 시간을 나눈 것 (docs/lib/profiler.md "CPU 나누기"). 셋을 더하면 대개 `cpu`와 같다.
 * `wait`: 오래 걸린 WebGL 호출에서 GPU를 기다린 시간, `update`: 콘텐츠 갱신(그리기 전), `send`: 그리기 명령 보내기. 앞 둘은 대기를 뺐다.
 */
export interface CpuSplit {
  readonly wait: WorkStats;
  readonly update: WorkStats;
  readonly send: WorkStats;
  /** 프레임 동안 WebGL 호출 안에서 보낸 시간 모두 (대기 포함) */
  readonly gl: WorkStats;
  /**
   * WebGL 호출을 감싸 쟀나 (`GlWaitMeter`, WebGL 렌더러일 때만). false면 `wait`·`gl`은 늘 0이라 표시에서 뺀다.
   * 지금 실행 틀의 `WebGPURenderer`(WebGL2 대체 백엔드 포함)는 감싸지 않는다. 없으면 true로 읽는다.
   */
  readonly metered?: boolean;
}

/** 콘텐츠가 `profiler.time(이름, 일)`로 잰 구간 하나의 한 프레임 시간 (docs/lib/profiler.md "구간 시간") */
export interface SectionStats {
  readonly name: string;
  /** 구간 전체 시간 (그 프레임에 돌지 않았으면 0으로 센다) */
  readonly total: WorkStats;
  /** 그중 WebGL 호출 안에서 보낸 시간 */
  readonly gl: WorkStats;
  /** 그중 GPU를 기다린 시간 (문턱을 넘은 호출) */
  readonly wait: WorkStats;
  /** 꺼서 돌리지 않는 구간이면 false */
  readonly on: boolean;
}

/** 이름이 같은 GPU 패스를 더한 한 프레임 시간 (gpu 층만) */
export interface GpuPassStats {
  readonly name: string;
  readonly total: WorkStats;
}

/** WebGPU 장치로 보낸 것 (`DeviceMeter`, 장치가 없으면 재지 못한다) */
export interface DeviceStats {
  /** 한 프레임에 GPU로 올린 바이트의 평균과 최대 */
  readonly uploadAverageBytes: number;
  readonly uploadWorstBytes: number;
  /** 로딩이 끝난 뒤 만들기 시작한 파이프라인(셰이더) 수. 0이 아니면 플레이 중 멈칫할 수 있다. 로딩이 끝났다는 표시(`ready`)가 아직 없으면 `null` */
  readonly latePipelines: number | null;
  /** 그중 마지막 것의 이름표. 없거나 이름이 없으면 빈 글 */
  readonly lastLatePipeline: string;
}

interface SectionWindows {
  readonly total: WorkWindow;
  readonly gl: WorkWindow;
  readonly wait: WorkWindow;
  frameTotal: number;
  frameGl: number;
  frameWait: number;
  /** 튄 프레임 기록(`FrameTrace`)의 구간 번호 (-1이면 기록하지 않음) */
  readonly index: number;
}

/** 한 간격(`FRAME_WINDOW_SECONDS`)의 측정 결과. 잴 수 없는 값은 `null`이다. */
export interface ProfileStats {
  /** 화면 갱신 빠르기 (공용 rAF 고리) */
  readonly frame: FrameStats;
  /** 실행 틀 한 프레임(콘텐츠 갱신 + 그리기 명령 보내기)이 메인 스레드에서 걸린 시간 */
  readonly cpu: WorkStats | null;
  /** CPU 시간을 GPU 대기·갱신·명령 보내기로 나눈 것 (자세히 재기를 켜고 렌더러가 있을 때만) */
  readonly cpuSplit?: CpuSplit | null;
  /** 콘텐츠가 잰 구간 시간, 처음 잰 차례대로 (자세히 재기를 켰을 때만) */
  readonly sections?: readonly SectionStats[];
  /** 간격 동안 실행 틀 프레임 일이 메인 스레드를 차지한 몫 (0~1) */
  readonly cpuBusy: number | null;
  /** 기기 전체의 CPU 부담 단계 (Chromium만) */
  readonly cpuPressure: CpuPressure | null;
  /** 한 프레임의 그리기 명령을 GPU가 처리한 시간 */
  readonly gpu: WorkStats | null;
  readonly gpuState: GpuState;
  /** GPU 시간을 패스로 나눈 것, 그린 차례 (gpu 층이 타임스탬프로 잴 때만) */
  readonly gpuPasses?: readonly GpuPassStats[];
  /** 한 프레임에서 자리가 모자라 재지 못한 패스 수. 0이 아니면 `gpu`가 실제보다 작다 */
  readonly untimedPasses?: number;
  /** 올린 바이트와 늦은 셰이더 (WebGPU 장치가 있을 때만) */
  readonly device?: DeviceStats | null;
  /** 그리는 캔버스 버퍼의 픽셀 크기 */
  readonly resolution?: CanvasSize | null;
  /** 측정 확장이 없을 때 동기 표본으로 어림한 GPU 시간의 아래·위 (`gpuState`가 `estimating`일 때만) */
  readonly gpuEstimate: GpuSample | null;
  /** 자바스크립트 힙 (Chromium만, 거친 값) */
  readonly jsHeap: JsHeapStats | null;
  /** 그리기 호출·정점·폴리곤 수(인스턴싱 포함)와 three.js의 지오메트리·텍스처 수 */
  readonly renderer: RendererStats | null;
  /** 콘텐츠가 `note`로 적은 줄 (이름, 내용). 자세히 재기를 켰을 때만 든다 */
  readonly notes?: readonly (readonly [string, string])[];
  /** 콘텐츠가 `describe`로 적은 설명 (구간·패스·묶음 이름마다) */
  readonly descriptions?: ReadonlyMap<string, string>;
  /** 최근 10초 프레임 간격 분포와 튄 프레임·원인 (자세히 재기를 켰을 때만, docs/lib/profiler.md "튄 프레임") */
  readonly hitches?: HitchReport | null;
}

/**
 * 공용 프로파일러 (docs/lib/profiler.md). 실행 틀(`runtime/app.ts`)이 프레임마다 `beginFrame`·`beginGpu`·`endGpu`·`endFrame`을 부르고,
 * 프레임 표시(`frameCounter.ts`)가 간격마다 `collect`로 모은 값을 꺼낸다. 다른 곳은 `latestProfile()`로 읽는다.
 * CPU 시간은 늘 잰다(`performance.now` 두 번). GPU 시간·그리기 호출·CPU 부담은 `enable()`을 불러야 잰다 (배포 사이트 기본은 끔).
 */
export class Profiler {
  private renderer: ProfiledRenderer | null = null;
  private gpuTimer: GpuTimer | null = null;
  /** WebGPU 렌더러를 타임스탬프로 재는 중이면 true */
  private webgpuTiming = false;
  /** 지난 타임스탬프 풀이 뒤 그린 프레임 수 (풀이 하나가 그 프레임들의 합을 낸다) */
  private webgpuFrames = 0;
  private webgpuResolving = false;
  private gpuSampler: GpuSampler | null = null;
  private detailed = false;
  private readonly cpu = new WorkWindow();
  private readonly gpu = new WorkWindow();
  private readonly gpuPasses = new Map<string, { readonly window: WorkWindow; frame: number }>();
  /** 결과를 모으는 중인 GPU 프레임 (`id`가 음수면 없음) */
  private readonly gpuFrame = { id: -1, ms: 0, untimed: 0 };
  /** 이번 간격에 자리가 모자라 재지 못한 패스 수의 최대 */
  private untimedPasses = 0;
  private readonly device = new DeviceMeter();
  private uninstallDevice: (() => void) | null = null;
  /** 프레임마다 올린 바이트 (`WorkWindow`를 바이트로 쓴다) */
  private readonly uploads = new WorkWindow();
  private uploadedBefore = 0;
  /** 로딩이 끝났을 때까지 만든 파이프라인 수 */
  private loadedPipelines = 0;
  private lastLatePipeline = '';
  private frameStart: number | null = null;
  private windowStart: number | null = null;
  private readonly draws = new DrawCounter();
  private uninstallDraws: (() => void) | null = null;
  private readonly waits: GlWaitMeter;
  private uninstallWaits: (() => void) | null = null;
  private readonly waitWork = new WorkWindow();
  private readonly updateWork = new WorkWindow();
  private readonly sendWork = new WorkWindow();
  private readonly glWork = new WorkWindow();
  private readonly sections = new Map<string, SectionWindows>();
  private openSections = 0;
  private readonly offSections = new Set<string>();
  /** 이번 프레임 `beginGpu`·`endGpu`의 시각과 그때까지 더한 대기 */
  private gpuStart: { at: number; wait: number } | null = null;
  private gpuEnd: { at: number; wait: number } | null = null;
  /** 간격 동안 더한 그리기 세기와 그 프레임 수 */
  private drawSum: DrawTotals = { calls: 0, instancedCalls: 0, instances: 0, vertices: 0, triangles: 0, lines: 0, points: 0 };
  private renderedFrames = 0;
  private pressure: CpuPressure | null = null;
  private readonly notes = new Map<string, string>();
  private readonly descriptions = new Map<string, string>();
  private stopPressure: (() => void) | null = null;
  private readonly trace = new FrameTrace();
  /** 마지막 튄 프레임 보고와 그 시각. 보고는 최근 10초를 정렬하므로 `HITCH_REPORT_MS`마다만 새로 낸다 */
  private hitchReport: HitchReport | null = null;
  private hitchReportAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly clock: () => number = () => performance.now(),
    private readonly watchPressure: typeof watchCpuPressure = watchCpuPressure,
    private readonly readHeap: () => JsHeapStats | null = () => readJsHeap(),
    /** 로딩이 끝났나. 그 뒤에 만든 파이프라인을 늦은 것으로 센다 */
    private readonly loaded: () => boolean = () => true,
  ) {
    this.waits = new GlWaitMeter(clock);
  }

  /** 실행 틀이 렌더러를 만든 뒤 한 번 부른다. 렌더러 없이 연 콘텐츠는 `null`. */
  attach(renderer: ProfiledRenderer | null): void {
    if (this.renderer && isGpuLayer(this.renderer)) this.renderer.setGpuTimeListener(null);
    this.gpuTimer?.dispose();
    this.gpuTimer = null;
    this.webgpuTiming = false;
    this.webgpuFrames = 0;
    this.gpuSampler = null;
    this.gpuPasses.clear();
    Object.assign(this.gpuFrame, { id: -1, ms: 0, untimed: 0 });
    this.releaseDevice();
    this.uninstallWaits?.();
    this.uninstallWaits = null;
    this.uninstallDraws?.();
    this.uninstallDraws = null;
    this.renderer = renderer;
    if (this.detailed) this.prepareRenderer();
  }

  /** GPU 시간, 그리기 호출 수, CPU 부담 단계까지 잰다. 한 번 켜면 끄지 않는다. */
  enable(): void {
    if (this.detailed) return;
    this.detailed = true;
    this.prepareRenderer();
    this.stopPressure = this.watchPressure((state) => {
      this.pressure = state;
    });
  }

  get enabled(): boolean {
    return this.detailed;
  }

  private prepareRenderer(): void {
    const renderer = this.renderer;
    if (!renderer) return;
    if (isGpuLayer(renderer)) {
      renderer.setGpuTimeListener((ms, names, times, info) => {
        if (info.frame !== this.gpuFrame.id) this.closeGpuFrame();
        this.gpuFrame.id = info.frame;
        this.gpuFrame.ms += ms;
        this.gpuFrame.untimed += info.untimed;
        this.addGpuPasses(names, times);
      });
      this.meterDevice(renderer.device);
      return;
    }
    if (isWebGpu(renderer)) {
      this.webgpuTiming = (renderer.backend as { trackTimestamp?: boolean }).trackTimestamp === true;
      this.meterDevice((renderer.backend as { device?: MeteredDevice | null }).device);
      return;
    }
    const gl = renderer.getContext() as Partial<TimerQueryContext>;
    // 그리기 API를 감싸 한 프레임에 실제로 보낸 호출·정점·폴리곤을 센다 (후처리·그림자처럼 여러 번 그려도 모두).
    this.uninstallDraws = this.draws.install(gl);
    if (typeof gl.createQuery === 'function') {
      this.gpuTimer = new GpuTimer(gl as TimerQueryContext, (ms) => this.gpu.add(ms));
    }
    // 측정 확장이 없는 브라우저(대부분 모바일)는 가끔 한 프레임 GPU를 기다려 어림한다.
    const sync = renderer.getContext() as unknown as Partial<SyncContext>;
    if (typeof sync.finish === 'function' && typeof sync.readPixels === 'function') {
      this.gpuSampler = new GpuSampler(sync as SyncContext, this.clock);
    }
    // 모든 WebGL 함수를 감싸 오래 걸린 호출(GPU를 기다리며 멈춘 때)을 센다. 그리기 세기 위에 겹쳐 감싼다.
    this.uninstallWaits = this.waits.install(gl);
  }

  private meterDevice(device: MeteredDevice | null | undefined): void {
    if (!device?.queue) return;
    this.uninstallDevice = this.device.install(device);
    this.uploadedBefore = 0;
    this.loadedPipelines = 0;
    this.lastLatePipeline = '';
  }

  private releaseDevice(): void {
    this.uninstallDevice?.();
    this.uninstallDevice = null;
    this.uploads.clear();
  }

  /** 한 번 보낸 일의 패스 시간을 이름별로 지금 GPU 프레임에 더한다 */
  private addGpuPasses(names: readonly string[], times: readonly number[]): void {
    for (let i = 0; i < names.length; i++) {
      let pass = this.gpuPasses.get(names[i]);
      if (!pass) this.gpuPasses.set(names[i], (pass = { window: new WorkWindow(), frame: 0 }));
      pass.frame += times[i];
    }
  }

  /**
   * 모은 GPU 프레임 하나를 닫아 평균에 넣는다. 한 프레임에 몇 번을 보내든 프레임마다 한 표본이 되게, 다음 프레임의 결과가 왔을 때 닫는다.
   * 이번에 돌지 않은 패스는 0으로 센다.
   */
  private closeGpuFrame(): void {
    const frame = this.gpuFrame;
    if (frame.id < 0) return;
    this.gpu.add(frame.ms);
    this.untimedPasses = Math.max(this.untimedPasses, frame.untimed);
    frame.id = -1;
    frame.ms = 0;
    frame.untimed = 0;
    for (const pass of this.gpuPasses.values()) {
      pass.window.add(pass.frame);
      pass.frame = 0;
    }
  }

  /** 확장으로 잴 수 없어 어림으로 넘어갈 때 (확장 유무는 첫 `beginGpu`에서 정해진다) */
  private get sampling(): boolean {
    if (!this.gpuSampler) return false;
    return !this.gpuTimer || this.gpuTimer.state === 'unsupported';
  }

  /**
   * 콘텐츠가 자세한 표시에 줄 하나를 적는다 (예: 메인 페이지 묶음 수 `BATCH 23  mesh 206  saved 183`). `null`이면 지운다.
   * 값이 바뀔 때만 부르면 된다. 자세히 재기를 끄면 보이지 않는다.
   */
  note(label: string, text: string | null): void {
    if (text === null) this.notes.delete(label);
    else this.notes.set(label, text);
  }

  /** 콘텐츠가 만든 구간(`time`)·GPU 패스·묶음(`note`) 이름의 설명을 적는다. 디버그 패널이 풍선으로 보인다. 같은 이름은 마지막 것이 남는다 */
  describe(name: string, help: string): void {
    this.descriptions.set(name, help);
  }

  /**
   * 콘텐츠가 한 프레임 일의 한 구간을 재며 돌린다 (예: `profiler.time('cloth', () => curtain.update(t))`). 돌렸으면 true.
   * 구간 시간과 그 안의 WebGL 호출 시간·GPU 대기를 프레임마다 더해 자세한 표시에 줄로 적는다. 자세히 재기를 끄면 그냥 돌린다.
   * `setSection(이름, false)`로 끈 구간은 돌리지 않고 0으로 센다 (프레임 표시의 단추, docs/lib/profiler.md "구간 시간").
   * 구간 안에서 다른 구간을 재면 바깥 것만 센다 (겹쳐 세지 않게).
   */
  time(name: string, run: () => void): boolean {
    if (this.offSections.has(name)) {
      this.section(name);
      return false;
    }
    const section = this.section(name);
    if (!section || this.frameStart === null) {
      run();
      return true;
    }
    const start = this.clock();
    const gl = this.waits.glMs;
    const wait = this.waits.waitMs;
    this.openSections++;
    try {
      run();
    } finally {
      this.openSections--;
      const dur = this.clock() - start;
      section.frameTotal += dur;
      section.frameGl += this.waits.glMs - gl;
      section.frameWait += this.waits.waitMs - wait;
      this.trace.addSection(section.index, start, dur);
    }
    return true;
  }

  /** 자세히 재기를 켰고 바깥 구간이면 구간의 창을 만들거나 꺼낸다 */
  private section(name: string): SectionWindows | undefined {
    if (!this.detailed || this.openSections > 0) return undefined;
    let section = this.sections.get(name);
    if (!section) {
      section = { total: new WorkWindow(), gl: new WorkWindow(), wait: new WorkWindow(), frameTotal: 0, frameGl: 0, frameWait: 0, index: this.trace.sectionIndex(name) };
      this.sections.set(name, section);
    }
    return section;
  }

  /** 지금까지 잰 구간 이름, 처음 잰 차례대로 (자세히 재기를 켰을 때만 모인다) */
  sectionNames(): string[] {
    return [...this.sections.keys()];
  }

  /** 구간을 켜거나 끈다. 끈 구간은 `time`이 돌리지 않는다. 다시 불러오면 모두 켜진다. */
  setSection(name: string, on: boolean): void {
    if (on) this.offSections.delete(name);
    else this.offSections.add(name);
  }

  sectionOn(name: string): boolean {
    return !this.offSections.has(name);
  }

  /** 실행 틀 프레임의 처음 (콘텐츠 갱신 전) */
  beginFrame(): void {
    const now = this.clock();
    this.frameStart = now;
    this.windowStart ??= now;
    if (this.detailed) this.trace.startFrame(now);
    this.draws.reset();
    // WebGPU 렌더러는 애니메이션 고리(`setAnimationLoop`)를 쓸 때만 세기를 저절로 지우므로 프레임마다 지운다
    if (this.renderer && isWebGpu(this.renderer)) this.renderer.info.reset();
    if (this.renderer && isGpuLayer(this.renderer)) this.renderer.resetFrameStats();
    this.waits.reset();
    this.gpuStart = null;
    this.gpuEnd = null;
  }

  /** 그리기 명령을 보내기 직전 */
  beginGpu(): void {
    this.gpuStart = { at: this.clock(), wait: this.waits.waitMs };
    this.gpuTimer?.begin();
    if (this.gpuTimer?.state === 'lost') this.gpuSampler?.reset();
    // 어림 표본은 일부러 GPU를 기다리므로 대기로 세지 않는다 (CPU에서 따로 뺀다).
    else if (this.sampling) this.waits.suspend(() => this.gpuSampler!.begin());
  }

  /** 그리기 명령을 다 보낸 뒤 */
  endGpu(): void {
    this.gpuTimer?.end();
    if (this.webgpuTiming) this.resolveWebGpuTime();
    if (this.gpuSampler) this.waits.suspend(() => this.gpuSampler!.end());
    this.gpuEnd = { at: this.clock(), wait: this.waits.waitMs };
  }

  /**
   * WebGPU 타임스탬프를 푼다. 풀이는 비동기이고, 하나가 진행 중이면 다음 프레임에 미룬다.
   * 풀이 하나는 지난 풀이 뒤 그린 모든 패스의 합이라 프레임 수로 나눠 프레임마다 넣는다.
   */
  private resolveWebGpuTime(): void {
    const renderer = this.renderer;
    if (!renderer || !isWebGpu(renderer)) return;
    this.webgpuFrames++;
    if (this.webgpuResolving) return;
    const frames = this.webgpuFrames;
    this.webgpuFrames = 0;
    this.webgpuResolving = true;
    renderer
      .resolveTimestampsAsync('render')
      .then((ms) => {
        if (typeof ms !== 'number' || !(ms > 0)) return;
        for (let i = 0; i < frames; i++) this.gpu.add(ms / frames);
      })
      .catch(() => {
        this.webgpuTiming = false;
      })
      .finally(() => {
        this.webgpuResolving = false;
      });
  }

  /** 실행 틀 프레임의 끝 */
  endFrame(): void {
    if (this.frameStart === null) return;
    // 어림 표본 프레임에서 GPU를 기다린 시간은 CPU 작업이 아니므로 뺀다.
    const stall = this.gpuSampler?.takeStall() ?? 0;
    const end = this.clock();
    this.cpu.add(end - this.frameStart - stall);
    if (this.detailed) this.trace.endFrame(end - this.frameStart - stall, this.waits.waitMs, stall);
    const renderer = this.renderer;
    if (this.detailed && renderer) {
      // 갱신은 프레임 처음부터 beginGpu까지, 보내기는 beginGpu부터 endGpu까지 (그리기가 없었으면 모두 갱신). 각자 그 사이 대기를 뺀다.
      const start = this.frameStart;
      const gs = this.gpuStart ?? { at: end, wait: this.waits.waitMs };
      const ge = this.gpuEnd ?? gs;
      this.waitWork.add(this.waits.waitMs);
      this.glWork.add(this.waits.glMs);
      for (const section of this.sections.values()) {
        section.total.add(section.frameTotal);
        section.gl.add(section.frameGl);
        section.wait.add(section.frameWait);
        section.frameTotal = 0;
        section.frameGl = 0;
        section.frameWait = 0;
      }
      this.updateWork.add(Math.max(0, gs.at - start - gs.wait));
      this.sendWork.add(Math.max(0, ge.at - gs.at - stall - (ge.wait - gs.wait)));
      const sum = this.drawSum as Record<keyof DrawTotals, number>;
      const frame = (isGpuLayer(renderer) ? renderer.frameTotals : isWebGpu(renderer) ? webgpuTotals(renderer) : this.draws.totals) as Record<keyof DrawTotals, number>;
      for (const key of Object.keys(sum) as (keyof DrawTotals)[]) sum[key] += frame[key];
      this.renderedFrames++;
    }
    if (this.uninstallDevice) {
      this.uploads.add(this.device.uploadedBytes - this.uploadedBefore);
      this.uploadedBefore = this.device.uploadedBytes;
      if (!this.loaded()) this.loadedPipelines = this.device.pipelines;
      else if (this.device.pipelines > this.loadedPipelines) this.lastLatePipeline = this.device.lastPipeline;
    }
    this.frameStart = null;
  }

  /** 지난 간격의 값을 모아 꺼내고 새 간격을 시작한다. `frame`은 화면 갱신 측정기(`FrameMeter`)가 낸 값이다. */
  collect(frame: FrameStats): ProfileStats {
    const now = this.clock();
    const elapsed = this.windowStart === null ? 0 : now - this.windowStart;
    this.windowStart = now;
    const cpu = this.cpu.take();
    const gpu = this.gpu.take();
    const wait = this.waitWork.take();
    const update = this.updateWork.take();
    const send = this.sendWork.take();
    const glTime = this.glWork.take();
    const sections: SectionStats[] = [];
    for (const [name, s] of this.sections) {
      const total = s.total.take();
      const gl = s.gl.take();
      const wait = s.wait.take();
      if (this.detailed && total && gl && wait) sections.push({ name, total, gl, wait, on: this.sectionOn(name) });
    }
    const gpuPasses: GpuPassStats[] = [];
    for (const [name, pass] of this.gpuPasses) {
      const total = pass.window.take();
      if (!total) continue;
      // 한 번만 도는 패스(환경 그림 굽기)는 0이 되면 목록에서 뺀다
      if (total.totalMs > 0) gpuPasses.push({ name, total });
      else this.gpuPasses.delete(name);
    }
    const untimedPasses = this.untimedPasses;
    this.untimedPasses = 0;
    const upload = this.uploads.take();
    const renderer = this.renderer;
    let rendererStats: RendererStats | null = null;
    if (this.detailed && renderer && this.renderedFrames > 0) {
      const frames = this.renderedFrames;
      const sum = this.drawSum;
      rendererStats = {
        calls: sum.calls / frames,
        instancedCalls: sum.instancedCalls / frames,
        instances: sum.instances / frames,
        vertices: sum.vertices / frames,
        triangles: sum.triangles / frames,
        lines: sum.lines / frames,
        points: sum.points / frames,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        ...(isGpuLayer(renderer) ? { gpuBytes: renderer.info.memory.bytes } : {}),
      };
    }
    this.drawSum = { calls: 0, instancedCalls: 0, instances: 0, vertices: 0, triangles: 0, lines: 0, points: 0 };
    this.renderedFrames = 0;
    return {
      frame,
      cpu,
      cpuSplit: this.detailed && wait && update && send && glTime ? { wait, update, send, gl: glTime, metered: this.uninstallWaits !== null } : null,
      sections,
      cpuBusy: cpu && elapsed > 0 ? Math.min(1, cpu.totalMs / elapsed) : null,
      cpuPressure: this.detailed ? this.pressure : null,
      gpu: this.detailed ? gpu : null,
      gpuState: this.gpuState(),
      gpuPasses,
      untimedPasses,
      device: this.uninstallDevice
        ? {
            uploadAverageBytes: upload?.averageMs ?? 0,
            uploadWorstBytes: upload?.worstMs ?? 0,
            latePipelines: this.loaded() ? this.device.pipelines - this.loadedPipelines : null,
            lastLatePipeline: this.lastLatePipeline,
          }
        : null,
      resolution: this.detailed && renderer ? canvasOf(renderer) : null,
      gpuEstimate: this.detailed && this.sampling ? this.gpuSampler!.estimate : null,
      jsHeap: this.detailed ? this.readHeap() : null,
      renderer: rendererStats,
      notes: this.detailed ? [...this.notes] : [],
      descriptions: this.descriptions,
      hitches: this.detailed ? this.hitches(now) : null,
    };
  }

  /** 튄 프레임 보고. 0.25초마다 모을 때 다 새로 내면 휴대폰에서 정렬이 겹치므로 `HITCH_REPORT_MS`마다만 새로 낸다 */
  private hitches(now: number): HitchReport | null {
    if (now - this.hitchReportAt >= HITCH_REPORT_MS || now < this.hitchReportAt) {
      this.hitchReport = this.trace.report(now);
      this.hitchReportAt = now;
    }
    return this.hitchReport;
  }

  /** 최근 프레임 간격을 `out`에 오래된 차례로 채운다 (`FrameTrace.recentIntervals`, 자세히 재기를 켰을 때만 찬다) */
  recentIntervals(out: Float64Array): number {
    return this.trace.recentIntervals(out);
  }

  /** 튄 프레임 문턱 (ms, 실시간 그래프의 빨간 막대). 자세히 재기를 켜고 첫 모음 전에는 무한대 */
  get hitchThresholdMs(): number {
    return this.trace.hitchThresholdMs;
  }

  /**
   * 남겨 둔 최근 프레임(약 17초)을 크롬 트레이스 JSON으로 낸다 (Perfetto에서 연다, docs/lib/profiler.md "튄 프레임").
   * 자세히 재기를 켜지 않았으면 프레임이 비어 있다. `meta`는 버전 따위를 적는다.
   */
  exportTrace(meta: Record<string, string> = {}): { traceEvents: object[]; metadata: Record<string, string> } {
    return this.trace.toTraceEvents(meta);
  }

  private gpuState(): GpuState {
    if (!this.detailed) return 'off';
    if (!this.renderer) return 'none';
    if (isGpuLayer(this.renderer)) return this.renderer.gpuTimeState;
    if (isWebGpu(this.renderer)) return this.webgpuTiming ? 'measuring' : 'unsupported';
    if (this.gpuTimer?.state === 'lost') return 'lost';
    if (this.sampling) return 'estimating';
    return this.gpuTimer?.state ?? 'unsupported';
  }

  dispose(): void {
    if (this.renderer && isGpuLayer(this.renderer)) this.renderer.setGpuTimeListener(null);
    this.gpuTimer?.dispose();
    this.gpuTimer = null;
    this.gpuSampler = null;
    this.releaseDevice();
    this.uninstallWaits?.();
    this.uninstallWaits = null;
    this.uninstallDraws?.();
    this.uninstallDraws = null;
    this.stopPressure?.();
    this.stopPressure = null;
  }
}

/** 튄 프레임 보고(`HITCH` 줄)를 새로 내는 가장 짧은 간격 (ms). 디버그 패널이 기본이라 모든 방문자에게 돈다 (docs/lib/profiler/debugPanel.md "비용") */
export const HITCH_REPORT_MS = 1000;

/** WebGPU 렌더러가 이 프레임에 센 그리기 세기. 인스턴싱·정점 수는 three.js가 세지 않아 0이다 */
function webgpuTotals(renderer: WebGpuProfiledRenderer): DrawTotals {
  const r = renderer.info.render;
  return { calls: r.drawCalls, instancedCalls: 0, instances: 0, vertices: 0, triangles: r.triangles, lines: r.lines, points: r.points };
}

const canvasOf = (renderer: ProfiledRenderer): CanvasSize | null => {
  const canvas = isGpuLayer(renderer) ? renderer.canvas : renderer.domElement;
  return canvas ? { width: canvas.width, height: canvas.height } : null;
};
