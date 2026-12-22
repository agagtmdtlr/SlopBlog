import { DEPTH_FORMAT, MSAA_SAMPLES, type GpuRenderPass } from '../gpu';
import type { PassBuilder, PassContext, RenderPass, TextureHandle, TextureSize } from './renderGraph';

/**
 * 메인 패스를 캔버스 대신 그릴 타깃 (후처리 체인, 단계 5). 기능이 `prepare`에서 `FeaturePrepare.setSceneTarget`으로 정한다.
 * 정하지 않은 프레임은 캔버스에 그린다.
 */
export interface SceneTarget {
  /** 색 형식 (후처리 체인은 `rgba16float`) */
  readonly format: GPUTextureFormat;
  /** 재질이 선형 값을 낸다 (프레임 uniform `outputLinear`). 지우기 색도 선형으로 바꾼다 */
  readonly linear: boolean;
  /** 크기. 기본 캔버스 (내부 해상도면 `{ scale }`) */
  readonly size?: TextureSize;
  /** 깊이를 버리지 않고 남겨 뒤 패스가 읽게 한다 (`depthHandle`) */
  readonly keepDepth?: boolean;
}

/** 메인 패스가 그릴 것을 내주는 쪽 (`SceneRenderer`) */
export interface SceneDrawer {
  /** 지우기 색 (화면 값 sRGB 0~1) */
  readonly clearColor: readonly [number, number, number];
  /** 캔버스 색 형식 */
  readonly canvasFormat: GPUTextureFormat;
  /** 캔버스의 sRGB 보기 형식 (없으면 `null`) */
  readonly canvasSrgbFormat: GPUTextureFormat | null;
  /**
   * 정렬한 그리기 목록의 [`from`, `to`) 차례를 이 패스에 꽂는다 (기본 전부). `sceneColor`는 뒷배경을 읽는 재질에 줄 앞부분 그림
   * (메인 패스를 나눴을 때, 아니면 `null`)
   */
  drawQueue(pass: GpuRenderPass, from?: number, to?: number, sceneColor?: GPUTextureView | null): void;
}

/** 메인 패스를 뒷배경 읽기 앞에서 나눈 모양 (`ScenePass.splitAt`) */
interface SceneSplit {
  /** 앞부분이 그릴 그리기 수 (정렬한 차례에서 뒷배경을 읽는 첫 그리기의 자리) */
  readonly at: number;
  /** 앞부분을 풀어 둘 밉맵 있는 타깃 */
  readonly snapshot: TextureHandle;
  /** 앞부분 패스가 만든 MSAA 색·깊이 (뒷부분이 이어 그린다) */
  color: TextureHandle | null;
  depth: TextureHandle | null;
}

/**
 * 메인 패스 (docs/lib/render.md "렌더 그래프"): 그리기 목록 전체를 MSAA 색·깊이에 그리고 `output`(기본 캔버스)으로 푼다.
 * 색·깊이는 그래프의 임시 타깃이라 크기 바꾸기와 다시 쓰기는 그래프가 맡는다 (단계 1의 `FrameTarget` 자리).
 * 후처리(단계 5)는 `output`을 임시 타깃으로 바꾸고 뒤에 패스를 잇는다.
 */
export class ScenePass implements RenderPass {
  readonly name = 'scene';
  /** 푼 그림이 갈 곳. `null`이면 캔버스. `target`이 있으면 쓰지 않는다 */
  output: TextureHandle | null = null;
  /** 이번 프레임 메인 패스를 그릴 임시 타깃의 모양 (render 층이 프레임마다 비우고 기능이 정한다) */
  target: SceneTarget | null = null;
  /** `target`이 있을 때 이번 프레임에 만든 색 타깃 (`setup` 뒤에 읽는다) */
  colorHandle: TextureHandle | null = null;
  /** `target.keepDepth`일 때 이번 프레임의 깊이 (멀티샘플이면 표본 여럿, `setup` 뒤에 읽는다) */
  depthHandle: TextureHandle | null = null;
  private color: TextureHandle | null = null;
  /** 이번 프레임에 앞 패스의 결과(그림자 지도 따위)를 읽는다고 밝힐 것. `setup`에서 비운다 */
  private reads: TextureHandle[] = [];
  private depth!: TextureHandle;
  private resolved!: TextureHandle;
  /** 이번 프레임에 뒷배경 읽기로 나눴으면 그 모양 (render 층이 프레임마다 비운다) */
  private split: SceneSplit | null = null;

  constructor(
    private readonly drawer: SceneDrawer,
    readonly samples: number = MSAA_SAMPLES,
  ) {}

  /** 이번 프레임에 이 자원을 읽는다 (그 자원을 쓰는 패스가 먼저 돈다). 메인 패스를 더하기 전(`beforeScene`)에 부른다 */
  read(handle: TextureHandle): void {
    this.reads.push(handle);
  }

  /**
   * 그릴 색 형식 (파이프라인 변형 키에 든다). 캔버스에 그릴 때 캔버스에 sRGB 보기(`canvasSrgbFormat`)가 있으면 그 형식이다:
   * MSAA 풀기·반투명 섞기가 선형 값으로 되고 쓸 때 sRGB로 바뀐다 (three 길의 선형 버퍼와 같은 화면, 단계 6에서 콘텐츠 픽셀 비교로 찾음).
   */
  get colorFormat(): GPUTextureFormat {
    return this.target?.format ?? this.drawer.canvasSrgbFormat ?? this.drawer.canvasFormat;
  }

