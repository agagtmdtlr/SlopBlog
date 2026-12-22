import { describe, expect, it } from 'vitest';
import { RenderContext } from '../render';
import { fakeGpu, flush } from '../render/testing/fakeGpu';
import { lintWgsl } from '../render/testing/wgslLint';
import { assembleShader, MaterialRegistry } from '../render';
import { Scene } from '../scene';
import { VectorField } from '../vectorField';
import { FieldParticles, PARTICLE_STEP_WGSL, PARTICLE_STRIDE, STREAK_MATERIAL, stepParticles, streakMesh, type ParticleMotion } from '.';

const MOTION: ParticleMotion = { speed: 2, response: 0.1, life: [2, 4], spawn: 0.8 };
const makeField = () => new VectorField({ size: [5, 5, 5], min: [-5, -5, -5], max: [5, 5, 5] });

const VIEW: Parameters<RenderContext['render']>[0] = {
  camera: { position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fovY: 1, near: 0.1, far: 100 },
  environment: { lightDirection: [0, 1, 0], lightColor: [1, 1, 1], skyColor: [0, 0, 0], groundColor: [0, 0, 0], background: [0, 0, 0] },
};

describe('파티클 시뮬레이션 (CPU판)', () => {
  it('첫 걸음에 타원체 안에서 나이를 흩어 태어난다', () => {
    const state = new Float32Array(400 * PARTICLE_STRIDE);
    stepParticles(state, makeField(), MOTION, 0.01);
    const ages = new Set<number>();
    for (let o = 0; o < state.length; o += PARTICLE_STRIDE) {
      expect(Math.hypot(state[o], state[o + 1], state[o + 2])).toBeLessThanOrEqual(5 * 0.8 + 1e-4);
      expect(state[o + 7]).toBeGreaterThanOrEqual(2);
      expect(state[o + 3]).toBeLessThan(state[o + 7]);
      ages.add(state[o + 3]);
    }
    expect(ages.size).toBeGreaterThan(390);
  });

  it('고른 필드에서는 필드 × 빠르기로 곧게 가고, 멈춰 있던 것은 서서히 따라잡는다', () => {
    const field = makeField().fill(() => [1, 0, 0]);
    const state = new Float32Array([0, 0, 0, 0, 0, 0, 0, 100]);
    stepParticles(state, field, MOTION, 0.05);
    expect(state[4]).toBeCloseTo(2 * (1 - Math.exp(-0.5)), 5);
    for (let i = 0; i < 20; i++) stepParticles(state, field, MOTION, 0.05);
    expect(state[4]).toBeCloseTo(2, 3);
    expect(state[1]).toBe(0);
  });

  it('도는 필드에서 반지름을 지킨다 (관성이 작을 때)', () => {
    const field = makeField().fill(([x, , z]) => [-z, 0, x]);
    const state = new Float32Array([2, 0, 0, 0, 0, 0, 4, 100]);
    for (let i = 0; i < 200; i++) stepParticles(state, field, { ...MOTION, response: 0.001 }, 1 / 60);
    expect(Math.hypot(state[0], state[2])).toBeCloseTo(2, 1);
  });

  it('수명이 다하거나 상자를 벗어나면 다른 자리에서 다시 난다', () => {
    const field = makeField();
    const state = new Float32Array([1, 1, 1, 2.99, 0, 0, 0, 3, 9, 0, 0, 0.5, 0, 0, 0, 3]);
    stepParticles(state, field, MOTION, 0.05);
    expect(state[3]).toBe(0);
    expect(state[0]).not.toBe(1);
    expect(state[11]).toBe(0);
    expect(Math.abs(state[8])).toBeLessThan(5);
  });
});

describe('파티클 (GPU 쪽)', () => {
  it('WGSL에 눈에 띄는 잘못이 없다', () => {
    expect(lintWgsl(PARTICLE_STEP_WGSL)).toEqual([]);
    const entry = new MaterialRegistry().register(STREAK_MATERIAL);
    const code = assembleShader({ entry, defines: [], streams: [{ stride: 12, attributes: [{ semantic: 'position', format: 'float32x3', offset: 0 }] }] });
    expect(code).toContain('@group(2) @binding(1) var<storage, read> particlesBuffer: array<vec4f>;');
    expect(lintWgsl(code)).toEqual([]);
  });

  it('메인 패스 앞에서 계산하고, 시간이 흐르지 않으면 계산하지 않으며, 장치를 옮겨도 이어진다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu, { onError: (e) => { throw e; } });
    render.materials.register(STREAK_MATERIAL);
    const field = makeField();
    const particles = new FieldParticles(render.buffers, { field, motion: MOTION, count: 130, warmup: 2 });
    render.enable(particles);
    const scene = new Scene('test');
    scene.add(streakMesh(particles));
    render.addScene(scene);
    render.render(VIEW);
    await flush();
    const frame = (from = fake) => {
      from.calls.length = 0;
      const stats = render.render(VIEW);
      return { stats, dispatches: from.calls.filter((c) => c.startsWith('dispatch')), calls: [...from.calls] };
    };
    const first = frame();
    expect(first.stats.pending).toBe(0);
    expect(first.dispatches).toEqual(['dispatch 3', 'dispatch 3', 'dispatch 3']);
    expect(first.calls.findIndex((c) => c.startsWith('beginComputePass'))).toBeLessThan(first.calls.findIndex((c) => c.startsWith('beginRenderPass')));
    expect(first.calls).toContain('draw 6x130');
    expect(frame().dispatches).toEqual([]);
    particles.advance(1 / 60);
    expect(frame().dispatches).toEqual(['dispatch 3']);

    const other = fakeGpu();
    render.attach(other.gpu);
    render.render(VIEW);
    await flush();
    expect(frame(other).dispatches).toHaveLength(3);
    render.reset();
    expect(render.buffers.size).toBe(0);
  });
});
