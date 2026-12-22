import { gpuAvailable } from '../lib/gpu/available';
import { loadTrace, profiler, READY_MARK } from '../lib/profiler';
import type { RenderContext } from '../lib/render';
import type { Clock, ContentDefinition, ContentInstance, RuntimeContext } from './content';
import { createDomInput, type Input } from './input';
import { ContentLoop } from './loop';
import { DEFAULT_FIXED_STEP_SECONDS, FixedStepper, MAX_FRAME_SECONDS } from './physics/fixedStepper';
import type { Graphics, GraphicsOptions } from './render/graphics';
import type { GpuGraphics } from './render/gpuGraphics';
import { NoGraphics } from './render/noGraphics';
import { OwnedList } from './owned';
import { PlaySession } from './session';
import { showNotice } from './ui/notice';

/**
 * 실행 틀 (docs/engine/architecture.md "실행 틀"). 렌더러·원시 입력을 한 번 만들고, 콘텐츠를 받아 프레임 고리를 돌린다.
 * 시계(고정 간격, 콘텐츠가 정함)와 놀이 상태(`PlaySession`), 탭이 가려질 때 멈춤, 실패 안내를 맡는다.
 * 조작 방식과 시작·멈춤 화면은 모른다: 콘텐츠가 모듈(`controls/`, `ui/playScreen.ts`)을 골라 만든다.
 */
export class App {
  private running = true;
  private readonly canvas: HTMLCanvasElement;
  /** 콘텐츠에 여는 그래픽 창구: `GpuGraphics`, 장치를 얻지 못하고 연 콘텐츠(`optional`)면 `NoGraphics` */
  private readonly graphics: Graphics;
  /** WebGPU 창구. 그래픽 없이 열었으면 `null` */
  private readonly gpu: GpuGraphics | null;
  /** 잃은 장치를 다시 얻는 중 */
  private recovering = false;
  private readonly input: Input;
  private readonly session = new PlaySession();
  private readonly loop = new ContentLoop(this.session, new FixedStepper(DEFAULT_FIXED_STEP_SECONDS, MAX_FRAME_SECONDS));
  private content: ContentInstance | null = null;
  /** 지금 콘텐츠가 `ctx.own`에 맡긴 것. 콘텐츠를 바꿀 때 끊는다 */
  private readonly owned = new OwnedList();
  private lastTime = performance.now();
  private firstFrameMarked = false;

  /**
   * 실행 틀을 만들고 첫 콘텐츠를 연다. WebGPU 장치를 콘텐츠가 바라는 대로(`definition.graphics`) 한 번 얻는다.
   * 얻지 못하면 안내를 띄우고 `null`을 돌려준다 (WebGPU가 없는 브라우저는 그 뜻을 알린다). 콘텐츠가 그래픽 없이도 열린다고 했으면(`optional`)
   * 안내 없이 `NoGraphics`로 연다. 장치를 비동기로 얻으므로 이 함수도 비동기다.
   */
  static async create(canvas: HTMLCanvasElement, definition: ContentDefinition): Promise<App | null> {
    const options = definition.graphics ?? {};
    let app: App | null = null;
    const gpu = gpuAvailable()
      ? await App.createGpuGraphics(
          canvas,
          options,
          () => app?.onDeviceLost(),
          (error) => app?.reportRenderError(error),
        )
      : null;
    let graphics: Graphics;
    if (gpu) graphics = gpu;
    else if (options.optional) graphics = new NoGraphics(canvas);
    else {
      if (!gpuAvailable()) showNotice('이 브라우저는 WebGPU를 지원하지 않습니다', 'Chrome·Edge 최신판이나 Safari 26 이상에서 열어 주세요.');
      else showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
      return null;
    }
    app = new App(canvas, graphics, gpu);
    if (definition.preload) await loadTrace.time(`content:preload(${definition.id})`, () => definition.preload!());
    app.load(definition);
    return app;
  }

