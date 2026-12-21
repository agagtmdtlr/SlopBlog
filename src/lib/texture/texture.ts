/**
 * 그림 텍스처 (docs/lib/texture.md, 포팅 단계 2의 "캔버스 텍스처"). 캔버스·이미지 하나와 읽는 방법(색 공간·되풀이·필터·밉맵)을 담은 순수 데이터다.
 * GPU 핸들은 없고, 그림을 다시 그리면 `needsUpdate()`로 `version`을 올린다. gpu 길은 `GpuImageTexture`가, three 길은 `graphics/three.ts`가 이것을 올린다.
 * 설정 낱말은 메인 페이지 소품의 `canvasTexture` 설정과 같다 (pixelated·mipmaps·repeat). GPU에 의존하지 않는다.
 */

/** 색 그림은 `srgb`(기본), 거칠기·금속성·가림처럼 값을 담은 그림은 `linear` */
export type TextureColorSpace = 'srgb' | 'linear';

/** 텍스처가 담을 수 있는 그림 (크기를 알 수 있는 캔버스·이미지) */
export type TextureImage = HTMLCanvasElement | OffscreenCanvas | ImageBitmap | HTMLImageElement;

export interface TextureOptions {
  readonly colorSpace?: TextureColorSpace;
  /** 비스듬히 볼 때 또렷하게 (기본 1) */
  readonly anisotropy?: number;
  /** 칸끼리 섞이지 않게 가장 가까운 픽셀로 읽고 밉맵이 없다 (팔레트 그림, 도트 화면) */
  readonly pixelated?: boolean;
  /** `false`면 밉맵 없이 선형으로만 읽는다 (화면 크기 그대로 쓰거나 자주 다시 그리는 그림). 기본 `true` */
  readonly mipmaps?: boolean;
  /** uv 0~1 밖에서 그림을 되풀이한다 */
  readonly repeat?: boolean;
  /**
   * 올릴 때 위아래를 뒤집는다. 기본 켬 (three와 같다): 빌더의 UV는 위가 v = 1이고 WebGPU 텍스처는 그림 윗줄이 v = 0이라,
   * 뒤집어 올려야 그림이 바로 선다
   */
  readonly flipY?: boolean;
  readonly label?: string;
}

/** 읽는 방법 (gpu 층 `SamplerDesc`와 같은 꼴이라 샘플러 캐시에 그대로 넣는다) */
export interface TextureSampling {
  readonly wrap: 'repeat' | 'clamp-to-edge';
  readonly filter: 'linear' | 'nearest';
  readonly mipmapFilter: 'linear' | 'nearest';
  readonly maxAnisotropy: number;
}

export class ImageTexture {
  readonly colorSpace: TextureColorSpace;
  readonly anisotropy: number;
  readonly pixelated: boolean;
  readonly mipmaps: boolean;
  readonly repeat: boolean;
  readonly flipY: boolean;
  readonly label: string;
  /** 그림을 다시 그릴 때마다 오른다 (GPU 쪽이 다시 올릴 신호) */
  version = 0;
  private listeners: (() => void)[] | null = null;

  constructor(
    public image: TextureImage,
    options: TextureOptions = {},
  ) {
    this.colorSpace = options.colorSpace ?? 'srgb';
    this.anisotropy = options.anisotropy ?? 1;
    this.pixelated = options.pixelated ?? false;
    this.mipmaps = !this.pixelated && (options.mipmaps ?? true);
    this.repeat = options.repeat ?? false;
    this.flipY = options.flipY ?? true;
    this.label = options.label ?? '';
  }

  get width(): number {
    return this.image.width;
  }

  get height(): number {
    return this.image.height;
  }

  /** 그림을 고친 뒤 부른다 */
  needsUpdate(): void {
    this.version++;
    this.notify();
  }

  /** 같은 그림을 바꿔 끼운다 (크기가 달라도 된다) */
  setImage(image: TextureImage): void {
    this.image = image;
    this.version++;
    this.notify();
  }

  /**
   * 다시 그리거나 그림을 바꿀 때 부를 함수를 단다. 떼는 함수를 돌려준다.
   * gpu 길은 `version`을 프레임마다 견주고, 공존 기간의 three 짝(`graphics/three.ts`)은 이것으로 바로 따라간다.
   */
  onUpdate(listener: () => void): () => void {
    (this.listeners ??= []).push(listener);
    return () => {
      const list = this.listeners;
      if (list) list.splice(list.indexOf(listener) >>> 0, 1);
    };
  }

  private notify(): void {
    if (this.listeners) for (const listener of [...this.listeners]) listener();
  }

  get sampling(): TextureSampling {
    return {
      wrap: this.repeat ? 'repeat' : 'clamp-to-edge',
      filter: this.pixelated ? 'nearest' : 'linear',
      mipmapFilter: this.mipmaps ? 'linear' : 'nearest',
      // 이방성은 선형 필터에서만 쓸 수 있다 (WebGPU 규칙)
      maxAnisotropy: this.pixelated || !this.mipmaps ? 1 : Math.max(1, Math.round(this.anisotropy)),
    };
  }
}
