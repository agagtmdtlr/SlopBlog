import { Color, CubeTexture, Matrix4, PerspectiveCamera, SRGBColorSpace, Scene, Vector2 } from 'three';
import type { RenderTarget, WebGPURenderer } from 'three/webgpu';
import { loadTrace, nodeBuilderTracer, profiler } from '../../lib/profiler';
import type { FrameView } from '../frame';
import type { Graphics, GraphicsOptions, RenderLayer } from './graphics';
import type { NodeScreenPassChain } from '../../lib/shading/post/node/chain';
import type { NodeScreenPass } from '../../lib/shading/post/node/types';

const MAX_DEVICE_PIXEL_RATIO = 2;

/** `three/webgpu` 모듈을 미리 받는다 (`createWebGPURenderer`가 곧 같은 모듈을 쓴다) */
export const preloadWebGPU = (): Promise<unknown> => loadTrace.time('three/webgpu 내려받기', () => import('three/webgpu'));

/** 이 브라우저에서 `WebGPURenderer`가 그릴 수 있나: WebGPU가 있거나, 없으면 three.js가 대신 쓰는 WebGL2가 있어야 한다 */
export function webgpuBackendAvailable(webgl2Available: boolean): boolean {
  return webgl2Available || (typeof navigator !== 'undefined' && 'gpu' in navigator);
}

/**
 * `three/webgpu`의 `WebGPURenderer`를 만들고 `init`까지 마친다. 모듈은 이때 처음 받는다. WebGPU가 없으면 three.js가 WebGL2 백엔드로 그린다.
 * `trackTimestamp`면 GPU 시간 쿼리를 켠다 (프로파일러 `?profile`, 만들 때만 정할 수 있다).
 * `onFailure`는 장치를 잃었을 때 부른다. 만들지 못하면 예외를 던진다.
 */
export async function createWebGPURenderer(
  canvas: HTMLCanvasElement,
  options: GraphicsOptions,
  trackTimestamp: boolean,
  onFailure: () => void,
): Promise<WebGPURenderer> {
  const { WebGPURenderer } = (await preloadWebGPU()) as typeof import('three/webgpu');
  const renderer = new WebGPURenderer({
    canvas,
    alpha: true,
    antialias: options.antialias ?? true,
    // WebGPU는 'default'가 없어 힌트를 주지 않는 것으로 바꾼다
    powerPreference: options.powerPreference === 'default' ? undefined : (options.powerPreference ?? 'high-performance'),
    trackTimestamp,
  });
  await loadTrace.time('renderer:init', () => renderer.init());
  // 노드(TSL → WGSL) 빌드의 JS 시간을 단계별로 합산한다. 컴파일 시간에서 빼면 파이프라인(GPU) 대기가 남는다 (docs/lib/loadTrace.md)
  renderer.debug.onNodeBuilderCreated = nodeBuilderTracer(loadTrace, renderer.debug.onNodeBuilderCreated);
  // 결정 W2: sRGB 변환은 렌더러 출력에서 한 번 한다 (출력 색공간 기본값). 렌더러 톤 매핑은 화면 전체에 걸려 재질마다 끌 수
  // 없으므로 끈 채(`NoToneMapping`) 두고, 빛을 선형으로 계산하는 PBR TSL판이 셰이더에서 톤 매핑한다.
  renderer.onDeviceLost = (info) => {
    console.error(`WebGPU 장치를 잃었습니다 (${info.api}): ${info.message}`);
    onFailure();
  };
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2 대체';
  console.info(`렌더러: ${backend}`);
  loadTrace.setInfo('backend', backend);
  // 단계가 끝날 때마다 지오메트리·텍스처 수를 함께 적는다
  // (휴대폰은 `performance.memory`가 거의 안 바뀌어 힙 값을 못 믿는다. three.js가 세는 GPU 메모리와 컴파일된 프로그램 수를 함께 적는다)
  loadTrace.setProbe(() => {
    const memory = renderer.info.memory;
    return {
      geometries: memory.geometries,
      textures: memory.textures,
      programs: memory.programs,
      gpuMB: Math.round((memory.total / 1048576) * 10) / 10,
    };
  });
  return renderer;
}

