/**
 * 샘플러 모양. 빠진 값은 WebGPU 기본값(가장자리 늘이기, 가장 가까운 텍셀)이다.
 * 같은 모양이면 같은 `GPUSampler`를 나눠 쓴다 (`SamplerCache`).
 */
export interface SamplerDesc {
  readonly wrap?: GPUAddressMode;
  readonly wrapU?: GPUAddressMode;
  readonly wrapV?: GPUAddressMode;
  readonly wrapW?: GPUAddressMode;
  readonly filter?: GPUFilterMode;
  readonly magFilter?: GPUFilterMode;
  readonly minFilter?: GPUFilterMode;
  readonly mipmapFilter?: GPUMipmapFilterMode;
  readonly maxAnisotropy?: number;
  /** 깊이 비교 샘플러 (그림자 맵) */
  readonly compare?: GPUCompareFunction;
}

/** 자주 쓰는 모양 */
export const SAMPLERS = {
  /** 부드럽게, 밉 사이도 섞고 되풀이 (보통 텍스처) */
  linearRepeat: { wrap: 'repeat', filter: 'linear', mipmapFilter: 'linear' },
  /** 부드럽게, 가장자리 늘이기 (후처리·렌더 타깃 읽기) */
  linearClamp: { filter: 'linear' },
  /** 가장 가까운 텍셀 (픽셀 그림·번호 그림) */
  nearestClamp: {},
  /** 그림자 맵 비교 */
  shadow: { filter: 'linear', compare: 'less-equal' },
} as const satisfies Record<string, SamplerDesc>;

/** 모양을 WebGPU 서술자로 푼다 (기본값을 채워 같은 모양이면 같은 서술자) */
export function samplerDescriptor(desc: SamplerDesc): GPUSamplerDescriptor {
  const wrap = desc.wrap ?? 'clamp-to-edge';
  const filter = desc.filter ?? 'nearest';
  const out: GPUSamplerDescriptor = {
    addressModeU: desc.wrapU ?? wrap,
    addressModeV: desc.wrapV ?? wrap,
    addressModeW: desc.wrapW ?? wrap,
    magFilter: desc.magFilter ?? filter,
    minFilter: desc.minFilter ?? filter,
    mipmapFilter: desc.mipmapFilter ?? 'nearest',
    // 비등방은 모든 거르기가 linear일 때만 1보다 클 수 있다
    maxAnisotropy: desc.maxAnisotropy ?? 1,
  };
  if (desc.compare) out.compare = desc.compare;
  return out;
}

/** 서술자를 키 문자열로 (캐시 키) */
export function samplerKey(desc: SamplerDesc): string {
  const d = samplerDescriptor(desc);
  return [d.addressModeU, d.addressModeV, d.addressModeW, d.magFilter, d.minFilter, d.mipmapFilter, d.maxAnisotropy, d.compare ?? '-'].join(':');
}

/** 같은 모양의 샘플러를 하나만 만든다 */
export class SamplerCache {
  private readonly samplers = new Map<string, GPUSampler>();

  constructor(private readonly device: GPUDevice) {}

  get(desc: SamplerDesc = {}): GPUSampler {
    const key = samplerKey(desc);
    let sampler = this.samplers.get(key);
    if (!sampler) {
      sampler = this.device.createSampler({ ...samplerDescriptor(desc), label: key });
      this.samplers.set(key, sampler);
    }
    return sampler;
  }

  get size(): number {
    return this.samplers.size;
  }

  clear(): void {
    this.samplers.clear();
  }
}
