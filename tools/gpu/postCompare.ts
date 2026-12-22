/**
 * 후처리 모듈 하나를 gpu 길(WGSL)에 그려 예전 three 길(TSL)의 기록값과 견주는 도구 (결정 N8). `post.gpucheck.ts`가 쓴다.
 * 입력은 식으로 만든 HDR 그림(밝은 점·1을 넘는 값 포함)과 깊이(장면 둘레는 먼 면 1.0)다. 캔버스(8비트 sRGB)에 낸 픽셀을 읽는다.
 * three 길은 WebGPU 포팅 8e에 지웠다: 그 그림은 지우기 전에 Dawn으로 같은 입력·값으로 떠 둔 `post.reference.json`이다.
 */
import { inflateSync } from 'node:zlib';
import { installShading } from '../../src/lib/shading/wgsl';
import { generateMips, PostProgram, PostRunner, RenderGraph, ShaderLibrary, type ScreenPass, type TextureHandle } from '../../src/lib/render';
import { Camera } from '../../src/lib/scene';
import { compareImages, headlessGpu, readTexture } from './headless';
import REFERENCE from './post.reference.json';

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
  gpu(): ScreenPass;
  /** 프레임을 여러 번 그린다 (되먹임이 있는 모듈, 기본 1. 기록할 때와 같은 수) */
  frames?: number;
  /** 프레임마다 (기록할 때 three 길에도 같은 값을 넣었다) */
  tick?(frame: number, pass: ScreenPass): void;
  /** 입력에 밉맵을 만든다 (밉맵을 읽는 모듈) */
  inputMips?: boolean;
  /** gpu 길 장치를 만든 뒤 */
  onGpu?(gpu: import('../../src/lib/gpu').GpuContext): void;
}

/** 기록값 그림 하나를 RGBA 바이트로 푼다 (줄마다 왼쪽 픽셀과의 차를 되돌리고, 알파는 255) */
export function referenceImage(name: string): Uint8Array {
  const encoded = (REFERENCE.images as Record<string, string>)[name];
  if (!encoded) throw new Error(`기록값 없음: ${name}`);
  const sub = inflateSync(Buffer.from(encoded, 'base64'));
  const { width, height } = REFERENCE;
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) out[d + c] = (sub[(y * width + x) * 3 + c] + (x ? out[d - 4 + c] : 0)) & 255;
      out[d + 3] = 255;
    }
  return out;
}

/** 한 모듈을 gpu 길로 그려 기록값 `name`과 견준다 */
export async function comparePass(name: string, test: CompareCase): Promise<CompareResult> {
  const errors: string[] = [];
  const frames = test.frames ?? 1;
  const theirs = referenceImage(name);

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
    test.tick?.(f, gpuPass);
    // 파이프라인이 다 될 때까지 (첫 프레임은 기다리는 것만 센다)
    for (let tries = 0; tries < 200; tries++) {
      drawGpu();
      await gpu.idle();
      if (runner.pending === 0) break;
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  await gpu.idle();
  const ours = await readTexture(gpu.device, gpu.currentTexture());
  const result = compareImages(ours, theirs);
  gpuPass.dispose();
  runner.dispose();
  graph.dispose();
  return { ...result, errors };
}
