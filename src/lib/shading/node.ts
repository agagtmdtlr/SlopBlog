/**
 * 공용 셰이더 엔진의 TSL판 (WebGPU 길, docs/engine/rendering.md, 결정 W1). `three/webgpu`를 가져오므로
 * `index.ts`와 따로 둔다: 백엔드가 `'webgpu'`인 콘텐츠만 이 파일을 가져와 WebGL 콘텐츠의 번들에 WebGPU 모듈이 들지 않는다.
 * 옵션 타입과 기본값은 GLSL판과 함께 쓴다.
 */
export { createToonNodeMaterial } from './styles/toon/toonNodeMaterial';
export { createOutlineNodeMaterial } from './styles/outline/outlineNodeMaterial';
export { createPbrNodeMaterial, pbrNodeInfo, pbrNodeLookSlot, type PbrNodeBuild, type PbrNodeInfo } from './styles/pbr/pbrNodeMaterial';
export { acesFilm, adjustSaturation, agxFilm, emitSrgb, linearToSrgb, luminance, srgbToLinear, toDisplay } from './node/color';
export { hash, hash3, pcg, pcg2d, pcg3d, sinHash, sinHash2 } from './node/hash';
export { fbm2, fbm3, valueNoise2, valueNoise3 } from './node/noise';
export { voronoi3 } from './node/voronoi';
export { aaStep, rotateByQuat } from './node/math';
export { distanceFog, DistanceFogFrame } from './node/fogFrame';
export { pbrAmbient, pbrAmbientLit, pbrDirect, pbrF0, pbrSheen, pbrSheenAmbient } from './node/pbr';
export { surfaceBump, surfacePattern } from './node/surface';
export { toonRim, toonShade } from './node/toon';
export { floatNode, vec2Node, vec3Node } from './node/uniforms';
export { createNodeRoomEnvironment, createNodeSceneEnvironment } from './node/environment';
