import type { PanelCell, PanelGroup, PanelRow } from './panelModel';

/** GPU 패스가 이만큼 잇달아 나와야 제 줄을 얻는다 (0.25초마다 한 번, 약 1초). 한 번 굽고 마는 패스 수십 개가 줄로 쌓이지 않게 한다 */
const STEADY_COUNT = 4;

interface GroupSlots {
  readonly cells: Map<string, PanelCell>;
  readonly rows: Map<string, PanelRow>;
  /** 아직 줄을 얻지 못한 패스가 잇달아 나온 횟수 */
  readonly streaks: Map<string, number>;
  textLines: number;
}

/**
 * 패널의 줄·칸 자리를 지킨다 (docs/lib/profiler/debugPanel.md "자리"). 읽는 동안 줄이 생겼다 사라지면 밑이 밀리므로,
 * 한 번 나온 줄과 칸은 빼지 않고 흐리게 남기고 새것은 묶음 끝에 붙인다. DOM 없음.
 */
export class PanelLayout {
  private readonly groups = new Map<string, GroupSlots>();

  /** 새 측정마다 한 번 부른다 */
  settle(groups: readonly PanelGroup[]): PanelGroup[] {
    const shown = new Set(groups.map((group) => group.id));
    for (const id of [...this.groups.keys()]) if (!shown.has(id)) this.groups.delete(id);
    return groups.map((group) => this.settleGroup(group));
  }

  private settleGroup(group: PanelGroup): PanelGroup {
    let slots = this.groups.get(group.id);
    if (!slots) this.groups.set(group.id, (slots = { cells: new Map(), rows: new Map(), streaks: new Map(), textLines: 0 }));
    const { rows, rareMs } = settleRows(slots, group.rows ?? [], group.id === 'gpu');
    const cells = settleCells(slots, group.cells ?? []).map((cell) => (cell.name === 'rare' && rareMs !== null ? { ...cell, value: `${rareMs.toFixed(1)} ms` } : cell));
    return { ...group, cells, rows, ...settleText(slots, group.text) };
  }
}

function settleCells(slots: GroupSlots, cells: readonly PanelCell[]): PanelCell[] {
  const now = new Map(cells.map((cell) => [cell.name, cell]));
  for (const cell of cells) slots.cells.set(cell.name, cell);
  return [...slots.cells.values()].map((cell) => now.get(cell.name) ?? { ...cell, value: '--', level: 'ok' });
}

/** `steadyOnly`면 꾸준한 줄만 자리를 얻고, 나머지는 시간을 더해 `rareMs`로 낸다 (잰 것이 없으면 `null`) */
function settleRows(slots: GroupSlots, rows: readonly PanelRow[], steadyOnly: boolean): { rows: PanelRow[]; rareMs: number | null } {
  // 이번 간격에 잰 프레임이 없다: 0으로 읽히지 않게 마지막 값을 흐리게 둔다
  if (rows.length === 0) return { rows: [...slots.rows.values()].map((row) => ({ ...row, idle: true })), rareMs: null };
  const now = new Map(rows.map((row) => [row.name, row]));
  for (const name of [...slots.streaks.keys()]) if (!now.has(name)) slots.streaks.delete(name);
  let rareMs = 0;
  for (const row of rows) {
    if (steadyOnly && !slots.rows.has(row.name)) {
      const streak = (slots.streaks.get(row.name) ?? 0) + 1;
      slots.streaks.set(row.name, streak);
      if (streak < STEADY_COUNT) {
        rareMs += row.ms;
        continue;
      }
      slots.streaks.delete(row.name);
    }
    slots.rows.set(row.name, row);
  }
  for (const [name, row] of slots.rows) {
    if (!now.has(name)) slots.rows.set(name, { ...row, ms: 0, average: '0.0', worst: '0.0', share: 0, idle: true });
  }
  return { rows: [...slots.rows.values()], rareMs };
}

/** 본문 글의 줄 수는 늘기만 한다 */
function settleText(slots: GroupSlots, text: string | undefined): Pick<PanelGroup, 'text'> {
  const lines = text ? text.split('\n') : [];
  slots.textLines = Math.max(slots.textLines, lines.length);
  if (slots.textLines === 0) return {};
  while (lines.length < slots.textLines) lines.push(' ');
  return { text: lines.join('\n') };
}
