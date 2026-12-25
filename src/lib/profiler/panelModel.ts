import { FRAME_SLACK_MS, type HitchReport } from './frameTrace';
import { type CellName, drawPassHelp, GROUP_HELP, HITCH_CAUSES_HELP, ITEM_HELP, passHelp, sectionHelp } from './panelHelp';
import type { ProfileStats } from './profiler';
import type { WorkStats } from './workWindow';

/**
 * 디버그 패널에 보일 내용을 측정 값에서 만든다 (docs/lib/profiler/debugPanel.md "묶음"). DOM 없음, 그리기는 `panelView.ts`가 한다.
 * 새 공용 지표는 `ProfileStats`에 더하고 여기 맞는 묶음에 칸이나 줄로 올린다. 씬마다 다른 값은 `profiler.note`로 적으면 제 묶음이 된다.
 */

/** 값의 상태. `ok`는 색을 넣지 않는다 */
export type Level = 'ok' | 'warn' | 'bad';

/** 이름과 값 한 쌍 (격자의 한 칸). 이름은 정해진 것만 된다. 돌 때 정해지는 이름은 `PanelRow`로 낸다 */
export interface PanelCell {
  readonly name: CellName;
  readonly value: string;
  readonly level?: Level;
  /** 한 줄을 다 쓰는 칸 (격자 두 칸). 글이 반 칸을 넘으면 `PanelLayout`이 켠다. 길 것이 뻔하면 처음부터 켜 자리가 바뀌지 않게 한다 */
  readonly wide?: boolean;
  /** 풍선에 띄울 설명 */
  readonly help?: string;
}

/** 표의 한 줄: 이름, 값 둘, 묶음에서 차지한 몫. 시간 줄은 평균·최대, `DRAW` 패스 줄은 호출·삼각형 수다 */
export interface PanelRow {
  readonly name: string;
  /** 첫 값의 반올림 전 (시간 줄은 평균 ms, `DRAW` 패스는 호출 수). 줄을 얻지 못한 패스를 `rare`에 더할 때 쓴다 */
  readonly amount: number;
  readonly average: string;
  readonly worst: string;
  /** 돌지 않은 간격에 보일 두 값. 없으면 `0.0`, `0.0` */
  readonly zero?: readonly [string, string];
  /** 묶음 전체(한 프레임 평균 시간, `DRAW`는 호출 수)에서 차지한 몫 (0~1, 줄 뒤 막대) */
  readonly share: number;
  /** WebGL 호출·대기처럼 덧붙이는 짧은 글 */
  readonly extra?: string;
  /** `profiler.time` 구간이면 켜짐 여부. 이 줄을 누르면 그 구간을 끄고 켠다 */
  readonly section?: boolean;
  /** 이번에는 재지 못했거나 돌지 않아 자리만 지키는 줄 (`panelLayout.ts`) */
  readonly idle?: boolean;
  readonly help?: string;
}

/** 접을 수 있는 묶음 하나. 접어도 `summary`는 보인다 */
export interface PanelGroup {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly level?: Level;
  /** 한 프레임 예산(33.3 ms)에서 쓴 몫 (0~1, 제목 밑 막대). 없으면 막대도 없다 */
  readonly budget?: number;
  readonly cells?: readonly PanelCell[];
  readonly rows?: readonly PanelRow[];
  /** 줄을 그대로 보일 글 */
  readonly text?: string;
  /** 늘 같은 수로 내는 글. 한 줄이 두 줄 높이를 차지하고 넘치면 자른다 */
  readonly lines?: readonly string[];
  /** 제목과 본문 글에 띄울 설명 */
  readonly help?: string;
  readonly textHelp?: string;
  /** 처음 볼 때 펼칠지 */
  readonly open: boolean;
}

/** 60fps의 한 프레임. 이 안이면 여유가 있다 */
const SMOOTH_MS = 1000 / 60;
/** 모바일 목표 30fps의 한 프레임 (2026-12-14 사용자 결정) */
const BUDGET_MS = 1000 / 30;

/** 시간 값의 상태: 60fps 안이면 `ok`, 30fps 안이면 `warn`, 넘으면 `bad` */
export function timeLevel(ms: number): Level {
  return ms <= SMOOTH_MS + FRAME_SLACK_MS ? 'ok' : ms <= BUDGET_MS + FRAME_SLACK_MS ? 'warn' : 'bad';
}

const fixed = (ms: number) => ms.toFixed(1);
const share = (part: number, whole: number) => (whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0);

