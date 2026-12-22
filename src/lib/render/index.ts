/**
 * render 층: scene 데이터를 gpu 층으로 그린다 (docs/lib/render.md, 계획 docs/plans/webgpuPort.md "렌더링 계층 구조").
 * 재질 타입 등록·셰이더 조립·GPU 짝·그리기 목록·렌더 그래프·기능과, 콘텐츠에 여는 창구 `RenderContext`. three.js를 쓰지 않는다.
 */
export { RenderContext, type RenderContextOptions } from './renderContext';
export { SceneRenderer, NO_TIMER, DEFAULT_TONE, vertexSemantics, sceneSize, type RenderStats, type RenderTimer, type ToneMapping } from './sceneRenderer';
export { ShaderLibrary, type ShaderChunk } from './shaderLibrary';
export { DrawView, type DrawViewDesc } from './drawView';
export type { DrawOverride } from './drawOverride';
export { ShadowFeature, DepthViewPass, SHADOW_DEFAULTS, shadowCamera, type ShadowFeatureOptions } from './features/shadowFeature';
export { SkyOcclusionFeature, LayeredDepthPass, type SkyOcclusionArea, type SkyOcclusionOptions } from './features/skyOcclusionFeature';
export { PanelShadowFeature, type PanelShadowOptions, type PanelShadowPose } from './features/panelShadowFeature';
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
export { assembleShader, type ShaderFlavor, type ShaderVariant } from './shaderAssembly';
export {
  FRAME_LAYOUT,
  OBJECT_LAYOUT,
  OBJECT_STRIDE,
  OCCLUSION_LAYOUT,
  PANEL_SHADOW_LAYOUT,
  PANEL_SHADOW_VIEWS,
  PASS_GROUP,
  PASS_LAYOUT,
  SHADOW_DEPTH_FORMAT,
  SKY_OCCLUSION_VIEWS,
} from './frameUniforms';
export { GeometryBuffers, EVICT_AFTER_FRAMES, type GpuGeometry } from './geometryBuffers';
export { MaterialBindings, MaterialBinding, MAX_MATERIAL_ID } from './materialBindings';
export { RenderQueue, DrawItem } from './renderQueue';
export {
  RenderGraph,
  TextureHandle,
  mipView,
  POOL_EVICT_FRAMES,
  type GraphPlan,
  type GraphTextureDesc,
  type PassBuilder,
  type PassContext,
  type RenderPass,
  type TextureSize,
} from './renderGraph';
export { ScenePass, type SceneDrawer, type SceneTarget } from './scenePass';
export type { FeatureFrame, FeaturePrepare, RenderFeature, ScenePassInputs, ViewDrawer } from './renderFeature';
export { ScreenPassChain, POST_FORMAT, POST_DEPTH_FORMAT } from './post/screenPassChain';
export type { ScreenPass, ScreenPassContext, ScreenPassIO } from './post/screenPass';
export { PostProgram, type PostProgramDesc, type PostTextureSlot, type PostDefine } from './post/postProgram';
export { PostRunner, type PostDraw, type PostDrawResult, type PostTextureInput } from './post/postRunner';
export { COPY_PROGRAM, UPSCALE_PROGRAM, DOWNSAMPLE_PROGRAM, generateMips, fullMipCount } from './post/builtins';
export * from './post/passPlan';
export { StaticBatches, bakeMember, type StaticBatchStats, type StaticBatchesOptions } from './batching/staticBatches';
export { BatchPlanner, type BatchCandidate, type BatchChanges, type BatchGroupPlan, type BatchPlannerOptions } from './batching/batchPlanner';
