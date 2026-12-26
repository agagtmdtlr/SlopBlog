import { BufferUsage, TextureUsage, UniformBlock, type GpuBuffer, type GpuContext, type GpuTexture } from '../../gpu';
import { Matrix4 } from '../../math';
import type { Vec3 } from '../../math/math';
import type { SunShadow } from '../../scene';
import type { DrawView } from '../drawView';
import { PASS_LAYOUT, SHADOW_DEPTH_FORMAT } from '../frameUniforms';
import type { FeatureFrame, FeaturePrepare, RenderFeature, ViewDrawer } from '../renderFeature';
import type { PassBuilder, PassContext, RenderPass, TextureHandle } from '../renderGraph';

export interface ShadowFeatureOptions {
  /** 깊이 그림 한 변 (픽셀). 기본 2048 */
  readonly size?: number;
  /** 파이프라인 깊이 치우침 (정수·기울기). 기본 1, 1.5 */
  readonly depthBias?: number;
  readonly slopeBias?: number;
  /** 빛 묶음에 해 그림자 둘레(`SceneLights.setShadow`)가 없을 때 쓸 둘레. 없으면 그 프레임은 그리지 않는다 */
  readonly area?: SunShadow;
  /**
   * 깊이 그림을 언제 다시 그릴지. `always`(기본)는 매 프레임, `changed`는 빛 행렬이 바뀌었거나 `invalidate()`를 불렀을 때만
   * (움직이지 않는 큰 장면: 행성처럼 4096²를 매 프레임 그리면 무겁다. 그림자를 드리우는 것이 움직이면 쓰는 곳이 `invalidate`를 부른다)
   */
  readonly redraw?: 'always' | 'changed';
  /** 깊이 그림의 면 고르기 (기본: 재질 것). `none`이면 한쪽 면 재질도 앞뒤를 모두 깊이에 그린다 (얇은 벽·천이 빛을 새지 않게) */
  readonly cull?: GPUCullMode;
}

/** 해 그림자 기본값 (three 길 `PBR_DEFAULTS.shadowBias`·`shadowNormalBias`와 같다) */
export const SHADOW_DEFAULTS = { size: 2048, bias: 0.0005, normalBias: 0.02, depthBias: 1, slopeBias: 1.5 } as const;

/** 깊이 그림 하나를 그리는 패스: 보기(`DrawView`)의 그리기 목록을 깊이에만 그린다 */
export class DepthViewPass implements RenderPass {
  private target!: TextureHandle;

  constructor(
    readonly name: string,
    private readonly handle: TextureHandle,
    private readonly view: DrawView,
    private readonly drawer: ViewDrawer,
  ) {}

  setup(builder: PassBuilder): void {
    this.target = builder.write(this.handle);
  }

