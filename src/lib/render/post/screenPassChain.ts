import type { GpuContext } from '../../gpu';
import type { FeatureFrame, FeaturePrepare, RenderFeature } from '../renderFeature';
import type { TextureHandle } from '../renderGraph';
import type { ShaderLibrary } from '../shaderLibrary';
import { COPY_PROGRAM, DEPTH_RESOLVE_PROGRAM, DEPTH_RESOLVE_SINGLE_PROGRAM, generateMips, UPSCALE_PROGRAM } from './builtins';
import { planChain, scaledSize, scaledStepCount, validatePassOrder, type ChainPlan } from './passPlan';
import { PostRunner } from './postRunner';
import type { ScreenPass, ScreenPassContext } from './screenPass';

/** 체인 타깃 형식: Half-float 선형 (결정 P2. WebGPU는 늘 그릴 수 있다) */
export const POST_FORMAT: GPUTextureFormat = 'rgba16float';
/** 메인 패스 깊이를 푼 그림의 형식 (NDC 깊이) */
export const POST_DEPTH_FORMAT: GPUTextureFormat = 'r32float';

/**
 * 스크린 패스 체인의 gpu판 (docs/lib/render.md "후처리", 계획 단계 5): 렌더 그래프 위의 기능(`RenderFeature`) 하나.
 * 차례·내부 해상도·키우기는 three 길 `NodeScreenPassChain`과 같다 (`planChain`·`scaledStepCount`).
 *
 * 1. `prepare`: 켜진 모듈이 있으면 메인 패스를 캔버스 대신 Half-float 선형 타깃에 그리게 한다 (`setSceneTarget`, 재질이 선형 값을 낸다).
 *    깊이를 읽는 모듈이 있으면 깊이를 남긴다.
 * 2. `afterScene`: 깊이를 `r32float`로 풀고, 모듈을 차례로 그래프에 더한다. 사이 타깃은 그래프의 임시 타깃이라 크기 바꾸기·다시 쓰기는 그래프가 맡는다.
 *    마지막 모듈은 캔버스에 쓴다 (`PostRunner`가 sRGB로 바꾼다).
 *
 * 켜진 모듈이 없으면 아무것도 하지 않아 메인 패스가 캔버스에 바로 그린다. 체인은 모듈을 빌려 쓰기만 하고 지우지 않는다
 * (`RenderContext.setScreenPasses`로 넘긴 모듈은 render 층 창구가 맡는다).
 */
export class ScreenPassChain implements RenderFeature {
  readonly name = 'post';
  /** 메인 패스를 그리는 크기의 그리기 버퍼에 대한 몫 (0.25~1). 1이면 키우기 단계가 없다 */
  renderScale = 1;
  /** 키울 때 선명하게 하는 정도 (0이면 쌍선형만) */
  upscaleSharpness = 0.5;
  private passes: readonly ScreenPass[] = [];
  private runner: PostRunner | null = null;
  private plan: ChainPlan<ScreenPass> | null = null;

  constructor(
    private readonly library: ShaderLibrary | null = null,
    passes: readonly ScreenPass[] = [],
    private readonly onError?: (error: unknown) => void,
  ) {
    this.setPasses(passes);
  }

  /** 모듈 목록을 바꾼다. 순서 규칙을 어기면 예외를 던진다. 빠진 모듈을 지우지 않는다 */
  setPasses(passes: readonly ScreenPass[]): void {
    validatePassOrder(passes);
    this.passes = [...passes];
  }

  getPasses(): readonly ScreenPass[] {
    return this.passes;
  }

  attach(gpu: GpuContext): void {
    this.runner?.dispose();
    this.runner = new PostRunner(gpu, this.library, this.onError);
  }

  detach(): void {
    this.runner?.dispose();
    this.runner = null;
  }

  pending(): number {
    return this.runner?.pending ?? 0;
  }

  prepare(frame: FeaturePrepare): void {
    this.plan = null;
    if (!this.runner) return;
    const plan = planChain(this.passes, true);
    // display 모듈도 장면을 입력으로 읽으므로 켜져 있으면 메인 패스를 타깃에 그린다
    if (plan.steps.length === 0 && plan.display.length === 0) return;
    this.plan = plan;
    this.runner.beginFrame();
    const scale = plan.steps.length > 0 ? this.scale() : 1;
    frame.setSceneTarget({ format: POST_FORMAT, linear: true, size: scale < 1 ? { scale } : 'canvas', keepDepth: plan.needsDepth });
  }

