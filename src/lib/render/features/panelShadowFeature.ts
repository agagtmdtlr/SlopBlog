import { BufferUsage, TextureUsage, UniformBlock, type GpuBuffer, type GpuContext, type GpuTexture } from '../../gpu';
import { Matrix4 } from '../../math';
import type { Vec3 } from '../../math/math';
import type { DrawView } from '../drawView';
import { PANEL_SHADOW_LAYOUT, PANEL_SHADOW_VIEWS, SHADOW_DEPTH_FORMAT } from '../frameUniforms';
import type { FeatureFrame, FeaturePrepare, RenderFeature } from '../renderFeature';
import { LayeredDepthPass } from './skyOcclusionFeature';

export interface PanelShadowOptions {
  /** 그림자를 쓰는 판 수의 최대 (깊이 그림 층 수, 1~`PANEL_SHADOW_VIEWS`). 앞쪽 판 광원부터 쓴다 */
  readonly panels: number;
  /** 판 하나의 깊이 그림 한 변 (픽셀). 기본 512 */
  readonly size?: number;
  /** 원근 카메라의 세로·가로 시야 (도). 판 광원은 앞 반구로 퍼지므로 넓게 준다. 기본 130 */
  readonly fov?: number;
  /** 깊이 범위 (월드). 기본 0.1~40 */
  readonly near?: number;
  readonly far?: number;
  /** 깊이 그림의 면 고르기. 기본 `none` (앞뒤 모두) */
  readonly cull?: GPUCullMode;
}

/** 판 광원 그림자 카메라 하나: 보는 자리, 보는 곳, 위쪽 (월드) */
export interface PanelShadowPose {
  readonly eye: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
}

const same = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/**
 * 판 광원(화면 빛 따위, `SceneLights.panels`) 그림자 (docs/lib/render/sceneReads.md "판 광원 그림자"): 판마다 원근 카메라로 깊이 그림 묶음의 한 층을 그리고,
 * 공용 PBR이 머리의 `panelShadow(i, world, normal)`로 판 i의 빛을 가린다. 그림자를 드리우는 노드(`castShadow`)만 그린다.
 * 다시 그리기는 카메라가 옮겼거나 판 수가 바뀌었거나 `invalidate()`를 불렀을 때뿐이라 평소 프레임에는 비용이 없다 (three 길 화면 빛 그림자와 같다).
 */
export class PanelShadowFeature implements RenderFeature {
  readonly name = 'panelShadow';
  readonly size: number;
  readonly panels: number;
  private map: GpuTexture | null = null;
  private buffer: GpuBuffer | null = null;
  private readonly block = new UniformBlock(PANEL_SHADOW_LAYOUT);
  private readonly poses: (PanelShadowPose | null)[];
  private readonly viewMatrices: Float32Array[];
  private readonly projection = new Float32Array(16);
  private readonly matrices: number[][];
  private readonly near: number;
  private readonly far: number;
  private count = 0;
  private bias = 0.0002;
  private normalBias = 0.04;
  private dirty = true;
  private uniformsDirty = true;
  private views: DrawView[] = [];

