/**
 * 공용 셰이더 엔진의 공용 값·타입 (TSL판 재질은 `node.ts`). 게임·씬마다 셰이더를 따로 만들지 않고 여기 있는 스타일을 먼저 쓴다.
 * 새 스타일이 필요하면 `styles/<이름>/`에 더한다 (docs/rules.md).
 */
export { SURFACE_KINDS, type SurfaceKind } from './surfaceKinds';
export * from './materialPresets';
export * from './uniforms';
export { TOON_DEFAULTS, type ToonOptions } from './styles/toon/toonMaterial';
export { type OutlineOptions } from './styles/outline/outlineMaterial';
export { isPbrMaterial, PBR_CLAY, PBR_DEFAULTS, PBR_TONE, PBR_TONE_CONTRAST, TONE_MAPPINGS, PBR_OCCLUSION_VIEWS, PBR_SCREEN_LIGHTS, PBR_SCREEN_SHADOWS, type LightMask, type PbrCoat, type PbrCoatSurface, type PbrLookSlot, type PbrOcclusion, type PbrOptions, type PbrScreenLights, type PbrScreenShadow, type PbrShadow, type PbrWear } from './styles/pbr/pbrMaterial';
export { boostedRoomIntensity, resolveSceneLights, type ResolvedPbrOptions, type RoomBoost, type SceneLights, type SceneRoom, type SceneSun } from './sceneLights';
export { createWearTexture, drawWearMap, WEAR_CHANNELS, WEAR_MAP_SIZE } from './wear';
export { BRUSH_MAP_SIZE, createBrushStrokeTexture, drawBrushStrokeMap, drawBrushStrokeValues } from './brushStroke';
export type { EnvironmentMap, RoomEnvironmentOptions } from './environment';
