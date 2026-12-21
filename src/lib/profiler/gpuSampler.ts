/**
 * GPU 시간 측정 확장이 없는 브라우저(대부분 모바일, Safari, Firefox)에서 GPU 시간을 어림하는 표본기.
 * 가끔 한 프레임만 그리기 앞뒤로 GPU가 일을 다 마칠 때까지 메인 스레드를 세워(`finish` + 1픽셀 `readPixels`) 시각을 잰다.
 * 정확한 값이 아니라 어림값이다 (docs/lib/profiler/webgl.md "GPU 어림값").
 */

/** 이 표본기가 쓰는 WebGL 함수만 (테스트가 가짜를 넣는다). WebGL1·WebGL2 모두 맞는다. */
export interface SyncContext {
  isContextLost(): boolean;
  finish(): void;
  readPixels(x: number, y: number, width: number, height: number, format: number, type: number, pixels: ArrayBufferView | null): void;
  bindFramebuffer(target: number, framebuffer: WebGLFramebuffer | null): void;
  getParameter(name: number): unknown;
  readonly FRAMEBUFFER: number;
  readonly FRAMEBUFFER_BINDING: number;
  readonly RGBA: number;
  readonly UNSIGNED_BYTE: number;
  /** WebGL2에만 있다 */
  readonly READ_FRAMEBUFFER?: number;
  readonly READ_FRAMEBUFFER_BINDING?: number;
  readonly PIXEL_PACK_BUFFER_BINDING?: number;
}

/** 한 번 잰 표본: GPU 시간의 아래쪽·위쪽 어림 (ms) */
export interface GpuSample {
  /** 그리기 명령을 다 보낸 뒤 GPU가 더 일한 시간. GPU가 보내는 동안 먼저 일했으면 실제보다 작다 */
  readonly lowMs: number;
  /** GPU가 놀던 때부터 그리기 명령을 다 처리할 때까지. 명령 보내기 시간이 섞여 실제보다 크다 */
  readonly highMs: number;
}

/** 이만큼(ms)마다 한 프레임만 잰다. 재는 프레임은 메인 스레드가 GPU를 기다려 조금 늦는다 */
export const SAMPLE_INTERVAL_MS = 1000;

/** 보일 값은 마지막 표본 몇 개의 평균이다 (한 표본은 흔들린다) */
const KEEP_SAMPLES = 4;

/**
 * 동기 표본 GPU 어림 (`GpuTimer`를 쓸 수 없을 때만 쓴다).
 * `begin()`에서 GPU를 비우고(그 전 프레임 일을 끝내게 함) 시각을 찍고, `end()`에서 다시 GPU를 비워 끝난 시각을 찍는다.
 * 두 번 기다린 시간은 그 프레임의 CPU 작업이 아니므로 `takeStall()`로 꺼내 실행 틀 CPU 시간에서 뺀다.
 */
export class GpuSampler {
  private readonly samples: GpuSample[] = [];
  private lastSampleAt: number | null = null;
  private start: number | null = null;
  private stall = 0;
  private readonly pixel = new Uint8Array(4);

  constructor(
    private readonly gl: SyncContext,
    private readonly clock: () => number,
    private readonly intervalMs = SAMPLE_INTERVAL_MS,
  ) {}

  /** 그리기 직전에 부른다. 잴 차례가 아니면 아무 일도 하지 않는다. */
  begin(): void {
    if (this.start !== null) return;
    const now = this.clock();
    if (this.lastSampleAt !== null && now - this.lastSampleAt < this.intervalMs) return;
    if (this.gl.isContextLost()) return;
    if (!this.drain()) return;
    const start = this.clock();
    this.stall += start - now;
    this.lastSampleAt = start;
    this.start = start;
  }

  /** 그리기를 마친 뒤 부른다. */
  end(): void {
    const start = this.start;
    this.start = null;
    if (start === null) return;
    const sent = this.clock();
    if (this.gl.isContextLost() || !this.drain()) return;
    const done = this.clock();
    this.stall += done - sent;
    this.samples.push({ lowMs: done - sent, highMs: done - start });
    if (this.samples.length > KEEP_SAMPLES) this.samples.shift();
  }

  /** 이번 프레임에 GPU를 기다린 시간(ms)을 꺼내고 0으로 돌린다. */
  takeStall(): number {
    const stall = this.stall;
    this.stall = 0;
    return stall;
  }

  /** 마지막 표본들의 평균. 아직 없으면 `null`. 간격마다 비우지 않는다 (1초에 한 번 재므로). */
  get estimate(): GpuSample | null {
    const n = this.samples.length;
    if (n === 0) return null;
    let low = 0;
    let high = 0;
    for (const s of this.samples) {
      low += s.lowMs;
      high += s.highMs;
    }
    return { lowMs: low / n, highMs: high / n };
  }

  /** 컨텍스트를 잃었다 되찾았으면 옛 표본을 버린다. */
  reset(): void {
    this.samples.length = 0;
    this.start = null;
    this.lastSampleAt = null;
  }

  /**
   * GPU가 지금까지 받은 명령을 다 마칠 때까지 기다린다. `finish`만으로 기다리지 않는 구현이 있어도,
   * 화면 버퍼의 1픽셀을 읽으면 그 그림을 만든 모든 그리기가 끝나야 값을 돌려준다 (마지막 그림은 앞선 그림을 다 읽어 만든다).
   * 읽는 틀만 잠깐 화면으로 바꿨다 되돌린다 (three.js가 기억하는 묶음 상태는 그대로). 읽을 수 없으면 `false`.
   */
  private drain(): boolean {
    const gl = this.gl;
    // WebGL2에서 픽셀 묶음 버퍼가 걸려 있으면 배열로 읽을 수 없다 (three.js의 비동기 읽기 도중). 이 프레임은 재지 않는다.
    if (gl.PIXEL_PACK_BUFFER_BINDING !== undefined && gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING)) return false;
    const target = gl.READ_FRAMEBUFFER ?? gl.FRAMEBUFFER;
    const binding = gl.READ_FRAMEBUFFER_BINDING ?? gl.FRAMEBUFFER_BINDING;
    const previous = gl.getParameter(binding) as WebGLFramebuffer | null;
    gl.finish();
    if (previous) gl.bindFramebuffer(target, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixel);
    if (previous) gl.bindFramebuffer(target, previous);
    return true;
  }
}
