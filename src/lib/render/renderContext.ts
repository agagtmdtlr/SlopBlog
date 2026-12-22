import type { GpuBuffer, GpuContext, GpuTexture } from '../gpu';
import type { BufferRef, Scene, SceneLights, TextureRef } from '../scene';
import type { FrameView } from '../../runtime/frame';
import { MaterialRegistry } from './materialType';
import { StaticBatches } from './batching/staticBatches';
import type { DrawOverride } from './drawOverride';
import type { RenderFeature } from './renderFeature';
import { DEFAULT_TONE, NO_TIMER, SceneRenderer, type RenderStats, type RenderTimer, type ToneMapping } from './sceneRenderer';
import { ShaderLibrary } from './shaderLibrary';
import { UNLIT_MATERIAL } from './unlitMaterial';
import type { ScreenPass } from './post/screenPass';
import { ScreenPassChain } from './post/screenPassChain';

export interface RenderContextOptions {
  /** 구간 시간(`prep`·`scene`)을 잴 곳. 실행 틀이 공용 프로파일러를 넣는다 */
  readonly timer?: RenderTimer;
  /** 셰이더 컴파일 실패, 없는 재질 타입처럼 그리기를 건너뛴 오류 (같은 오류는 한 번) */
  readonly onError?: (error: unknown) => void;
}

/**
 * 콘텐츠에 여는 render 층 창구 (docs/lib/render.md, 계획 "핵심 객체"의 `RenderContext`). three 길의 `Graphics`(층·후처리 등록) 자리를 gpu 길에서 잇는다.
 * - 재질 타입 등록(`materials`), 셰이더 조각 등록(`shaders`, 템플릿의 `#import`), 장면 더하기(`addScene`, 더한 차례로 같은 메인 패스),
 *   빛 묶음(`lights`)·톤 매핑(`tone`), 기능 켜기(`enable`), 후처리 정하기(`setScreenPasses`, 단계 5).
 * - 장치는 감춘다: 콘텐츠는 scene 데이터만 만들고, 이 창구가 프레임마다 그린다 (`render`).
 * - 장치를 잃었다 다시 얻으면(`attach`) 장치 쪽(`SceneRenderer`)만 새로 만든다. 장면·재질 타입·기능은 그대로라 다음 프레임에 GPU 짝이 다시 올라간다.
 */
export class RenderContext {
  readonly materials = new MaterialRegistry();
  /** 셰이더 조각 모음 (재질 템플릿의 `#import`를 펼친다). 공용 조각은 `lib/shading/wgsl`의 `installShading`이 넣는다 */
  readonly shaders = new ShaderLibrary();
  /** 장면 광원 묶음. 없으면 콘텐츠가 돌려준 `FrameView.environment`의 해·하늘·땅만 쓴다 */
  lights: SceneLights | null = null;
  /** 톤 매핑 (프레임 uniform `tone`, 공용 PBR이 읽는다) */
  tone: ToneMapping = DEFAULT_TONE;
  /** 메인 패스를 바꿔 그리기 (편집기 렌더 모드, `DrawOverride`). 없으면 그대로 */
  override: DrawOverride | null = null;
  /** 기능이 만든 텍스처 (scene 층 이름표 `TextureRef` → GPU 텍스처). 재질 텍스처 자리에 이름표를 꽂으면 이것으로 묶는다 */
  readonly textures = new Map<TextureRef, GpuTexture>();
  /** 기능이 GPU에서 채우는 저장 버퍼 (scene 층 이름표 `BufferRef` → GPU 버퍼). 재질 버퍼 자리에 이름표를 꽂으면 이것으로 묶는다 */
  readonly buffers = new Map<BufferRef, GpuBuffer>();
  /** 후처리 체인 기능 (`setScreenPasses`가 켜고 끈다) */
  readonly post: ScreenPassChain;
  private screenPasses: ScreenPass[] = [];
  private readonly sceneList: Scene[] = [];
  /** 정적 묶음으로 그릴 장면 (`addScene`의 `batch`) */
  private readonly batchScenes = new Set<Scene>();
  /**
   * 정적 묶음 (docs/lib/render/batching.md). 장치와 상관없는 scene 데이터라 장치를 바꿔도 남는다.
   * `enabled`로 끄고 켠다 (`?batch=off`, 디버그 단추), `stats`는 프로파일러 `BATCH` 묶음이 읽는다.
   */
  readonly batching = new StaticBatches(this.materials);
  private readonly featureList: RenderFeature[] = [];
  private renderer: SceneRenderer;
  private context: GpuContext;
  private readonly startedAt = now();
  private readonly lastViewProjection: number[] = new Array(16).fill(0);
  private drawnOnce = false;
  private readyWaiters: (() => void)[] = [];
  private everComplete = false;

  constructor(
    gpu: GpuContext,
    private readonly options: RenderContextOptions = {},
  ) {
    this.materials.register(UNLIT_MATERIAL, true);
    this.context = gpu;
    this.renderer = this.makeRenderer(gpu);
    this.post = new ScreenPassChain(this.shaders, [], options.onError);
  }

  /** 지금 장치의 gpu 층 창구 */
  get gpu(): GpuContext {
    return this.context;
  }

  get scenes(): readonly Scene[] {
    return this.sceneList;
  }

  /** 장면을 더한다 (더한 차례로 그린다). `batch`면 멈춘 메시를 정적 묶음으로 그린다 */
  addScene(scene: Scene, options: { readonly batch?: boolean } = {}): Scene {
    if (!this.sceneList.includes(scene)) this.sceneList.push(scene);
    if (options.batch) this.batchScenes.add(scene);
    else this.batchScenes.delete(scene);
    return scene;
  }

