/**
 * 후처리 모듈 하나를 three 길(TSL)과 gpu 길(WGSL)에 같은 입력으로 그려 견주는 도구 (결정 N8). `post.gpucheck.ts`가 쓴다.
 * 입력은 식으로 만든 HDR 그림(밝은 점·1을 넘는 값 포함)과 깊이(장면 둘레는 먼 면 1.0)다. 두 길 모두 캔버스(8비트 sRGB)에 낸 픽셀을 읽는다.
 */
import { installShading } from '../../src/lib/shading/wgsl';
import { generateMips, PostProgram, PostRunner, RenderGraph, ShaderLibrary, type ScreenPass, type TextureHandle } from '../../src/lib/render';
import { Camera } from '../../src/lib/scene';
import type { NodeScreenPass } from '../../src/lib/shading/post/node/types';
import { compareImages, headlessGpu, headlessThree, readTexture } from './headless';

export const WIDTH = 160;
export const HEIGHT = 96;
export const NEAR = 0.1;
export const FAR = 20;
export const FOV_DEG = 50;

/** 입력 색 (왼쪽 아래 원점 uv). HDR: 줄무늬 밝은 점은 4배까지 */
const COLOR_WGSL = /* wgsl */ `fn inputColor(uv: vec2f) -> vec3f {
  let base = vec3f(uv.x * 0.9, uv.y * 0.8, 0.5 + 0.4 * sin(uv.x * 21.0) * cos(uv.y * 13.0));
  let spot = step(0.92, fract(uv.x * 7.0) * fract(uv.y * 5.0));
  let ring = smoothstep(0.02, 0.0, abs(length(uv - vec2f(0.3, 0.6)) - 0.15));
  return base * (1.0 + 3.0 * spot) + vec3f(2.5, 2.0, 1.2) * ring;
}

fn inputDepth(uv: vec2f) -> f32 {
  return select(1.0, 0.955 + 0.04 * uv.x * uv.x + 0.004 * sin(uv.y * 30.0), uv.y < 0.72 && length(uv - vec2f(0.8, 0.85)) > 0.08);
}`;

const SOURCE_PROGRAM = new PostProgram({
  label: 'check.source',
  shader: `${COLOR_WGSL}\n@fragment\nfn fs(p: PostIn) -> @location(0) vec4f {\n  return vec4f(inputColor(postUv(p)), 1.0);\n}`,
});
const DEPTH_PROGRAM = new PostProgram({
  label: 'check.depth',
  shader: `${COLOR_WGSL}\n@fragment\nfn fs(p: PostIn) -> @location(0) vec4f {\n  return vec4f(inputDepth(postUv(p)), 0.0, 0.0, 1.0);\n}`,
});

export interface CompareResult {
  readonly mean: number;
  readonly max: number;
  /** 차이가 8/255를 넘는 픽셀 몫 */
  readonly over: number;
  /** gpu 길 그림의 평균 밝기 (0~255). 둘 다 검게 나와 같아 보이는 것을 잡는다 */
  readonly level: number;
  readonly errors: readonly string[];
}

export interface CompareCase {
  /** three 길 모듈 (만들 때 장면·렌더러를 받는다) */
  three(THREE: typeof import('three/webgpu')): NodeScreenPass | Promise<NodeScreenPass>;
  gpu(): ScreenPass;
  /** 프레임을 여러 번 그린다 (되먹임이 있는 모듈, 기본 1) */
  frames?: number;
  /** 프레임마다 (두 길 모두) */
  tick?(frame: number, passes: { three: NodeScreenPass; gpu: ScreenPass }): void;
  /** 입력에 밉맵을 만든다 (밉맵을 읽는 모듈) */
  inputMips?: boolean;
  /** gpu 길 장치를 만든 뒤 */
  onGpu?(gpu: import('../../src/lib/gpu').GpuContext): void;
}

