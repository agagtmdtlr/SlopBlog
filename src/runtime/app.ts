import { gpuAvailable } from '../lib/gpu/available';
import { loadTrace, profiler, READY_MARK } from '../lib/profiler';
import type { RenderContext } from '../lib/render';
import type { Clock, ContentDefinition, ContentInstance, RuntimeContext } from './content';
import { chooseEngine, type Engine } from './engine';
import { createDomInput, type Input } from './input';
import { ContentLoop } from './loop';
import { DEFAULT_FIXED_STEP_SECONDS, FixedStepper, MAX_FRAME_SECONDS } from './physics/fixedStepper';
import type { Graphics, GraphicsOptions } from './render/graphics';
import type { GpuGraphics } from './render/gpuGraphics';
import { NoGraphics } from './render/noGraphics';
import type { Renderer } from './render/renderer';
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
  /** 콘텐츠에 여는 그래픽 창구: three 길의 `Renderer`, 순수 WebGPU 길의 `GpuGraphics`, 렌더러를 만들지 못했으면 `NoGraphics` */
  private readonly graphics: Graphics;
  /** three 길의 렌더러. 다른 길이면 `null` */
  private readonly three: Renderer | null;
  /** 순수 WebGPU 길의 창구. 다른 길이면 `null` */
  private readonly gpu: GpuGraphics | null;
  /** 잃은 장치를 다시 얻는 중 */
  private recovering = false;
  /** 이번에 그리는 길 (`?engine=`, docs/plans/webgpuPort.md N6). 처음 연 콘텐츠로 정하고 바꾸지 않는다 */
  readonly engine: Engine;
  private readonly input: Input;
  private readonly session = new PlaySession();
  private readonly loop = new ContentLoop(this.session, new FixedStepper(DEFAULT_FIXED_STEP_SECONDS, MAX_FRAME_SECONDS));
  private content: ContentInstance | null = null;
  /** 지금 콘텐츠가 `ctx.own`에 맡긴 것. 콘텐츠를 바꿀 때 끊는다 */
  private readonly owned = new OwnedList();
  private lastTime = performance.now();
  private firstFrameMarked = false;

  /**
   * 실행 틀을 만들고 첫 콘텐츠를 연다. 그리는 길은 콘텐츠가 그릴 수 있는 길(`definition.engines`)과 주소 `?engine=`으로 고른다.
   * three 길은 콘텐츠가 바라는 대로(`definition.graphics`) 렌더러를 한 번 만든다. WebGPU도 WebGL2도 쓸 수 없거나 렌더러를 만들지 못하면
   * 안내를 띄우고 `null`을 돌려준다. 콘텐츠가 그래픽 없이도 열린다고 했으면(`optional`) 안내 없이 `NoGraphics`로 연다.
   * gpu 길은 장치를 얻지 못하면 콘텐츠에 three 길이 있을 때 그 길로 가고 (결정 N2 (c)), 없으면 안내만 띄운다 (단계 8). `optional`이면 안내 없이 `NoGraphics`로 연다. 렌더러가 비동기로 준비되므로 이 함수도 비동기다.
   */
  static async create(canvas: HTMLCanvasElement, definition: ContentDefinition): Promise<App | null> {
    const options = definition.graphics ?? {};
    let app: App | null = null;
    const onFailure = () => app?.showGraphicsFailure();
    let engine = chooseEngine(window.location.search, definition.engines, gpuAvailable());
    let graphics: Graphics | null = null;
    let three: Renderer | null = null;
    let gpu: GpuGraphics | null = null;
    if (engine === 'gpu') {
      gpu = await App.createGpuGraphics(
        canvas,
        options,
        () => app?.onDeviceLost(),
        (error) => app?.reportRenderError(error),
      );
      graphics = gpu;
      if (!graphics) {
        // 그래픽 없이도 여는 콘텐츠(`optional`, 메인 페이지)는 안내 없이 연다 (평면 그림만 보인다)
        if (definition.engines?.includes('three')) engine = 'three';
        else if (options.optional) graphics = new NoGraphics(canvas);
        else {
          // three 길을 지운 콘텐츠 (포팅 단계 8, 결정 N2): WebGPU가 없으면 안내만 띄운다
          if (!gpuAvailable()) showNotice('이 브라우저는 WebGPU를 지원하지 않습니다', 'Chrome·Edge 최신판이나 Safari 26 이상에서 열어 주세요.');
          else showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
          return null;
        }
      }
    }
    if (engine === 'three') {
      const made = await App.createThreeGraphics(canvas, options, onFailure);
      if (!made) return null;
      graphics = made;
      if (!(made instanceof NoGraphics)) three = made;
    }
    app = new App(canvas, graphics!, three, gpu, engine);
    if (definition.preload) await loadTrace.time(`content:preload(${definition.id})`, () => definition.preload!(engine));
    app.load(definition);
    return app;
  }

  /**
   * 순수 WebGPU 길의 장치와 창구. 얻지 못하면 `null` (부르는 쪽이 three 길로 간다).
   * 장치를 잃었을 때 같은 캔버스에 다시 얻는 일(`reacquire`)도 여기서 정해 창구에 넘긴다 (docs/lib/render.md "장치 손실").
   */
  private static async createGpuGraphics(
    canvas: HTMLCanvasElement,
    options: GraphicsOptions,
    onLost: () => void,
    onError: (error: unknown) => void,
  ): Promise<GpuGraphics | null> {
    try {
      // gpu 층은 이 길을 고를 때만 받는다 (three 길의 번들에 넣지 않는다)
      const [{ GpuContext, GpuDevice }, { GpuGraphics }] = await Promise.all([import('../lib/gpu'), import('./render/gpuGraphics')]);
      const acquire = async () => {
        const device = await GpuDevice.create(canvas, {
          powerPreference: options.powerPreference === 'default' ? undefined : (options.powerPreference ?? 'high-performance'),
          onLost: (message) => {
            console.error(`WebGPU 장치를 잃었습니다 (gpu 길): ${message}`);
            onLost();
          },
        });
        loadTrace.setInfo('backend', `WebGPU gpu 길${device.features.has('timestamp-query') ? '' : ' (타임스탬프 없음)'}`);
        return new GpuContext(device);
      };
      const gpu = await loadTrace.time('gpu:device', acquire);
      console.info('렌더러: WebGPU (gpu 길)');
      return new GpuGraphics(gpu, acquire, { timer: profiler, onError });
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  /**
   * three 길의 렌더러. three.js는 이때 처음 받는다 (gpu 길은 받지 않는다, `main.ts`가 미리 받기 시작한다).
   * 만들지 못하면 안내를 띄우고 `null`, `optional`이면 `NoGraphics`.
   */
  private static async createThreeGraphics(
    canvas: HTMLCanvasElement,
    options: GraphicsOptions,
    onFailure: () => void,
  ): Promise<Renderer | NoGraphics | null> {
    const [{ default: WebGL }, { createWebGPURenderer, Renderer, webgpuBackendAvailable }] = await Promise.all([
      import('three/addons/capabilities/WebGL.js'),
      import('./render/renderer'),
    ]);
    if (!webgpuBackendAvailable(WebGL.isWebGL2Available())) {
      if (options.optional) return new NoGraphics(canvas);
      showNotice('WebGPU나 WebGL2를 사용할 수 없습니다', '최신 브라우저에서 하드웨어 가속을 켠 뒤 다시 접속해 주세요.');
      return null;
    }
    try {
      const renderer = await createWebGPURenderer(canvas, options, profiler.enabled, onFailure);
      return await loadTrace.time('renderer:create', () => Renderer.create(renderer));
    } catch (error) {
      console.error(error);
      if (options.optional) return new NoGraphics(canvas);
      showNotice('그래픽을 초기화하지 못했습니다', '브라우저를 새로 고쳐 주세요.');
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, graphics: Graphics, three: Renderer | null, gpu: GpuGraphics | null, engine: Engine) {
    this.canvas = canvas;
    // 그래픽 창구는 한 번만 만든다 (three 길은 컨텍스트 손실과 복구를 three.js 렌더러가, gpu 길은 `GpuGraphics.recover`가 맡는다).
    this.graphics = graphics;
    this.three = three;
    this.gpu = gpu;
    this.engine = engine;
    // 공용 프로파일러가 그리기 호출 수와 GPU 시간을 이 렌더러에서 읽는다 (docs/lib/profiler.md). gpu 길은 gpu 층 창구를 읽는다 (docs/lib/gpu.md "재기").
    profiler.attach(three ? three.three : graphics.gpu);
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
    this.three?.resetContent();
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
      engine: this.engine,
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
    // gpu 길: 처음 연 콘텐츠의 파이프라인이 다 준비될 때까지 (LOAD 줄)
    if (this.gpu && this.content.render && !this.firstFrameMarked) void loadTrace.time('gpu:pipeline', () => this.gpu!.renderContext.pipelinesReady());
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
   * 층·장면으로 그리는 콘텐츠(`render`)의 첫 프레임이 GPU에서 끝나면 로딩 끝(`ready`)을 찍는다 (`?profile`의 LOAD 줄, 길 비교).
   * 직접 그리는 콘텐츠(`draw`: 메인 페이지)는 제가 다 그린 때를 알아 스스로 찍는다. gpu 길은 파이프라인을 기다리지 않고 무언가 그린 첫 프레임이다.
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
   * gpu 길의 장치를 잃었을 때 (드라이버 재시작, 탭이 오래 가려짐, GPU를 너무 오래 붙잡음). 장면으로 그리는 콘텐츠(`render`)면
   * 같은 캔버스에 장치를 다시 얻어 이어 그린다 (docs/lib/render.md "장치 손실"). 직접 그리는 콘텐츠(`draw`)는 옛 장치를 붙잡고 있어 옮길 수 없고,
   * 다시 얻지 못하거나 짧은 사이에 되풀이되면 고리를 멈추고 알린다.
   */
  private onDeviceLost(): void {
    if (this.recovering) return;
    const gpu = this.gpu;
    if (!gpu || !this.content?.render) {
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
      console.warn('WebGPU 장치를 다시 얻어 이어 그립니다 (gpu 길)');
    });
  }

  private showDeviceLost(): void {
    this.running = false;
    loadTrace.setInfo('gpu', '장치를 잃음');
    showNotice('그래픽 장치와 연결이 끊겼습니다', '새로 고치면 다시 그립니다. 되풀이되면 주소의 engine=gpu를 engine=three로 바꿔 여세요.');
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
      if (!content.render) {
        profiler.beginGpu();
        try {
          content.draw?.();
        } finally {
          profiler.endGpu();
        }
        return;
      }
      const gpu = this.gpu;
      if (gpu) {
        const view = content.render(this.loop.alpha);
        profiler.beginGpu();
        try {
          const stats = gpu.renderContext.render(view);
          if (stats.draws > 0 && stats.pending === 0) this.markFirstFrame(() => gpu.gpu.idle());
        } finally {
          profiler.endGpu();
        }
        return;
      }
      const renderer = this.three;
      if (!renderer) return;
      const aspect = renderer.resizeToDisplay();
      const view = content.render(this.loop.alpha);
      profiler.beginGpu();
      try {
        renderer.render(view, aspect);
      } finally {
        profiler.endGpu();
      }
      this.markFirstFrame(() => renderer.idle());
    } finally {
      profiler.endFrame();
    }
  }
}