  execute(context: PassContext): void {
    const pass = context.frame.beginRenderPass({
      label: 'shadow',
      colorAttachments: [],
      depthStencilAttachment: { view: context.view(this.target), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    this.drawer.drawView(pass, this.view);
    pass.end();
  }
}

/**
 * 해 그림자 기능 (docs/lib/render/shadows.md "그림자", 계획 단계 4의 W4 "직접 깊이"): 빛 묶음의 해 그림자 둘레(`SceneLights.setShadow`)를 덮는
 * (없으면 기능의 `area`) 정사영으로 그림자를 드리우는 노드(`castShadow`)의 깊이를 그리고, 메인 패스의 패스 묶음(그룹 1)에 그 그림과 행렬을 넘긴다.
 * 재질은 머리의 `receivedShadow(world, normal)`로 읽는다 (노드의 `receiveShadow`가 참일 때만 어두워진다).
 * 깊이 그림은 이 기능이 지키는 텍스처라 그래프에 들여와 쓰고(`importTexture`), 메인 패스가 읽는다고 밝혀 차례를 맞춘다.
 * 둘레가 없는 프레임은 아무것도 그리지 않는다 (메인 패스는 그림자 없는 묶음).
 */
export class ShadowFeature implements RenderFeature {
  readonly name = 'shadow';
  private map: GpuTexture | null = null;
  private buffer: GpuBuffer | null = null;
  private readonly block = new UniformBlock(PASS_LAYOUT);
  private view: DrawView | null = null;
  private readonly viewMatrix = new Matrix4();
  private readonly projection = new Matrix4();
  private readonly lightMatrix = new Matrix4();
  readonly size: number;
  /** 깊이 그림에 지금 쓸모 있는 내용이 있는지, 다음 프레임에 다시 그릴지 (`redraw: 'changed'`) */
  private drawn = false;
  private dirty = true;
  private readonly lastMatrix = new Float32Array(16);
  /** 이번 프레임에 그림자를 쓰는지 (그리지 않아도 지난 그림을 읽는다) */
  private active = false;

  constructor(private readonly options: ShadowFeatureOptions = {}) {
    this.size = options.size ?? SHADOW_DEFAULTS.size;
  }

  /** 다음 프레임에 깊이 그림을 다시 그린다 (`redraw: 'changed'`에서 그림자를 드리우는 것이 움직였을 때) */
  invalidate(): void {
    this.dirty = true;
  }

  attach(gpu: GpuContext): void {
    this.map = gpu.texture({
      width: this.size,
      height: this.size,
      format: SHADOW_DEPTH_FORMAT,
      usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING,
      label: 'sun shadow map',
    });
    this.buffer = gpu.buffer(BufferUsage.UNIFORM, PASS_LAYOUT.size, 'sun shadow uniforms');
    this.drawn = false;
  }

  prepare(frame: FeaturePrepare): void {
    this.view = null;
    this.active = false;
    const shadow = frame.lights.sun.shadow ?? this.options.area ?? null;
    if (!shadow || !this.buffer) return;
    this.active = true;
    const sun = shadow.direction ?? frame.lights.sun.direction;
    const camera = shadowCamera(sun, shadow.center, shadow.radius, shadow.distance, shadow.range);
    const { near, far } = camera;
    const eye = shadow.fromOrigin === undefined ? camera.eye : shadowEye(sun, shadow.fromOrigin);
    this.viewMatrix.makeView(eye, shadow.center, upFor(sun));
    const r = shadow.radius;
    this.projection.makeOrthographic(-r, r, r, -r, near, far, 'webgpu');
    this.lightMatrix.copy(this.projection).multiply(this.viewMatrix);
    const matrix = this.lightMatrix.toArray(new Float32Array(16)) as Float32Array;
    this.block.set('shadowMatrix', matrix);
    this.block.set('shadowParams', [1, shadow.bias ?? SHADOW_DEFAULTS.bias, shadow.normalBias ?? SHADOW_DEFAULTS.normalBias, (shadow.softness ?? 1) / this.size]);
    this.block.flush(this.buffer);
    if (this.options.redraw === 'changed') {
      const same = this.drawn && !this.dirty && matrix.every((v, i) => v === this.lastMatrix[i]);
      if (same) return;
      this.lastMatrix.set(matrix);
      this.dirty = false;
      this.drawn = true;
    }
    this.view = frame.addView({
      name: 'sun shadow',
      flavor: 'depth',
      view: this.viewMatrix.toArray(new Float32Array(16)) as Float32Array,
      projection: this.projection.toArray(new Float32Array(16)) as Float32Array,
      position: eye,
      near,
      far,
      depthFormat: SHADOW_DEPTH_FORMAT,
      depthBias: this.options.depthBias ?? SHADOW_DEFAULTS.depthBias,
      slopeBias: this.options.slopeBias ?? SHADOW_DEFAULTS.slopeBias,
      cull: this.options.cull,
    });
  }

  beforeScene(frame: FeatureFrame): void {
    if (!this.active || !this.map || !this.buffer) return;
    // 다시 그리지 않는 프레임(`redraw: 'changed'`)은 지난 깊이 그림을 그대로 읽는다
    if (this.view) {
      // 파이프라인이 아직 준비되지 않아 빠진 것이 있으면 덜 그린 그림이다: 다음 프레임에 다시 그린다
      if (this.view.pending > 0) this.dirty = true;
      const handle = frame.graph.importTexture(this.map, 'sun shadow map');
      frame.graph.addPass(new DepthViewPass('sun shadow', handle, this.view, frame.drawer));
      frame.scenePass.read(handle);
    }
    frame.passInputs.useShadow({ buffer: this.buffer, texture: this.map });
  }

  /** 이번 프레임 깊이 그림에서 파이프라인이 덜 준비돼 빠진 그리기 수 (첫 프레임 판정·확인 도구가 다 그린 그림을 기다린다) */
  pending(): number {
    return this.view?.pending ?? 0;
  }

  /** 지난 `prepare`의 빛 행렬 (월드 → 깊이 그림 자르기 공간, 시험·디버그) */
  get matrix(): Matrix4 {
    return this.lightMatrix;
  }

  detach(): void {
    this.map?.destroy();
    this.buffer?.destroy();
    this.map = null;
    this.buffer = null;
    this.view = null;
    this.drawn = false;
  }
}

/**
 * 해 쪽으로 물러난 빛 카메라 자리와 깊이 범위. 거리를 주지 않으면 둘레 지름만큼 물러나 가까이(반지름의 1%)부터 넓게 덮고,
 * 주면 둘레 구 앞뒤(거리 ± 반지름)만 덮는다 (three 길 콘텐츠가 직접 잡은 빛 카메라와 같은 깊이 범위).
 */
export function shadowCamera(direction: readonly number[], center: Vec3, radius: number, distance?: number, range?: readonly [number, number]): { eye: Vec3; near: number; far: number } {
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  const d = distance ?? 2 * radius;
  const eye: Vec3 = [center[0] + (direction[0] / len) * d, center[1] + (direction[1] / len) * d, center[2] + (direction[2] / len) * d];
  if (range) return { eye, near: range[0], far: range[1] };
  return distance === undefined ? { eye, near: radius * 0.01, far: d + radius } : { eye, near: Math.max(1e-4, d - radius), far: d + radius };
}

/** 원점에서 해 쪽으로 `distance` 물러난 자리 */
function shadowEye(direction: readonly number[], distance: number): Vec3 {
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  return [(direction[0] / len) * distance, (direction[1] / len) * distance, (direction[2] / len) * distance];
}

/** 빛 방향과 겹치지 않는 위쪽 */
export function upFor(direction: readonly number[]): Vec3 {
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  return Math.abs(direction[1] / len) > 0.99 ? [0, 0, 1] : [0, 1, 0];
}
