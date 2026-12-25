import { describe, expect, it } from 'vitest';
import { HALF_CELL_COLUMNS, PanelLayout, textColumns } from './panelLayout';
import { panelGroups } from './panelModel';
import type { ProfileStats } from './profiler';

// 자르는 스타일은 `tools/test/panelCss.test.mjs`가 막는다 (여기서는 CSS를 읽을 수 없다). 까닭은 docs/lib/profiler/debugPanel.md "잘리지 않는 구조"
describe('패널 글은 잘리지 않는다', () => {
  it('이름이 길고 수가 커도 모두 남고, 반 칸에는 들어가는 글만 둔다', () => {
    const work = { averageMs: 1234.5, worstMs: 9999.9, totalMs: 4938, samples: 4 };
    const names = ['titleCard (depth mask)', 'home room environment mip 7', 'a'.repeat(80), 'calls'];
    const big = 987_654_321;
    const stats: ProfileStats = {
      frame: { fps: 60, averageMs: 16.7, worstMs: 18 },
      cpu: work,
      cpuSplit: { wait: work, update: work, send: work, gl: work },
      sections: names.map((name) => ({ name, total: work, gl: work, wait: work, on: true })),
      cpuBusy: 1,
      cpuPressure: 'critical',
      gpu: work,
      gpuState: 'measuring',
      gpuPasses: names.map((name) => ({ name, total: work })),
      untimedPasses: 12_345,
      device: { uploadAverageBytes: big * 4, uploadWorstBytes: big * 40, latePipelines: 12_345, lastLatePipeline: 'b'.repeat(80) },
      resolution: { width: 15_360, height: 8_640 },
      gpuEstimate: null,
      jsHeap: { usedMB: 123_456, limitMB: 123_456 },
      renderer: {
        calls: big, instancedCalls: big, instances: big, vertices: big, triangles: big, lines: big, points: big, geometries: big, textures: big, gpuBytes: big * 1000,
        scene: { items: big, culled: big, pending: big },
        passes: names.map((name) => ({ name, calls: big, triangles: big })),
      },
    };
    const layout = new PanelLayout();
    for (let i = 0; i < 4; i++) layout.settle(panelGroups(stats));
    const groups = layout.settle(panelGroups(stats));
    for (const id of ['cpu', 'gpu', 'draw']) expect(groups.find((g) => g.id === id)!.rows!.map((r) => r.name)).toEqual(expect.arrayContaining(names));
    const tight = groups.flatMap((g) => g.cells ?? []).filter((c) => !c.wide && textColumns(c.name) + textColumns(c.value) > HALF_CELL_COLUMNS);
    expect(tight).toEqual([]);
    // 흔한 값에서는 칸이 반 칸을 지킨다
    expect(groups.find((g) => g.id === 'draw')!.cells!.filter((c) => c.wide)).toEqual([]);
  });
});
