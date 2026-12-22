/**
 * 편집기 시작 화면: 씬 목록 (docs/tools/editor/sceneList.md, 2026-12-22 사용자 결정).
 * 칸을 고르면 그 씬의 편집기를 연다. 맨 앞은 최근에 편집한 씬이고, 반영 안 한 값이 있는 씬에 표시를 단다.
 * 편집기는 콘텐츠를 모르므로 목록·제목·미리 보기는 `editorMain.ts`가 넘긴다.
 */
import { NewSceneForm } from './newScene';
import { readRecent } from './recent';
import { matchesAll, sceneEditHref, searchTokens, type SceneChoice } from './state';
import './sceneList.css';

export interface SceneCard extends SceneChoice {
  /** 콘텐츠 목록의 `updated` (`YYYY-MM-DDTHH:MM`) */
  readonly updated?: string;
  /** 미리 보기 그림을 새로 만든다. 없으면 `null` */
  readonly picture: () => HTMLElement | null;
}

/** 이어서 편집에 보일 씬 수 */
const RECENT_SHOWN = 4;
/** 반영 안 한 값 파일을 알려 주는 개발 서버 경로 (`tools/tuning/save.mjs`의 `PENDING_PATH`) */
const PENDING_URL = '/__tuning/pending';

/** 값 파일 경로들 → 그 값이 속한 씬 id. 한 단계 아래 폴더가 씬이면(`spheres/holo`, `scenes/<id>`) 그것, 아니면(`home/handheld`) 위 폴더 */
export function scenesOfFiles(files: readonly string[], ids: readonly string[]): Set<string> {
  const known = new Set(ids);
  const scenes = files.flatMap((file) => {
    const [, folder, inner] = /^src\/content\/([^/]+)\/(?:([^/]+)\/)?[^/]+$/.exec(file) ?? [];
    return [inner, folder].filter((id) => id !== undefined && known.has(id)).slice(0, 1);
  });
  return new Set(scenes);
}

/** `2026-12-22T21:35` → `12월 22일`. 올해가 아니면 해도 적는다. 읽지 못하면 빈 글 */
export function updatedLabel(updated: string | undefined, year: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(updated ?? '');
  if (!match) return '';
  const day = `${Number(match[2])}월 ${Number(match[3])}일`;
  return Number(match[1]) === year ? day : `${match[1]}년 ${day}`;
}

