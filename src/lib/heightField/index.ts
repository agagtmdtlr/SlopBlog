/**
 * 구 표면 높이 마당 (docs/lib/heightField.md): 정육면체 구 격자, 높이, 붓, 저장 파일. GPU·DOM에 의존하지 않는다.
 * three.js 메시는 `graphics/sphereTerrain.ts`.
 */
export { FACE_NAMES, SphereGrid, faceCoords, faceDirection, sphereGrid, type FaceName, type Vec3 } from './cubeSphere';
export { SphereHeightField, directionAround, rayHitSurface, surfaceMesh, surfaceNormal, tangentFrame, type SurfaceHit } from './sphereHeightField';
export { BrushStroke, HeightEdit, brushWeight, type Brush, type BrushTool } from './brush';
export { equirectHeights, equirectUv } from './equirect';
export { HEIGHT_DATA_SIZE, HeightData, SphereTerrainMesh } from './terrainData';
export { PACK_STEPS, decodeTerrain, encodeTerrain, fromBase64, packTerrain, toBase64, unpackTerrain, type DecodedTerrain, type TerrainFile } from './terrainFile';
export { generateTerrain, replaceTerrain, smoothHeights, type TerrainRecipe } from './generate';
export { fbm, gradientNoise, ridged, type Noise3 } from './noise';