/**
 * three.js로 장면을 그린다. 놀이 상태도 콘텐츠도 모르고, 콘텐츠가 `Graphics`로 등록한 배경·층·후처리를
 * 매 프레임 받는 카메라와 빛(`FrameView`)으로 그린다. 렌더러는 백엔드에 맞게 밖에서 만들어 넘긴다
 * (`createWebGPURenderer`). 컨텍스트 손실과 복구는 three.js 렌더러가 처리한다.
 * 그리기 순서: 배경색으로 지우기 → 하늘 상자 → 층(더한 순서) → 스크린 패스 → 덧그리는 층.
 */
export class Renderer implements Graphics {
  private readonly renderer: WebGPURenderer;
  /** 아주 먼 배경 큐브맵만 가진 장면. 메인 패스에서 가장 먼저 그린다. */
  private readonly skyScene = new Scene();
  /** 콘텐츠 셰이더 층. 더한 순서대로 그린다. */
  private readonly layers: { layer: RenderLayer; scene: Scene }[] = [];
  private readonly camera = new PerspectiveCamera();
  private readonly nodeChain: NodeScreenPassChain;
  private screenPasses: readonly NodeScreenPass[] = [];
  private drawnOnce = false;

  private readonly clearColor = new Color();
  private readonly bufferSize = new Vector2();
  private readonly viewProjectionMatrix = new Matrix4();

  /** 체인을 갖춘 렌더러를 만든다 (체인 모듈은 이때 처음 받는다) */
  static async create(renderer: WebGPURenderer): Promise<Renderer> {
    const { NodeScreenPassChain } = await loadTrace.time('renderer:chain-import', () => import('../../lib/shading/post/node/chain'));
    return new Renderer(renderer, new NodeScreenPassChain());
  }

  private constructor(renderer: WebGPURenderer, nodeChain: NodeScreenPassChain) {
    this.renderer = renderer;
    this.nodeChain = nodeChain;
  }

  // ---- Graphics: 콘텐츠 등록 ----

  setSkybox(faces: readonly HTMLCanvasElement[] | null): void {
    const old = this.skyScene.background;
    if (old instanceof CubeTexture) old.dispose();
    if (!faces) {
      this.skyScene.background = null;
      return;
    }
    const sky = new CubeTexture([...faces]);
    sky.colorSpace = SRGBColorSpace;
    sky.needsUpdate = true;
    this.skyScene.background = sky;
  }

  addLayer(layer: RenderLayer): void {
    const scene = new Scene();
    scene.add(layer.object);
    this.layers.push({ layer, scene });
  }

