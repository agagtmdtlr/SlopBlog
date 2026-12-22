/**
 * 공용 셰이더 엔진의 공용 값·타입 (재질 타입·셰이더 조각은 `wgsl/`). 게임·씬마다 셰이더를 따로 만들지 않고 여기 있는 스타일을 먼저 쓴다.
 * 새 스타일이 필요하면 `wgsl/`에 재질 타입으로 더한다 (docs/rules.md).
 */
export { SURFACE_KINDS, type SurfaceKind } from './surfaceKinds';
export * from './materialPresets';
export { TOON_DEFAULTS } from './styles/toon/toonMaterial';
export { PBR_DEFAULTS, TONE_MAPPINGS, PBR_OCCLUSION_VIEWS, PBR_SCREEN_LIGHTS, PBR_SCREEN_SHADOWS } from './styles/pbr/pbrMaterial';
export { drawWearMap, WEAR_CHANNELS, WEAR_MAP_SIZE } from './wearMap';
export { BRUSH_MAP_SIZE, drawBrushStrokeMap, drawBrushStrokeValues } from './brushStrokeMap';
