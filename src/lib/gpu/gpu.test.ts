import { describe, expect, it } from 'vitest';
import { BindGroupLayoutCache, bindGroupLayoutKey, EMPTY_GROUP } from './bindGroupLayout';
import { GpuBuffer } from './buffer';
import { GpuFrame } from './frame';
import { BufferUsage } from './flags';
import { GpuMemory } from './memory';
import { PipelineCache, pipelineKey, type PipelineDesc } from './pipeline';
import { GpuRenderPass } from './renderPass';
import { SamplerCache, samplerKey } from './sampler';
import { ShaderModuleCache } from './shader';
import { compareSortKeys, depthBits, sortDraws, SortBucket, writeSortKey } from './sortKey';
import { GpuDrawStats } from './stats';
import { textureBytes, mipCount } from './texture';
import { GpuTimestamps, MAX_PENDING_READS, MAX_TIMED_PASSES, sumPassNanoseconds } from './timestamps';
import { UniformBlock, UniformLayout } from './uniformLayout';
import { VertexLayout } from './vertexLayout';

/** GPU 없이 도는 가짜 장치. 부른 것을 `calls`에 적는다 */
function fakeDevice() {
  const calls: string[] = [];
  let pipelineDelay: Promise<void> = Promise.resolve();
  let mapDelay: Promise<void> = Promise.resolve();
  let mapped: ArrayBuffer | null = null;
  const buffer = (size: number) => {
    const data = new ArrayBuffer(size);
    return {
      size,
      destroy: () => calls.push('buffer.destroy'),
      mapAsync: () => mapDelay,
      getMappedRange: (offset = 0, length = size) => (mapped ?? data).slice(offset, offset + length),
      unmap: () => calls.push('unmap'),
      data,
    };
  };
  const device = {
    calls,
    setPipelineDelay(promise: Promise<void>) {
      pipelineDelay = promise;
    },
    /** 읽기 버퍼를 열었을 때 보일 값 */
    setMapped(values: BigUint64Array<ArrayBuffer>) {
      mapped = values.buffer;
    },
    setMapDelay(promise: Promise<void>) {
      mapDelay = promise;
    },
    queue: {
      writeBuffer: (_b: unknown, offset: number, _d: unknown, _o: number, size: number) => calls.push(`write ${offset}+${size}`),
      submit: () => calls.push('submit'),
    },
    createBuffer: (d: GPUBufferDescriptor) => {
      calls.push(`createBuffer ${d.size}`);
      return buffer(d.size);
    },
    createSampler: (d: GPUSamplerDescriptor) => ({ d }),
    createShaderModule: (d: GPUShaderModuleDescriptor) => {
      calls.push('createShaderModule');
      return { d, getCompilationInfo: () => Promise.resolve({ messages: [] }) };
    },
    createBindGroupLayout: (d: GPUBindGroupLayoutDescriptor) => {
      calls.push('createBindGroupLayout');
      return { d };
    },
    createBindGroup: (d: GPUBindGroupDescriptor) => ({ d }),
    createPipelineLayout: (d: GPUPipelineLayoutDescriptor) => ({ d }),
    createRenderPipelineAsync: async (d: GPURenderPipelineDescriptor) => {
      calls.push(`pipeline ${d.label}`);
      await pipelineDelay;
      return { d };
    },
    createQuerySet: () => ({ destroy() {} }),
    createCommandEncoder: () => ({
      beginRenderPass: (d: GPURenderPassDescriptor) => {
        calls.push(`beginRenderPass ${d.timestampWrites ? 'timed' : 'untimed'}`);
        return fakePassEncoder(calls);
      },
      resolveQuerySet: (_q: unknown, first: number, count: number) => calls.push(`resolve ${first}+${count}`),
      copyBufferToBuffer: () => calls.push('copy'),
      finish: () => ({}),
    }),
  };
  return device;
}

function fakePassEncoder(calls: string[]) {
  return {
    setPipeline: () => calls.push('setPipeline'),
    setBindGroup: (i: number) => calls.push(`setBindGroup ${i}`),
    setVertexBuffer: (i: number) => calls.push(`setVertexBuffer ${i}`),
    setIndexBuffer: () => calls.push('setIndexBuffer'),
    draw: () => calls.push('draw'),
    drawIndexed: () => calls.push('drawIndexed'),
    end: () => calls.push('end'),
  };
}

