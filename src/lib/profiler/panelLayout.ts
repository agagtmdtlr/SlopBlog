import { formatCount, type PanelCell, type PanelGroup, type PanelRow } from './panelModel';

/** 렌더 패스가 제 줄을 얻는 조건. 한 번 굽고 마는 패스 수십 개가 줄로 쌓이지 않게 하고, 그 몫은 `rare` 칸에 더한다 */
interface PassRule {
  /** 이만큼 나와야 줄을 얻는다 (0.25초마다 한 번) */
  readonly count: number;
  /** 잇달아 나와야 하나 */
  readonly inRow: boolean;
  /** `rare` 칸의 글 */
  readonly rare: (sum: number) => string;
}

const PASS_RULES: Readonly<Record<string, PassRule>> = {
  // 약 1초 이어서 돈 패스
  gpu: { count: 4, inRow: true, rare: (ms) => `${ms.toFixed(1)} ms` },
  // 두 번째 나온 패스. 그림자 지도처럼 바뀔 때만 다시 그리는 패스도 줄을 얻는다
  draw: { count: 2, inRow: false, rare: formatCount },
};

interface GroupSlots {
  readonly cells: Map<string, PanelCell>;
  readonly rows: Map<string, PanelRow>;
  /** 아직 줄을 얻지 못한 패스가 나온 횟수 (`PassRule.inRow`면 잇달아 나온 횟수) */
  readonly seen: Map<string, number>;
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
    if (!slots) this.groups.set(group.id, (slots = { cells: new Map(), rows: new Map(), seen: new Map(), textLines: 0 }));
    const rule = PASS_RULES[group.id];
    const { rows, rare } = settleRows(slots, group.rows ?? [], rule);
    const cells = settleCells(slots, group.cells ?? []).map((cell) => (rule && cell.name === 'rare' && rare !== null ? { ...cell, value: rule.rare(rare) } : cell));
    return { ...group, cells, rows, ...settleText(slots, group.text) };
  }
}

function settleCells(slots: GroupSlots, cells: readonly PanelCell[]): PanelCell[] {
  const now = new Map(cells.map((cell) => [cell.name, cell]));
  for (const cell of cells) slots.cells.set(cell.name, cell);
  return [...slots.cells.values()].map((cell) => now.get(cell.name) ?? { ...cell, value: '--', level: 'ok' });
}

/** `rule`이 있으면 조건을 채운 줄만 자리를 얻고, 나머지는 더해 `rare`로 낸다 (잰 것이 없으면 `null`) */
function settleRows(slots: GroupSlots, rows: readonly PanelRow[], rule: PassRule | undefined): { rows: PanelRow[]; rare: number | null } {
  // 이번 간격에 잰 프레임이 없다: 0으로 읽히지 않게 마지막 값을 흐리게 둔다
  if (rows.length === 0) return { rows: [...slots.rows.values()].map((row) => ({ ...row, idle: true })), rare: null };
  const now = new Map(rows.map((row) => [row.name, row]));
  if (rule?.inRow) for (const name of [...slots.seen.keys()]) if (!now.has(name)) slots.seen.delete(name);
  let rare = 0;
  for (const row of rows) {
    if (rule && !slots.rows.has(row.name)) {
      const seen = (slots.seen.get(row.name) ?? 0) + 1;
      slots.seen.set(row.name, seen);
      if (seen < rule.count) {
        rare += row.amount;
        continue;
      }
      slots.seen.delete(row.name);
    }
    slots.rows.set(row.name, row);
  }
  for (const [name, row] of slots.rows) {
    if (now.has(name)) continue;
    const [average, worst] = row.zero ?? ['0.0', '0.0'];
    slots.rows.set(name, { ...row, amount: 0, average, worst, share: 0, idle: true });
  }
  return { rows: [...slots.rows.values()], rare };
}

/** 본문 글의 줄 수는 늘기만 한다 */
function settleText(slots: GroupSlots, text: string | undefined): Pick<PanelGroup, 'text'> {
  const lines = text ? text.split('\n') : [];
  slots.textLines = Math.max(slots.textLines, lines.length);
  if (slots.textLines === 0) return {};
  while (lines.length < slots.textLines) lines.push(' ');
  return { text: lines.join('\n') };
}
