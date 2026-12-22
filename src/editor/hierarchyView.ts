import type { EditableObject } from '../lib/editable';
import { groupObjects } from './state';

/** 하이라키 창을 담는 쪽(`index.ts`)이 할 일 */
export interface HierarchyHost {
  /** 창이 나오거나 들어갔다 */
  shown(shown: boolean): void;
  /** 창을 접거나 편다 */
  collapse(): void;
}

/** 하이라키가 부르는 일. 고른 것과 장면은 `ObjectsView`가 쥐고, 여기서는 보여 주고 누른 것을 알리기만 한다 */
export interface HierarchyActions {
  select(id: string): void;
  /** 창을 접거나 편다 */
  collapse(): void;
}

/**
 * 왼쪽 하이라키 창 (docs/tools/editor/objects.md "하이라키 창"): 씬 안의 오브젝트를 무리별로 접고 펴는 목록과 더하기·복제·지우기 줄.
 * 오브젝트 편집이 켜진 동안만 보인다.
 */
export class HierarchyView {
  readonly root = document.createElement('aside');
  readonly resizer = document.createElement('div');
  /** 오브젝트 더하기·복제·빼기 줄 (`ObjectsView`가 채운다) */
  readonly listBar = document.createElement('div');
  private readonly list = document.createElement('div');
  private readonly collapseButton = document.createElement('button');
  /** 목록 단추 (id → 단추) */
  private readonly buttons = new Map<string, HTMLButtonElement>();
  /** 무리마다 접고 펴는 함수와 그 안의 오브젝트 */
  private groups: { ids: ReadonlySet<string>; show(open: boolean): void }[] = [];
  /** 접어 둔 무리 이름. 목록을 다시 그려도 남는다 */
  private readonly closed = new Set<string>();
  private selected: string | null = null;

  constructor(private readonly actions: HierarchyActions) {
    this.root.className = 'te te-hierarchy';
    this.root.setAttribute('aria-label', '하이라키');
    this.root.hidden = true;
    this.resizer.className = 'te-resizer';
    const title = document.createElement('strong');
    title.textContent = '하이라키';
    this.collapseButton.type = 'button';
    this.collapseButton.className = 'te-collapse';
    this.collapseButton.addEventListener('click', () => this.actions.collapse());
    const bar = document.createElement('div');
    bar.className = 'te-bar';
    bar.append(title, this.collapseButton);
    this.listBar.className = 'te-actions te-object-edit';
    this.list.className = 'te-object-list';
    this.root.append(this.resizer, bar, this.listBar, this.list);
    this.setCollapsed(false);
  }

  setCollapsed(collapsed: boolean): void {
    this.root.classList.toggle('te-collapsed', collapsed);
    this.collapseButton.textContent = collapsed ? '⇥' : '⇤';
    this.collapseButton.title = collapsed ? '하이라키 펴기' : '하이라키 접기';
    this.collapseButton.setAttribute('aria-label', this.collapseButton.title);
    this.collapseButton.setAttribute('aria-expanded', String(!collapsed));
  }

  /** 목록을 다시 그린다. 비었으면 `empty`를 보인다 */
  render(objects: readonly EditableObject[], empty: string): void {
    this.list.replaceChildren();
    this.buttons.clear();
    this.groups = [];
    if (objects.length === 0) {
      const note = document.createElement('p');
      note.className = 'te-empty';
      note.textContent = empty;
      this.list.append(note);
      return;
    }
    for (const group of groupObjects(objects)) {
      const items = document.createElement('div');
      items.className = 'te-object-items';
      if (group.name) this.list.append(this.groupHead(group.name, group.objects, items));
      for (const object of group.objects) items.append(this.item(object));
      this.list.append(items);
    }
    this.mark();
  }

  /** 고른 것을 밝힌다. 새로 고른 것이면 접힌 무리를 펴고 그 줄로 넘긴다 */
  select(id: string | null): void {
    const changed = id !== this.selected;
    this.selected = id;
    this.mark();
    if (!changed || id === null) return;
    this.groups.find((group) => group.ids.has(id))?.show(true);
    this.buttons.get(id)?.scrollIntoView({ block: 'nearest' });
  }

  /** 지금 화면에 없는 오브젝트를 흐리게 막는다 (매 프레임) */
  setPresent(present: (id: string) => boolean): void {
    for (const [id, item] of this.buttons) item.disabled = !present(id);
  }

  private mark(): void {
    for (const [id, item] of this.buttons) {
      item.classList.toggle('te-on', id === this.selected);
      item.setAttribute('aria-pressed', String(id === this.selected));
    }
  }

  private item(object: EditableObject): HTMLButtonElement {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'te-object-item';
    item.textContent = object.label;
    item.title = object.id;
    item.addEventListener('click', () => this.actions.select(object.id));
    this.buttons.set(object.id, item);
    return item;
  }

  private groupHead(name: string, objects: readonly EditableObject[], items: HTMLElement): HTMLButtonElement {
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'te-section-head';
    const label = document.createElement('span');
    const count = document.createElement('span');
    count.className = 'te-section-count';
    count.textContent = String(objects.length);
    head.append(label, count);
    const show = (open: boolean) => {
      if (open) this.closed.delete(name);
      else this.closed.add(name);
      items.hidden = !open;
      label.textContent = `${open ? '▾' : '▸'} ${name}`;
      head.title = open ? '무리 접기' : '무리 펴기';
      head.setAttribute('aria-expanded', String(open));
    };
    show(!this.closed.has(name));
    head.addEventListener('click', () => show(Boolean(items.hidden)));
    this.groups.push({ ids: new Set(objects.map((object) => object.id)), show });
    return head;
  }
}