  /** 재질이 선형 값을 낸다 (프레임 uniform `outputLinear`): 타깃이 선형이거나 캔버스 sRGB 보기에 그릴 때 */
  get linearOutput(): boolean {
    return this.target ? this.target.linear : this.drawer.canvasSrgbFormat !== null;
  }

  /** 이번 프레임에 나누지 않는다 (render 층이 프레임 처음에 부른다) */
  clearSplit(): void {
    this.split = null;
  }

  /** 이번 프레임에 나눴나 */
  get isSplit(): boolean {
    return this.split !== null;
  }

  /**
   * 메인 패스를 정렬한 차례 `at`에서 나눈다 (뒷배경 읽기): 돌려준 앞부분 패스를 먼저 그래프에 더하고, 그 뒤 `snapshot`의 밉을 채우는 패스, 그다음 이 패스를 더한다.
   * 앞부분은 [0, `at`)를 그려 `snapshot` 밉 0에 풀고 MSAA 색·깊이를 남긴다. 이 패스는 그것을 이어받아 나머지를 그리며 `snapshot`을 뒷배경으로 읽는다.
   * MSAA(표본 둘 이상)일 때만 나눌 수 있다.
   */
  splitAt(at: number, snapshot: TextureHandle): RenderPass {
    if (this.samples <= 1) throw new Error('뒷배경 읽기는 MSAA 메인 패스에서만 나눌 수 있습니다');
    const split: SceneSplit = { at, snapshot, color: null, depth: null };
    this.split = split;
    const scene = this;
    return {
      name: 'scene (before backdrop)',
      setup(builder) {
        for (const handle of scene.reads) builder.read(handle);
        scene.reads = [];
        const t = scene.target;
        const format = t?.format ?? scene.drawer.canvasSrgbFormat ?? 'canvas';
        split.color = builder.create({ label: 'scene msaa color', format, size: t?.size, samples: scene.samples });
        split.depth = builder.create({ label: 'scene depth', format: DEPTH_FORMAT, size: t?.size, samples: scene.samples });
        builder.write(snapshot);
      },
      execute(context) {
        const [r, g, b] = scene.linearOutput ? scene.drawer.clearColor.map(srgbToLinear) : scene.drawer.clearColor;
        const pass = context.frame.beginRenderPass({
          label: 'scene (before backdrop)',
          colorAttachments: [{ view: context.view(split.color!), resolveTarget: context.mipView(snapshot, 0), clearValue: { r, g, b, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: context.view(split.depth!), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        scene.drawer.drawQueue(pass, 0, split.at, null);
        pass.end();
      },
    };
  }

  setup(builder: PassBuilder): void {
    for (const handle of this.reads) builder.read(handle);
    this.reads = [];
    const t = this.target;
    const format = t?.format ?? this.drawer.canvasSrgbFormat ?? 'canvas';
    const size = t?.size;
    const split = this.split;
    if (split) {
      builder.read(split.snapshot);
      this.color = builder.write(split.color!);
      this.depth = builder.write(split.depth!);
    } else {
      this.color = this.samples > 1 ? builder.create({ label: 'scene msaa color', format, size, samples: this.samples }) : null;
      this.depth = builder.create({ label: 'scene depth', format: DEPTH_FORMAT, size, samples: this.samples });
    }
    this.colorHandle = t ? builder.create({ label: 'scene color', format, size }) : null;
    this.depthHandle = t?.keepDepth ? this.depth : null;
    this.resolved = builder.write(this.colorHandle ?? this.output ?? builder.canvas);
  }

  execute(context: PassContext): void {
    const [r, g, b] = this.linearOutput ? this.drawer.clearColor.map(srgbToLinear) : this.drawer.clearColor;
    const toCanvasSrgb = !this.colorHandle && !this.output && this.drawer.canvasSrgbFormat !== null;
    const target = toCanvasSrgb ? context.srgbCanvasView() : context.view(this.resolved);
    const split = this.split;
    const pass = context.frame.beginRenderPass({
      label: 'scene',
      colorAttachments: [
        {
          view: this.color ? context.view(this.color) : target,
          resolveTarget: this.color ? target : undefined,
          clearValue: { r, g, b, a: 1 },
          loadOp: split ? 'load' : 'clear',
          // MSAA 표본은 풀어 낸 뒤 버린다 (타일 GPU에서 메모리 쓰기를 아낀다)
          storeOp: this.color ? 'discard' : 'store',
        },
      ],
      // 뒤 패스가 깊이를 읽으면 남긴다
      depthStencilAttachment: { view: context.view(this.depth), depthClearValue: 1, depthLoadOp: split ? 'load' : 'clear', depthStoreOp: this.depthHandle ? 'store' : 'discard' },
    });
    if (split) this.drawer.drawQueue(pass, split.at, undefined, context.view(split.snapshot));
    else this.drawer.drawQueue(pass);
    pass.end();
  }
}

/** sRGB 값 하나를 선형으로 (지우기 색) */
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
