/**
 * render 층: scene 데이터를 gpu 층으로 그린다 (docs/lib/render.md, 계획 docs/plans/webgpuPort.md "렌더링 계층 구조").
 * 재질 타입 등록·셰이더 조립·GPU 짝·그리기 목록·렌더 그래프·기능과, 콘텐츠에 여는 창구 `RenderContext`. three.js를 쓰지 않는다.
 */
export { RenderContext, type RenderContextOptions } from './renderContext';
export { SceneRenderer, NO_TIMER, vertexSemantics, type RenderStats, type RenderTimer } from './sceneRenderer';
export {
  MaterialRegistry,
  DEFAULT_MATERIAL_STATE,
  materialState,
  stateKey,
  type DrawBucket,
  type MaterialState,
  type MaterialType,
  type MaterialTypeEntry,
  type TextureSlot,
} from './materialType';
export { UNLIT_MATERIAL } from './unlitMaterial';
export { assembleShader, type ShaderVariant } from './shaderAssembly';
export { FRAME_LAYOUT, OBJECT_LAYOUT, OBJECT_STRIDE } from './frameUniforms';
export { GeometryBuffers, EVICT_AFTER_FRAMES, type GpuGeometry } from './geometryBuffers';
export { MaterialBindings, MaterialBinding, MAX_MATERIAL_ID } from './materialBindings';
export { RenderQueue, DrawItem } from './renderQueue';
export {
  RenderGraph,
  TextureHandle,
  POOL_EVICT_FRAMES,
  type GraphPlan,
  type GraphTextureDesc,
  type PassBuilder,
  type PassContext,
  type RenderPass,
  type TextureSize,
} from './renderGraph';
export { ScenePass, type SceneDrawer } from './scenePass';
export type { FeatureFrame, RenderFeature } from './renderFeature';
