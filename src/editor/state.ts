/**
 * 편집기의 순수 도우미: 주소 상태(`&edit`, `&shader=`), 색공간 바꾸기, 페이지 넘기기, 패널 폭.
 * DOM에 의존하지 않아 테스트할 수 있다.
 */

import { HOME_CONTENT_ID, contentHref } from '../lib/contentFrame';
import { isRenderMode, type RenderMode } from '../lib/editable';

/** 씬 화면의 마우스가 하는 일: 오브젝트 고르기, 지형 붓, 콘텐츠 조작 */
export type SceneTool = 'objects' | 'sculpt' | 'play';

export interface EditorUrlState {
  open: boolean;
  shader: string | null;
  /** 씬 화면의 도구 (`&mode=sculpt`, `&mode=play`). 없으면 고르기 */
  mode?: SceneTool;
  /** 고른 오브젝트 id (`&object=`) */
  object?: string;
  /** 그리는 방식 (`&view=graphics|abstract`, docs/tools/abstractView.md). 없으면 마지막에 쓴 것 */
  view?: 'graphics' | 'abstract';
  /** 렌더 모드 (`&render=lighting|wireframe|normals`, docs/tools/editor.md "렌더 모드"). 없으면 실제 화면 */
  render?: Exclude<RenderMode, 'lit'>;
}

/** 주소의 검색 문자열에서 편집기 상태를 읽는다. `&edit`는 값이 없어도 켜짐이다. */
export function readEditorState(search: string): EditorUrlState {
  const params = new URLSearchParams(search);
  const edit = params.get('edit');
  const state: EditorUrlState = { open: edit !== null && edit !== '0' && edit !== 'false', shader: params.get('shader') };
  const mode = params.get('mode');
  if (mode === 'objects' || mode === 'sculpt' || mode === 'play') state.mode = mode;
  const object = params.get('object');
  if (object) state.object = object;
  const view = params.get('view');
  if (view === 'graphics' || view === 'abstract') state.view = view;
  const render = params.get('render');
  if (isRenderMode(render) && render !== 'lit') state.render = render;
  return state;
}

/** 주소에 편집기 상태를 쓴 새 주소. 다른 검색 값과 해시는 그대로 둔다. */
export function writeEditorState(href: string, state: EditorUrlState): string {
  const url = new URL(href);
  const params = url.searchParams;
  if (state.open) params.set('edit', '');
  else params.delete('edit');
  if (state.open && state.shader) params.set('shader', state.shader);
  else params.delete('shader');
  // 고르기가 기본이라 다른 도구일 때만 적는다
  if (state.open && state.mode && state.mode !== 'objects') params.set('mode', state.mode);
  else params.delete('mode');
  if (state.open && state.object) params.set('object', state.object);
  else params.delete('object');
  // 실제 화면(`graphics`)이 기본이라 추상화일 때만 적는다
  if (state.open && state.view === 'abstract') params.set('view', 'abstract');
  else params.delete('view');
  if (state.open && state.render) params.set('render', state.render);
  else params.delete('render');
  // `edit=`보다 `edit`가 읽기 좋다.
  url.search = params.toString().replace(/(^|&)edit=(&|$)/, '$1edit$2');
  return url.toString();
}

/** 씬 메뉴의 한 줄 (패널 맨 위, docs/tools/editor.md "씬 바꾸기") */
export interface SceneChoice {
  readonly id: string;
  readonly title: string;
  /** 메인 페이지 목록에 아직 없는 콘텐츠 (메뉴에서 따로 묶는다) */
  readonly unlisted?: boolean;
}

/**
 * 씬 메뉴 목록: 메인 페이지, 메인 페이지 목록에 있는 콘텐츠(보이는 차례, 같은 제목), 목록에 없는 등록 콘텐츠(`titles`의 제목, 없으면 id).
 * 편집기는 콘텐츠를 가져오지 않으므로 등록부와 목록은 `main.ts`가 넘긴다.
 */
