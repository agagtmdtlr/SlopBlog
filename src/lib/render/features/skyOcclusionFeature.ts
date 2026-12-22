import { BufferUsage, TextureUsage, UniformBlock, type GpuBuffer, type GpuContext, type GpuTexture } from '../../gpu';
import { Matrix4 } from '../../math';
import { normalize, type Vec3 } from '../../math/math';
import type { DrawView } from '../drawView';
import { OCCLUSION_LAYOUT, SHADOW_DEPTH_FORMAT, SKY_OCCLUSION_VIEWS } from '../frameUniforms';
import type { FeatureFrame, FeaturePrepare, RenderFeature, ViewDrawer } from '../renderFeature';
import type { PassBuilder, PassContext, RenderPass, TextureHandle } from '../renderGraph';
import { shadowCamera, upFor } from './shadowFeature';

export interface SkyOcclusionOptions {
  /** 방향 하나의 깊이 그림 한 변 (픽셀). 기본 512 */
  readonly size?: number;
  /** 하늘 쪽 방향들 (정규화한다, 많아야 `SKY_OCCLUSION_VIEWS`) */
  readonly directions: readonly Vec3[];
  /** 깊이 그림의 면 고르기. 기본 `none` (앞뒤 모두: 한쪽 면 벽도 하늘을 가린다) */
  readonly cull?: GPUCullMode;
}

/** 가림을 그리는 둘레 (월드 구)와 읽는 값 */
export interface SkyOcclusionArea {
  readonly center: Vec3;
  readonly radius: number;
}

/** 보기마다 깊이 그림 묶음의 한 층에 깊이를 그리는 패스 (층마다 지우고 그린다). 하늘 가림·판 광원 그림자가 같이 쓴다 */
export class LayeredDepthPass implements RenderPass {
  private target!: TextureHandle;

  constructor(
    readonly name: string,
    private readonly handle: TextureHandle,
    private readonly texture: GpuTexture,
    private readonly views: readonly DrawView[],
    private readonly drawer: ViewDrawer,
  ) {}

  setup(builder: PassBuilder): void {
    this.target = builder.write(this.handle);
  }

