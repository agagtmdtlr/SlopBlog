import type { PanelCell, PanelGroup, PanelRow } from './panelModel';

/**
 * 디버그 패널의 묶음(`PanelGroup`)을 DOM으로 보인다 (docs/lib/profiler/debugPanel.md "묶음").
 * 0.25초마다 `render`를 부르므로 요소는 묶음·줄 수가 바뀔 때만 만들고, 글과 막대는 값이 달라진 것만 고친다.
 */
export interface PanelViewOptions {
  /** 사람이 접거나 편 것을 기억한 값. 모르면 `undefined` (묶음의 `open`을 따른다) */
  readonly isOpen: (id: string) => boolean | undefined;
  readonly onToggle: (id: string, open: boolean) => void;
  /** 구간 줄을 눌렀을 때 */
  readonly onSection: (name: string) => void;
}

export class PanelView {
  private readonly groups = new Map<string, GroupView>();
  private order = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly options: PanelViewOptions,
  ) {}

  render(groups: readonly PanelGroup[]): void {
    for (const group of groups) {
      let view = this.groups.get(group.id);
      if (!view) this.groups.set(group.id, (view = new GroupView(group, this.options)));
      view.render(group);
    }
    const order = groups.map((g) => g.id).join('\n');
    if (order === this.order) return;
    this.order = order;
    const shown = new Set(groups.map((g) => g.id));
    for (const id of [...this.groups.keys()]) if (!shown.has(id)) this.groups.delete(id);
    this.root.replaceChildren(...groups.map((g) => this.groups.get(g.id)!.element));
  }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent?.append(node);
  return node;
}

/** 글이 달라졌을 때만 고친다 */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function setLevel(node: HTMLElement, level: string | undefined): void {
  const value = level ?? 'ok';
  if (node.dataset.level !== value) node.dataset.level = value;
}

/** 막대 길이를 CSS 변수로 넘긴다 (0~1) */
function setBar(node: HTMLElement, value: number): void {
  const text = value.toFixed(2);
  if (node.style.getPropertyValue('--bar') !== text) node.style.setProperty('--bar', text);
}

/** 풍선 설명 (`panelTip.ts`가 읽는다) */
function setHelp(node: HTMLElement, help: string | undefined): void {
  if (node.dataset.help === help) return;
  if (help) node.dataset.help = help;
  else delete node.dataset.help;
}

/** 할 일이 없는 단추. `disabled`는 마우스 이벤트를 막아 풍선이 뜨지 않으므로 쓰지 않는다 */
function setInert(button: HTMLButtonElement, inert: boolean): void {
  if (button.getAttribute('aria-disabled') === String(inert)) return;
  button.setAttribute('aria-disabled', String(inert));
  button.tabIndex = inert ? -1 : 0;
}

class GroupView {
  readonly element = element('section', 'profile-group');
  private readonly head = element('button', 'profile-group-head', this.element);
  private readonly summary: HTMLElement;
  private readonly budget: HTMLElement;
  private readonly body = element('div', 'profile-group-body', this.element);
  private readonly cells = element('div', 'profile-cells', this.body);
  private readonly rows = element('div', 'profile-rows', this.body);
  private readonly text = element('div', 'profile-text', this.body);
  private readonly lines = element('div', 'profile-text', this.body);
  private readonly lineViews: { readonly element: HTMLElement }[] = [];
  private readonly cellViews: CellView[] = [];
  private readonly rowViews: RowView[] = [];
  private open: boolean;

  constructor(
    group: PanelGroup,
    private readonly options: PanelViewOptions,
  ) {
    this.element.dataset.group = group.id;
    this.head.type = 'button';
    setText(element('span', 'profile-group-title', this.head), group.title);
    this.summary = element('span', 'profile-group-summary', this.head);
    this.budget = element('div', 'profile-budget', this.element);
    this.head.after(this.budget);
    this.open = options.isOpen(group.id) ?? group.open;
    this.head.addEventListener('click', () => {
      if (this.head.getAttribute('aria-disabled') === 'true') return;
      this.open = !this.open;
      options.onToggle(group.id, this.open);
      this.applyOpen();
    });
    this.applyOpen();
  }

