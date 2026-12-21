import { mipCount, TextureUsage, type GpuContext, type GpuFrame, type GpuTexture } from '../gpu';

/** 밉 한 단계 보기. GPU 텍스처마다 단계별로 한 번 만든다 (텍스처를 새로 만들면 새 보기) */
const mipViews = new WeakMap<GPUTexture, GPUTextureView[]>();
export function mipView(texture: GpuTexture, mip: number): GPUTextureView {
  const gpu = texture.gpu;
  let views = mipViews.get(gpu);
  if (!views) mipViews.set(gpu, (views = []));
  return (views[mip] ??= gpu.createView({ baseMipLevel: mip, mipLevelCount: 1, label: `${texture.desc.label ?? 'texture'} mip ${mip}` }));
}

/** 타깃 크기: 캔버스와 같게, 캔버스의 몇 배, 또는 고정 픽셀 */
export type TextureSize = 'canvas' | { readonly scale: number } | { readonly width: number; readonly height: number };

/** 그래프가 맡는 임시 타깃의 모양. 형식 `'canvas'`는 캔버스 색 형식이다 */
export interface GraphTextureDesc {
  readonly label: string;
  readonly format: GPUTextureFormat | 'canvas';
  readonly size?: TextureSize;
  readonly samples?: number;
  /** 밉 단계 수. `'full'`이면 1×1까지. 기본 1 (밉맵을 읽는 후처리 모듈 앞의 타깃만, 단계 5) */
  readonly mips?: number | 'full';
}

/** 그래프 자원을 가리키는 값. 같은 프레임 안에서만 쓴다 */
export class TextureHandle {
  constructor(
    readonly id: number,
    readonly label: string,
    readonly kind: 'transient' | 'imported' | 'canvas',
  ) {}
}

/** 패스가 `setup`에서 읽고 쓸 자원을 밝히는 창구 */
export interface PassBuilder {
  /** 이번 프레임 캔버스 텍스처 (쓰면 밖으로 보이는 일이라 그 패스는 늘 돈다) */
  readonly canvas: TextureHandle;
  /** 이 패스가 처음 쓰는 임시 타깃. 그래프가 풀에서 빌려 준다 */
  create(desc: GraphTextureDesc): TextureHandle;
  read(handle: TextureHandle): TextureHandle;
  write(handle: TextureHandle): TextureHandle;
  /** 쓰는 것을 아무도 읽지 않아도 돌린다 (읽기 버퍼 복사 따위) */
  sideEffect(): void;
}

/** 패스가 `execute`에서 받는 것 */
export interface PassContext {
  readonly gpu: GpuContext;
  readonly frame: GpuFrame;
  /** 캔버스 픽셀 크기 */
  readonly width: number;
  readonly height: number;
  /** 임시·들여온 타깃의 텍스처 */
  texture(handle: TextureHandle): GpuTexture;
  /** 보기 (캔버스 포함). 밉이 여럿인 타깃은 모든 단계를 보는 보기 (읽기용) */
  view(handle: TextureHandle): GPUTextureView;
  /** 밉 한 단계만 보는 보기 (그리기 대상·밉맵 만들기). 밉이 하나면 `view`와 같다 */
  mipView(handle: TextureHandle, mip: number): GPUTextureView;
  /** 캔버스를 sRGB 형식(`GpuContext.canvasSrgbFormat`)으로 보는 보기. 그 형식이 없으면 `view`와 같다 */
  srgbCanvasView(): GPUTextureView;
}

/**
 * 렌더 그래프의 패스 하나 (docs/lib/render.md "렌더 그래프", 계획 "핵심 객체"의 `RenderPass`). 새 패스 = 이것 하나 구현.
 * `setup`에서 읽고 쓸 타깃을 밝히고(그래프가 차례·임시 타깃·건너뛰기를 정한다), `execute`에서 그 타깃으로 그린다.
 */
export interface RenderPass {
  readonly name: string;
  setup(builder: PassBuilder): void;
  execute(context: PassContext): void;
}

interface Resource {
  readonly handle: TextureHandle;
  readonly desc?: GraphTextureDesc;
  readonly imported?: GpuTexture;
  readonly writers: number[];
  readonly readers: number[];
  /** 읽힘 (텍스처로 묶일 쓰임 표시가 필요) */
  sampled: boolean;
}

interface PassNode {
  readonly pass: RenderPass;
  readonly reads: Set<number>;
  readonly writes: Set<number>;
  sideEffect: boolean;
}

