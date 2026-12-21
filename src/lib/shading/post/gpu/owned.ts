import type { GpuContext } from '../../../gpu';

/**
 * 모듈이 지키는 GPU 자원 (적응 노출의 1×1 두 장, 빗방울 노이즈 그림 따위). 장치를 잃었다 다시 얻으면 다른 `GpuContext`가 오므로
 * 그때 새로 만든다 (옛 것은 장치와 함께 사라졌으니 놓기만 한다). 모듈의 `dispose`가 `release`를 부른다.
 */
export class GpuOwned<T extends { destroy(): void }> {
  private gpu: GpuContext | null = null;
  private value: T | null = null;

  constructor(private readonly make: (gpu: GpuContext) => T) {}

  get(gpu: GpuContext): T {
    if (this.gpu !== gpu || !this.value) {
      this.release();
      this.gpu = gpu;
      this.value = this.make(gpu);
    }
    return this.value;
  }

  release(): void {
    this.value?.destroy();
    this.value = null;
    this.gpu = null;
  }
}
