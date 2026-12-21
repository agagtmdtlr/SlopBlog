import { describe, expect, it } from 'vitest';
import { boxGeometry } from '../../geometry';
import { Material, Mesh, Scene } from '../../scene';
import { FRAME_LAYOUT } from '../frameUniforms';
import { RenderContext } from '../renderContext';
import { RenderGraph, type RenderPass } from '../renderGraph';
import { fakeGpu, flush } from '../testing/fakeGpu';
import { generateMips } from './builtins';
import { PostProgram } from './postProgram';
import { PostRunner } from './postRunner';
import type { ScreenPass, ScreenPassContext, ScreenPassIO } from './screenPass';

/** 실행 틀 약속 타입(`runtime/frame`)은 lib 시험이 가져오지 않는다 (계층 규칙) */
const VIEW: Parameters<RenderContext['render']>[0] = {
  camera: { position: [0, 2, 10], target: [0, 0, 0], up: [0, 1, 0], fovY: Math.PI / 3, near: 0.1, far: 100 },
  environment: { lightDirection: [0, 2, 0], lightColor: [1, 1, 1], skyColor: [0.5, 0.6, 0.7], groundColor: [0.2, 0.2, 0.2], background: [0.1, 0.2, 0.3] },
};

const COPY = new PostProgram({
  label: 'test.copy',
  textures: [{ name: 'input' }],
  shader: '@fragment\nfn fs(p: PostIn) -> @location(0) vec4f { return postOutput(inputAt(postUv(p))); }',
});

/** 입력을 옮기고 받은 것을 적는 시험 모듈 */
function testPass(name: string, traits: Partial<ScreenPass> = {}) {
  const seen: { ctx: ScreenPassContext; io: ScreenPassIO }[] = [];
  let disposed = 0;
  const pass: ScreenPass & { seen: typeof seen; disposed: () => number } = {
    gpuPass: true,
    name,
    kind: 'linear',
    enabled: true,
    ...traits,
    seen,
    disposed: () => disposed,
    record(ctx, io) {
      seen.push({ ctx, io });
      ctx.post.draw(ctx.graph, { program: COPY, output: io.output, size: ctx.size, textures: { input: io.input }, label: name });
    },
    dispose() {
      disposed++;
    },
  };
  return pass;
}

function scene(render: RenderContext): void {
  render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('unlit'))));
}

describe('후처리 셰이더 (PostProgram)', () => {
  it('머리에 uniform·샘플러·텍스처 자리·읽기 함수·굽는 값을 붙인다', () => {
    const program = new PostProgram({
      label: 'test.p',
      textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }],
      params: [{ name: 'strength', type: 'f32' }],
      defines: { SAMPLES: 8, FAST: false },
      shader: '@fragment\nfn fs(p: PostIn) -> @location(0) vec4f { return vec4f(f32(SAMPLES)); }',
    });
    const code = program.code(null, { SAMPLES: 16 }, true);
    expect(code).toMatch(/struct PostParams \{\n {2}resolution: vec2f,\n {2}texel: vec2f,\n {2}strength: f32,/);
    expect(code).toContain('@group(0) @binding(4) var inputTexture: texture_2d<f32>;');
    expect(code).toContain('@group(0) @binding(5) var depthTexture: texture_2d<f32>;');
    expect(code).toContain('fn inputAt(uv: vec2f)');
    expect(code).toContain('fn depthAt(uv: vec2f)');
    expect(code).toContain('const SAMPLES = 16;');
    expect(code).toContain('const FAST = false;');
    expect(code).toContain('const ENCODE_SRGB = true;');
    expect(program.bindings.map((b) => b.kind)).toEqual(['uniform', 'sampler', 'sampler', 'sampler', 'texture', 'texture-unfilterable']);
    expect(() => program.code(null, { OTHER: 1 }, false)).toThrow(/적지 않은 굽는 값/);
    expect(() => new PostProgram({ label: 'x', shader: 'fn f() {}' })).toThrow(/fn fs/);
    expect(() => new PostProgram({ label: 'x', shader: '@fragment fn fs() {}', textures: [{ name: 'a' }, { name: 'a' }] })).toThrow(/두 번/);
  });
});