/** 그래프를 정한 결과 (시험·디버그) */
export interface GraphPlan {
  /** 돌릴 차례 */
  readonly order: readonly string[];
  /** 결과를 아무도 쓰지 않아 건너뛴 패스 */
  readonly culled: readonly string[];
}

interface PoolTexture {
  readonly texture: GpuTexture;
  readonly key: string;
  /** 이 프레임의 어느 패스가 빌려 쓰는 중 */
  inUse: boolean;
  lastFrame: number;
}

/** 풀에서 쓰지 않은 지 이만큼 프레임이 지난 타깃은 놓는다 */
export const POOL_EVICT_FRAMES = 120;

/**
 * 렌더 그래프 (docs/lib/render.md "렌더 그래프", 계획 "데이터 구조"). 프레임마다 패스를 더하면(`addPass`) 각 패스가 `setup`에서 밝힌
 * 읽기·쓰기로 의존 차례를 정하고, 결과가 캔버스·들여온 타깃·부작용에 닿지 않는 패스는 건너뛴다. 임시 타깃은 `(크기, 형식, 표본 수, 쓰임)`이
 * 같으면 풀에서 다시 빌리고, 마지막으로 쓴 패스 뒤에 돌려줘 같은 프레임의 뒤 패스가 다시 쓴다. 크기는 캔버스를 따라가므로 창 크기 바꾸기도 맡는다.
 *
 * 차례 규칙: 한 자원을 쓰는 패스들은 더한 차례대로, 읽는 패스는 그 자원을 쓰는 모든 패스 뒤에 돈다 (같은 프레임의 마지막 내용을 읽는다).
 * 읽고 쓰는 패스(제자리에서 고치는 패스, 밉맵 만들기)는 저보다 먼저 더한 읽기 뒤에 돈다.
 * 지난 프레임 내용이 필요하면(되먹임) 타깃 둘을 들여와(`importTexture`) 번갈아 쓴다. 고리가 생기면 예외를 던진다.
 */
export class RenderGraph {
  private passes: PassNode[] = [];
  private resources: Resource[] = [];
  private readonly pool: PoolTexture[] = [];
  private canvasHandle: TextureHandle | null = null;
  private frameNumber = 0;

  constructor(private readonly gpu: GpuContext) {}

  /** 이번 프레임의 패스를 더한다 (`setup`을 바로 부른다) */
  addPass(pass: RenderPass): void {
    const index = this.passes.length;
    const node: PassNode = { pass, reads: new Set(), writes: new Set(), sideEffect: false };
    this.passes.push(node);
    const resource = (handle: TextureHandle): Resource => {
      const r = this.resources[handle.id];
      if (!r || r.handle !== handle) throw new Error(`${pass.name}: 이번 프레임의 자원이 아닙니다 (${handle.label})`);
      return r;
    };
    const builder: PassBuilder = {
      canvas: this.canvas(),
      create: (desc) => {
        const handle = this.add(desc.label, 'transient', desc);
        node.writes.add(handle.id);
        this.resources[handle.id].writers.push(index);
        return handle;
      },
      read: (handle) => {
        const r = resource(handle);
        if (!node.reads.has(handle.id)) r.readers.push(index);
        node.reads.add(handle.id);
        r.sampled = true;
        return handle;
      },
      write: (handle) => {
        const r = resource(handle);
        if (!node.writes.has(handle.id)) r.writers.push(index);
        node.writes.add(handle.id);
        return handle;
      },
      sideEffect: () => {
        node.sideEffect = true;
      },
    };
    pass.setup(builder);
  }

  /**
   * 이번 프레임의 임시 타깃을 패스 밖에서 먼저 만든다 (후처리 체인처럼 여러 패스가 이어 쓸 자리를 미리 정할 때).
   * 처음 쓰는 패스가 `builder.write`로 밝힌다. 아무도 쓰지 않고 읽으면 예외다
   */
  createTexture(desc: GraphTextureDesc): TextureHandle {
    return this.add(desc.label, 'transient', desc);
  }

  /** 이번 프레임 캔버스 (`PassBuilder.canvas`와 같다) */
  canvasTexture(): TextureHandle {
    return this.canvas();
  }

  /** 그래프 밖에서 지키는 타깃(그림자 지도 캐시, 되먹임 타깃 따위)을 이번 프레임에 들여온다 */
  importTexture(texture: GpuTexture, label: string): TextureHandle {
    return this.add(label, 'imported', undefined, texture);
  }

