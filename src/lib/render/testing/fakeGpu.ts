import { GpuContext, type GpuBackend } from '../../gpu';

/**
 * GPU 없이 render 층을 시험하는 가짜 장치 (render.test.ts가 쓴다, 제품 코드는 가져오지 않는다).
 * 부른 일을 `calls`에 적고, 파이프라인 만들기를 실패시키거나(`failShader`) 장치를 잃게(`lose`) 할 수 있다.
 */
export function fakeGpu(options: { width?: number; height?: number; srgbView?: boolean } = {}) {
  const calls: string[] = [];
  const failing = new Set<string>();
  let lost = false;
  const lostListeners = new Set<(message: string) => void>();
  let created = 0;
  /** 버퍼 이름 → 지금 내용 (writeBuffer를 따라 적는다, 시험이 uniform 값을 읽는다) */
  const contents = new Map<string, Float32Array>();
  const bufferNames = new WeakMap<object, string>();
  let destroyed = 0;
  /** 만든 텍스처의 형식 (이름 → 형식), 렌더 패스마다 푸는 곳의 이름 */
  const textureFormats = new Map<string, GPUTextureFormat>();
  const resolves: string[] = [];
  const canvas = { width: options.width ?? 800, height: options.height ?? 600, clientWidth: options.width ?? 800, clientHeight: options.height ?? 600 };
  const passEncoder = () => ({
    setPipeline: (p: { label?: string }) => calls.push(`setPipeline ${p.label ?? ''}`),
    setBindGroup: (i: number, _g: unknown, offsets?: number[]) => calls.push(`setBindGroup ${i}${offsets ? ` @${offsets.join(',')}` : ''}`),
    setVertexBuffer: (i: number) => calls.push(`setVertexBuffer ${i}`),
    setIndexBuffer: () => calls.push('setIndexBuffer'),
    draw: (n: number, k: number) => calls.push(`draw ${n}x${k}`),
    drawIndexed: (n: number, k: number) => calls.push(`drawIndexed ${n}x${k}`),
    end: () => calls.push('end'),
  });
  const device = {
    limits: { minUniformBufferOffsetAlignment: 256 },
    queue: {
      writeBuffer: (b: object, offset: number, d: ArrayBuffer | ArrayBufferView, o: number, size: number) => {
        calls.push(`writeBuffer ${offset}+${size}`);
        const name = bufferNames.get(b);
        const target = name ? contents.get(name) : undefined;
        if (target && offset % 4 === 0 && size % 4 === 0) {
          const bytes = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset + (o ?? 0), size) : new Uint8Array(d, o ?? 0, size);
          new Uint8Array(target.buffer).set(bytes, offset);
        }
      },
      writeTexture: () => calls.push('writeTexture'),
      copyExternalImageToTexture: () => calls.push('copyImage'),
      submit: () => calls.push('submit'),
      onSubmittedWorkDone: () => Promise.resolve(),
    },
    createBuffer: (d: GPUBufferDescriptor) => {
      calls.push(`createBuffer ${d.label ?? ''} ${d.size}`);
      const buffer = { size: d.size, destroy: () => calls.push(`destroyBuffer ${d.label ?? ''}`) };
      if (d.label) {
        bufferNames.set(buffer, d.label);
        const old = contents.get(d.label);
        const data = new Float32Array(Math.ceil(d.size / 4));
        if (old) data.set(old.subarray(0, Math.min(old.length, data.length)));
        contents.set(d.label, data);
      }
      return buffer;
    },
    createTexture: (d: GPUTextureDescriptor) => {
      created++;
      textureFormats.set(d.label ?? '', d.format);
      calls.push(`createTexture ${d.label ?? ''}`);
      return { createView: () => ({ label: d.label }), destroy: () => destroyed++ };
    },
    createSampler: () => ({}),
    createShaderModule: (d: GPUShaderModuleDescriptor) => ({ code: d.code, getCompilationInfo: () => Promise.resolve({ messages: [] }) }),
    createBindGroupLayout: (d: GPUBindGroupLayoutDescriptor) => ({ label: d.label }),
    createBindGroup: (d: GPUBindGroupDescriptor) => {
      calls.push(`createBindGroup ${d.label ?? ''}`);
      return { label: d.label };
    },
    createPipelineLayout: () => ({}),
    createRenderPipelineAsync: async (d: GPURenderPipelineDescriptor) => {
      calls.push(`pipeline ${d.label ?? ''}${d.fragment ? '' : ' [depth only]'}`);
      if (failing.has(d.label ?? '')) throw new Error(`셰이더 오류 (${d.label})`);
      return { label: d.label };
    },
    createComputePipelineAsync: async (d: GPUComputePipelineDescriptor) => {
      calls.push(`computePipeline ${d.label ?? ''}`);
      if (failing.has(d.label ?? '')) throw new Error(`셰이더 오류 (${d.label})`);
      return { label: d.label };
    },
    createQuerySet: () => ({ destroy() {} }),
    createCommandEncoder: () => ({
      beginRenderPass: (d: GPURenderPassDescriptor) => {
        const color = [...d.colorAttachments][0] as GPURenderPassColorAttachment | undefined;
        const view = color ? color.view : d.depthStencilAttachment?.view;
        calls.push(`beginRenderPass ${(view as { label?: string } | undefined)?.label ?? ''}${color ? '' : ' [depth]'}`);
        resolves.push((color?.resolveTarget as { label?: string } | undefined)?.label ?? '');
        return passEncoder();
      },
      beginComputePass: (d?: GPUComputePassDescriptor) => {
        calls.push(`beginComputePass ${d?.label ?? ''}`);
        return {
          setPipeline: () => {},
          setBindGroup: () => {},
          dispatchWorkgroups: (n: number) => calls.push(`dispatch ${n}`),
          end: () => calls.push('end'),
        };
      },
      resolveQuerySet: () => {},
      copyBufferToBuffer: () => {},
      finish: () => ({}),
    }),
    destroy: () => calls.push('device.destroy'),
  };
  const backend: GpuBackend = {
    device: device as unknown as GPUDevice,
    canvas: canvas as unknown as HTMLCanvasElement,
    format: 'bgra8unorm',
    viewFormats: options.srgbView ? ['bgra8unorm-srgb'] : [],
    features: new Set(),
    get isLost() {
      return lost;
    },
    aspect: canvas.width / canvas.height,
    resizeToDisplay: () => false,
    currentTexture: () =>
      ({ width: canvas.width, height: canvas.height, createView: (d?: GPUTextureViewDescriptor) => ({ label: d?.label ?? 'canvas' }) }) as unknown as GPUTexture,
    idle: () => Promise.resolve(),
    onLost: (listener) => {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
    destroy: () => calls.push('backend.destroy'),
  };
  const gpu = new GpuContext(backend);
  return {
    gpu,
    calls,
    textureFormats,
    resolves,
    canvas,
    /** 이 이름(재질 타입 이름)의 파이프라인 만들기를 실패시킨다 */
    failShader: (label: string) => failing.add(label),
    lose: () => {
      lost = true;
      for (const listener of [...lostListeners]) listener('시험');
    },
    textures: () => ({ created, destroyed }),
    /** 이름 붙은 버퍼의 지금 내용 (수로 본다) */
    buffer: (label: string) => contents.get(label),
  };
}

/** 비동기 일(파이프라인 만들기)이 끝나도록 몇 번 넘긴다 */
export async function flush(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
