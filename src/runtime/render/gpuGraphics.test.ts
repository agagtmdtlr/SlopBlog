import { describe, expect, it } from 'vitest';
import { fakeGpu } from '../../lib/render/testing/fakeGpu';
import { GpuGraphics, MAX_RECOVERIES, RECOVERY_WINDOW_MS } from './gpuGraphics';

describe('gpu 길 창구: 장치 다시 얻기', () => {
  it('옛 장치를 놓고 새 장치로 render 층을 옮긴다. 짧은 사이에 너무 자주 잃으면 그만둔다', async () => {
    let clock = 0;
    const first = fakeGpu();
    const made: ReturnType<typeof fakeGpu>[] = [];
    const graphics = new GpuGraphics(
      first.gpu,
      async () => {
        const next = fakeGpu();
        made.push(next);
        return next.gpu;
      },
      {},
      () => clock,
    );
    expect(await graphics.recover()).toBe(true);
    expect(first.calls).toContain('backend.destroy');
    expect(graphics.gpu).toBe(made[0].gpu);
    expect(graphics.renderContext.gpu).toBe(made[0].gpu);
    for (let i = 1; i < MAX_RECOVERIES; i++) expect(await graphics.recover()).toBe(true);
    expect(await graphics.recover()).toBe(false);
    clock += RECOVERY_WINDOW_MS + 1;
    expect(await graphics.recover()).toBe(true);
    expect(graphics.recoveryCount).toBe(MAX_RECOVERIES + 1);
  });

  it('새 장치를 얻지 못하면 false', async () => {
    const graphics = new GpuGraphics(fakeGpu().gpu, () => Promise.reject(new Error('어댑터 없음')), {}, () => 0);
    const error = console.error;
    console.error = () => {};
    try {
      expect(await graphics.recover()).toBe(false);
    } finally {
      console.error = error;
    }
  });
});