  afterScene(frame: FeatureFrame): void {
    const plan = this.plan;
    const post = this.runner;
    this.plan = null;
    const scene = frame.scenePass;
    if (!plan || !post || !scene.colorHandle) return;
    const graph = frame.graph;
    const full: [number, number] = [frame.gpu.canvas.width, frame.gpu.canvas.height];
    const small = plan.steps.length > 0 ? scaledSize(full[0], full[1], this.scale()) : full;
    const scaled = small[0] !== full[0] || small[1] !== full[1];
    const smallSize = scaled ? { scale: this.scale() } : ('canvas' as const);

    let depth: TextureHandle | null = null;
    if (plan.needsDepth && plan.steps.length > 0 && scene.depthHandle) {
      depth = graph.createTexture({ label: 'post depth', format: POST_DEPTH_FORMAT, size: smallSize });
      const multisampled = scene.samples > 1;
      post.draw(graph, { program: multisampled ? DEPTH_RESOLVE_PROGRAM : DEPTH_RESOLVE_SINGLE_PROGRAM, output: depth, size: small, textures: { depth: scene.depthHandle } });
    }
    const context = (size: readonly [number, number]): ScreenPassContext => ({ gpu: frame.gpu, graph, post, size, depth, camera: frame.camera });
    const target = (label: string, size: 'canvas' | { scale: number }, mips: boolean) => graph.createTexture({ label, format: POST_FORMAT, size, mips: mips ? 'full' : 1 });

    let input = scene.colorHandle;
    const count = scaled ? scaledStepCount(plan.steps) : plan.steps.length;
    const display = plan.display.length;
    if (plan.decode && plan.steps.length > 0) {
      // 메인 타깃은 멀티샘플을 푼 그림이라 밉맵이 없다: 첫 모듈이 밉맵을 읽으면 밉맵이 있는 타깃으로 한 번 옮긴다
      const decoded = target('post decode', smallSize, true);
      post.draw(graph, { program: COPY_PROGRAM, output: decoded, size: small, textures: { input } });
      generateMips(post, graph, decoded, small);
      input = decoded;
    }
    plan.steps.forEach((step, i) => {
      if (scaled && i === count) {
        // 키우기: 작은 그림을 그리기 버퍼 크기 타깃(이 모듈의 입력)으로
        const up = target('post upscale', 'canvas', step.pass.needsMipmaps === true);
        this.upscale(frame, input, up, small, full);
        if (step.pass.needsMipmaps) generateMips(post, graph, up, full);
        input = up;
      }
      const isSmall = scaled && i < count;
      const toCanvas = step.last && !isSmall && display === 0;
      // 바로 뒤가 키우기면 다음 모듈은 키운 타깃을 읽으니 이 출력에는 밉맵이 필요 없다
      const mipmaps = step.outputMipmaps && !(isSmall && i + 1 === count);
      const size = isSmall ? small : full;
      const output = toCanvas ? graph.canvasTexture() : target(`post ${step.pass.name}`, isSmall ? smallSize : 'canvas', mipmaps);
      step.pass.record(context(size), { input, output });
      if (mipmaps) generateMips(post, graph, output, size);
      input = output;
    });
    // 깊이를 읽는 모듈이 맨 끝이면 키우기가 캔버스(또는 display 앞 타깃)에 쓴다
    if (scaled && count === plan.steps.length && plan.steps.length > 0) {
      const output = display > 0 ? target('post upscale', 'canvas', false) : graph.canvasTexture();
      this.upscale(frame, input, output, small, full);
      input = output;
    }
    // display 모듈: 앞 결과를 읽어 차례로 덧입힌다. 마지막은 캔버스에 쓴다
    plan.display.forEach((pass, i) => {
      const output = i === display - 1 ? graph.canvasTexture() : target(`post ${pass.name}`, 'canvas', false);
      pass.record(context(full), { input, output });
      input = output;
    });
  }

  private scale(): number {
    return Math.min(1, Math.max(0.25, Number.isFinite(this.renderScale) ? this.renderScale : 1));
  }

  private upscale(frame: FeatureFrame, input: TextureHandle, output: TextureHandle, small: readonly [number, number], full: readonly [number, number]): void {
    this.runner!.draw(frame.graph, {
      program: UPSCALE_PROGRAM,
      output,
      size: full,
      textures: { input },
      values: { sourceTexel: [1 / small[0], 1 / small[1]], sharpness: this.upscaleSharpness },
    });
  }
}
