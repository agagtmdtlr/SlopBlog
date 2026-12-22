import { BufferUsage, MapMode } from './flags';

/**
 * 한 번 보내기에 잴 수 있는 렌더 패스 수. 넘는 패스는 재지 못하고 그 수를 `untimed`로 알린다.
 * 가장 많은 메인 페이지 첫 환경 그림 굽기가 71패스다 (2026-12-22). 16이던 때는 Sponza(19)와 메인 페이지(17)의 GPU 시간이 작게 나왔다.
 */
export const MAX_TIMED_PASSES = 128;
/** 결과를 기다리는 보내기 수. 다 차면 그 프레임은 재지 않는다 (읽기가 끝없이 쌓이지 않게) */
export const MAX_PENDING_READS = 4;

/** GPU 시간 측정 상태 (프로파일러 GPU 줄). 프로파일러의 WebGL 측정기(`GpuTimerState`)와 같은 낱말이다 */
export type GpuTimingState = 'measuring' | 'unsupported' | 'lost';

/** 풀린 타임스탬프(나노초, 패스마다 시작·끝 한 쌍)에서 패스 시간을 더한다. 끝이 시작보다 앞인 쌍(재지 못한 패스)은 뺀다 */
export function sumPassNanoseconds(values: BigUint64Array, pairs: number): number {
  let total = 0;
  for (let i = 0; i < pairs; i++) total += passNanoseconds(values, i);
  return total;
}

/** `index`번째 패스의 시간(나노초). 재지 못했으면 0 */
export function passNanoseconds(values: BigUint64Array, index: number): number {
  const begin = values[index * 2];
  const end = values[index * 2 + 1];
  return end > begin ? Number(end - begin) : 0;
}

/**
 * 한 번 보낸 일의 GPU 시간을 받는다: 모든 패스의 합(ms)과, 패스 이름·시간(ms, 그린 차례).
 * 두 배열은 다음 프레임에 다시 쓰므로 담아 두지 않는다. 같은 이름의 패스가 여럿일 수 있다.
 */
export type GpuTimeListener = (ms: number, passNames: readonly string[], passMs: readonly number[], info: GpuTimeInfo) => void;

export interface GpuTimeInfo {
  /** 실행 틀 프레임 번호. 한 프레임에 여러 번 보내면 같은 번호로 여러 번 온다 */
  readonly frame: number;
  /** 자리가 모자라 재지 못한 패스 수 */
  readonly untimed: number;
}

interface Readback {
  readonly buffer: GPUBuffer;
  /** 이 버퍼에 담긴 프레임의 패스 이름과 시간 (프레임마다 다시 쓴다) */
  readonly names: string[];
  readonly times: number[];
  readonly info: { frame: number; untimed: number };
  busy: boolean;
}

/**
 * WebGPU 타임스탬프로 한 프레임의 GPU 시간을 잰다 (docs/lib/gpu.md "재기", 장치에 `timestamp-query`가 있을 때만).
 * 프레임(`GpuFrame`)이 패스를 열 때마다 `passWrites`로 시작·끝 자리를 받아 서술자에 넣고, 보내기 전에 `resolve`로 풀어 읽기 버퍼에 옮긴다.
 * 보낸 뒤 `submitted`가 읽기 버퍼를 비동기로 열어(`mapAsync`) 패스 시간의 합을 `listener(ms)`로 넘긴다. 결과는 몇 프레임 늦게 온다.
 * 브라우저가 정밀도를 낮출 수 있다 (Chrome 기본 100µs 단위).
 */
export class GpuTimestamps {
  private querySet: GPUQuerySet | null = null;
  private resolveBuffer: GPUBuffer | null = null;
  private readonly readbacks: Readback[] = [];
  private listener: GpuTimeListener | null = null;
  private lost = false;
  /** 이번 프레임에 쓰는 읽기 버퍼 (재지 않는 프레임이면 `null`) */
  private current: Readback | null = null;
  private passes = 0;
  /** 실행 틀 프레임 번호 (`nextFrame`이 올린다) */
  private frame = 0;

  constructor(
    private readonly device: GPUDevice,
    readonly supported: boolean,
  ) {}

  get state(): GpuTimingState {
    if (this.lost) return 'lost';
    return this.supported ? 'measuring' : 'unsupported';
  }

  /** 재기를 켠다 (`null`이면 끈다). 켤 수 있으면 `true` */
  setListener(listener: GpuTimeListener | null): boolean {
    this.listener = listener;
    return this.supported && !this.lost;
  }

