/**
 * 값 그림 텍스처 (docs/lib/texture.md "값 그림"): 코드로 채운 배열 한 장 (높이 그림 `r16float`, 붓결 그림 `rgba8unorm` 따위).
 * 그림 파일·캔버스 없이 GPU에 바로 올린다 (워커·Node에서도 만든다). 색 공간이 없는 값이라 셰이더가 그대로 읽는다.
 * 배열을 고친 뒤 `needsUpdate()`로 `version`을 올리면 GPU 쪽이 다시 올린다. 거르기·되풀이는 재질 타입의 텍스처 자리가 정한다.
 */
export type DataTextureFormat = 'r16float' | 'r32float' | 'rgba8unorm';

export interface DataTextureOptions {
  /** 밉 (`rgba8unorm`만, 2 × 2 평균). 기본 끔 */
  readonly mipmaps?: boolean;
  readonly label?: string;
  /** three 길 짝(`graphics/three.ts`)에서 uv 0~1 밖을 되풀이한다 (gpu 길은 재질 타입의 텍스처 자리가 정한다). 기본 끔 */
  readonly repeat?: boolean;
  /** three 길 짝에서 비스듬히 볼 때 또렷하게 (밉맵이 있을 때). 기본 1 */
  readonly anisotropy?: number;
  /** `rgba8unorm` 색 그림이면 `srgb` (읽을 때 선형으로 바꾼다, 마우스 손때 색). 기본 `linear` (값 그대로) */
  readonly colorSpace?: 'srgb' | 'linear';
}

export class DataTexture {
  readonly mipmaps: boolean;
  readonly label: string;
  readonly repeat: boolean;
  readonly anisotropy: number;
  readonly colorSpace: 'srgb' | 'linear';
  /** 배열을 고칠 때마다 오른다 */
  version = 0;

  constructor(
    public data: Uint16Array | Float32Array | Uint8Array,
    readonly width: number,
    readonly height: number,
    readonly format: DataTextureFormat,
    options: DataTextureOptions = {},
  ) {
    const channels = format === 'rgba8unorm' ? 4 : 1;
    if (data.length !== width * height * channels) throw new Error(`값 그림 ${options.label ?? ''}: 배열 길이 ${data.length}가 ${width}×${height}×${channels}와 다릅니다`);
    this.mipmaps = options.mipmaps === true && format === 'rgba8unorm';
    this.label = options.label ?? '';
    this.repeat = options.repeat ?? false;
    this.anisotropy = options.anisotropy ?? 1;
    this.colorSpace = format === 'rgba8unorm' ? (options.colorSpace ?? 'linear') : 'linear';
  }

  needsUpdate(): void {
    this.version++;
  }
}

const floatView = new Float32Array(1);
const intView = new Uint32Array(floatView.buffer);

/** 수 하나를 반정밀도(f16) 비트로. three `DataUtils.toHalfFloat`과 같은 값이다 (가수는 잘라 버린다, 넘치면 ±65504로 누른다) */
export function toHalf(value: number): number {
  floatView[0] = Math.min(65504, Math.max(-65504, value));
  const f = intView[0];
  const sign = (f >>> 16) & 0x8000;
  const e = ((f >>> 23) & 0xff) - 127;
  const mantissa = f & 0x007fffff;
  if (e < -24) return sign;
  // 너무 작은 수 (비정규): 숨은 1을 살려 옮긴다
  if (e < -14) return sign | ((0x0400 >> (-e - 14)) + (mantissa >> (-e - 1)));
  if (e <= 15) return sign | (((e + 15) << 10) + (mantissa >> 13));
  return sign | 0x7c00;
}
