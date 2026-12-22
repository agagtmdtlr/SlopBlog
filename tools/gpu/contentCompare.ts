/**
 * 콘텐츠 장면 하나를 gpu 길(`RenderContext` + 콘텐츠 scene 데이터)에 그려 캔버스 픽셀을 읽고, 지우기 전 기록값과 견주는 도구 (포팅 단계 6·8).
 * `content.gpucheck.ts`가 쓴다. MSAA 4로 그린다 (사이트와 같다).
 * 단계 6에서는 three 길과 같은 장면을 그려 견줬다 (결정 N8). 단계 8b에서 three 길을 지우기 전, 그때 three 길과 같다고 본 gpu 길 그림을
 * 작은 그림(`thumbnail`)으로 `content.reference.json`에 적어 두었고, 이제는 그 기록값과 견준다.
 */
import type { RenderContext } from '../../src/lib/render';
import type { FrameView } from '../../src/runtime/frame';
import { headlessGpu, readTexture } from './headless';

export const CONTENT_WIDTH = 192;
export const CONTENT_HEIGHT = 128;
/** 기록값 그림의 칸 크기 (픽셀). 192 × 128을 24 × 16 칸으로 줄인다 */
export const THUMBNAIL_BLOCK = 8;

export interface ContentCase {
  /** 시험 이름 (기록값의 열쇠) */
  readonly name: string;
  /** 이번 프레임의 카메라·빛 (`aspect`는 캔버스 가로:세로) */
  view(aspect: number): FrameView;
  /** 시계(`performance.now`)를 멈춰 움직임을 맞춘다 */
  readonly frozenClock?: boolean;
  /** 장면을 더한다. 그리기 전 부를 것(`sync`)을 돌려줘도 된다 */
  gpu(render: RenderContext): { sync?(): void; dispose?(): void } | void | Promise<{ sync?(): void; dispose?(): void } | void>;
}

export interface ContentRender {
  /** 캔버스 RGBA */
  pixels: Uint8Array;
  errors: string[];
  draws: number;
}

export async function renderContent(test: ContentCase, width = CONTENT_WIDTH, height = CONTENT_HEIGHT): Promise<ContentRender> {
  const errors: string[] = [];
  const aspect = width / height;
  const gpu = await headlessGpu(width, height, errors);
  const { RenderContext } = await import('../../src/lib/render');
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  const scene = (await test.gpu(render)) ?? {};
  scene.sync?.();
  let stats = render.render(test.view(aspect));
  // 파이프라인을 비동기로 만드는 동안은 빠진 그리기가 있다: 다 될 때까지 다시 그린다
  for (let i = 0; i < 300 && (stats.pending > 0 || stats.draws === 0); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 5));
    scene.sync?.();
    stats = render.render(test.view(aspect));
  }
  await gpu.idle();
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  scene.dispose?.();
  render.dispose();
  // GPU_DUMP=<폴더>면 그림을 PPM으로 적는다 (눈으로 보기)
  if (process.env.GPU_DUMP) await dumpPpm(`${process.env.GPU_DUMP}/${test.name}-gpu.ppm`, pixels, width, height);
  return { pixels, errors, draws: stats.draws };
}

/** RGBA 그림을 칸마다 RGB 평균(0~255 정수)으로 줄인다. 기록값으로 적는 꼴 */
export function thumbnail(rgba: Uint8Array, width = CONTENT_WIDTH, height = CONTENT_HEIGHT, block = THUMBNAIL_BLOCK): number[] {
  const cols = Math.floor(width / block);
  const rows = Math.floor(height / block);
  const out: number[] = [];
  for (let by = 0; by < rows; by++)
    for (let bx = 0; bx < cols; bx++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let y = 0; y < block; y++) for (let x = 0; x < block; x++) sum += rgba[((by * block + y) * width + bx * block + x) * 4 + c];
        out.push(Math.round(sum / (block * block)));
      }
  return out;
}

/** 두 작은 그림의 차이: 평균(/255)과 가장 큰 칸 차이 */
export function compareThumbnails(a: readonly number[], b: readonly number[]): { mean: number; max: number } {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    max = Math.max(max, d);
  }
  return { mean: sum / a.length, max };
}

async function dumpPpm(path: string, rgba: Uint8Array, width: number, height: number): Promise<void> {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { dirname } = await import('node:path');
  mkdirSync(dirname(path), { recursive: true });
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) rgb.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
  writeFileSync(path, Buffer.concat([Buffer.from(`P6 ${width} ${height} 255\n`), Buffer.from(rgb)]));
}