  render(group: PanelGroup): void {
    setText(this.summary, group.summary);
    setHelp(this.head, group.help);
    setHelp(this.text, group.textHelp);
    setHelp(this.lines, group.textHelp);
    setLevel(this.element, group.level);
    this.budget.hidden = group.budget === undefined;
    if (group.budget !== undefined) setBar(this.budget, group.budget);
    const cells = group.cells ?? [];
    const rows = group.rows ?? [];
    const lines = group.lines ?? [];
    // 펼칠 것이 없으면 누를 수 없는 제목만 둔다
    setInert(this.head, cells.length === 0 && rows.length === 0 && lines.length === 0 && !group.text);
    if (!this.open) return;
    fit(this.cellViews, cells.length, () => new CellView(this.cells));
    cells.forEach((cell, i) => this.cellViews[i].render(cell));
    fit(this.rowViews, rows.length, () => new RowView(this.rows, this.options.onSection));
    rows.forEach((row, i) => this.rowViews[i].render(row));
    this.cells.hidden = cells.length === 0;
    this.rows.hidden = rows.length === 0;
    this.text.hidden = !group.text;
    setText(this.text, group.text ?? '');
    fit(this.lineViews, lines.length, () => ({ element: element('div', 'profile-line', this.lines) }));
    lines.forEach((line, i) => setText(this.lineViews[i].element, line));
    this.lines.hidden = lines.length === 0;
  }

  private applyOpen(): void {
    this.head.setAttribute('aria-expanded', String(this.open));
    this.body.hidden = !this.open;
  }
}

/** 보기 수를 `count`에 맞춘다 */
function fit<T extends { readonly element: HTMLElement }>(views: T[], count: number, make: () => T): void {
  while (views.length < count) views.push(make());
  while (views.length > count) views.pop()!.element.remove();
}

class CellView {
  readonly element: HTMLElement;
  private readonly name: HTMLElement;
  private readonly value: HTMLElement;

  constructor(parent: HTMLElement) {
    this.element = element('div', 'profile-cell', parent);
    this.name = element('span', 'profile-name', this.element);
    this.value = element('span', 'profile-value', this.element);
  }

  render(cell: PanelCell): void {
    setText(this.name, cell.name);
    setText(this.value, cell.value);
    setHelp(this.element, cell.help);
    setLevel(this.element, cell.level);
    this.element.classList.toggle('is-wide', cell.wide === true);
  }
}

class RowView {
  readonly element: HTMLButtonElement;
  private readonly name: HTMLElement;
  private readonly average: HTMLElement;
  private readonly worst: HTMLElement;
  private readonly extra: HTMLElement;
  private section = '';

  constructor(parent: HTMLElement, onSection: (name: string) => void) {
    this.element = element('button', 'profile-row', parent);
    this.element.type = 'button';
    this.name = element('span', 'profile-name', this.element);
    this.average = element('span', 'profile-value', this.element);
    this.worst = element('span', 'profile-worst', this.element);
    this.extra = element('span', 'profile-extra', this.element);
    this.element.addEventListener('click', () => {
      if (this.section) onSection(this.section);
    });
  }

  render(row: PanelRow): void {
    const isSection = row.section !== undefined;
    this.section = isSection ? row.name : '';
    setInert(this.element, !isSection);
    setHelp(this.element, row.help);
    this.element.classList.toggle('is-idle', row.idle === true);
    if (isSection) this.element.setAttribute('aria-pressed', String(row.section));
    else this.element.removeAttribute('aria-pressed');
    setText(this.name, row.name);
    setText(this.average, row.average);
    setText(this.worst, row.worst);
    setText(this.extra, row.extra ?? '');
    this.extra.hidden = !row.extra;
    setBar(this.element, row.share);
  }
}
