import type { Texture } from 'three';
import { resourceCache } from '../../../../lib/resourceCache';
import { createWearTexture, type PbrWear, type SharedUniform } from '../../../../lib/shading';
import { WEAR_PROFILES, wearKindFor, type WearKind, type WearProfile } from '../look/homeMaterial';
import { runPaintJob, wearJob } from '../paintJobs';
import { HOME_TUNING } from '../tuning';

export { WEAR_PROFILES, type WearKind } from '../look/homeMaterial';

/**
 * 책상 소품의 해진 느낌 three 길 짝: 묶음 값(`WEAR_PROFILES`, three 없음)은 `look/homeMaterial.ts`에 있고, 여기서는 모든 소품이 함께 쓰는
 * 그림 한 장(512², 약 1.3MB)과 튜닝 세기 `wear.strength`(편집기 "해진 느낌")를 붙여 공용 PBR `wear` 옵션으로 만든다.
 */

/** 모든 소품이 함께 쓰는 해진 느낌 그림 (처음 부를 때 그린다) */
const WEAR_MAP: SharedUniform<Texture | null> = { value: null };

function wearMap(): SharedUniform<Texture | null> {
  // 무거운 픽셀 루프라 저장본이나 워커가 미리 그린 것을 쓴다 (docs/lib/resourceCache.md)
  WEAR_MAP.value ??= createWearTexture(undefined, undefined, (size, seed) => {
    const job = wearJob(size, seed);
    const cache = resourceCache();
    return cache.bytes(job, () => cache.takeMade(job, Uint8Array) ?? (runPaintJob(job) as Uint8Array));
  });
  return WEAR_MAP;
}

/** 재질 묶음의 해진 느낌 옵션 (공용 PBR `wear`). 그림·세기는 모든 소품이 함께 쓴다. `extra`로 그 재질만 바꿀 값(예: 천의 `uvScale`)을 준다 */
export function wear(kind: WearKind, extra?: Partial<WearProfile>): PbrWear {
  return { ...WEAR_PROFILES[kind], ...extra, map: wearMap(), strength: HOME_TUNING.uniform('wear', 'strength') };
}

/** 재질이 고른 묶음(`kind`)이 있으면 그것, 없으면 표면 무늬로 고른 묶음의 해진 느낌 */
export function wearFor(surface: number | undefined, kind?: WearKind): PbrWear | undefined {
  const chosen = wearKindFor(surface, kind);
  return chosen ? wear(chosen) : undefined;
}
