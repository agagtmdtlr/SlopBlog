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

/**
 * 반 칸에 들어가는 글자 수 (이름 + 값). 반 칸은 117px이고 사이를 6px 띄우며, 10px 글자 하나는 가장 넓은 고정폭 글꼴에서 6.2px다
 * (`style.css` `.profile-cells`, `.profile-cell`). 한글처럼 넓은 글자는 둘로 센다.
 */
export const HALF_CELL_COLUMNS = 17;

/** 고정폭 글꼴에서 차지하는 칸 수 */
export function textColumns(text: string): number {
  let columns = 0;
  for (const char of text) columns += char.codePointAt(0)! >= 0x1100 ? 2 : 1;
  return columns;
}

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
  for (const cell of cells) {
    // 글이 반 칸을 넘으면 한 줄을 다 준다. 값이 다시 짧아져도 되돌리지 않아 자리가 오가지 않는다
    const wide = cell.wide || slots.cells.get(cell.name)?.wide || textColumns(cell.name) + textColumns(cell.value) > HALF_CELL_COLUMNS;
    const settled = wide ? { ...cell, wide } : cell;
    slots.cells.set(cell.name, settled);
    now.set(cell.name, settled);
  }
  return [...slots.cells.values()].map((cell) => now.get(cell.name) ?? { ...cell, value: '--', level: 'ok' });
}

/** 줄의 자리 열쇠. 콘텐츠가 구간 이름을 `send`·`other`처럼 공용 줄과 같게 지어도 서로 덮어쓰지 않게 나눈다 */
const rowKey = (row: PanelRow) => (row.section === undefined ? row.name : `section:${row.name}`);

/** `rule`이 있으면 조건을 채운 줄만 자리를 얻고, 나머지는 더해 `rare`로 낸다 (잰 것이 없으면 `null`) */
function settleRows(slots: GroupSlots, rows: readonly PanelRow[], rule: PassRule | undefined): { rows: PanelRow[]; rare: number | null } {
  // 이번 간격에 잰 프레임이 없다: 0으로 읽히지 않게 마지막 값을 흐리게 둔다
  if (rows.length === 0) return { rows: [...slots.rows.values()].map((row) => ({ ...row, idle: true })), rare: null };
  const now = new Map(rows.map((row) => [rowKey(row), row]));
  if (rule?.inRow) for (const name of [...slots.seen.keys()]) if (!now.has(name)) slots.seen.delete(name);
  let rare = 0;
  for (const row of rows) {
    const key = rowKey(row);
    if (rule && !slots.rows.has(key)) {
      const seen = (slots.seen.get(key) ?? 0) + 1;
      slots.seen.set(key, seen);
      if (seen < rule.count) {
        rare += row.amount;
        continue;
      }
      slots.seen.delete(key);
    }
    slots.rows.set(key, row);
  }
  for (const [key, row] of slots.rows) {
    if (now.has(key)) continue;
    const [average, worst] = row.zero ?? ['0.0', '0.0'];
    slots.rows.set(key, { ...row, amount: 0, average, worst, share: 0, idle: true });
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