const asDevice = (d: ReturnType<typeof fakeDevice>) => d as unknown as GPUDevice;

const LAYOUT = new VertexLayout([
  { attributes: [{ semantic: 'position', format: 'float32x3' }, { semantic: 'normal', format: 'float32x3' }] },
  { stepMode: 'instance', stride: 80, attributes: [{ semantic: 'instanceMatrix', format: 'float32x4' }, { semantic: 'instanceColor', format: 'float32x3' }] },
]);

const desc = (overrides: Partial<PipelineDesc> = {}): PipelineDesc => ({
  label: 'test',
  code: '@vertex fn vs() {}',
  vertexLayout: LAYOUT,
  bindGroups: [[{ kind: 'uniform' }], EMPTY_GROUP],
  targets: [{ format: 'bgra8unorm' }],
  depth: { format: 'depth24plus', write: true, compare: 'less' },
  samples: 4,
  ...overrides,
});

describe('꼭짓점 레이아웃', () => {
  it('의미마다 정해진 자리와 끼워 넣은 위치를 쓴다', () => {
    const [shape, instance] = LAYOUT.buffers;
    expect(shape.arrayStride).toBe(24);
    expect([...shape.attributes].map((a) => [a.shaderLocation, a.offset])).toEqual([[0, 0], [1, 12]]);
    // 행렬은 열마다 한 자리 (8~11), 색은 12
    expect([...instance.attributes].map((a) => [a.shaderLocation, a.offset])).toEqual([[8, 0], [9, 16], [10, 32], [11, 48], [12, 64]]);
    expect(LAYOUT.slots.get('instanceColor')).toBe(1);
  });

  it('형식이 같으면 키가 같고, 다르면 다르다', () => {
    const same = new VertexLayout([{ attributes: [{ semantic: 'position', format: 'float32x3' }, { semantic: 'normal', format: 'float32x3' }] }, LAYOUT_INSTANCE]);
    expect(same.hash).toBe(LAYOUT.hash);
    const other = new VertexLayout([{ attributes: [{ semantic: 'position', format: 'float32x3' }, { semantic: 'uv', format: 'float32x2' }] }]);
    expect(other.hash).not.toBe(LAYOUT.hash);
  });

  it('한도와 겹침을 만들 때 막는다', () => {
    const nine = Array.from({ length: 9 }, () => ({ attributes: [] }));
    expect(() => new VertexLayout(nine)).toThrow(/8개/);
    expect(() => new VertexLayout([{ attributes: [{ semantic: 'uv', format: 'float32x2' }, { semantic: 'uv', format: 'float32x2' }] }])).toThrow(/두 번/);
  });
});

const LAYOUT_INSTANCE = {
  stepMode: 'instance' as const,
  stride: 80,
  attributes: [{ semantic: 'instanceMatrix' as const, format: 'float32x4' as const }, { semantic: 'instanceColor' as const, format: 'float32x3' as const }],
};

describe('파이프라인 키', () => {
  it('구조가 같으면 같은 키, 이름은 키에 들지 않는다', () => {
    expect(pipelineKey(desc())).toBe(pipelineKey(desc({ label: '다른 이름' })));
  });

  it('셰이더·섞기·깊이·MSAA·그룹이 바뀌면 키가 바뀐다', () => {
    const base = pipelineKey(desc());
    const variants = [
      desc({ code: '@vertex fn vs() { /* 변형 */ }' }),
      desc({ targets: [{ format: 'bgra8unorm', blend: 'alpha' }] }),
      desc({ depth: { format: 'depth24plus', write: false, compare: 'less' } }),
      desc({ samples: 1 }),
      desc({ cull: 'none' }),
      desc({ bindGroups: [[{ kind: 'uniform' }], [{ kind: 'texture' }, { kind: 'sampler' }]] }),
    ];
    const keys = new Set([base, ...variants.map(pipelineKey)]);
    expect(keys.size).toBe(variants.length + 1);
  });
});

