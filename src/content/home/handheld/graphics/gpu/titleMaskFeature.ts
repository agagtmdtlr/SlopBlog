import { TextureUsage, type GpuContext, type GpuTexture } from '../../../../../lib/gpu';
import { LayeredDepthPass, type DrawView, type FeatureFrame, type FeaturePrepare, type RenderFeature, type TextureHandle } from '../../../../../lib/render';
import type { Mesh, Node } from '../../../../../lib/scene';

const FORMAT: GPUTextureFormat = 'depth32float';

/**
 * 제목 가림 그림의 gpu판 (three 길 `graphics/titleMask.ts`, 2026-12-13 사용자 요청: 모니터 위 태엽 로봇이 제목 글자를 가린다).
 * 가리는 메시만 메인 카메라로 깊이 그림 한 장에 그린다 (깊이 보기의 `only`). 제목 카드(`createTitleCardGpu`의 `maskIsDepth`)가 지운 값 1이 아닌 자리의 글자를 지운다.
 * 가리는 메시 앞을 지나는 다른 물건은 보지 않는다 (제목 자리에는 로봇 앞에 아무것도 없다).
 */
export class TitleMaskFeature implements RenderFeature {
  readonly name = 'homeTitleMask';
  private readonly only: ReadonlySet<Node>;
  private gpu: GpuContext | null = null;
  private map: GpuTexture | null = null;
  private view: DrawView | null = null;
  private handle: TextureHandle | null = null;

  constructor(meshes: readonly Mesh[]) {
    this.only = new Set<Node>(meshes);
  }

  /** 이번 프레임에 그린 가림 그림 (그래프 자원). 가리는 메시가 없거나 아직 안 그렸으면 null */
  get texture(): TextureHandle | null {
    return this.handle;
  }

  attach(gpu: GpuContext): void {
    this.gpu = gpu;
  }

  prepare(frame: FeaturePrepare): void {
    this.view = null;
    this.handle = null;
    if (!this.gpu || this.only.size === 0) return;
    const { width, height } = frame.gpu.canvas;
    if (!this.map || this.map.width !== width || this.map.height !== height) {
      this.map?.destroy();
      this.map = this.gpu.texture({ width, height, format: FORMAT, usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING, label: 'home title mask' });
    }
    const camera = frame.camera;
    this.view = frame.addView({
      name: 'home title mask',
      flavor: 'depth',
      view: camera.view.elements,
      projection: camera.projection.elements,
      position: camera.position,
      near: camera.near,
      far: camera.far,
      depthFormat: FORMAT,
      only: this.only,
    });
  }

  beforeScene(frame: FeatureFrame): void {
    if (!this.map || !this.view) return;
    this.handle = frame.graph.importTexture(this.map, 'home title mask');
    frame.graph.addPass(new LayeredDepthPass('home title mask', this.handle, this.map, [this.view], frame.drawer));
  }

  pending(): number {
    return this.view?.pending ?? 0;
  }

  detach(): void {
    this.map?.destroy();
    this.map = null;
    this.gpu = null;
    this.view = null;
    this.handle = null;
  }
}
