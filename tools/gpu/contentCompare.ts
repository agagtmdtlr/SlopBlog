/**
 * 콘텐츠 장면 하나를 three 길(실행 틀의 `Renderer` + 콘텐츠 층)과 gpu 길(`RenderContext` + 콘텐츠 scene 데이터)에 같은 카메라·빛으로 그려
 * 캔버스 픽셀을 견주는 도구 (결정 N8, 포팅 단계 6). `content.gpucheck.ts`가 쓴다. 두 길 모두 MSAA 4로 그린다 (사이트와 같다).
 */
import type { RenderContext } from '../../src/lib/render';
import type { Graphics } from '../../src/runtime/render/graphics';
import type { FrameView } from '../../src/runtime/frame';
import { compareImages, headlessGpu, headlessThree, readTexture } from './headless';

export const CONTENT_WIDTH = 192;
export const CONTENT_HEIGHT = 128;

export interface ContentCase {
  /** 시험 이름 (결과 표의 줄) */
  readonly name: string;
  /** 이번 프레임의 카메라·빛 (`aspect`는 캔버스 가로:세로) */
  view(aspect: number): FrameView;
  /** gpu 길의 카메라·빛이 다르면 (재질이 빛을 따로 받는 three 길 대신 프레임 빛으로 넘길 때) */
  viewGpu?(aspect: number): FrameView;
  /** 시계(`performance.now`)를 멈춰 두 길의 움직임을 맞춘다 */
  readonly frozenClock?: boolean;
  /** three 길: 층을 더한다. 프레임마다 부를 것을 돌려줘도 된다 */
  three(graphics: Graphics): void | Promise<void>;
  /** gpu 길: 장면을 더한다. 그리기 전 부를 것(`sync`)을 돌려줘도 된다 */
  gpu(render: RenderContext): { sync?(): void; dispose?(): void } | void | Promise<{ sync?(): void; dispose?(): void } | void>;
}

export interface ContentResult {
  mean: number;
  max: number;
  over: number;
  level: number;
  errors: string[];
  draws: number;
}

export async function compareContent(test: ContentCase, width = CONTENT_WIDTH, height = CONTENT_HEIGHT): Promise<ContentResult> {
  const errors: string[] = [];
  const aspect = width / height;

  // --- three 길: 실행 틀과 같은 Renderer ---
  const three = await headlessThree(width, height, { antialias: true });
  const { Renderer } = await import('../../src/runtime/render/renderer');
  const graphics = await Renderer.create(three.renderer);
  await test.three(graphics);
  // three 길은 처음 그릴 때 파이프라인을 만든다 (두 번 그려 첫 프레임 준비를 넘긴다)
  for (let i = 0; i < 2; i++) {
    graphics.render(test.view(aspect), aspect);
    await graphics.idle();
  }
  const theirs = await readTexture(three.device, three.canvasTexture());
  graphics.resetContent();
  three.renderer.dispose();

  // --- gpu 길 ---
  const gpu = await headlessGpu(width, height, errors);
  const { RenderContext } = await import('../../src/lib/render');
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  const scene = (await test.gpu(render)) ?? {};
  const gpuView = test.viewGpu ?? test.view;
  scene.sync?.();
  let stats = render.render(gpuView(aspect));
  for (let i = 0; i < 300 && (stats.pending > 0 || stats.draws === 0); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 5));
    scene.sync?.();
    stats = render.render(gpuView(aspect));
  }
  await gpu.idle();
  const ours = await readTexture(gpu.device, gpu.currentTexture());
  scene.dispose?.();
  render.dispose();
  // GPU_DUMP=<폴더>면 두 그림을 PPM으로 적는다 (눈으로 견주기)
  if (process.env.GPU_DUMP) for (const [which, pixels] of [['three', theirs], ['gpu', ours]] as const) await dumpPpm(`${process.env.GPU_DUMP}/${test.name}-${which}.ppm`, pixels, width, height);
  return { ...compareImages(ours, theirs), errors, draws: stats.draws };
}

async function dumpPpm(path: string, rgba: Uint8Array, width: number, height: number): Promise<void> {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { dirname } = await import('node:path');
  mkdirSync(dirname(path), { recursive: true });
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) rgb.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
  writeFileSync(path, Buffer.concat([Buffer.from(`P6 ${width} ${height} 255\n`), Buffer.from(rgb)]));
}