describe('파이프라인 캐시', () => {
  it('같은 키는 한 번만 만들고, 만든 차례로 번호를 붙인다', async () => {
    const device = fakeDevice();
    const gpu = asDevice(device);
    const cache = new PipelineCache(gpu, new ShaderModuleCache(gpu), new BindGroupLayoutCache(gpu));
    expect(cache.get(desc())).toBeNull();
    const [a, b] = await Promise.all([cache.ready(desc()), cache.ready(desc({ label: '같은 구조' }))]);
    expect(a).toBe(b);
    expect(device.calls.filter((c) => c.startsWith('pipeline'))).toHaveLength(1);
    expect(cache.get(desc())).toBe(a);
    const c = await cache.ready(desc({ samples: 1 }));
    expect([a.id, c.id]).toEqual([1, 2]);
    // 셰이더 모듈은 같은 글이라 하나
    expect(device.calls.filter((x) => x === 'createShaderModule')).toHaveLength(1);
  });

  it('한꺼번에 맡기는 수를 지키고 맡긴 차례대로 돈다', async () => {
    const device = fakeDevice();
    let release!: () => void;
    device.setPipelineDelay(new Promise<void>((resolve) => (release = resolve)));
    const gpu = asDevice(device);
    const cache = new PipelineCache(gpu, new ShaderModuleCache(gpu), new BindGroupLayoutCache(gpu), 2);
    const all = cache.prewarm([1, 2, 3].map((n) => desc({ label: `p${n}`, code: `// ${n}` })));
    await Promise.resolve();
    expect(device.calls.filter((c) => c.startsWith('pipeline'))).toEqual(['pipeline p1', 'pipeline p2']);
    expect(cache.stats.pending).toBe(3);
    release();
    const made = await all;
    expect(made.map((p) => p.label)).toEqual(['p1', 'p2', 'p3']);
    expect(cache.stats).toEqual({ ready: 3, pending: 0 });
  });

  it('장치를 잃으면 비우고 기다리던 만들기를 그만둔다', async () => {
    const device = fakeDevice();
    device.setPipelineDelay(new Promise<void>(() => {}));
    const gpu = asDevice(device);
    const cache = new PipelineCache(gpu, new ShaderModuleCache(gpu), new BindGroupLayoutCache(gpu));
    const waiting = cache.ready(desc());
    cache.clear();
    await expect(waiting).rejects.toThrow(/잃어/);
    expect(cache.stats).toEqual({ ready: 0, pending: 0 });
  });
});

describe('바인드 그룹 레이아웃·샘플러', () => {
  it('같은 모양은 한 번만 만든다', () => {
    const device = fakeDevice();
    const layouts = new BindGroupLayoutCache(asDevice(device));
    expect(layouts.get([{ kind: 'uniform' }])).toBe(layouts.get([{ kind: 'uniform' }]));
    expect(layouts.get([{ kind: 'uniform', dynamic: true }])).not.toBe(layouts.get([{ kind: 'uniform' }]));
    expect(layouts.emptyGroup()).toBe(layouts.emptyGroup());
    expect(bindGroupLayoutKey(EMPTY_GROUP)).toBe('');
    const samplers = new SamplerCache(asDevice(device));
    expect(samplers.get({ filter: 'linear' })).toBe(samplers.get({ filter: 'linear', wrap: 'clamp-to-edge' }));
    expect(samplerKey({ filter: 'linear' })).not.toBe(samplerKey({ filter: 'linear', wrap: 'repeat' }));
  });
});

