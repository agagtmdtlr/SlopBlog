import { Geometry } from '../geometry';
import type { ResourceCache, ResourceSpec } from './resourceCache';

/** 저장본 판. 공용 빌더(`lib/geometry`)의 식을 바꾸면 올린다 (같은 인자라도 결과가 달라지므로) */
const GEOMETRY_REVISION = 1;

/**
 * 코드로 만드는 scene 지오메트리(`lib/geometry`)의 정점·인덱스를 저장본에서 읽는다 (docs/lib/resourceCache.md "메시").
 * three 판 `graphics/geometry.ts`의 `cachedGeometry`와 같은 꼴이다: `position`·`normal`·`uv`와 인덱스만 저장하고(재질 칸은 버린다),
 * 돌려주는 지오메트리는 저장본과 따로 복사된 배열이라 마음대로 변형(translate 등)해도 된다.
 */
export function cachedSceneGeometry(cache: ResourceCache, spec: ResourceSpec, build: () => Geometry): Geometry {
  const arrays = cache.arrays({ id: spec.id, key: `${spec.key}.g${GEOMETRY_REVISION}` }, () => {
    const geometry = build();
    const out: Record<string, Float32Array | Uint16Array | Uint32Array> = {
      position: Float32Array.from(geometry.attribute('position').array),
      normal: Float32Array.from(geometry.attribute('normal').array),
      uv: Float32Array.from(geometry.attribute('uv').array),
    };
    if (geometry.index) out.index = geometry.index instanceof Uint16Array ? Uint16Array.from(geometry.index) : Uint32Array.from(geometry.index);
    return out;
  });
  const geometry = new Geometry(spec.id);
  geometry.setAttribute('position', arrays.position as Float32Array, 3);
  geometry.setAttribute('normal', arrays.normal as Float32Array, 3);
  geometry.setAttribute('uv', arrays.uv as Float32Array, 2);
  if (arrays.index) geometry.setIndex(arrays.index as Uint16Array | Uint32Array);
  return geometry;
}