  /** 자원의 색 형식 (캔버스는 캔버스 형식). 파이프라인을 고를 때 쓴다 */
  formatOf(handle: TextureHandle): GPUTextureFormat {
    if (handle.kind === 'canvas') return this.gpu.format;
    const r = this.resources[handle.id];
    if (!r || r.handle !== handle) throw new Error(`이번 프레임의 자원이 아닙니다 (${handle.label})`);
    if (r.imported) return r.imported.format;
    return r.desc!.format === 'canvas' ? this.gpu.format : (r.desc!.format as GPUTextureFormat);
  }

  /** 차례와 건너뛸 패스를 정한다 */
  plan(): GraphPlan {
    const { order, needed } = this.compile();
    return {
      order: order.filter((i) => needed.has(i)).map((i) => this.passes[i].pass.name),
      culled: order.filter((i) => !needed.has(i)).map((i) => this.passes[i].pass.name),
    };
  }

  /** 이번 프레임 패스를 차례대로 돌리고 비운다 */
  execute(frame: GpuFrame): GraphPlan {
    const { order, needed } = this.compile();
    const run = order.filter((i) => needed.has(i));
    const canvasTexture = this.gpu.currentTexture();
    const width = canvasTexture.width;
    const height = canvasTexture.height;
    let canvasView: GPUTextureView | null = null;
    let canvasSrgbView: GPUTextureView | null = null;
    const srgb = this.gpu.canvasSrgbFormat;
    // 임시 타깃의 처음·마지막 쓰임
    const first = new Map<number, number>();
    const last = new Map<number, number>();
    run.forEach((passIndex, step) => {
      const node = this.passes[passIndex];
      for (const id of [...node.writes, ...node.reads]) {
        if (this.resources[id].handle.kind !== 'transient') continue;
        if (!first.has(id)) first.set(id, step);
        last.set(id, step);
      }
    });
    const bound = new Map<number, PoolTexture>();
    const context: PassContext = {
      gpu: this.gpu,
      frame,
      width,
      height,
      texture: (handle) => {
        const r = this.resources[handle.id];
        if (r.imported) return r.imported;
        const pooled = bound.get(handle.id);
        if (!pooled) throw new Error(`${handle.label}: 이 패스가 밝히지 않은 타깃입니다`);
        return pooled.texture;
      },
      view: (handle) => {
        if (handle.kind === 'canvas') return (canvasView ??= canvasTexture.createView());
        return context.texture(handle).view;
      },
      mipView: (handle, mip) => {
        if (handle.kind === 'canvas') return context.view(handle);
        const texture = context.texture(handle);
        if ((texture.desc.mipLevelCount ?? 1) <= 1) return texture.view;
        return mipView(texture, mip);
      },
      srgbCanvasView: () => (srgb ? (canvasSrgbView ??= canvasTexture.createView({ format: srgb, label: 'canvas srgb' })) : context.view(this.canvas())),
    };
    run.forEach((passIndex, step) => {
      for (const [id, at] of first) if (at === step) bound.set(id, this.acquire(this.resources[id], width, height));
      this.passes[passIndex].pass.execute(context);
      for (const [id, at] of last) if (at === step) this.releaseToPool(bound.get(id)!);
    });
    const plan = {
      order: run.map((i) => this.passes[i].pass.name),
      culled: order.filter((i) => !needed.has(i)).map((i) => this.passes[i].pass.name),
    };
    this.endFrame();
    return plan;
  }

