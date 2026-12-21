/**
 * gpu 층: 순수 WebGPU의 장치·자원 (docs/lib/gpu.md). three.js를 쓰지 않는다.
 * 단계 0판(시험 씬 box-stack만 그린다). 계획은 docs/plans/webgpuPort.md.
 */
export { GpuDevice, MAX_DEVICE_PIXEL_RATIO, type GpuDeviceOptions } from './device';
export { gpuAvailable } from './available';
export { GpuBuffer, alignTo } from './buffer';
export { BufferUsage, TextureUsage } from './flags';
export { FrameTarget, MSAA_SAMPLES, DEPTH_FORMAT } from './frameTarget';
