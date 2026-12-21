import type { ScreenPass } from '../../../../lib/render';
import { createBloomGpu, createFilmLookGpu, createSsaoGpu, type FilmLookGpuPass } from '../../../../lib/shading/post/gpu';
import { BLOOM_PARAMS } from '../../../../lib/shading/post/passes/bloom/params';
import { FILM_LOOK_PARAMS } from '../../../../lib/shading/post/passes/filmLook/params';
import { SSAO_PARAMS } from '../../../../lib/shading/post/passes/ssao/params';
import { defaultValue, type Param } from '../../../../lib/tuning/schema';

/** 튜닝 조각의 기본값 */
function defaultsOf<T extends Record<string, Param>>(params: T): Record<keyof T, unknown> {
  return Object.fromEntries(Object.entries(params).map(([name, param]) => [name, defaultValue(param)])) as Record<keyof T, unknown>;
}

/**
 * 후처리 확인 모드(`?post=check`)의 모듈: 둘레 빛 가림 → 블룸 → 필름 룩. 깊이 읽기·여러 단 타깃·display를 한 번에 본다.
 * 값은 튜닝 기본값에서 상자 크기(0.5 안팎)에 맞춘 반지름과 블룸 문턱만 바꾼다.
 */
export function postCheckPasses(): { list: ScreenPass[]; filmLook: FilmLookGpuPass } {
  const ssao = { ...defaultsOf(SSAO_PARAMS), radius: 0.35 } as Parameters<typeof createSsaoGpu>[0];
  const bloom = { ...defaultsOf(BLOOM_PARAMS), threshold: 0.7 } as Parameters<typeof createBloomGpu>[0];
  const filmLook = createFilmLookGpu(defaultsOf(FILM_LOOK_PARAMS) as Parameters<typeof createFilmLookGpu>[0]);
  return { list: [createSsaoGpu(ssao), createBloomGpu(bloom), filmLook], filmLook };
}
