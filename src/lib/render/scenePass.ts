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
  /** 정렬한 그리기 목록을 이 패스에 꽂는다 */
  drawQueue(pass: GpuRenderPass): void;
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

  setup(builder: PassBuilder): void {
    for (const handle of this.reads) builder.read(handle);
    this.reads = [];
    const t = this.target;
    const format = t?.format ?? this.drawer.canvasSrgbFormat ?? 'canvas';
    const size = t?.size;
    this.color = this.samples > 1 ? builder.create({ label: 'scene msaa color', format, size, samples: this.samples }) : null;
    this.depth = builder.create({ label: 'scene depth', format: DEPTH_FORMAT, size, samples: this.samples });
    this.colorHandle = t ? builder.create({ label: 'scene color', format, size }) : null;
    this.depthHandle = t?.keepDepth ? this.depth : null;
    this.resolved = builder.write(this.colorHandle ?? this.output ?? builder.canvas);
  }

  execute(context: PassContext): void {
    const [r, g, b] = this.linearOutput ? this.drawer.clearColor.map(srgbToLinear) : this.drawer.clearColor;
    const toCanvasSrgb = !this.colorHandle && !this.output && this.drawer.canvasSrgbFormat !== null;
    const target = toCanvasSrgb ? context.srgbCanvasView() : context.view(this.resolved);
    const pass = context.frame.beginRenderPass({
      colorAttachments: [
        {
          view: this.color ? context.view(this.color) : target,
          resolveTarget: this.color ? target : undefined,
          clearValue: { r, g, b, a: 1 },
          loadOp: 'clear',
          // MSAA 표본은 풀어 낸 뒤 버린다 (타일 GPU에서 메모리 쓰기를 아낀다)
          storeOp: this.color ? 'discard' : 'store',
        },
      ],
      // 뒤 패스가 깊이를 읽으면 남긴다
      depthStencilAttachment: { view: context.view(this.depth), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: this.depthHandle ? 'store' : 'discard' },
    });
    this.drawer.drawQueue(pass);
    pass.end();
  }
}

/** sRGB 값 하나를 선형으로 (지우기 색) */
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
