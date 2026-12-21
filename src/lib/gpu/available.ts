/** 이 브라우저에 WebGPU가 있나 (장치를 얻을 수 있는지는 `GpuDevice.create`가 정한다). 실행 틀이 길을 고를 때 gpu 층 전체를 받지 않고 이것만 가져온다 */
export function gpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu !== undefined;
}
