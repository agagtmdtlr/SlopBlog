import { describe, expect, it } from 'vitest';
import { groupHitches, type Hitch } from './frameTrace';
import { formatBytes, formatCount, panelGroups, timeLevel, type PanelGroup } from './panelModel';
import type { ProfileStats } from './profiler';

const work = (averageMs: number, worstMs: number) => ({ averageMs, worstMs, totalMs: averageMs * 4, samples: 4 });
const base: ProfileStats = {
  frame: { fps: 60, averageMs: 16.7, worstMs: 18 },
  cpu: work(4, 6.1),
  cpuBusy: 0.19,
  cpuPressure: 'fair',
  gpu: work(5.06, 7),
  gpuState: 'measuring',
  gpuEstimate: null,
  jsHeap: { usedMB: 48.4, limitMB: 4096 },
  renderer: { calls: 85, instancedCalls: 3, instances: 12_000, vertices: 3_600_000, triangles: 1_234_567, lines: 0, points: 0, geometries: 120, textures: 34 },
};
const find = (stats: ProfileStats, id: string, load?: string[]): PanelGroup => panelGroups(stats, load).find((g) => g.id === id)!;
const cells = (group: PanelGroup) => Object.fromEntries((group.cells ?? []).map((c) => [c.name, c.value]));