  constructor(private readonly options: PanelShadowOptions) {
    if (options.panels < 1 || options.panels > PANEL_SHADOW_VIEWS) throw new Error(`판 광원 그림자는 1~${PANEL_SHADOW_VIEWS}개입니다 (${options.panels}개)`);
    this.panels = options.panels;
    this.size = options.size ?? 512;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 40;
    new Matrix4().makePerspective(((options.fov ?? 130) * Math.PI) / 180, 1, this.near, this.far, 'webgpu').toArray(this.projection);
    this.poses = Array.from({ length: this.panels }, () => null);
    this.viewMatrices = Array.from({ length: this.panels }, () => new Float32Array(16));
    this.matrices = Array.from({ length: PANEL_SHADOW_VIEWS }, () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  /** 판 `i`의 그림자 카메라. 바뀌면 다시 그린다 (`panels`번째부터는 무시한다) */
  setPanel(i: number, pose: PanelShadowPose): this {
    if (i >= this.panels) return this;
    const last = this.poses[i];
    if (last && same(last.eye, pose.eye) && same(last.target, pose.target) && same(last.up, pose.up)) return this;
    this.poses[i] = { eye: [...pose.eye], target: [...pose.target], up: [...pose.up] };
    const view = new Matrix4().makeView(pose.eye, pose.target, pose.up);
    view.toArray(this.viewMatrices[i]);
    this.matrices[i] = Array.from(new Matrix4().fromArray(this.projection).multiply(view).toArray());
    this.dirty = true;
    this.uniformsDirty = true;
    return this;
  }

  /** 그림자를 쓰는 판 수 (앞 `n`개, 많아야 `panels`). 카메라를 놓지 않은 판은 그림자 없이 둔다 */
  setCount(n: number): this {
    const next = Math.min(Math.max(n, 0), this.panels);
    if (next !== this.count) {
      this.count = next;
      this.dirty = true;
      this.uniformsDirty = true;
    }
    return this;
  }

  /** 읽는 값: 깊이 치우침(0~1 깊이), 법선 쪽으로 밀어 읽는 거리(월드). 다시 그리지 않는다 */
  setReading(bias: number, normalBias: number): this {
    if (bias !== this.bias || normalBias !== this.normalBias) {
      this.bias = bias;
      this.normalBias = normalBias;
      this.uniformsDirty = true;
    }
    return this;
  }

  /** 다음 프레임에 깊이 그림을 다시 그린다 (그림자를 드리우는 것이 움직였을 때) */
  invalidate(): void {
    this.dirty = true;
  }

  /** 카메라를 놓은 앞쪽 판 수 */
  private active(): number {
    let n = 0;
    while (n < this.count && this.poses[n]) n++;
    return n;
  }

  attach(gpu: GpuContext): void {
    this.map = gpu.texture({
      width: this.size,
      height: this.size,
      layers: this.panels,
      format: SHADOW_DEPTH_FORMAT,
      usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING,
      label: 'panel shadow maps',
    });
    this.buffer = gpu.buffer(BufferUsage.UNIFORM, PANEL_SHADOW_LAYOUT.size, 'panel shadow uniforms');
    this.dirty = true;
    this.uniformsDirty = true;
  }

  prepare(frame: FeaturePrepare): void {
    this.views = [];
    if (!this.buffer) return;
    const active = this.active();
    if (this.uniformsDirty) {
      this.block.set('matrices', this.matrices.flat());
      this.block.set('params', [active, this.bias, this.normalBias, 1 / this.size]);
      this.block.flush(this.buffer);
      this.uniformsDirty = false;
    }
    if (!this.dirty || active === 0) return;
    this.dirty = false;
    this.views = Array.from({ length: active }, (_, i) =>
      frame.addView({
        name: `panel shadow ${i}`,
        flavor: 'depth',
        view: this.viewMatrices[i],
        projection: this.projection,
        position: this.poses[i]!.eye,
        near: this.near,
        far: this.far,
        depthFormat: SHADOW_DEPTH_FORMAT,
        depthBias: 0,
        slopeBias: 0,
        cull: this.options.cull ?? 'none',
      }),
    );
  }

  beforeScene(frame: FeatureFrame): void {
    if (!this.map || !this.buffer || this.active() === 0) return;
    if (this.views.length > 0) {
      if (this.views.some((v) => v.pending > 0)) this.dirty = true;
      const handle = frame.graph.importTexture(this.map, 'panel shadow maps');
      frame.graph.addPass(new LayeredDepthPass('panel shadow', handle, this.map, this.views, frame.drawer));
      frame.scenePass.read(handle);
    }
    frame.passInputs.usePanelShadow({ buffer: this.buffer, texture: this.map });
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