/** 짧은 수: `85`, `12k`, `3.6M`. 프레임 평균이라 10보다 작으면 소수 한 자리까지 적는다 (`0.3`). 가끔 도는 것이 0으로 읽히지 않게 한다 */
export function formatCount(n: number): string {
  if (n >= 999_500) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 9_999.5) return `${(n / 1e3).toFixed(0)}k`;
  if (n >= 9.95 || n <= 0) return `${Math.round(n)}`;
  return n < 0.05 ? '<0.1' : n.toFixed(1).replace('.0', '');
}

/** 바이트: `0 B`, `12.3 KB`, `4.0 MB` */
export function formatBytes(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${Math.round(bytes)} B`;
}

/** 측정 값과 로딩 줄(`loadTrace.formatLines`)로 패널의 묶음을 보일 차례대로 낸다. 잴 수 없는 값은 `n/a`, 아직 없으면 `--` */
export function panelGroups(stats: ProfileStats, loadLines: readonly string[] = []): PanelGroup[] {
  const groups = [cpuGroup(stats), gpuGroup(stats), hitchGroup(stats.hitches ?? null)];
  groups.push(drawGroup(stats), memoryGroup(stats));
  for (const [label, text] of stats.notes ?? []) groups.push(noteGroup(label, text));
  if (loadLines.length > 0) groups.push(loadGroup(loadLines));
  return groups.map((group) => withHelp(group, stats.descriptions));
}

/** 묶음·칸·시간 줄에 설명을 붙인다. 콘텐츠가 `profiler.describe`로 적은 것이 앞선다 */
function withHelp(group: PanelGroup, described?: ReadonlyMap<string, string>): PanelGroup {
  const itemHelp = (name: string) => (ITEM_HELP as Readonly<Record<string, string>>)[`${group.id}.${name}`];
  const rowHelp = (row: PanelRow) =>
    row.section !== undefined ? sectionHelp(row.name, described?.get(row.name))
    : group.id === 'gpu' ? passHelp(row.name, described?.get(row.name))
    : group.id === 'draw' ? drawPassHelp(row.name, described?.get(row.name))
    : itemHelp(row.name);
  return {
    ...group,
    help: group.id.startsWith('note:') ? (described?.get(group.title) ?? '이 콘텐츠가 따로 적은 값입니다.') : GROUP_HELP[group.id],
    ...(group.id === 'hitch' ? { textHelp: HITCH_CAUSES_HELP } : {}),
    ...(group.cells ? { cells: group.cells.map((cell) => ({ ...cell, help: cell.help ?? itemHelp(cell.name) })) } : {}),
    ...(group.rows ? { rows: group.rows.map((row) => ({ ...row, help: rowHelp(row) })) } : {}),
  };
}

function cpuGroup(stats: ProfileStats): PanelGroup {
  const { cpu, cpuSplit: split } = stats;
  const cells: PanelCell[] = [
    { name: 'busy', value: stats.cpuBusy === null ? '--' : `${Math.round(stats.cpuBusy * 100)}%` },
    { name: 'device', value: stats.cpuPressure ?? (stats.cpuPressureSupported === false ? 'n/a' : '--'), level: stats.cpuPressure === 'critical' ? 'bad' : stats.cpuPressure === 'serious' ? 'warn' : 'ok' },
  ];
  const metered = split?.metered ?? true;
  if (split && metered) cells.push({ name: 'gl', value: `${fixed(split.gl.averageMs)} ms` });
  const whole = cpu?.averageMs ?? 0;
  const row = (name: string, work: WorkStats): PanelRow => ({
    name,
    amount: work.averageMs,
    average: fixed(work.averageMs),
    worst: fixed(work.worstMs),
    share: share(work.averageMs, whole),
  });
  const rows: PanelRow[] = [];
  if (split) {
    if (metered) rows.push(row('wait', split.wait));
    rows.push(row('upd', split.update), row('send', split.send));
  }
  // 어느 구간에도 들지 않은 시간. 구간을 달지 않은 새 일이 늘면 여기서 드러난다. 구간은 나중에 늘 수 있어 그 앞에 둔다
  if (cpu && stats.sections?.length) {
    const measured = stats.sections.reduce((sum, s) => sum + s.total.averageMs, 0);
    const other = Math.max(0, cpu.averageMs - measured);
    rows.push({ name: 'other', amount: other, average: fixed(other), worst: '', share: share(other, whole) });
  }
  for (const s of stats.sections ?? []) {
    rows.push({
      ...row(s.name, s.total),
      section: s.on,
      ...(metered ? { extra: `gl ${fixed(s.gl.averageMs)} wait ${fixed(s.wait.averageMs)}` } : {}),
    });
  }
  return { id: 'cpu', title: 'CPU', ...workSummary(cpu), cells, rows, open: true };
}

/** 제목 줄의 `3.2 ms  max 6.1`과 예산 막대 */
function workSummary(work: WorkStats | null): Pick<PanelGroup, 'summary' | 'level' | 'budget'> {
  if (!work) return { summary: '--', budget: 0 };
  return { summary: `${fixed(work.averageMs)} ms  max ${fixed(work.worstMs)}`, level: timeLevel(work.averageMs), budget: share(work.averageMs, BUDGET_MS) };
}

function gpuGroup(stats: ProfileStats): PanelGroup {
  const base = { id: 'gpu', title: 'GPU', open: true, ...gpuDetails(stats) };
  if (stats.gpuState === 'measuring') return { ...base, ...workSummary(stats.gpu) };
  if (stats.gpuState === 'estimating') {
    const est = stats.gpuEstimate;
    // 어림값은 범위라 위쪽으로 상태를 정한다
    return est
      ? { ...base, summary: `est ${fixed(est.lowMs)}-${fixed(est.highMs)} ms`, level: timeLevel(est.highMs), budget: share(est.highMs, BUDGET_MS) }
      : { ...base, summary: 'est --', budget: 0 };
  }
  return { ...base, summary: stats.gpuState === 'lost' ? 'lost' : 'n/a', ...(stats.gpuState === 'lost' ? { level: 'bad' as const } : {}) };
}

/** GPU 묶음의 칸과 패스 표: 해상도, 올린 양, 늦은 셰이더, 패스별 시간 */
function gpuDetails(stats: ProfileStats): Pick<PanelGroup, 'cells' | 'rows'> {
  const { resolution, device } = stats;
  const late = device?.latePipelines ?? null;
  const timed = stats.gpuState === 'measuring';
  // 패스 시간을 아예 잴 수 없으면 기다리는 `--`가 아니라 `n/a`
  const noTime = timed || stats.gpuState === 'lost' ? '--' : 'n/a';
  // 값이 없어도 칸을 빼지 않는다 (docs/lib/profiler/debugPanel.md "자리")
  const cells: PanelCell[] = [
    { name: 'canvas', value: resolution ? `${resolution.width}x${resolution.height}` : '--' },
    { name: 'pixels', value: resolution ? `${((resolution.width * resolution.height) / 1e6).toFixed(1)}M` : '--' },
    { name: 'upload', value: device ? formatBytes(device.uploadAverageBytes) : '--' },
    { name: 'upload max', value: device ? formatBytes(device.uploadWorstBytes) : '--' },
    // 꾸준하지 않은 패스의 합. 값은 `PanelLayout`이 채운다
    { name: 'rare', value: noTime },
    // 재지 못한 패스가 있으면 GPU 시간이 실제보다 작으므로 숨기지 않는다
    { name: 'untimed', value: timed ? `${stats.untimedPasses ?? 0} pass` : noTime, level: stats.untimedPasses ? 'bad' : 'ok' },
    { name: 'late shaders', value: late === null ? '--' : `${late}`, level: late ? 'warn' : 'ok' },
    // 파이프라인 이름표는 길어서 반 칸에 들지 않는다
    { name: 'last', value: (late && device?.lastLatePipeline) || '--', wide: true },
  ];
  const whole = stats.gpu?.averageMs ?? 0;
  const rows = (stats.gpuPasses ?? []).map(({ name, total }) => ({
    name,
    amount: total.averageMs,
    average: fixed(total.averageMs),
    worst: fixed(total.worstMs),
    share: share(total.averageMs, whole),
  }));
  return { cells, rows };
}

function hitchGroup(report: HitchReport | null): PanelGroup {
  const n = report?.hitches.length ?? 0;
  const last = report?.hitches[n - 1];
  const causes = report?.groups.slice(0, 4).map((g) => `${g.name} x${g.count} +${fixed(g.averageExcessMs)}`).join('  ');
  const lastCauses = last?.causes.slice(0, 3).map((c) => `${c.name} +${fixed(c.excessMs)}`).join('  ');
  const interval = (name: CellName, ms: number | undefined): PanelCell => (ms === undefined ? { name, value: '--' } : { name, value: fixed(ms), level: timeLevel(ms) });
  return {
    id: 'hitch',
    title: 'HITCH',
    summary: report ? `${n} in ${Math.round(report.spanMs / 1000)}s  1% low ${Math.round(report.low1Fps)} FPS` : '--',
    level: n > 0 ? 'warn' : 'ok',
    cells: [
      interval('p50', report?.p50Ms),
      interval('p95', report?.p95Ms),
      interval('p99', report?.p99Ms),
      interval('max', report?.maxMs),
      { name: '>33ms', value: report ? `${Math.round(report.overBudget * 100)}%` : '--' },
    ],
    // 튄 프레임이 있든 없든 두 줄이다
    lines: [`causes ${causes || '--'}`, last ? `last ${fixed(last.intervalMs)} ms: ${lastCauses || '?'}` : 'last --'],
    open: true,
  };
}

function drawGroup(stats: ProfileStats): PanelGroup {
  const base = { id: 'draw', title: 'DRAW', open: false };
  const r = stats.renderer;
  // 렌더러 없이 연 콘텐츠는 펼칠 것이 없다
  if (!r && stats.gpuState === 'none') return { ...base, summary: 'n/a' };
  const count = (name: CellName, n: number | undefined): PanelCell => ({ name, value: n === undefined ? '--' : formatCount(n) });
  const cells: PanelCell[] = [
    count('calls', r?.calls),
    count('inst calls', r?.instancedCalls),
    count('instances', r?.instances),
    count('vertices', r?.vertices),
    count('triangles', r?.triangles),
    count('lines', r?.lines),
    count('points', r?.points),
    // render 층 메인 카메라 목록: 넣은 그리기, 화면 밖이라 고른 것, 파이프라인을 기다린 것 (모르면 --)
    count('scene items', r?.scene?.items),
    count('culled', r?.scene?.culled),
    count('waiting', r?.scene?.pending),
    // 한 번 굽고 마는 패스의 합. 값은 `PanelLayout`이 채운다
    { name: 'rare', value: '--' },
  ];
  // 패스마다 호출·삼각형 (패스를 연 차례. 자리는 panelLayout이 지킨다). 이름이 길어 반 칸이 아니라 한 줄씩 쓴다
  const rows = (r?.passes ?? []).map((p): PanelRow => ({
    name: p.name,
    amount: p.calls,
    average: formatCount(p.calls),
    worst: `${formatCount(p.triangles)} tri`,
    zero: ['0', '0 tri'],
    share: share(p.calls, r?.calls ?? 0),
  }));
  return { ...base, summary: r ? `${formatCount(r.calls)} calls  ${formatCount(r.triangles)} tri` : '--', cells, rows };
}

function memoryGroup(stats: ProfileStats): PanelGroup {
  const { jsHeap, renderer: r } = stats;
  // 아직 그리지 않았으면 `--`, 렌더러가 없거나 바이트를 모르는 렌더러면 `n/a`
  const none = stats.gpuState === 'none' ? 'n/a' : '--';
  const js = jsHeap ? `${Math.round(jsHeap.usedMB)} MB` : 'n/a';
  const gpu = r?.gpuBytes !== undefined ? `${(r.gpuBytes / 1048576).toFixed(1)} MB` : null;
  const cells: PanelCell[] = [
    { name: 'js', value: js },
    { name: 'js limit', value: jsHeap ? `${Math.round(jsHeap.limitMB)} MB` : 'n/a' },
    { name: 'gpu', value: gpu ?? (r ? 'n/a' : none) },
    { name: 'geometry', value: r ? `${r.geometries}` : none },
    { name: 'textures', value: r ? `${r.textures}` : none },
  ];
  return { id: 'mem', title: 'MEM', summary: `JS ${js}${gpu ? `  GPU ${gpu}` : ''}`, cells, open: false };
}

/** 콘텐츠가 `profiler.note`로 적은 글: 첫 줄은 제목 옆, 나머지는 펼쳤을 때 */
function noteGroup(label: string, text: string): PanelGroup {
  const [first, ...rest] = text.split('\n');
  return { id: `note:${label}`, title: label, summary: first, ...(rest.length > 0 ? { text: rest.join('\n') } : {}), open: true };
}

/** `loadTrace.formatLines`의 첫 줄(`LOAD ready 7.50s …`)은 제목, 나머지는 펼쳤을 때 */
function loadGroup(lines: readonly string[]): PanelGroup {
  const [first, ...rest] = lines;
  return { id: 'load', title: 'LOAD', summary: first.replace(/^LOAD\s+/, ''), text: rest.map((line) => line.replace(/^ {2}/, '')).join('\n'), open: false };
}
