import { describe, expect, it } from 'vitest';
import { PARTICLE_STRIDE, stepParticles } from '../../lib/particles';
import { emptyField, FIELD_SHAPES, FieldSequence } from './fields';
import { FLOW_FIELD_TUNING, TUNED } from './tuning';

describe('벡터 필드 파티클', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(FLOW_FIELD_TUNING.problems).toEqual([]);
  });

  it('필드 모양은 모두 유한한 값이고, 파티클이 상자 안에 머문다', () => {
    for (const { name, make } of FIELD_SHAPES) {
      const field = emptyField().fill(make()).normalize(2.6);
      expect(field.data.every(Number.isFinite), name).toBe(true);
      const count = 500;
      const state = new Float32Array(count * PARTICLE_STRIDE);
      for (let i = 0; i < 120; i++) stepParticles(state, field, TUNED.flow, 1 / 30);
      let inside = 0;
      for (let i = 0; i < count; i++) if ([0, 1, 2].every((k) => Math.abs(state[i * PARTICLE_STRIDE + k]) <= field.max[k])) inside++;
      expect(inside / count, name).toBeGreaterThan(0.97);
    }
  });

  it('다음 모양으로 이어서 넘어가고, 다 보이면 저절로 넘긴다', () => {
    const fields = new FieldSequence();
    const start = fields.current.get(4, 20, 9);
    fields.next();
    expect(fields.changing).toBe(true);
    fields.step(0.01, 2, 5);
    fields.current.get(4, 20, 9).forEach((v, k) => expect(v).toBeCloseTo(start[k], 2));
    fields.step(2, 2, 5);
    expect(fields.changing).toBe(false);
    const target = new FieldSequence(1).current;
    fields.current.data.forEach((v, i) => expect(Math.abs(v - target.data[i])).toBeLessThan(1e-5));
    fields.step(5, 2, 0);
    expect(fields.index).toBe(1);
    fields.step(5, 2, 5);
    expect(fields.index).toBe(2);
  });
});
