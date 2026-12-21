/**
 * gpu 층 아래의 장치 (docs/plans/webgpuPort.md "핵심 객체"의 `GpuBackend`). 위 층(`GpuContext`, render 층)은 이 인터페이스만 보고
 * 어댑터·캔버스 설정은 모른다. 지금 구현은 WebGPU 하나(`GpuDevice`)다. WebGPU가 없는 브라우저는 공존 기간 동안 three 길이 맡고(결정 N2),
 * 단계 8에서는 안내만 띄운다. 그래서 WebGL2 구현은 계획에 없고, 이 자리는 시험용 가짜 장치와 장치 다시 얻기에 쓴다.
 */
export interface GpuBackend {
  readonly device: GPUDevice;
  readonly canvas: HTMLCanvasElement;
  /** 캔버스 색 형식 */
  readonly format: GPUTextureFormat;
  /** 장치가 켠 기능 (`timestamp-query` 따위) */
  readonly features: ReadonlySet<string>;
  readonly isLost: boolean;
  readonly aspect: number;
  resizeToDisplay(): boolean;
  currentTexture(): GPUTexture;
  idle(): Promise<void>;
  /** 장치를 잃으면 부른다. 돌려받은 함수로 그만 듣는다 */
  onLost(listener: (message: string) => void): () => void;
  destroy(): void;
}
