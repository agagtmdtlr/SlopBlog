import voronoiSource from './voronoi.wgsl?raw';

/**
 * 3D 보로노이 조각 (gpu 길, docs/lib/shading/wgsl.md "조각", TSL `lib/shading/node/voronoi.ts`와 같은 식). 공용 묶음(`SHARED_CHUNKS`)에 넣지 않고
 * 쓰는 콘텐츠가 제 조각으로 등록한다 (`render.shaders.register(VORONOI_CHUNK)`): 안 쓰는 콘텐츠의 번들에 실리지 않게.
 */
export const VORONOI_CHUNK = { name: 'voronoi', source: voronoiSource } as const;