  removeScene(scene: Scene): void {
    const at = this.sceneList.indexOf(scene);
    if (at >= 0) this.sceneList.splice(at, 1);
    if (this.batchScenes.delete(scene)) this.batching.clear();
  }

  /** 정적 묶음으로 그리는 장면이 있나 (프로파일러 `BATCH` 묶음을 띄울지) */
  get batchingUsed(): boolean {
    return this.batchScenes.size > 0;
  }

  /** 기능을 켠다. 같은 이름이 켜져 있으면 바꾼다 */
  enable(feature: RenderFeature): void {
    this.disable(feature.name);
    this.featureList.push(feature);
    feature.attach?.(this.context);
  }

  disable(name: string): void {
    const at = this.featureList.findIndex((f) => f.name === name);
    if (at < 0) return;
    this.featureList[at].detach?.();
    this.featureList.splice(at, 1);
  }

  feature(name: string): RenderFeature | undefined {
    return this.featureList.find((f) => f.name === name);
  }

  /**
   * 후처리 모듈을 차례대로 정한다 (단계 5, three 길 `Graphics.setScreenPasses`와 같은 쓰임). 비우면 체인 기능을 끈다.
   * 넘긴 모듈은 이 창구가 맡는다: 다음 `setScreenPasses`로 빠질 때와 콘텐츠를 바꿀 때(`reset`) `dispose`를 부른다.
   * 순서 규칙을 어기면 예외를 던진다. 내부 해상도는 `post.renderScale`.
   */
  setScreenPasses(passes: readonly ScreenPass[]): void {
    this.post.setPasses(passes);
    for (const old of this.screenPasses) if (!passes.includes(old)) old.dispose();
    this.screenPasses = [...passes];
    if (passes.length === 0) this.disable(this.post.name);
    else if (!this.feature(this.post.name)) this.enable(this.post);
  }

  /** 한 프레임을 그린다 */
  render(view: FrameView): RenderStats {
    // 바꿔 그리기(편집기 렌더 모드)는 노드마다 재질을 바꾸므로 그동안은 묶지 않고 구성원을 그린다
    const batching =
      this.batchScenes.size > 0 && this.batching.enabled && !this.override ? { batches: this.batching, scenes: this.sceneList.filter((s) => this.batchScenes.has(s)) } : null;
    const stats = this.renderer.render(this.sceneList, view, this.featureList, (now() - this.startedAt) / 1000, this.lights, this.tone, this.override, batching);
    const elements = this.renderer.camera.viewProjection.elements;
    for (let i = 0; i < 16; i++) this.lastViewProjection[i] = elements[i];
    this.drawnOnce = true;
    if (stats.pending === 0 && stats.draws > 0) {
      this.everComplete = true;
      const waiters = this.readyWaiters;
      this.readyWaiters = [];
      for (const resolve of waiters) resolve();
    }
    return stats;
  }

  /** 처음으로 기다리는 파이프라인 없이 무언가를 그린 프레임에 풀린다 (LOAD 줄 `gpu:pipeline`) */
  pipelinesReady(): Promise<void> {
    if (this.everComplete) return Promise.resolve();
    return new Promise((resolve) => this.readyWaiters.push(resolve));
  }

  /** 지난 프레임의 투영 × 뷰 (열 우선 16개). 아직 그리지 않았으면 `null` */
  viewProjection(): readonly number[] | null {
    return this.drawnOnce ? this.lastViewProjection : null;
  }

  /** 장치 쪽 짝 수 (디버그·시험) */
  get resources(): { readonly geometries: number; readonly instances: number; readonly materials: number; readonly textures: number; readonly pipelines: number } {
    return { ...this.renderer.buffers.size, ...this.renderer.materials.size, pipelines: this.renderer.variantCount };
  }

  /**
   * 새 장치로 옮긴다 (장치를 잃었다 다시 얻었을 때). 옛 GPU 짝을 버리고 기능을 다시 붙인다. 장면 데이터는 GPU 핸들이 없어 그대로 쓴다.
   */
  attach(gpu: GpuContext): void {
    for (const feature of this.featureList) feature.detach?.();
    this.renderer.dispose();
    this.context = gpu;
    this.renderer = this.makeRenderer(gpu);
    for (const feature of this.featureList) feature.attach?.(gpu);
  }

  /** 콘텐츠를 바꿀 때: 장면·기능·콘텐츠의 재질 타입과 GPU 짝을 비운다 */
  reset(): void {
    for (const feature of this.featureList) feature.detach?.();
    this.featureList.length = 0;
    this.sceneList.length = 0;
    this.batchScenes.clear();
    this.batching.clear();
    this.batching.enabled = true;
    this.materials.resetContent();
    this.shaders.resetContent();
    this.lights = null;
    this.tone = DEFAULT_TONE;
    this.override = null;
    this.textures.clear();
    this.buffers.clear();
    for (const pass of this.screenPasses) pass.dispose();
    this.screenPasses = [];
    this.post.setPasses([]);
    this.post.renderScale = 1;
    this.renderer.dispose();
    this.renderer = this.makeRenderer(this.context);
    this.drawnOnce = false;
    this.everComplete = false;
  }

  dispose(): void {
    for (const feature of this.featureList) feature.detach?.();
    this.featureList.length = 0;
    for (const pass of this.screenPasses) pass.dispose();
    this.screenPasses = [];
    this.renderer.dispose();
  }

  private makeRenderer(gpu: GpuContext): SceneRenderer {
    const renderer = new SceneRenderer(gpu, this.materials, this.shaders, this.options.timer ?? NO_TIMER, this.options.onError);
    renderer.materials.useProvided(this.textures, this.buffers);
    return renderer;
  }
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