  /** 이번 프레임에 더한 패스를 버린다 (그리지 않은 프레임) */
  endFrame(): void {
    this.passes = [];
    this.resources = [];
    this.canvasHandle = null;
    this.frameNumber++;
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const entry = this.pool[i];
      entry.inUse = false;
      if (this.frameNumber - entry.lastFrame > POOL_EVICT_FRAMES) {
        entry.texture.destroy();
        this.pool.splice(i, 1);
      }
    }
  }

  /** 풀이 가진 타깃 수 */
  get poolSize(): number {
    return this.pool.length;
  }

  dispose(): void {
    for (const entry of this.pool) entry.texture.destroy();
    this.pool.length = 0;
    this.passes = [];
    this.resources = [];
  }

  private canvas(): TextureHandle {
    return (this.canvasHandle ??= this.add('canvas', 'canvas'));
  }

  private add(label: string, kind: TextureHandle['kind'], desc?: GraphTextureDesc, imported?: GpuTexture): TextureHandle {
    const handle = new TextureHandle(this.resources.length, label, kind);
    this.resources.push({ handle, desc, imported, writers: [], readers: [], sampled: false });
    return handle;
  }

  /** 의존 차례(위상 정렬, 같으면 더한 차례)와 돌릴 패스 */
  private compile(): { order: number[]; needed: Set<number> } {
    const count = this.passes.length;
    const after: Set<number>[] = Array.from({ length: count }, () => new Set());
    for (const r of this.resources) {
      if (r.handle.kind === 'transient' && r.readers.length > 0 && r.writers.length === 0) throw new Error(`${r.handle.label}: 쓰는 패스 없이 읽습니다`);
      for (let i = 1; i < r.writers.length; i++) if (r.writers[i - 1] !== r.writers[i]) after[r.writers[i]].add(r.writers[i - 1]);
      // 읽는 패스는 그 자원을 쓰는 패스 모두 뒤에 돈다. 다만 읽고 쓰는 패스(밉맵 만들기처럼 제자리에서 고치는 패스)가 뒤에 더해졌으면
      // 그 패스는 이 읽기 뒤에 고친다 (더한 차례). 그래야 고치는 패스가 잇달아 있어도 고리가 생기지 않는다
      const modifies = new Set(r.readers.filter((i) => r.writers.includes(i)));
      for (const reader of r.readers)
        for (const writer of r.writers) if (writer !== reader && !(modifies.has(writer) && writer > reader)) after[reader].add(writer);
    }
    const order: number[] = [];
    const placed = new Set<number>();
    while (order.length < count) {
      let next = -1;
      for (let i = 0; i < count && next < 0; i++) if (!placed.has(i) && [...after[i]].every((d) => placed.has(d))) next = i;
      if (next < 0) throw new Error(`렌더 그래프에 고리가 있습니다: ${this.passes.filter((_, i) => !placed.has(i)).map((p) => p.pass.name).join(', ')}`);
      placed.add(next);
      order.push(next);
    }
    // 밖으로 보이는 일(캔버스·들여온 타깃 쓰기, 부작용)에서 거슬러 필요한 패스를 모은다
    const position = new Map(order.map((passIndex, at) => [passIndex, at]));
    const needed = new Set<number>();
    const stack: number[] = [];
    this.passes.forEach((node, i) => {
      const visible = node.sideEffect || [...node.writes].some((id) => this.resources[id].handle.kind !== 'transient');
      if (visible) stack.push(i);
    });
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (needed.has(i)) continue;
      needed.add(i);
      const node = this.passes[i];
      for (const id of [...node.reads, ...node.writes]) {
        for (const writer of this.resources[id].writers) if (position.get(writer)! < position.get(i)!) stack.push(writer);
      }
    }
    return { order, needed };
  }

  private acquire(resource: Resource, canvasWidth: number, canvasHeight: number): PoolTexture {
    const desc = resource.desc!;
    const size = desc.size ?? 'canvas';
    const [width, height] =
      size === 'canvas'
        ? [canvasWidth, canvasHeight]
        : 'scale' in size
          ? [Math.max(1, Math.round(canvasWidth * size.scale)), Math.max(1, Math.round(canvasHeight * size.scale))]
          : [size.width, size.height];
    const format = desc.format === 'canvas' ? this.gpu.format : desc.format;
    const samples = desc.samples ?? 1;
    const mips = desc.mips === 'full' ? mipCount(width, height) : Math.max(1, Math.min(desc.mips ?? 1, mipCount(width, height)));
    // 밉을 만드는 패스가 아래 단계를 읽으므로 밉이 여럿이면 늘 읽기 쓰임을 둔다
    const usage = TextureUsage.RENDER_ATTACHMENT | (resource.sampled || mips > 1 ? TextureUsage.TEXTURE_BINDING : 0);
    const key = `${width}x${height}/${format}/${samples}/${usage}/${mips}`;
    const free = this.pool.find((entry) => entry.key === key && !entry.inUse);
    if (free) {
      free.inUse = true;
      free.lastFrame = this.frameNumber;
      return free;
    }
    const texture = this.gpu.texture({ width, height, format, sampleCount: samples, usage, mipLevelCount: mips, label: desc.label });
    const entry: PoolTexture = { texture, key, inUse: true, lastFrame: this.frameNumber };
    this.pool.push(entry);
    return entry;
  }

  private releaseToPool(entry: PoolTexture): void {
    entry.inUse = false;
    entry.lastFrame = this.frameNumber;
  }
}