  /**
   * WebGPU 장치와 창구. 얻지 못하면 `null`.
   * 장치를 잃었을 때 같은 캔버스에 다시 얻는 일(`reacquire`)도 여기서 정해 창구에 넘긴다 (docs/lib/render.md "장치 손실").
   */
  private static async createGpuGraphics(
    canvas: HTMLCanvasElement,
    options: GraphicsOptions,
    onLost: () => void,
    onError: (error: unknown) => void,
  ): Promise<GpuGraphics | null> {
    try {
      const [{ GpuContext, GpuDevice }, { GpuGraphics }] = await Promise.all([import('../lib/gpu'), import('./render/gpuGraphics')]);
      const acquire = async () => {
        const device = await GpuDevice.create(canvas, {
          powerPreference: options.powerPreference === 'default' ? undefined : (options.powerPreference ?? 'high-performance'),
          onLost: (message) => {
            console.error(`WebGPU 장치를 잃었습니다: ${message}`);
            onLost();
          },
        });
        loadTrace.setInfo('backend', `WebGPU${device.features.has('timestamp-query') ? '' : ' (타임스탬프 없음)'}`);
        return new GpuContext(device);
      };
      const gpu = await loadTrace.time('gpu:device', acquire);
      console.info('렌더러: WebGPU');
      return new GpuGraphics(gpu, acquire, { timer: profiler, onError });
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, graphics: Graphics, gpu: GpuGraphics | null) {
    this.canvas = canvas;
    // 그래픽 창구는 한 번만 만든다 (장치 손실과 복구는 `GpuGraphics.recover`가 맡는다).
    this.graphics = graphics;
    this.gpu = gpu;
    // 공용 프로파일러가 그리기 호출 수와 GPU 시간을 gpu 층 창구에서 읽는다 (docs/lib/profiler.md, docs/lib/gpu.md "재기").
    profiler.attach(graphics.gpu);
    this.input = createDomInput(canvas);
    // 시작·멈춤 때 쌓인 입력을 버린다. 실행 틀의 구독이 먼저라 모듈(화면·조작)보다 앞서 돈다.
    this.session.subscribe((phase) => {
      if (phase !== 'playing' && phase !== 'paused') return;
      this.input.clear();
      if (phase === 'playing') this.canvas.focus({ preventScroll: true });
    });
    // 떠나면 멈춘다 (탭 가림). 메인 페이지가 콘텐츠 틀에 덮일 때는 메인 페이지가 멈춘다 (`content/home/index.ts`).
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.session.pause();
    });
  }

  /** 순수 WebGPU 길의 render 층 창구 (편집기가 안내 그림을 더한다). 다른 길이면 `null` */
  get renderContext(): RenderContext | null {
    return this.gpu?.renderContext ?? null;
  }

  /**
   * 콘텐츠를 바꾼다. 지금 콘텐츠와 렌더러에 등록된 것을 지우고, 플레이 중이었으면 멈춘 뒤 새 콘텐츠를 만든다.
   * 렌더러는 그대로 쓴다 (`definition.graphics`는 처음 연 콘텐츠의 것만 읽는다).
   */
  load(definition: ContentDefinition): void {
    this.content?.dispose?.();
    this.owned.disposeAll();
    this.gpu?.renderContext.reset();
    this.session.pause();
    const stepper = this.loop.stepper;
    stepper.setStep(DEFAULT_FIXED_STEP_SECONDS);
    const clock: Clock = {
      get fixedStepSeconds() {
        return stepper.stepSeconds;
      },
      setFixedStep: (seconds) => stepper.setStep(seconds),
    };
    const ctx: RuntimeContext = {
      canvas: this.canvas,
      graphics: this.graphics,
      input: this.input,
      clock,
      session: this.session,
      onError: (error) => {
        console.error(error);
        this.showGraphicsFailure();
      },
      own: (item) => this.owned.own(item),
    };
    this.content = loadTrace.time(`content:create(${definition.id})`, () => definition.create(ctx));
    // 처음 연 콘텐츠의 파이프라인이 다 준비될 때까지 (LOAD 줄)
    if (this.gpu && !this.firstFrameMarked) void loadTrace.time('gpu:pipeline', () => this.gpu!.renderContext.pipelinesReady());
    this.loop.content = this.content;
    this.loop.alpha = 1;

    if (import.meta.env.DEV) {
      Object.assign(window, {
        __content: {
          ...this.content.debug,
          id: definition.id,
          // 개발 중 콘텐츠 바꾸기 확인용: `__content.app.load(definition)`
          app: this,
          input: this.input,
          session: this.session,
          getState: () => this.session.phase,
        },
      });
    }
  }

  /** 프레임 고리를 돌린다. 시작 화면은 콘텐츠의 화면 모듈이 띄운다. */
  start(): void {
    requestAnimationFrame((now) => this.frame(now));
  }

  /**
   * 무언가 그린 첫 프레임이 GPU에서 끝나면 로딩 끝(`ready`)을 찍는다 (`?profile`의 LOAD 줄). 파이프라인을 다 기다리지는 않는다.
   * 메인 페이지는 제가 다 보인 때를 알아 먼저 찍는다.
   */
  private markFirstFrame(idle: () => Promise<void>): void {
    if (this.firstFrameMarked) return;
    this.firstFrameMarked = true;
    void idle().then(() => {
      if (Number.isNaN(loadTrace.readyAt)) loadTrace.mark(READY_MARK);
    });
  }

  private showGraphicsFailure(): void {
    this.running = false;
    showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
  }

  /** 그리기를 건너뛴 render 층 오류 (셰이더 컴파일 실패 따위). 그 콘텐츠는 제대로 보이지 않으므로 멈추고 알린다 */
  private reportRenderError(error: unknown): void {
    console.error(error);
    this.showGraphicsFailure();
  }

  /**
   * 장치를 잃었을 때 (드라이버 재시작, 탭이 오래 가려짐, GPU를 너무 오래 붙잡음). 같은 캔버스에 장치를 다시 얻어 이어 그린다
   * (docs/lib/render.md "장치 손실"). 다시 얻지 못하거나 짧은 사이에 되풀이되면 고리를 멈추고 알린다.
   */
  private onDeviceLost(): void {
    if (this.recovering) return;
    const gpu = this.gpu;
    if (!gpu) {
      this.showDeviceLost();
      return;
    }
    this.recovering = true;
    loadTrace.setInfo('gpu', '장치를 잃음, 다시 얻는 중');
    void gpu.recover().then((recovered) => {
      this.recovering = false;
      if (!recovered) {
        this.showDeviceLost();
        return;
      }
      profiler.attach(gpu.gpu);
      loadTrace.setInfo('gpu', `장치를 다시 얻음 (${gpu.recoveryCount}번째)`);
      console.warn('WebGPU 장치를 다시 얻어 이어 그립니다');
    });
  }

  private showDeviceLost(): void {
    this.running = false;
    loadTrace.setInfo('gpu', '장치를 잃음');
    showNotice('그래픽 장치와 연결이 끊겼습니다', '새로 고치면 다시 그립니다. 되풀이되면 브라우저를 다시 열어 주세요.');
  }

  private frame(now: number): void {
    if (!this.running) return;
    requestAnimationFrame((t) => this.frame(t));
    const elapsed = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const content = this.content;
    if (!content) return;

    // 공용 프로파일러: 이 프레임의 메인 스레드 시간(갱신 + 그리기 명령)과 GPU 시간(그리기 명령만)을 잰다.
    profiler.beginFrame();
    try {
      this.loop.advance(elapsed);
      const gpu = this.gpu;
      if (!gpu) return;
      const view = content.render(this.loop.alpha);
      profiler.beginGpu();
      try {
        const stats = gpu.renderContext.render(view);
        profiler.recordScene(stats);
        noteBatching(gpu.renderContext);
        if (stats.draws > 0 && stats.pending === 0) this.markFirstFrame(() => gpu.gpu.idle());
      } finally {
        profiler.endGpu();
      }
    } finally {
      profiler.endFrame();
    }
  }
}

/** 프로파일러 `BATCH` 묶음: 정적 묶음 수, 묶인 메시, 줄인 그리기, 묶음 꼭짓점·삼각형·바이트 (docs/lib/render/batching.md "지표") */
function noteBatching(render: RenderContext): void {
  if (!render.batchingUsed) {
    profiler.note('BATCH', null);
    return;
  }
  if (!render.batching.enabled) {
    profiler.note('BATCH', 'off');
    return;
  }
  profiler.describe('BATCH', '멈춘 같은 재질 물체를 하나로 이어 그린 정적 묶음입니다. 묶음 수, 묶인 물체 수, 줄인 그리기 명령 수, 묶음의 정점·삼각형·크기입니다. 디버그 단추 batch로 끄고 켭니다.');
  const s = render.batching.stats;
  const kb = Math.round(s.bytes / 1024);
  profiler.note('BATCH', `${s.batches}  mesh ${s.members}  saved ${s.members - s.batches}\nverts ${s.vertices}  tri ${s.triangles}  ${kb} KB`);
}
