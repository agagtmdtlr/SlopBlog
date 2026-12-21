import { GpuContext, type GpuBackend } from '../../gpu';

/**
 * GPU 없이 render 층을 시험하는 가짜 장치 (render.test.ts가 쓴다, 제품 코드는 가져오지 않는다).
 * 부른 일을 `calls`에 적고, 파이프라인 만들기를 실패시키거나(`failShader`) 장치를 잃게(`lose`) 할 수 있다.
 */
export function fakeGpu(options: { width?: number; height?: number } = {}) {
  const calls: string[] = [];
  const failing = new Set<string>();
  let lost = false;
  const lostListeners = new Set<(message: string) => void>();
  let created = 0;
  let destroyed = 0;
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
      writeBuffer: (_b: unknown, offset: number, _d: unknown, _o: number, size: number) => calls.push(`writeBuffer ${offset}+${size}`),
      writeTexture: () => calls.push('writeTexture'),
      copyExternalImageToTexture: () => calls.push('copyImage'),
      submit: () => calls.push('submit'),
      onSubmittedWorkDone: () => Promise.resolve(),
    },
    createBuffer: (d: GPUBufferDescriptor) => {
      calls.push(`createBuffer ${d.label ?? ''} ${d.size}`);
      return { size: d.size, destroy: () => calls.push(`destroyBuffer ${d.label ?? ''}`) };
    },
    createTexture: (d: GPUTextureDescriptor) => {
      created++;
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
      calls.push(`pipeline ${d.label ?? ''}`);
      if (failing.has(d.label ?? '')) throw new Error(`셰이더 오류 (${d.label})`);
      return { label: d.label };
    },
    createQuerySet: () => ({ destroy() {} }),
    createCommandEncoder: () => ({
      beginRenderPass: (d: GPURenderPassDescriptor) => {
        const color = [...d.colorAttachments][0] as GPURenderPassColorAttachment;
        calls.push(`beginRenderPass ${(color.view as { label?: string }).label ?? ''}`);
        return passEncoder();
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
    features: new Set(),
    get isLost() {
      return lost;
    },
    aspect: canvas.width / canvas.height,
    resizeToDisplay: () => false,
    currentTexture: () => ({ width: canvas.width, height: canvas.height, createView: () => ({ label: 'canvas' }) }) as unknown as GPUTexture,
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
    canvas,
    /** 이 이름(재질 타입 이름)의 파이프라인 만들기를 실패시킨다 */
    failShader: (label: string) => failing.add(label),
    lose: () => {
      lost = true;
      for (const listener of [...lostListeners]) listener('시험');
    },
    textures: () => ({ created, destroyed }),
  };
}

/** 비동기 일(파이프라인 만들기)이 끝나도록 몇 번 넘긴다 */
export async function flush(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
