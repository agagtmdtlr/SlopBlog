/**
 * WebGPU 장치의 함수를 감싸 GPU로 올린 바이트와 파이프라인 만들기를 센다 (docs/lib/profiler.md "GPU로 보낸 것").
 * gpu 층과 three.js `WebGPURenderer`가 같은 장치 함수를 부르므로 그리는 길과 씬에 상관없이 한곳에서 센다.
 * WebGL2로 그리는 three.js 대체 백엔드에는 장치가 없어 붙지 않는다.
 */

/** 감싸는 장치의 모습. 테스트는 가짜를 넣는다 */
export type MeteredDevice = Pick<
  GPUDevice,
  'queue' | 'createRenderPipeline' | 'createRenderPipelineAsync' | 'createComputePipeline' | 'createComputePipelineAsync'
>;

const PIPELINE_CALLS = ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync'] as const;

/** 그림 올리기(`copyExternalImageToTexture`)의 한 픽셀 바이트. 텍스처 형식을 알 수 없어 rgba8로 어림한다 */
const IMAGE_PIXEL_BYTES = 4;

type AnyFunction = (...args: unknown[]) => unknown;

export class DeviceMeter {
  /** 붙인 뒤로 올린 바이트 */
  uploadedBytes = 0;
  /** 붙인 뒤로 만들기를 부른 파이프라인 수 */
  pipelines = 0;
  /** 마지막으로 만든 파이프라인의 이름표. 이름이 없으면 빈 글 */
  lastPipeline = '';

  /** 장치 함수를 감싼다. 돌려준 함수를 부르면 되돌린다 */
  install(device: MeteredDevice): () => void {
    this.uploadedBytes = 0;
    this.pipelines = 0;
    this.lastPipeline = '';
    const undo: (() => void)[] = [];
    const wrap = (target: object, name: string, before: (args: unknown[]) => void) => {
      const holder = target as Record<string, unknown>;
      const original = holder[name];
      if (typeof original !== 'function') return;
      const own = Object.prototype.hasOwnProperty.call(holder, name);
      const wrapped = (...args: unknown[]) => {
        before(args);
        return (original as AnyFunction).apply(target, args);
      };
      holder[name] = wrapped;
      undo.push(() => {
        // 그 뒤에 다른 것이 또 감쌌으면 건드리지 않는다
        if (holder[name] !== wrapped) return;
        if (own) holder[name] = original;
        else delete holder[name];
      });
    };
    const add = (bytes: number) => {
      if (bytes > 0) this.uploadedBytes += bytes;
    };
    wrap(device.queue, 'writeBuffer', (args) => add(bufferWriteBytes(args[2] as ArrayBuffer | ArrayBufferView, args[3] as number | undefined, args[4] as number | undefined)));
    wrap(device.queue, 'writeTexture', (args) => add(textureWriteBytes(args[1] as ArrayBuffer | ArrayBufferView, args[2] as GPUTexelCopyBufferLayout, args[3] as GPUExtent3D)));
    wrap(device.queue, 'copyExternalImageToTexture', (args) => {
      const [width, height, layers] = extent(args[2] as GPUExtent3D);
      add(width * height * layers * IMAGE_PIXEL_BYTES);
    });
    for (const name of PIPELINE_CALLS) {
      wrap(device, name, (args) => {
        this.pipelines++;
        this.lastPipeline = (args[0] as { label?: string } | undefined)?.label ?? '';
      });
    }
    return () => {
      for (const restore of undo) restore();
    };
  }
}

/** `writeBuffer`가 옮기는 바이트. 배열 보기면 `offset`·`size`가 바이트가 아니라 요소 수다 (WebGPU 규칙) */
export function bufferWriteBytes(data: ArrayBuffer | ArrayBufferView, offset = 0, size?: number): number {
  const unit = (data as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1;
  return size !== undefined ? size * unit : Math.max(0, data.byteLength - offset * unit);
}

/** `writeTexture`가 읽는 바이트: 줄 바이트 × 줄 수 × 층 수. 압축 형식은 줄이 블록 단위라 받은 자료 크기를 넘지 않게 자른다 */
export function textureWriteBytes(data: ArrayBuffer | ArrayBufferView, layout: GPUTexelCopyBufferLayout, size: GPUExtent3D): number {
  const available = Math.max(0, data.byteLength - (layout.offset ?? 0));
  const [, height, layers] = extent(size);
  return layout.bytesPerRow === undefined ? available : Math.min(available, layout.bytesPerRow * height * layers);
}

function extent(size: GPUExtent3D): [number, number, number] {
  if (Symbol.iterator in size) {
    const [width, height = 1, layers = 1] = size;
    return [width, height, layers];
  }
  return [size.width, size.height ?? 1, size.depthOrArrayLayers ?? 1];
}