describe('panelGroups', () => {
  it('묶음을 정한 차례로 내고, 접어도 보일 요약을 적는다', () => {
    const groups = panelGroups({ ...base, notes: [['BATCH', '23  mesh 206']] }, ['LOAD ready 7.50s', '  boot  0.1s']);
    expect(groups.map((g) => [g.title, g.summary])).toEqual([
      ['CPU', '4.0 ms  max 6.1'],
      ['GPU', '5.1 ms  max 7.0'],
      ['HITCH', '--'],
      ['DRAW', '85 calls  1.2M tri'],
      ['MEM', 'JS 48 MB'],
      ['BATCH', '23  mesh 206'],
      ['LOAD', 'ready 7.50s'],
    ]);
    expect(groups[6].text).toBe('boot  0.1s');
  });

  it('잴 수 없는 값은 n/a, 아직 없는 값은 --', () => {
    const empty: ProfileStats = { ...base, cpu: null, cpuBusy: null, cpuPressure: null, gpu: null, gpuState: 'unsupported', jsHeap: null, renderer: null };
    expect(panelGroups(empty).map((g) => g.summary)).toEqual(['--', 'n/a', '--', '--', 'JS n/a']);
    expect(find({ ...base, gpu: null }, 'gpu').summary).toBe('--');
    expect(find({ ...empty, gpuState: 'none' }, 'draw').summary).toBe('n/a');
    // CPU 부담 단계를 주지 않는 브라우저, 패스 시간을 잴 수 없는 장치
    expect(cells(find(empty, 'cpu')).device).toBe('--');
    expect(cells(find({ ...empty, cpuPressureSupported: false }, 'cpu')).device).toBe('n/a');
    expect(cells(find(empty, 'gpu'))).toMatchObject({ rare: 'n/a', untimed: 'n/a' });
  });

  it('CPU 표는 갱신·보내기와 구간을 몫과 함께 적고, 구간만 끄고 켤 수 있다', () => {
    const group = find({
      ...base,
      cpuSplit: { wait: work(0, 0), update: work(1, 2), send: work(3, 4), gl: work(0, 0), metered: false },
      sections: [{ name: 'scene', total: work(2, 3), gl: work(0, 0), wait: work(0, 0), on: false }],
    }, 'cpu');
    expect(group.rows).toMatchObject([
      { name: 'upd', average: '1.0', worst: '2.0', share: 0.25 },
      { name: 'send', average: '3.0', worst: '4.0', share: 0.75 },
      // 구간에 들지 않은 시간
      { name: 'other', average: '2.0', worst: '', share: 0.5 },
      { name: 'scene', average: '2.0', worst: '3.0', share: 0.5, section: false },
    ]);
  });

  it('WebGL 호출을 쟀으면 대기 줄과 구간의 gl·wait도 적는다', () => {
    const group = find({
      ...base,
      cpuSplit: { wait: work(1, 5), update: work(1, 2), send: work(2, 4), gl: work(4.2, 6) },
      sections: [{ name: 'cloth', total: work(2, 3), gl: work(0.5, 1), wait: work(0.1, 1), on: true }],
    }, 'cpu');
    expect(group.rows!.map((r) => r.name)).toEqual(['wait', 'upd', 'send', 'other', 'cloth']);
    expect(group.rows![4].extra).toBe('gl 0.5 wait 0.1');
    expect(cells(group).gl).toBe('4.2 ms');
  });

  it('GPU 묶음에 해상도·올린 양·늦은 셰이더·패스 시간을 적는다', () => {
    const stats: ProfileStats = {
      ...base,
      gpu: work(4, 5),
      resolution: { width: 2560, height: 1600 },
      device: { uploadAverageBytes: 2048, uploadWorstBytes: 4 * 1048576, latePipelines: 2, lastLatePipeline: 'toon' },
      gpuPasses: [{ name: 'scene', total: work(3, 4) }],
    };
    const group = find(stats, 'gpu');
    expect(cells(group)).toEqual({ canvas: '2560x1600', pixels: '4.1M', upload: '2.0 KB', 'upload max': '4.0 MB', 'late shaders': '2', last: 'toon', rare: '--', untimed: '0 pass' });
    expect(group.cells!.find((c) => c.name === 'late shaders')!.level).toBe('warn');
    expect(group.rows).toMatchObject([{ name: 'scene', average: '3.0', worst: '4.0', share: 0.75 }]);
  });

  it('재지 못한 것을 숨기지 않는다: 모르는 늦은 셰이더는 --, 못 잰 패스는 빨갛게', () => {
    const group = find({ ...base, untimedPasses: 3, device: { uploadAverageBytes: 0, uploadWorstBytes: 0, latePipelines: null, lastLatePipeline: '' } }, 'gpu');
    expect(cells(group)).toMatchObject({ 'late shaders': '--', untimed: '3 pass' });
    expect(group.cells!.find((c) => c.name === 'untimed')!.level).toBe('bad');
  });

  it('어림한 GPU는 est와 아래-위 범위로 적는다', () => {
    const estimating = { ...base, gpu: null, gpuState: 'estimating' as const };
    expect(find({ ...estimating, gpuEstimate: { lowMs: 4.24, highMs: 40 } }, 'gpu')).toMatchObject({ summary: 'est 4.2-40.0 ms', level: 'bad', budget: 1 });
    expect(find(estimating, 'gpu').summary).toBe('est --');
  });

  it('튄 프레임은 요약에 수와 1% 최저 FPS, 본문에 분포와 원인을 적는다', () => {
    const hitches: Hitch[] = [
      { at: 0, intervalMs: 46.7, excessMs: 30, workMs: 5, causes: [{ name: 'outside', excessMs: 30 }] },
      { at: 1, intervalMs: 30.8, excessMs: 14.1, workMs: 20, causes: [{ name: 'winlight', excessMs: 14.1 }] },
    ];
    const group = find({
      ...base,
      hitches: { frames: 600, spanMs: 10_000, p50Ms: 16.7, p95Ms: 33.4, p99Ms: 50.1, maxMs: 66.8, low1Fps: 18.2, overBudget: 0.04, hitches, groups: groupHitches(hitches) },
    }, 'hitch');
    expect(group).toMatchObject({ summary: '2 in 10s  1% low 18 FPS', level: 'warn', lines: ['causes outside x1 +30.0  winlight x1 +14.1', 'last 30.8 ms: winlight +14.1'] });
    expect(cells(group)).toEqual({ p50: '16.7', p95: '33.4', p99: '50.1', max: '66.8', '>33ms': '4%' });
  });

  it('메모리와 그리기 칸: 바이트를 아는 렌더러면 gpu, 선·점', () => {
    const stats = { ...base, renderer: { ...base.renderer!, gpuBytes: 3 * 1048576, lines: 40, points: 2 } };
    expect(find(stats, 'mem').summary).toBe('JS 48 MB  GPU 3.0 MB');
    expect(cells(find(stats, 'draw'))).toMatchObject({ vertices: '3.6M', instances: '12k', lines: '40', points: '2' });
  });

  it('그리기 묶음: 메인 카메라 목록은 칸에, 패스마다의 호출·삼각형은 연 차례로 한 줄씩 적는다', () => {
    const renderer = {
      ...base.renderer!,
      scene: { items: 337, culled: 14, pending: 0 },
      passes: [
        { name: 'sun shadow map', calls: 2.4, triangles: 9_000 },
        { name: 'scene', calls: 337, triangles: 400_000 },
        { name: 'post.blur', calls: 0, triangles: 0 },
      ],
    };
    const group = find({ ...base, renderer }, 'draw');
    expect(cells(group)).toMatchObject({ 'scene items': '337', culled: '14', waiting: '0' });
    expect(group.rows!.map((r) => [r.name, r.average, r.worst])).toEqual([
      ['sun shadow map', '2.4', '9000 tri'],
      ['scene', '337', '400k tri'],
      ['post.blur', '0', '0 tri'],
    ]);
    expect(group.rows![1].help).toMatch(/그리는 패스입니다\. 한 프레임에 보낸/);
    // 목록이 없으면 칸은 남기고 --
    expect(cells(find(base, 'draw'))).toMatchObject({ 'scene items': '--', culled: '--', waiting: '--' });
  });

  it('여러 줄 글은 첫 줄이 요약, 나머지가 본문이다', () => {
    expect(find({ ...base, notes: [['CULL', 'culling ON\nall 1 / 2\n  x']] }, 'note:CULL')).toMatchObject({ summary: 'culling ON', text: 'all 1 / 2\n  x' });
  });
});