  /** 실행 틀의 새 프레임. 그 뒤 보내는 일은 모두 이 프레임의 몫이다 */
  nextFrame(): void {
    this.frame++;
  }

  /** 보낼 일의 처음. 잴 수 있으면 빈 읽기 버퍼를 맡는다 */
  beginFrame(): void {
    // 보내지 않고 버린 앞 프레임의 읽기 버퍼는 돌려놓는다
    if (this.current) this.current.busy = false;
    this.current = null;
    this.passes = 0;
    if (!this.listener || !this.supported || this.lost) return;
    const free = this.readbacks.find((r) => !r.busy) ?? this.makeReadback();
    if (!free) return;
    free.busy = true;
    free.names.length = 0;
    free.info.frame = this.frame;
    free.info.untimed = 0;
    this.current = free;
  }

  /** 렌더 패스 하나의 타임스탬프 자리. 재지 않으면 `undefined`. `name`은 패스별 시간의 이름 */
  passWrites(name = ''): GPURenderPassTimestampWrites | undefined {
    if (!this.current) return undefined;
    if (this.passes >= MAX_TIMED_PASSES) {
      this.current.info.untimed++;
      return undefined;
    }
    const index = this.passes++;
    this.current.names.push(name || `pass ${index + 1}`);
    return { querySet: this.ensureQuerySet(), beginningOfPassWriteIndex: index * 2, endOfPassWriteIndex: index * 2 + 1 };
  }

  /** 보내기 직전, 같은 명령 묶음 끝에 풀기·옮기기를 넣는다 */
  resolve(encoder: GPUCommandEncoder): void {
    const current = this.current;
    if (!current) return;
    if (this.passes === 0) {
      current.busy = false;
      this.current = null;
      return;
    }
    const count = this.passes * 2;
    encoder.resolveQuerySet(this.querySet!, 0, count, this.ensureResolveBuffer(), 0);
    encoder.copyBufferToBuffer(this.resolveBuffer!, 0, current.buffer, 0, count * 8);
  }

  /** 보낸 뒤. 읽기 버퍼를 열어 결과를 넘긴다 */
  submitted(): void {
    const current = this.current;
    const pairs = this.passes;
    this.current = null;
    if (!current) return;
    current.buffer
      .mapAsync(MapMode.READ, 0, pairs * 16)
      .then(() => {
        const values = new BigUint64Array(current.buffer.getMappedRange(0, pairs * 16).slice(0));
        current.buffer.unmap();
        const ns = sumPassNanoseconds(values, pairs);
        if (ns <= 0) return;
        current.times.length = 0;
        for (let i = 0; i < pairs; i++) current.times.push(passNanoseconds(values, i) / 1e6);
        this.listener?.(ns / 1e6, current.names, current.times, current.info);
      })
      .catch(() => {
        // 장치를 잃으면 열기가 실패한다
      })
      .finally(() => {
        current.busy = false;
      });
  }

  /** 장치를 잃었을 때 */
  markLost(): void {
    this.lost = true;
    this.current = null;
  }

  destroy(): void {
    this.querySet?.destroy();
    this.resolveBuffer?.destroy();
    for (const r of this.readbacks) r.buffer.destroy();
    this.readbacks.length = 0;
    this.querySet = null;
    this.resolveBuffer = null;
  }

  private ensureQuerySet(): GPUQuerySet {
    return (this.querySet ??= this.device.createQuerySet({ type: 'timestamp', count: MAX_TIMED_PASSES * 2, label: 'gpu timestamps' }));
  }

  private ensureResolveBuffer(): GPUBuffer {
    return (this.resolveBuffer ??= this.device.createBuffer({
      size: MAX_TIMED_PASSES * 16,
      usage: BufferUsage.QUERY_RESOLVE | BufferUsage.COPY_SRC,
      label: 'gpu timestamps resolve',
    }));
  }

  private makeReadback(): Readback | null {
    if (this.readbacks.length >= MAX_PENDING_READS) return null;
    const readback = {
      buffer: this.device.createBuffer({ size: MAX_TIMED_PASSES * 16, usage: BufferUsage.MAP_READ | BufferUsage.COPY_DST, label: 'gpu timestamps read' }),
      busy: false,
      names: [],
      times: [],
      info: { frame: 0, untimed: 0 },
    };
    this.readbacks.push(readback);
    return readback;
  }
}