  setScreenPasses(passes: readonly NodeScreenPass[]): void {
    this.nodeChain.setPasses(passes);
    for (const pass of this.screenPasses) if (!passes.includes(pass)) pass.dispose();
    this.screenPasses = [...passes];
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get webgpu(): WebGPURenderer {
    return this.renderer;
  }

  /** three 길에는 순수 WebGPU 장치가 없다 */
  readonly gpu = null;
  readonly renderContext = null;

  /** 지금까지 보낸 GPU 일이 끝나면 풀린다 (첫 프레임 시간 재기). WebGL2 대체에서는 바로 풀린다 */
  idle(): Promise<void> {
    const device = (this.renderer.backend as { device?: GPUDevice }).device;
    return device ? device.queue.onSubmittedWorkDone() : Promise.resolve();
  }

  /** 실행 틀이 만든 three.js 렌더러 (프로파일러가 읽는다) */
  get three(): WebGPURenderer {
    return this.renderer;
  }

  viewProjection(): readonly number[] | null {
    if (!this.drawnOnce) return null;
    return this.viewProjectionMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
  }

  /** 콘텐츠가 등록한 것을 모두 지운다. 콘텐츠를 바꿀 때 부른다. */
  resetContent(): void {
    for (const { layer, scene } of this.layers) {
      scene.remove(layer.object);
      layer.dispose?.();
    }
    this.layers.length = 0;
    this.setScreenPasses([]);
    this.setSkybox(null);
  }

  // ---- 그리기 ----

  /** 캔버스 크기를 화면에 맞추고 가로세로 비율을 반환한다. */
  resizeToDisplay(): number {
    const canvas = this.renderer.domElement;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const size = this.renderer.getSize(this.bufferSize);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (size.x !== width || size.y !== height) this.renderer.setSize(width, height, false);
    return width / height;
  }

  /**
   * 한 프레임을 그린다. 디버그 패널의 구간(docs/lib/profiler.md "구간 시간")으로 셋을 잰다: `prep`(층 갱신·준비),
   * `scene`(지우기·하늘·층 그리기), `post`(스크린 패스와 덧그리는 층). 패널에서 끈 구간은 건너뛴다:
   * `scene`을 끄면 화면이 앞 장에 멈추고(체인이 있으면 체인이 앞 장면을 다시 옮긴다), `post`를 끄면 화면 출력이 앞 장에 멈춘다.
   * 콘텐츠가 직접 그리는 메인 페이지(`content.draw`)는 이 길을 타지 않고 제 구간을 잰다.
   */
  render(frame: FrameView, aspect: number): void {
    const r = this.renderer;
    // 지우기와 그리기 순서를 직접 제어한다 (배경 → 콘텐츠 층 → 스크린 패스 → 덧그리는 층).
    // 직접 그리는 콘텐츠(`webgpu`)는 three.js 기본값(자동 지우기)으로 그리므로 여기서만 끈다.
    r.autoClear = false;
    this.updateCamera(frame, aspect);
    profiler.time('prep', () => {
      for (const { layer } of this.layers) layer.update(frame);
      for (const { layer } of this.layers) layer.prepare?.(r);
    });

    // 메인 패스. 켜진 스크린 패스가 있으면 체인의 렌더 타깃에 그린다.
    const chained = this.screenPasses.length > 0;
    const target: RenderTarget | null = chained ? this.nodeChain.begin(r) : null;
    profiler.time('scene', () => {
      r.setRenderTarget(target);
      const bg = frame.environment.background;
      // 메인 타깃도 선형이고 지우기 색도 렌더러 출력(sRGB)을 거치므로 늘 sRGB 값을 넘긴다 (docs/engine/rendering.md "함정·한계").
      r.setClearColor(this.clearColor.setRGB(bg[0], bg[1], bg[2], SRGBColorSpace), 1);
      r.clear();
      // 내장 배경 셰이더는 깊이를 쓰지 않으므로 그 위에 무엇이든 그려진다.
      if (this.skyScene.background) r.render(this.skyScene, this.camera);
      for (const { layer, scene } of this.layers) if (!chained || !layer.overlay) r.render(scene, this.camera);
    });
    if (chained) {
      profiler.time('post', () => {
        // 스크린 패스로 화면에 옮기고(덧입히기 모듈까지), 덧그리는 층을 그 위에 그린다.
        this.nodeChain.end(r, this.camera);
        r.clearDepth();
        for (const { layer, scene } of this.layers) if (layer.overlay) r.render(scene, this.camera);
      });
    }
  }

  private updateCamera(frame: FrameView, aspect: number): void {
    const view = frame.camera;
    const camera = this.camera;
    camera.fov = (view.fovY * 180) / Math.PI;
    camera.aspect = aspect;
    camera.near = view.near;
    camera.far = view.far;
    camera.updateProjectionMatrix();
    camera.position.fromArray(view.position);
    camera.up.fromArray(view.up);
    camera.lookAt(view.target[0], view.target[1], view.target[2]);
    camera.updateMatrixWorld();
    this.drawnOnce = true;
  }
}