export interface CardBox {
  readonly left: number;
  readonly top: number;
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** 화살표 키로 갈 칸. 좌우는 앞뒤 칸, 위아래는 가장 가까운 줄에서 가로로 가장 가까운 칸. 갈 곳이 없으면 그대로 */
export function nextCard(boxes: readonly CardBox[], from: number, key: string): number {
  const [dx, dy] = ARROWS[key] ?? [0, 0];
  if (dx !== 0) return Math.min(boxes.length - 1, Math.max(0, from + dx));
  const here = boxes[from];
  const beyond = boxes.map((box, index) => ({ index, down: (box.top - here.top) * dy, across: Math.abs(box.left - here.left) })).filter(({ down }) => down > 1);
  if (dy === 0 || beyond.length === 0) return from;
  const row = Math.min(...beyond.map(({ down }) => down));
  return beyond.filter(({ down }) => down - row < 1).reduce((best, box) => (box.across < best.across ? box : best)).index;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

const hrefOf = (id: string) => sceneEditHref('./', id);

/** `root`에 씬 목록을 그린다 */
export function showSceneList(root: HTMLElement, scenes: readonly SceneCard[]): void {
  const search = el('input', 'sl-search');
  search.type = 'search';
  search.placeholder = '씬 찾기 ( / )';
  search.setAttribute('aria-label', '씬 찾기');
  const form = new NewSceneForm(
    scenes.map((scene) => scene.id),
    (id) => location.assign(hrefOf(id)),
  );
  const add = el('button', 'sl-add', '＋ 새 씬');
  add.type = 'button';
  add.addEventListener('click', () => (form.isOpen ? form.close() : form.open()));
  const head = el('header', 'sl-head');
  head.append(el('h1', '', 'GameBlog 편집'), search, add);
  const lists = el('div', 'sl-lists');
  const empty = el('p', 'sl-empty', '맞는 씬이 없습니다');
  root.replaceChildren(head, form.root, lists, empty);

  let pending: ReadonlySet<string> = new Set();
  const markPending = () => {
    for (const badge of lists.querySelectorAll<HTMLElement>('.sl-pending')) badge.hidden = !pending.has(badge.dataset.scene ?? '');
  };

  const card = (scene: SceneCard) => {
    const link = el('a', 'sl-card');
    link.href = hrefOf(scene.id);
    link.dataset.scene = scene.id;
    const picture = el('span', 'sl-picture');
    const blank = () => picture.replaceChildren(el('span', 'sl-blank', scene.title.slice(0, 1)));
    const drawn = scene.picture();
    if (drawn) {
      drawn.addEventListener('error', blank);
      picture.append(drawn);
    } else blank();
    const badge = el('span', 'sl-pending', '반영 대기');
    badge.dataset.scene = scene.id;
    badge.title = '저장했지만 main에 반영하지 않은 값이 있다. 씬을 열어 "main에 반영"을 누른다';
    const updated = updatedLabel(scene.updated, new Date().getFullYear());
    const note = el('span', 'sl-note', updated && `${updated} 고침`);
    link.append(picture, el('span', 'sl-title', scene.title), note, badge);
    return link;
  };

  const render = () => {
    const tokens = searchTokens(search.value);
    const found = scenes.filter((scene) => matchesAll(tokens, scene.title, scene.id));
    // 찾는 동안에는 같은 씬이 두 번 나오지 않게 이어서 편집을 뺀다. 지워진 씬의 기록은 목록에 없어 빠진다
    const recent = tokens.length > 0 ? [] : readRecent().flatMap((id) => scenes.find((scene) => scene.id === id) ?? []);
    const sections: [string, string, readonly SceneCard[]][] = [
      ['이어서 편집', 'sl-section sl-recent', recent.slice(0, RECENT_SHOWN)],
      ['메인 페이지와 목록의 콘텐츠', 'sl-section', found.filter((scene) => !scene.unlisted)],
      ['메인 페이지 목록에 없음', 'sl-section', found.filter((scene) => scene.unlisted)],
    ];
    lists.replaceChildren(
      ...sections
        .filter(([, , items]) => items.length > 0)
        .map(([title, className, items]) => {
          const section = el('section', className);
          const grid = el('div', 'sl-grid');
          grid.append(...items.map(card));
          section.append(el('h2', '', title), grid);
          return section;
        }),
    );
    empty.hidden = found.length > 0;
    markPending();
  };

  const refreshPending = async () => {
    try {
      const response = await fetch(PENDING_URL, { cache: 'no-store' });
      if (!response.ok) return;
      const { files } = (await response.json()) as { files: string[] };
      pending = scenesOfFiles(
        files,
        scenes.map((scene) => scene.id),
      );
      markPending();
    } catch {
      // 개발 서버가 꺼졌거나 git을 못 읽으면 표시 없이 쓴다.
    }
  };

  const cards = () => [...lists.querySelectorAll<HTMLAnchorElement>('.sl-card')];
  search.addEventListener('input', render);
  search.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const [first] = cards();
    if (event.key === 'Enter') first?.click();
    else if (event.key === 'ArrowDown') first?.focus();
    else return;
    event.preventDefault();
  });
  lists.addEventListener('keydown', (event) => {
    if (!(event.key in ARROWS) || event.ctrlKey || event.metaKey || event.altKey) return;
    const all = cards();
    const from = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (from < 0) return;
    event.preventDefault();
    all[nextCard(all.map((item) => item.getBoundingClientRect()), from, event.key)].focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    search.focus();
  });
  // 뒤로 가기로 돌아와 멈춰 둔 화면이 다시 나오면 최근 씬과 반영 대기를 새로 본다
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    render();
    void refreshPending();
  });

  render();
  // 이어서 편집할 씬에 포커스를 두어 Enter 한 번으로 연다
  cards()[0]?.focus({ preventScroll: true });
  void refreshPending();
}
