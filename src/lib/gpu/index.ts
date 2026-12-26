/**
 * gpu 층: 순수 WebGPU의 장치·자원·캐시·프레임 (docs/lib/gpu.md). three.js를 쓰지 않는다.
 * 계획은 docs/plans/webgpuPort.md, 이 판은 단계 1이다 (단계 2에서 그림 텍스처 `GpuImageTexture`를 더했다).
 */
export { GpuDevice, MAX_DEVICE_PIXEL_RATIO, OPTIONAL_FEATURES, type GpuDeviceOptions } from './device';
export type { GpuBackend } from './backend';
export { GpuContext } from './context';
export { srgbVariant } from './colorFormat';
export { gpuAvailable } from './available';
export { GpuBuffer, alignTo, resourceKindOf, type GpuBufferOwner } from './buffer';
export { GpuTexture, TEXEL_BYTES, textureBytes, mipCount, type GpuTextureDesc } from './texture';
export { GpuImageTexture, canvasDownscale, type GpuImageSource, type MipDownscaler } from './imageTexture';
export { GpuDataTexture, DATA_FORMAT_BYTES, halveRgba8, type GpuDataFormat, type GpuDataSource } from './dataTexture';
export { GpuMemory, type GpuMemoryTotals, type GpuResourceKind } from './memory';
export { SamplerCache, SAMPLERS, samplerKey, samplerDescriptor, type SamplerDesc } from './sampler';
export { ShaderModuleCache, formatShaderMessages } from './shader';
export {
  BIND_GROUP,
  BindGroupLayoutCache,
  EMPTY_GROUP,
  bindGroupLayoutKey,
  type BindGroupLayoutDesc,
  type BindingDesc,
  type BindingKind,
} from './bindGroupLayout';
export { VertexLayout, SEMANTICS, MAX_VERTEX_BUFFERS, type VertexSemantic, type VertexAttributeDesc, type VertexBufferDesc } from './vertexLayout';
export {
  PipelineCache,
  pipelineKey,
  BLEND_STATES,
  type BlendMode,
  type ColorTargetDesc,
  type DepthDesc,
  type GpuPipeline,
  type PipelineDesc,
} from './pipeline';
export { ComputePipelineCache, computePipelineKey, type ComputePipelineDesc } from './computePipeline';
export { UniformLayout, UniformBlock, UNIFORM_TYPES, type UniformField, type UniformType } from './uniformLayout';
export { SortBucket, writeSortKey, compareSortKeys, sortDraws, depthBits, type SortKeyParts } from './sortKey';
export { GpuDrawStats, type PassDrawStats } from './stats';
export { GpuRenderPass } from './renderPass';
export { GpuFrame } from './frame';
export { GpuTimestamps, sumPassNanoseconds, type GpuTimeInfo, type GpuTimeListener, type GpuTimingState } from './timestamps';
export { hashString } from './hash';
export { BufferUsage, TextureUsage, ShaderStage, MapMode } from './flags';
export { graphicsQuality, isLowQuality, qualitySettings, pickQuality, type GraphicsQuality } from './quality';
export { FrameTarget, MSAA_SAMPLES, DEPTH_FORMAT } from './frameTarget';