  execute(context: PassContext): void {
    void this.target;
    this.views.forEach((view, layer) => {
      const pass = context.frame.beginRenderPass({
        label: 'sky occlusion',
        colorAttachments: [],
        depthStencilAttachment: { view: this.texture.layerView(layer), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      this.drawer.drawView(pass, view);
      pass.end();
    });
  }
}

/**
 * 하늘 가림 기능 (docs/lib/render/sceneReads.md "하늘 가림", three 길 PBR `occlusion`과 같은 식): 하늘 쪽 여러 방향에서 둘레 구 전체를 내려다보는 정사영으로
 * 그림자를 드리우는 노드(`castShadow`)의 깊이를 방향마다 한 층에 그리고, 메인 패스의 패스 묶음(그룹 1 자리 5·6)에 그 묶음과 행렬을 넘긴다.
 * 재질은 머리의 `skyVisibility(world, normal)`로 읽는다 (공용 PBR은 하늘 빛을 보이는 몫만큼, 땅 빛은 그 절반만큼 줄인다).
 * 움직이지 않는 큰 장면의 둘레 빛 가림이라 처음 한 번(둘레를 바꾸거나 `invalidate()`를 부르면 다시) 그린다.
 * 파이프라인이 덜 준비돼 빠진 그리기가 있으면 다음 프레임에 다시 그린다.
 */
export class SkyOcclusionFeature implements RenderFeature {
  readonly name = 'skyOcclusion';
  readonly size: number;
  private readonly directions: Vec3[];
  private map: GpuTexture | null = null;
  private buffer: GpuBuffer | null = null;
  private readonly block = new UniformBlock(OCCLUSION_LAYOUT);
  private area: SkyOcclusionArea | null = null;
  private bias = 0.06;
  private strength = 1;
  private dirty = true;
  private uniformsDirty = true;
  private views: DrawView[] = [];
  private readonly viewMatrices: Float32Array[];
  private readonly projections: Float32Array[];
  private readonly eyes: Vec3[];
  private range: [number, number] = [0, 1];

  constructor(private readonly options: SkyOcclusionOptions) {
    if (options.directions.length === 0 || options.directions.length > SKY_OCCLUSION_VIEWS) {
      throw new Error(`하늘 가림 방향은 1~${SKY_OCCLUSION_VIEWS}개입니다 (${options.directions.length}개)`);
    }
    this.size = options.size ?? 512;
    this.directions = options.directions.map((d) => normalize(d) as Vec3);
    this.viewMatrices = this.directions.map(() => new Float32Array(16));
    this.projections = this.directions.map(() => new Float32Array(16));
    this.eyes = this.directions.map(() => [0, 0, 0] as Vec3);
  }

  /** 가림을 그릴 둘레. 바뀌면 다시 그린다 */
  setArea(area: SkyOcclusionArea): this {
    const same = this.area && this.area.radius === area.radius && this.area.center.every((v, i) => v === area.center[i]);
    if (same) return this;
    this.area = { center: [area.center[0], area.center[1], area.center[2]], radius: area.radius };
    this.place();
    this.dirty = true;
    return this;
  }

  /** 읽는 값: 법선 쪽으로 밀어 읽는 거리(월드), 세기 (0이면 가리지 않는다). 다시 그리지 않는다 */
  setReading(bias: number, strength: number): this {
    if (bias !== this.bias || strength !== this.strength) {
      this.bias = bias;
      this.strength = strength;
      this.uniformsDirty = true;
    }
    return this;
  }

  /** 다음 프레임에 깊이 그림을 다시 그린다 (가리는 것이 움직였을 때) */
  invalidate(): void {
    this.dirty = true;
  }

  attach(gpu: GpuContext): void {
    this.map = gpu.texture({
      width: this.size,
      height: this.size,
      layers: this.directions.length,
      format: SHADOW_DEPTH_FORMAT,
      usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING,
      label: 'sky occlusion maps',
    });
    this.buffer = gpu.buffer(BufferUsage.UNIFORM, OCCLUSION_LAYOUT.size, 'sky occlusion uniforms');
    this.dirty = true;
    this.uniformsDirty = true;
  }

  /** 방향마다 빛 카메라 (해 그림자와 같은 꼴: 둘레 가운데에서 지름만큼 물러나 반지름 0.5~3.5배 깊이) */
  private place(): void {
    const area = this.area!;
    const r = area.radius;
    this.range = [r * 0.5, r * 3.5];
    const matrices: number[] = [];
    const directions: number[] = [];
    const view = new Matrix4();
    const projection = new Matrix4().makeOrthographic(-r, r, r, -r, this.range[0], this.range[1], 'webgpu');
    this.directions.forEach((d, i) => {
      const { eye } = shadowCamera(d, area.center, r, 2 * r, this.range);
      view.makeView(eye, area.center, upFor(d));
      view.toArray(this.viewMatrices[i]);
      projection.toArray(this.projections[i]);
      this.eyes[i] = eye;
      matrices.push(...new Matrix4().multiplyMatrices(projection, view).toArray());
      directions.push(d[0], d[1], d[2], 0);
    });
    for (let i = this.directions.length; i < SKY_OCCLUSION_VIEWS; i++) {
      matrices.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      directions.push(0, 1, 0, 0);
    }
    this.block.set('matrices', matrices);
    this.block.set('directions', directions);
    this.uniformsDirty = true;
  }

  prepare(frame: FeaturePrepare): void {
    this.views = [];
    if (!this.area || !this.buffer) return;
    if (this.uniformsDirty) {
      this.block.set('params', [this.directions.length, this.bias, this.strength, 0]);
      this.block.flush(this.buffer);
      this.uniformsDirty = false;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.views = this.directions.map((_, i) =>
      frame.addView({
        name: `sky occlusion ${i}`,
        flavor: 'depth',
        view: this.viewMatrices[i],
        projection: this.projections[i],
        position: this.eyes[i],
        near: this.range[0],
        far: this.range[1],
        depthFormat: SHADOW_DEPTH_FORMAT,
        depthBias: 0,
        slopeBias: 0,
        cull: this.options.cull ?? 'none',
      }),
    );
  }

  beforeScene(frame: FeatureFrame): void {
    if (!this.area || !this.map || !this.buffer) return;
    if (this.views.length > 0) {
      // 파이프라인이 아직 준비되지 않아 빠진 것이 있으면 덜 그린 그림이다: 다음 프레임에 다시 그린다
      if (this.views.some((v) => v.pending > 0)) this.dirty = true;
      const handle = frame.graph.importTexture(this.map, 'sky occlusion maps');
      frame.graph.addPass(new LayeredDepthPass('sky occlusion', handle, this.map, this.views, frame.drawer));
      frame.scenePass.read(handle);
    }
    frame.passInputs.useSkyOcclusion({ buffer: this.buffer, texture: this.map });
  }

  /** 이번 프레임 깊이 그림에서 파이프라인이 덜 준비돼 빠진 그리기 수 */
  pending(): number {
    return this.views.reduce((sum, v) => sum + v.pending, 0);
  }

  detach(): void {
    this.map?.destroy();
    this.buffer?.destroy();
    this.map = null;
    this.buffer = null;
    this.views = [];
  }
}
