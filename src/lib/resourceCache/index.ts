import { debugControls, loadTrace } from '../profiler';
import { openIndexedDbBackend } from './backend';
import { browserCodec } from './browserCodec';
import { ResourceCache } from './resourceCache';

export { ResourceCache, DEFAULT_MAX_BYTES, type ResourceSpec, type ResourceCacheReport } from './resourceCache';
export { createMemoryBackend, openIndexedDbBackend, CACHE_DB } from './backend';
export type { CacheBackend, CacheEntry, CacheKind, CacheMeta, ImageCodec } from './types';

export type CacheMode = 'on' | 'off' | 'clear';

/**
 * 주소의 `?cache=`: `off`는 쓰지 않고(저장도 안 함, 처음 방문 시간을 재는 용), `clear`는 지우고 다시 쓴다, `on`은 개발 서버에서도 켠다.
 * 없으면 배포본·빌드는 켜고 개발 서버는 끈다 (개발 중에는 그림 코드를 자주 고치므로 옛 그림이 남지 않게).
 */
export function cacheModeOf(search: string, dev: boolean): CacheMode {
  const value = new URLSearchParams(search).get('cache');
  if (value === 'off' || value === 'clear' || value === 'on') return value;
  return dev ? 'off' : 'on';
}

let current = new ResourceCache({ backend: null });

/** 지금 쓰는 캐시. `initResourceCache` 전에는 아무것도 저장하지 않는 캐시다 (늘 만든다) */
export function resourceCache(): ResourceCache {
  return current;
}

/** 캐시를 열고 범위의 저장본을 올린다. 장면 만들기 전에 기다린다. 실패하면 캐시 없이 이어진다 */
export async function initResourceCache(scope: string, search: string = globalThis.location?.search ?? ''): Promise<ResourceCache> {
  const mode = cacheModeOf(search, import.meta.env.DEV);
  // 디버그 패널 `url` 줄: `?cache=off`·`?cache=on`으로 바꿔 다시 불러온다 (`clear`도 켬으로 보인다)
  debugControls.flag({ param: 'cache', on: mode !== 'off', onValue: 'on', offValue: 'off' });
  const end = loadTrace.begin(`cache:init ${scope} (${mode})`);
  try {
    if (mode === 'off') return current;
    const backend = await openIndexedDbBackend();
    current = new ResourceCache({ backend, codec: browserCodec });
    if (mode === 'clear') await current.clear();
    await current.preload(scope);
  } catch (error) {
    console.warn('[resourceCache] 열기 실패', error);
  } finally {
    end();
  }
  return current;
}
export { resourceKey } from './key';