it('값이 없어도 칸과 줄 수가 그대로다', () => {
  const count = (stats: ProfileStats, id: string) => [find(stats, id).cells!.length, find(stats, id).lines?.length];
  const none: ProfileStats = { ...base, cpuBusy: null, cpuPressure: null, gpu: null };
  const hitches = { frames: 1, spanMs: 1, p50Ms: 1, p95Ms: 1, p99Ms: 1, maxMs: 1, low1Fps: 1, overBudget: 0, hitches: [], groups: [] };
  const full: ProfileStats = { ...base, untimedPasses: 2, resolution: { width: 1, height: 1 }, device: { uploadAverageBytes: 1, uploadWorstBytes: 1, latePipelines: 1, lastLatePipeline: 'x' }, hitches };
  for (const id of ['cpu', 'gpu', 'hitch']) expect(count(none, id)).toEqual(count(full, id));
  // 아직 그리지 않았거나 힙을 알 수 없어도
  const early: ProfileStats = { ...none, jsHeap: null, renderer: null };
  const drawn: ProfileStats = { ...full, renderer: { ...base.renderer!, gpuBytes: 1, scene: { items: 1, culled: 1, pending: 1 } } };
  for (const id of ['draw', 'mem']) expect(count(early, id)).toEqual(count(drawn, id));
});

describe('설명', () => {
  it('공용 묶음·칸·줄에 모두 설명이 있다', () => {
    const groups = panelGroups({
      ...base,
      cpuSplit: { wait: work(1, 5), update: work(1, 2), send: work(2, 4), gl: work(4.2, 6) },
      sections: [{ name: 'prep', total: work(2, 3), gl: work(0, 0), wait: work(0, 0), on: true }],
      renderer: { ...base.renderer!, lines: 4, points: 4, gpuBytes: 1, scene: { items: 1, culled: 1, pending: 1 }, passes: [{ name: 'scene', calls: 1, triangles: 1 }] },
      resolution: { width: 1, height: 1 },
      device: { uploadAverageBytes: 1, uploadWorstBytes: 1, latePipelines: 1, lastLatePipeline: 'x' },
      gpuPasses: [{ name: 'scene', total: work(3, 4) }],
      untimedPasses: 1,
      hitches: { frames: 1, spanMs: 1, p50Ms: 1, p95Ms: 1, p99Ms: 1, maxMs: 1, low1Fps: 1, overBudget: 0, hitches: [], groups: [] },
    }, ['LOAD x', '  y']);
    const missing = groups.flatMap((g) => [g, ...(g.cells ?? []).map((c) => ({ ...c, title: `${g.id}.${c.name}` })), ...(g.rows ?? []).map((r) => ({ ...r, title: `${g.id}.${r.name}` }))])
      .filter((item) => !item.help)
      .map((item) => item.title);
    expect(missing).toEqual([]);
  });

  it('콘텐츠가 적은 설명을 구간·패스·묶음에 쓴다', () => {
    const stats: ProfileStats = {
      ...base,
      sections: [{ name: 'cloth', total: work(2, 3), gl: work(0, 0), wait: work(0, 0), on: true }],
      gpuPasses: [{ name: 'retro', total: work(3, 4) }],
      notes: [['CULL', 'on']],
      descriptions: new Map([['cloth', '천 계산.'], ['retro', '레트로 효과.'], ['CULL', '컬링.']]),
    };
    expect(find(stats, 'cpu').rows!.find((r) => r.name === 'cloth')!.help).toMatch(/^천 계산\. 누르면/);
    expect(find(stats, 'gpu').rows![0].help).toMatch(/^레트로 효과\./);
    expect(find(stats, 'note:CULL').help).toBe('컬링.');
  });
});

it('짧은 수: 프레임 평균이 작아도 0으로 읽히지 않고, 단위가 넘어가는 자리에서 1000k가 되지 않는다', () => {
  expect([0, 0.01, 0.27, 2, 2.04, 9.96, 59.4, 9_999, 10_000, 999_499, 999_600, 3_600_000].map(formatCount)).toEqual(['0', '<0.1', '0.3', '2', '2', '10', '59', '9999', '10k', '999k', '1.0M', '3.6M']);
});

it('시간 상태와 바이트 글', () => {
  expect([16.7, 17.5, 33.4, 34].map(timeLevel)).toEqual(['ok', 'warn', 'warn', 'bad']);
  expect([0, 2048, 4 * 1048576].map(formatBytes)).toEqual(['0 B', '2.0 KB', '4.0 MB']);
});