describe('렌더 그래프: 패스 밖에서 만든 타깃과 제자리 고치기 (단계 5)', () => {
  it('밉맵 만들기처럼 읽고 쓰는 패스가 잇달아도 고리 없이 더한 차례로 돌고, 뒤에 읽는 패스는 다 고친 뒤에 돈다', () => {
    const fake = fakeGpu();
    const graph = new RenderGraph(fake.gpu);
    const runner = new PostRunner(fake.gpu, null);
    const target = graph.createTexture({ label: 'mipped', format: 'rgba16float', size: { width: 64, height: 32 }, mips: 'full' });
    runner.draw(graph, { program: COPY, output: target, size: [64, 32], textures: { input: graph.importTexture(fake.gpu.texture({ width: 1, height: 1, format: 'rgba8unorm', usage: 4 }), 'src') }, label: 'fill' });
    generateMips(runner, graph, target, [64, 32]);
    const reader: RenderPass = {
      name: 'reader',
      setup: (b) => {
        b.read(target);
        b.write(b.canvas);
      },
      execute: () => {},
    };
    graph.addPass(reader);
    expect(graph.plan().order).toEqual(['fill', 'post.mip 1', 'post.mip 2', 'post.mip 3', 'post.mip 4', 'post.mip 5', 'post.mip 6', 'reader']);
  });
});

describe('후처리 체인 (ScreenPassChain, RenderContext.setScreenPasses)', () => {
  it('모듈이 있으면 메인 패스를 선형 Half-float 타깃에 그리고, 재질은 선형 값을 내고, 마지막 모듈이 캔버스에 쓴다', async () => {
    const fake = fakeGpu({ width: 200, height: 100 });
    const render = new RenderContext(fake.gpu);
    scene(render);
    const frame = () => fake.buffer('frame uniforms')!;
    const outputLinear = FRAME_LAYOUT.slot('outputLinear').offset / 4;
    render.render(VIEW);
    expect(frame()[outputLinear]).toBe(0);

    const a = testPass('a');
    const b = testPass('b');
    render.setScreenPasses([a, b]);
    render.render(VIEW);
    expect(frame()[outputLinear]).toBe(1);
    expect(a.seen).toHaveLength(1);
    expect(a.seen[0].io.input.label).toBe('scene color');
    expect(a.seen[0].ctx.size).toEqual([200, 100]);
    expect(a.seen[0].ctx.depth).toBeNull();
    expect(b.seen[0].io.input).toBe(a.seen[0].io.output);
    expect(b.seen[0].io.output.kind).toBe('canvas');
  });

  it('깊이를 읽는 모듈이 있으면 메인 패스 깊이를 풀어 넘기고, 내부 해상도면 그 모듈까지 작은 크기로 돈 뒤 키운다', async () => {
    const fake = fakeGpu({ width: 200, height: 100 });
    const render = new RenderContext(fake.gpu);
    scene(render);
    const depth = testPass('depthUser', { needsDepth: true });
    const after = testPass('after');
    const film = testPass('film', { kind: 'display' });
    render.setScreenPasses([depth, after, film]);
    render.post.renderScale = 0.5;
    render.render(VIEW);
    expect(depth.seen[0].ctx.depth?.label).toBe('post depth');
    expect(depth.seen[0].ctx.size).toEqual([100, 50]);
    expect(after.seen[0].ctx.size).toEqual([200, 100]);
    expect(after.seen[0].io.input.label).toBe('post upscale');
    expect(after.seen[0].io.output.kind).not.toBe('canvas');
    expect(film.seen[0].io.output.kind).toBe('canvas');
    const frame = fake.buffer('frame uniforms')!;
    const resolution = FRAME_LAYOUT.slot('resolution').offset / 4;
    expect([frame[resolution], frame[resolution + 1]]).toEqual([100, 50]);
  });

  it('켜진 모듈이 없으면 체인을 건너뛰어 캔버스에 바로 그린다', () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    scene(render);
    const off = testPass('off', { enabled: false });
    render.setScreenPasses([off]);
    render.render(VIEW);
    expect(off.seen).toHaveLength(0);
    expect(fake.buffer('frame uniforms')![FRAME_LAYOUT.slot('outputLinear').offset / 4]).toBe(0);
  });

  it('파이프라인을 기다리는 동안 pending을 세고, 준비되면 0이다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    scene(render);
    render.setScreenPasses([testPass('a')]);
    expect(render.render(VIEW).pending).toBeGreaterThan(0);
    await flush(20);
    render.render(VIEW);
    await flush(20);
    expect(render.render(VIEW).pending).toBe(0);
  });

  it('넘긴 모듈은 창구가 맡는다: 목록에서 빠지거나 콘텐츠를 바꾸면 dispose. 순서 규칙을 어기면 예외', () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    const a = testPass('a');
    const b = testPass('b');
    render.setScreenPasses([a, b]);
    render.setScreenPasses([b]);
    expect(a.disposed()).toBe(1);
    expect(b.disposed()).toBe(0);
    render.reset();
    expect(b.disposed()).toBe(1);
    expect(render.feature('post')).toBeUndefined();
    expect(() => render.setScreenPasses([testPass('w', { warps: true }), testPass('d', { needsDepth: true })])).toThrow(/휘는/);
  });
});
