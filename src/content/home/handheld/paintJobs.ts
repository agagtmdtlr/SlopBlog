import { resourceKey } from '../../../lib/resourceCache/key';
import { drawWearMap, WEAR_MAP_SIZE, WEAR_SEED } from '../../../lib/shading/wearMap';
import { PANELING, SPECKLES, laminatePixels, panelingPixels, specklePixels, type Speckle } from './deskPaint';
import { KNIT, knitPixels, type KnitKind, type KnitOutput } from './knitPaint';

/**
 * 느린 픽셀 그림 한 장을 그리는 일. 이름(`id`)과 키가 저장본(`lib/resourceCache`)과 같아, 워커가 미리 그린 것을 장면이 그대로 찾아 쓴다.
 * 워커로 보내므로 값만 담는다. three.js·DOM 없음.
 */
export type PaintJob = { readonly id: string; readonly key: string; readonly size: number } & (
  | { readonly kind: 'laminate' }
  | { readonly kind: 'paneling' }
  | { readonly kind: 'speckle'; readonly speckle: Speckle }
  | { readonly kind: 'wear'; readonly seed: number }
  | { readonly kind: 'knit'; readonly knit: KnitKind; readonly output: KnitOutput }
);

export const laminateJob = (size: number): PaintJob => ({ kind: 'laminate', id: `home/laminate-${size}`, key: resourceKey(size), size });

/** 뒤 벽 나무 널 */
export const panelingJob = (size: number = PANELING.size): PaintJob => ({ kind: 'paneling', id: `home/paneling-${size}`, key: resourceKey(size, PANELING.boards), size });

export const speckleJob = (speckle: Speckle): PaintJob => ({
  kind: 'speckle',
  // 씨앗이 그림마다 달라 이름이 된다. 색·세기 같은 값은 키에 든다
  id: `home/speckle-${speckle.seed}-${speckle.size}`,
  key: resourceKey(speckle.base, speckle.mottle, speckle.speckle, speckle.seed, speckle.stripes, speckle.size),
  size: speckle.size,
  speckle,
});

export const wearJob = (size: number = WEAR_MAP_SIZE, seed: number = WEAR_SEED): PaintJob => ({ kind: 'wear', id: `home/wear-map-${size}`, key: resourceKey(size, seed), size, seed });

/** 의자에 걸친 가디건의 니트 (`knitPaint.ts`) */
export const knitJob = (knit: KnitKind, output: KnitOutput, size: number = knit === 'argyle' && output === 'color' ? KNIT.argyleSize : KNIT.size): PaintJob => ({ kind: 'knit', id: `home/knit-${knit}-${output}-${size}`, key: resourceKey(KNIT, knit, output, size), size, knit, output });

/** 라미네이트 그림 크기: 상판, 옆면 */
export const LAMINATE_SIZES = { top: 1024, side: 512 } as const;

const KNIT_JOBS = [['argyle', 'color'], ['argyle', 'normal'], ['rib', 'color'], ['rib', 'normal']] as const;

/** 장면 만들기가 부르는 느린 그림 전부. 오래 걸리는 것부터 둔다 (워커가 앞에서부터 가져간다) */
export const homePaintJobs = (): PaintJob[] => [wearJob(), panelingJob(), laminateJob(LAMINATE_SIZES.top), laminateJob(LAMINATE_SIZES.side), ...Object.values(SPECKLES).map(speckleJob), ...KNIT_JOBS.map(([knit, output]) => knitJob(knit, output))];

/** 그린다: 해진 느낌과 노멀 맵은 RGBA 값(`Uint8Array`), 나머지는 불투명 RGBA 픽셀(`Uint8ClampedArray`) */
export function runPaintJob(job: PaintJob): Uint8Array | Uint8ClampedArray {
  switch (job.kind) {
    case 'laminate':
      return laminatePixels(job.size);
    case 'paneling':
      return panelingPixels(job.size);
    case 'speckle':
      return specklePixels(job.speckle);
    case 'wear':
      return drawWearMap(job.size, job.seed);
    case 'knit':
      return knitPixels(job.knit, job.output, job.size);
  }
}
