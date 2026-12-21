import { DEPTH_FORMAT, MSAA_SAMPLES, type GpuRenderPass } from '../gpu';
import type { PassBuilder, PassContext, RenderPass, TextureHandle } from './renderGraph';

/** 메인 패스가 그릴 것을 내주는 쪽 (`SceneRenderer`) */
export interface SceneDrawer {
  /** 지우기 색 (캔버스 형식 값 0~1) */
  readonly clearColor: readonly [number, number, number];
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
  /** 푼 그림이 갈 곳. `null`이면 캔버스 */
  output: TextureHandle | null = null;
  private color: TextureHandle | null = null;
  /** 이번 프레임에 앞 패스의 결과(그림자 지도 따위)를 읽는다고 밝힐 것. `setup`에서 비운다 */
  private reads: TextureHandle[] = [];
  private depth!: TextureHandle;
  private target!: TextureHandle;

  constructor(
    private readonly drawer: SceneDrawer,
    readonly samples: number = MSAA_SAMPLES,
  ) {}

  /** 이번 프레임에 이 자원을 읽는다 (그 자원을 쓰는 패스가 먼저 돈다). 메인 패스를 더하기 전(`beforeScene`)에 부른다 */
  read(handle: TextureHandle): void {
    this.reads.push(handle);
  }

  setup(builder: PassBuilder): void {
    for (const handle of this.reads) builder.read(handle);
    this.reads = [];
    this.color = this.samples > 1 ? builder.create({ label: 'scene msaa color', format: 'canvas', samples: this.samples }) : null;
    this.depth = builder.create({ label: 'scene depth', format: DEPTH_FORMAT, samples: this.samples });
    this.target = builder.write(this.output ?? builder.canvas);
  }

  execute(context: PassContext): void {
    const [r, g, b] = this.drawer.clearColor;
    const target = context.view(this.target);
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
      depthStencilAttachment: { view: context.view(this.depth), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    this.drawer.drawQueue(pass);
    pass.end();
  }
}
