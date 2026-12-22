import { describe, expect, it } from 'vitest';
import { headlessGpu, loadDawn } from './headless';
import { FieldParticles, PARTICLE_STRIDE, STREAK_MATERIAL, stepParticles, streakMesh, type ParticleMotion } from '../../src/lib/particles';
import { RenderContext } from '../../src/lib/render';
import { Scene } from '../../src/lib/scene';
import { curlNoise, VectorField } from '../../src/lib/vectorField';
import { FlyCamera } from '../../src/lib/camera/flyCamera';
import { flowFieldView } from '../../src/content/flow-field';

const MOTION: ParticleMotion = { speed: 3, response: 0.2, life: [50, 60], spawn: 0.5 };
const COUNT = 1000;

/** 파티클 GPU판(컴퓨트)과 CPU판(`stepParticles`)이 같은 자리로 가는지 견준다 (docs/lib/particles.md) */
describe.skipIf(!(await loadDawn()))('벡터 필드 파티클', () => {
  it('GPU판과 CPU판이 같은 자리에 태어나 같은 길을 간다', async () => {
    const errors: string[] = [];
    const gpu = await headlessGpu(64, 64, errors);
    const render = new RenderContext(gpu, { onError: (e) => errors.push(String(e)) });
    render.materials.register(STREAK_MATERIAL);
    const field = new VectorField({ size: [17, 15, 13], min: [-10, -9, -8], max: [10, 9, 8] }).fill(curlNoise(2, 5)).normalize(2);
    const particles = new FieldParticles(render.buffers, { field, motion: MOTION, count: COUNT });
    render.enable(particles);
    const scene = new Scene('particles');
    scene.add(streakMesh(particles));
    render.addScene(scene);
    const view = flowFieldView(new FlyCamera([0, 0, 25]), 1);
    for (let i = 0; i < 300 && render.render(view).pending > 0; i++) await new Promise((r) => setTimeout(r, 5));

    const cpu = new Float32Array(COUNT * PARTICLE_STRIDE);
    stepParticles(cpu, field, MOTION, 1 / 20);
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) {
      particles.advance(dt);
      render.render(view);
      stepParticles(cpu, field, MOTION, dt);
    }
    const state = await readFloats(gpu.device, particles.stateBuffer!.gpu, cpu.length);
    const born = new Float32Array(COUNT * PARTICLE_STRIDE);
    stepParticles(born, field, MOTION, 1 / 20);
    // 상자를 벗어나 다시 난 것은 뺀다: 새 자리의 난수가 죽은 자리의 비트에서 나와, 마지막 자릿수만 달라도 다른 곳에 난다
    let worst = 0;
    let compared = 0;
    for (let o = 0; o < cpu.length; o += PARTICLE_STRIDE) {
      if (cpu[o + 7] !== born[o + 7]) continue;
      compared++;
      for (let k = 0; k < PARTICLE_STRIDE; k++) worst = Math.max(worst, Math.abs(cpu[o + k] - state[o + k]));
    }
    expect(errors).toEqual([]);
    expect(compared).toBeGreaterThan(COUNT * 0.9);
    expect(worst).toBeLessThan(0.01);
    // 움직이기는 했는지
    expect(Math.hypot(state[0] - born[0], state[1] - born[1], state[2] - born[2])).toBeGreaterThan(0.1);
    render.dispose();
  });
});

async function readFloats(device: GPUDevice, source: GPUBuffer, count: number): Promise<Float32Array> {
  const buffer = device.createBuffer({ size: count * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  encoder.copyBufferToBuffer(source, 0, buffer, 0, count * 4);
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  return new Float32Array(buffer.getMappedRange().slice(0));
}