describe('uniform 레이아웃', () => {
  it('WGSL 정렬 규칙대로 자리를 잡는다', () => {
    const layout = new UniformLayout('Material', [
      { name: 'roughness', type: 'f32' },
      { name: 'tint', type: 'vec3f' },
      { name: 'uvScale', type: 'vec2f' },
      { name: 'normalMatrix', type: 'mat3x3f' },
      { name: 'count', type: 'u32' },
    ]);
    expect(layout.slots.map((s) => s.offset)).toEqual([0, 16, 32, 48, 96]);
    expect(layout.size).toBe(112);
    expect(layout.wgsl).toBe('struct Material {\n  roughness: f32,\n  tint: vec3f,\n  uvScale: vec2f,\n  normalMatrix: mat3x3f,\n  count: u32,\n}');
  });

  it('바뀐 범위만 올리고, 같은 값이면 올리지 않는다', () => {
    const layout = new UniformLayout('Toon', [
      { name: 'shadeEdges', type: 'vec2f', default: [0.5, 0.2] },
      { name: 'rim', type: 'f32' },
      { name: 'shadeLevels', type: 'vec3f' },
    ]);
    const block = new UniformBlock(layout);
    const writes: string[] = [];
    const sink = { write: (data: ArrayBufferView, offset: number) => writes.push(`${offset}+${data.byteLength}`) };
    expect(block.get('shadeEdges')).toEqual([0.5, Math.fround(0.2)]);
    block.flush(sink);
    expect(writes).toEqual(['0+32']);
    block.set('rim', 0.25);
    block.set('rim', 0.25);
    block.flush(sink);
    expect(writes).toEqual(['0+32', '8+4']);
    const version = block.version;
    block.set('shadeEdges', [0.5, 0.2]);
    expect(block.flush(sink)).toBe(false);
    expect(block.version).toBe(version);
    expect(() => block.set('shadeLevels', [1, 2])).toThrow(/3개/);
    expect(() => block.set('없음', 1)).toThrow();
  });

  it('배열은 vec4f·mat4x4f만, 원소마다 16바이트 보폭으로 둔다', () => {
    const layout = new UniformLayout('Lights', [
      { name: 'count', type: 'f32' },
      { name: 'positions', type: 'vec4f', count: 3 },
      { name: 'size', type: 'f32' },
    ]);
    expect(layout.slots.map((s) => s.offset)).toEqual([0, 16, 64]);
    expect(layout.size).toBe(80);
    expect(layout.wgsl).toBe('struct Lights {\n  count: f32,\n  positions: array<vec4f, 3>,\n  size: f32,\n}');
    const block = new UniformBlock(layout);
    block.set('positions', [1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0]);
    expect(block.get('positions')).toEqual([1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0]);
    expect(() => block.set('positions', [1, 2, 3, 4])).toThrow(/12개/);
    expect(() => new UniformLayout('Bad', [{ name: 'a', type: 'vec3f', count: 2 }])).toThrow(/vec4f·mat4x4f/);
  });

  it('mat3은 열마다 빈 칸을 둔다', () => {
    const block = new UniformBlock(new UniformLayout('M', [{ name: 'm', type: 'mat3x3f' }]));
    block.set('m', [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect([...block.data.subarray(0, 12)]).toEqual([1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0]);
    expect(block.get('m')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe('정렬 키', () => {
  it('불투명은 상태로 묶고 앞→뒤, 반투명은 뒤→앞, 통이 가장 먼저다', () => {
    const keys = new Uint32Array(12);
    const near = depthBits(1, 0.1, 100);
    const far = depthBits(50, 0.1, 100);
    writeSortKey(keys, 0, { bucket: SortBucket.transparent, pipeline: 1, material: 1, depth: near });
    writeSortKey(keys, 1, { bucket: SortBucket.opaque, pipeline: 2, material: 1, depth: near });
    writeSortKey(keys, 2, { bucket: SortBucket.opaque, pipeline: 1, material: 2, depth: far });
    writeSortKey(keys, 3, { bucket: SortBucket.opaque, pipeline: 1, material: 2, depth: near });
    writeSortKey(keys, 4, { bucket: SortBucket.transparent, pipeline: 3, material: 1, depth: far });
    writeSortKey(keys, 5, { bucket: SortBucket.opaque, pass: 1, pipeline: 1, material: 1, depth: near });
    expect([...sortDraws(keys, 6, new Uint32Array(6))]).toEqual([3, 2, 1, 5, 4, 0]);
    expect(compareSortKeys(keys, 3, 3)).toBe(0);
  });

  it('범위 밖 번호는 막는다', () => {
    expect(() => writeSortKey(new Uint32Array(2), 0, { bucket: SortBucket.opaque, pipeline: 4096, material: 0, depth: 0 })).toThrow(/파이프라인/);
    expect(depthBits(-5, 0.1, 100)).toBe(0);
    expect(depthBits(500, 0.1, 100)).toBe(0xffffff);
  });
});

describe('메모리·텍스처 크기', () => {
  it('버퍼를 늘리면 옛 크기를 빼고 새 크기를 적는다', () => {
    const device = fakeDevice();
    const memory = new GpuMemory();
    const buffer = new GpuBuffer({ device: asDevice(device), memory }, BufferUsage.VERTEX, 64);
    const uniform = new GpuBuffer({ device: asDevice(device), memory }, BufferUsage.UNIFORM, 16);
    expect(memory.totals).toEqual({ geometries: 1, buffers: 1, textures: 0, bytes: 80 });
    buffer.write(new Float32Array(40));
    expect(buffer.version).toBe(1);
    expect(memory.totals.bytes).toBe(256 + 16);
    buffer.destroy();
    uniform.destroy();
    expect(memory.totals).toEqual({ geometries: 0, buffers: 0, textures: 0, bytes: 0 });
  });

  it('홀수 개 Uint16 인덱스는 4바이트로 채워 쓴다', () => {
    const device = fakeDevice();
    const buffer = GpuBuffer.withData({ device: asDevice(device) }, BufferUsage.INDEX, new Uint16Array([0, 1, 2]));
    expect(device.calls).toContain('write 0+8');
    expect(buffer.size).toBe(16);
  });

  it('밉 사슬·표본 수를 곱해 센다', () => {
    expect(textureBytes({ width: 4, height: 4, format: 'rgba8unorm', mipLevelCount: 3 })).toBe((16 + 4 + 1) * 4);
    expect(textureBytes({ width: 100, height: 50, format: 'depth24plus', sampleCount: 4 })).toBe(100 * 50 * 4 * 4);
    expect(mipCount(1024, 512)).toBe(11);
  });
});

describe('그리기 세기', () => {
  it('같은 상태는 건너뛰고 기본형대로 센다', () => {
    const calls: string[] = [];
    const stats = new GpuDrawStats();
    const pass = new GpuRenderPass(fakePassEncoder(calls) as unknown as GPURenderPassEncoder, stats);
    const pipeline = { id: 1, key: 'k', label: 'p', gpu: {} as GPURenderPipeline, topology: 'triangle-list' as const, bindGroupLayouts: [] };
    const group = {} as GPUBindGroup;
    const vertices = {} as GPUBuffer;
    expect(() => pass.draw(3)).toThrow(/파이프라인/);
    pass.setPipeline(pipeline);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.setBindGroup(0, group);
    pass.setVertexBuffer(0, vertices);
    pass.setVertexBuffer(0, vertices);
    pass.drawIndexed(36, 10);
    pass.draw(6);
    pass.end();
    pass.end();
    expect(calls).toEqual(['setPipeline', 'setBindGroup 0', 'setVertexBuffer 0', 'drawIndexed', 'draw', 'end']);
    expect(stats).toMatchObject({ calls: 2, instancedCalls: 1, instances: 10, vertices: 366, triangles: 122, pipelines: 1, bindGroups: 1 });
    stats.record('line-strip', 5, 2);
    stats.record('point-list', 7, 1);
    expect([stats.lines, stats.points]).toEqual([8, 7]);
  });

  it('패스 이름마다 호출·삼각형을 나눠 세고, 이름 없는 패스는 차례로 부르고, 같은 이름은 더한다', () => {
    const stats = new GpuDrawStats();
    stats.record('triangle-list', 3, 1);
    stats.beginPass('scene');
    stats.record('triangle-list', 36, 2);
    stats.beginPass(undefined);
    stats.record('triangle-list', 6, 1);
    stats.beginPass('scene');
    stats.record('triangle-strip', 4, 1);
    expect(stats.byPass).toEqual([
      { name: 'scene', calls: 2, triangles: 26 },
      { name: 'pass 2', calls: 1, triangles: 2 },
    ]);
    expect(stats.calls).toBe(4);
    stats.reset();
    expect(stats.byPass).toEqual([]);
  });
});

describe('타임스탬프', () => {
  it('패스 시간을 더하고 재지 못한 쌍은 뺀다', () => {
    expect(sumPassNanoseconds(new BigUint64Array([100n, 600n, 1000n, 1500n, 2000n, 0n]), 3)).toBe(1000);
  });

  it('프레임마다 패스 자리를 넣고, 풀고, 결과를 ms로 넘긴다', async () => {
    const device = fakeDevice();
    const timestamps = new GpuTimestamps(asDevice(device), true);
    const results: number[] = [];
    expect(timestamps.setListener((ms) => results.push(ms))).toBe(true);
    const host = { device: asDevice(device), stats: new GpuDrawStats(), timestamps };
    const frame = new GpuFrame(host);
    frame.beginRenderPass({ colorAttachments: [] });
    frame.beginRenderPass({ colorAttachments: [] });
    frame.submit();
    expect(device.calls).toContain('beginRenderPass timed');
    expect(device.calls).toContain('resolve 0+4');
    expect(host.stats.passes).toBe(2);
    expect(() => frame.submit()).toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 가짜 읽기 버퍼는 0으로 차 있어 결과가 없다 (끝이 시작보다 앞이 아니다)
    expect(results).toEqual([]);
  });

  it('패스마다 이름표와 시간을 넘기고, 이름이 없으면 차례로 부른다', async () => {
    const device = fakeDevice();
    device.setMapped(new BigUint64Array([0n, 2_000_000n, 2_000_000n, 3_000_000n]));
    const timestamps = new GpuTimestamps(asDevice(device), true);
    const seen: unknown[] = [];
    timestamps.setListener((ms, names, times, info) => seen.push([ms, [...names], [...times], { ...info }]));
    timestamps.nextFrame();
    const frame = new GpuFrame({ device: asDevice(device), stats: new GpuDrawStats(), timestamps });
    frame.beginRenderPass({ label: 'scene', colorAttachments: [] });
    frame.beginRenderPass({ colorAttachments: [] });
    frame.submit();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual([[3, ['scene', 'pass 2'], [2, 1], { frame: 1, untimed: 0 }]]);
  });

  it('자리를 넘은 패스는 재지 못한 수로 알린다', async () => {
    const device = fakeDevice();
    const values = new BigUint64Array(MAX_TIMED_PASSES * 2);
    values[1] = 1_000_000n;
    device.setMapped(values);
    const timestamps = new GpuTimestamps(asDevice(device), true);
    const untimed: number[] = [];
    timestamps.setListener((_ms, _names, _times, info) => untimed.push(info.untimed));
    const frame = new GpuFrame({ device: asDevice(device), stats: new GpuDrawStats(), timestamps });
    for (let i = 0; i < MAX_TIMED_PASSES + 3; i++) frame.beginRenderPass({ colorAttachments: [] });
    frame.submit();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(untimed).toEqual([3]);
  });

  it('읽기가 밀리면 그 프레임은 재지 않고, 지원하지 않으면 늘 재지 않는다', () => {
    const device = fakeDevice();
    device.setMapDelay(new Promise<void>(() => {}));
    const timestamps = new GpuTimestamps(asDevice(device), true);
    timestamps.setListener(() => {});
    const encoder = asDevice(device).createCommandEncoder();
    for (let i = 0; i < MAX_PENDING_READS; i++) {
      timestamps.beginFrame();
      expect(timestamps.passWrites()).toBeDefined();
      timestamps.resolve(encoder);
      timestamps.submitted();
    }
    // 앞 프레임들의 결과를 아직 읽지 못해 읽기 버퍼가 다 찼다
    timestamps.beginFrame();
    expect(timestamps.passWrites()).toBeUndefined();
    const none = new GpuTimestamps(asDevice(device), false);
    expect(none.setListener(() => {})).toBe(false);
    none.beginFrame();
    expect(none.passWrites()).toBeUndefined();
    expect(none.state).toBe('unsupported');
    timestamps.markLost();
    expect(timestamps.state).toBe('lost');
  });
});