/** 한 모듈을 두 길로 그려 견준다 */
export async function comparePass(test: CompareCase): Promise<CompareResult> {
  const errors: string[] = [];
  const frames = test.frames ?? 1;

  // --- three 길 ---
  const three = await headlessThree(WIDTH, HEIGHT);
  const { THREE, renderer } = three;
  const tsl = await import('three/tsl');
  const quadUv = await import('../../src/lib/shading/post/node/quad');
  const camera = new THREE.PerspectiveCamera(FOV_DEG, WIDTH / HEIGHT, NEAR, FAR);
  camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  const input = new THREE.RenderTarget(WIDTH, HEIGHT, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    depthTexture: new THREE.DepthTexture(WIDTH, HEIGHT, THREE.FloatType),
    ...(test.inputMips ? { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true } : {}),
  });
  const sourceMaterial = new THREE.MeshBasicNodeMaterial();
  sourceMaterial.colorNode = inputColorTsl(tsl, quadUv.vUv);
  sourceMaterial.depthNode = inputDepthTsl(tsl, quadUv.vUv);
  sourceMaterial.depthTest = true;
  sourceMaterial.depthWrite = true;
  const sourceQuad = new THREE.QuadMesh(sourceMaterial);
  const threePass = await test.three(THREE);
  const size = new THREE.Vector2(WIDTH, HEIGHT);

  // --- gpu 길 ---
  const gpu = await headlessGpu(WIDTH, HEIGHT, errors);
  test.onGpu?.(gpu);
  const library = new ShaderLibrary();
  installShading({ shaders: library, materials: { register() {} } } as unknown as Parameters<typeof installShading>[0]);
  const runner = new PostRunner(gpu, library, (error) => errors.push(String((error as Error).message ?? error)));
  const graph = new RenderGraph(gpu);
  const gpuPass = test.gpu();
  const ourCamera = new Camera();
  ourCamera.position = [0, 0, 0];
  ourCamera.target = [0, 0, -1];
  ourCamera.fovY = (FOV_DEG * Math.PI) / 180;
  ourCamera.near = NEAR;
  ourCamera.far = FAR;
  ourCamera.update(WIDTH / HEIGHT);

  // 파이프라인이 준비될 때까지 한 프레임씩 그려 본다
  const drawGpu = () => {
    runner.beginFrame();
    const color = graph.createTexture({ label: 'check input', format: 'rgba16float', mips: test.inputMips ? 'full' : 1 });
    const depth = graph.createTexture({ label: 'check depth', format: 'r32float' });
    runner.draw(graph, { program: SOURCE_PROGRAM, output: color, size: [WIDTH, HEIGHT] });
    runner.draw(graph, { program: DEPTH_PROGRAM, output: depth, size: [WIDTH, HEIGHT] });
    if (test.inputMips) generateMips(runner, graph, color, [WIDTH, HEIGHT]);
    gpuPass.record({ gpu, graph, post: runner, size: [WIDTH, HEIGHT], depth: depth as TextureHandle, camera: ourCamera }, { input: color, output: graph.canvasTexture() });
    const frame = gpu.beginFrame();
    graph.execute(frame);
    frame.submit();
  };

  for (let f = 0; f < frames; f++) {
    test.tick?.(f, { three: threePass, gpu: gpuPass });
    renderer.setRenderTarget(input);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    sourceQuad.render(renderer);
    renderer.setRenderTarget(null);
    threePass.render({ renderer, size, depth: input.depthTexture, camera }, { input: input.texture, output: null });

    // gpu 길: 파이프라인이 다 될 때까지 (첫 프레임은 기다리는 것만 센다)
    for (let tries = 0; tries < 200; tries++) {
      drawGpu();
      await gpu.idle();
      if (runner.pending === 0) break;
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  await gpu.idle();
  const ours = await readTexture(gpu.device, gpu.currentTexture());
  const theirs = await readTexture(three.device, three.canvasTexture());
  const result = compareImages(ours, theirs);
  threePass.dispose();
  gpuPass.dispose();
  renderer.dispose();
  runner.dispose();
  graph.dispose();
  return { ...result, errors };
}

type Tsl = typeof import('three/tsl');
type V2 = import('three/webgpu').Node<'vec2'>;

/** `COLOR_WGSL`의 `inputColor`와 같은 식 (TSL) */
function inputColorTsl(t: Tsl, uv: V2) {
  const base = t.vec3(uv.x.mul(0.9), uv.y.mul(0.8), t.sin(uv.x.mul(21)).mul(t.cos(uv.y.mul(13))).mul(0.4).add(0.5));
  const spot = t.step(0.92, t.fract(uv.x.mul(7)).mul(t.fract(uv.y.mul(5))));
  const ring = t.smoothstep(0.02, 0, t.abs(t.length(uv.sub(t.vec2(0.3, 0.6))).sub(0.15)));
  return base.mul(spot.mul(3).add(1)).add(t.vec3(2.5, 2.0, 1.2).mul(ring));
}

function inputDepthTsl(t: Tsl, uv: V2) {
  const inside = uv.y.lessThan(0.72).and(t.length(uv.sub(t.vec2(0.8, 0.85))).greaterThan(0.08));
  return t.select(inside, t.float(0.955).add(uv.x.mul(uv.x).mul(0.04)).add(t.sin(uv.y.mul(30)).mul(0.004)), t.float(1));
}