export function sceneChoices(ids: readonly string[], listed: readonly { title: string; open?: { content?: string } }[], titles: Readonly<Record<string, string>> = {}): SceneChoice[] {
  const known = new Set(ids);
  const shown = listed.flatMap(({ title, open }) => (open?.content && known.has(open.content) ? [{ id: open.content, title }] : []));
  const seen = new Set([HOME_CONTENT_ID, ...shown.map((scene) => scene.id)]);
  return [
    { id: HOME_CONTENT_ID, title: '메인 페이지' },
    ...shown,
    ...ids.filter((id) => !seen.has(id)).map((id) => ({ id, title: titles[id] ?? id, unlisted: true })),
  ];
}

/** 그 씬의 편집기를 여는 주소. 보던 셰이더 페이지·오브젝트는 씬마다 달라 넘기지 않는다 */
export const sceneEditHref = (pathname: string, id: string): string => `${pathname}${id === HOME_CONTENT_ID ? '?' : `${contentHref(id)}&`}edit`;

/** 편집기 시작 화면(씬 목록)의 주소 (docs/tools/editor/sceneList.md). 콘텐츠 페이지와 같은 폴더에 있다 */
export const SCENE_LIST_HREF = './editor.html';

/** 주소에서 콘텐츠 id: `?content= (옛 `?scene=`도 읽는다, `lib/contentFrame`) */
export { contentIdOf } from '../lib/contentFrame';

/** 페이지 넘기기. 끝에서 처음으로 돈다. 목록이 비면 null */
export function stepPage(ids: readonly string[], current: string | null, step: number): string | null {
  if (ids.length === 0) return null;
  const index = current === null ? -1 : ids.indexOf(current);
  if (index < 0) return ids[0];
  return ids[(((index + step) % ids.length) + ids.length) % ids.length];
}

/** 처음 보일 페이지: 주소의 페이지가 있으면 그것, 없으면 첫 페이지 */
export const initialPage = (ids: readonly string[], wanted: string | null): string | null =>
  wanted !== null && ids.includes(wanted) ? wanted : (ids[0] ?? null);

export const PANEL_WIDTH = { min: 280, default: 360, maxRatio: 0.6 } as const;

/** 접은 패널의 폭: 펴기 단추만 보이는 좁은 띠 (docs/tools/editor.md "패널 배치") */
export const COLLAPSED_PANEL_WIDTH = 40;

/** 지금 화면을 나눌 패널 폭. 접혀 있으면 좁은 띠, 아니면 고른 폭 */
export const shownPanelWidth = (width: number, collapsed: boolean): number => (collapsed ? COLLAPSED_PANEL_WIDTH : width);

export const HIERARCHY_WIDTH = { min: 160, default: 220, maxRatio: 0.3 } as const;

/** 하이라키 창의 폭을 화면 폭에 맞춰 자른다. */
export function clampHierarchyWidth(width: number, viewport: number): number {
  const max = Math.max(HIERARCHY_WIDTH.min, Math.floor(viewport * HIERARCHY_WIDTH.maxRatio));
  return Math.round(Math.min(max, Math.max(HIERARCHY_WIDTH.min, Number.isFinite(width) ? width : HIERARCHY_WIDTH.default)));
}

/** 창 하나의 고른 폭과 접힘 */
export interface PaneWidth {
  readonly width: number;
  readonly collapsed: boolean;
}

/** 화면을 나눌 두 창의 폭 (`left`는 하이라키). 합쳐 화면의 60%를 넘으면 패널을 최소 폭까지 줄여 씬 화면을 남긴다 */
export function editorWidths(panel: PaneWidth, hierarchy: PaneWidth, viewport: number): { left: number; right: number } {
  const left = shownPanelWidth(hierarchy.width, hierarchy.collapsed);
  const room = Math.max(PANEL_WIDTH.min, Math.floor(viewport * PANEL_WIDTH.maxRatio) - left);
  return { left, right: shownPanelWidth(Math.min(panel.width, room), panel.collapsed) };
}

/** 오브젝트 창이 패널 가운데에서 차지하는 몫 (나머지는 셰이더 창) */
export const SPLIT_RATIO = { min: 0.2, default: 0.4, max: 0.8 } as const;

/** 오브젝트 창의 몫을 두 창이 모두 보이는 범위로 자른다. */
export const clampSplitRatio = (ratio: number): number =>
  Number.isFinite(ratio) ? Math.min(SPLIT_RATIO.max, Math.max(SPLIT_RATIO.min, ratio)) : SPLIT_RATIO.default;

/** 패널 폭을 화면 폭에 맞춰 자른다. */
export function clampPanelWidth(width: number, viewport: number): number {
  const max = Math.max(PANEL_WIDTH.min, Math.floor(viewport * PANEL_WIDTH.maxRatio));
  if (!Number.isFinite(width)) return Math.min(PANEL_WIDTH.default, max);
  return Math.round(Math.min(max, Math.max(PANEL_WIDTH.min, width)));
}

export const linearToSrgb = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

export const srgbToLinear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

/** 색 고르기 칸에 보일 sRGB 색 (0~1) */
export const displayColor = (rgb: readonly number[], space: 'linear' | 'srgb'): number[] =>
  rgb.map((c) => (space === 'linear' ? linearToSrgb(c) : c));

/** 색 고르기 칸의 sRGB 색을 콘텐츠의 색공간으로 */
export const storedColor = (rgb: readonly number[], space: 'linear' | 'srgb'): number[] =>
  rgb.map((c) => (space === 'linear' ? srgbToLinear(c) : c));

/** 슬라이더 한 칸: 범위의 1/1000을 보기 좋은 수(1, 2, 5 × 10ⁿ)로 */
export function autoStep(min: number, max: number): number {
  const raw = (max - min) / 1000;
  if (!(raw > 0) || !Number.isFinite(raw)) return 0.001;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const unit = [1, 2, 5, 10].find((m) => m * power >= raw) ?? 10;
  return unit * power;
}

/** 하이라키에 보일 무리들. 무리는 처음 나온 차례이고, 떨어져 있어도 이름이 같으면 한데 모은다. 무리 없는 것은 이름이 빈 글이다 */
export function groupObjects<T extends { readonly group?: string }>(objects: readonly T[]): { name: string; objects: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const object of objects) {
    const name = object.group ?? '';
    const members = groups.get(name);
    if (members) members.push(object);
    else groups.set(name, [object]);
  }
  return [...groups].map(([name, members]) => ({ name, objects: members }));
}

/** 목록에서 `from` 자리의 것을 `to` 자리로 옮긴 새 목록 (자리가 틀리면 그대로) */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * `item`을 넣을 수 있는 가장 뒤 자리에 넣은 새 목록. `problem`이 모든 자리를 거절하면 `null`.
 * 스크린 패스 체인에 모듈을 더할 때 덧입히기 모듈 앞, 깊이를 읽으면 휘는 모듈 앞처럼 규칙에 맞는 자리를 찾는다.
 */
export function insertWhereValid<T>(list: readonly T[], item: T, problem: (list: readonly T[]) => string | null): T[] | null {
  for (let at = list.length; at >= 0; at--) {
    const next = [...list.slice(0, at), item, ...list.slice(at)];
    if (problem(next) === null) return next;
  }
  return null;
}

/**
 * 편집기 검색 칸의 낱말들 (docs/tools/editor/panel.md "패널 배치"). 띄어 쓴 낱말이 모두 들어 있어야 맞는다. 대소문자는 가리지 않는다
 */
export const searchTokens = (query: string): string[] =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);

/** 낱말이 모두 글(여러 조각을 이어 본다)에 들었는지. 낱말이 없으면 늘 맞다 */
export const matchesAll = (tokens: readonly string[], ...texts: readonly (string | undefined)[]): boolean => {
  if (tokens.length === 0) return true;
  const text = texts.filter(Boolean).join(' ').toLowerCase();
  return tokens.every((token) => text.includes(token));
};

