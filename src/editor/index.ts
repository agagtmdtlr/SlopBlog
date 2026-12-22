/**
 * 셰이더 편집기 (docs/tools/editor.md "편집기 쓰는 법").
 * 가운데에는 콘텐츠가 그대로 돌고, 오른쪽 패널에 셰이더 페이지를 한 장씩 보여 준다. 오브젝트 탭에서는 왼쪽에 하이라키 창이 나온다.
 * 콘텐츠 위쪽의 설정 버튼(⚙), 주소의 `&edit`, `` ` `` 키로 열고 닫는다. 개발 서버에만 붙고(2026-12-04 사용자 결정,
 * 배포 빌드는 `main.ts`가 불러오지 않는다), 값은 콘텐츠 폴더의 `tuning.json` 파일에 저장한다.
 * 패널(`panel.ts`, lil-gui 포함)은 처음 열 때 내려받는다.
 *
 * 콘텐츠 화면은 실제 화면(그래픽스)과 단색 화면(추상화, `layout/`)을 오간다 (docs/tools/abstractView.md). 추상화 화면은 `main.ts`가 넣어 준다.
 *
 * 편집기는 콘텐츠를 모르고 공용 튜닝 등록부(`lib/tuning/`)만 본다. 콘텐츠 id는 주소의 `?content=`이고,
 * 메인 페이지는 `home`을 넘긴다 (게임기 보기를 그릴 때 튜닝이 등록된다).
 */
import { isInContentFrame } from '../lib/contentFrame';
import { lookValuesOf, withoutLookValues } from '../lib/lookPanel/overrides';
import { storageKey } from '../lib/storage/namespace';
import { findEditScene, onEditScenesChanged, setEditorOpen, type PlaceTool } from '../lib/editable';
import { OriginGrid } from '../lib/editable/gpu/originGrid';
import type { RenderContext } from '../lib/render';
import { findTuning, onTuningsChanged } from '../lib/tuning';
import type { EditorPanel, EditorView } from './panel';
import { rememberScene } from './recent';
import { SCENE_LIST_HREF, clampHierarchyWidth, clampPanelWidth, contentIdOf, editorWidths, readEditorState, sceneEditHref, writeEditorState, type EditorUrlState, type SceneChoice } from './state';
import './editor.css';

const WIDTH_KEY = storageKey('gameblog.tuningEditor.width');
/** 패널을 접어 두었는지 (이 브라우저에 기억) */
const COLLAPSED_KEY = storageKey('gameblog.tuningEditor.collapsed');
/** 하이라키 창의 폭과 접힘 (이 브라우저에 기억) */
const HIERARCHY_WIDTH_KEY = storageKey('gameblog.tuningEditor.hierarchyWidth');
const HIERARCHY_COLLAPSED_KEY = storageKey('gameblog.tuningEditor.hierarchyCollapsed');
/** 마지막에 쓴 그리는 방식 (그래픽스·추상화) */
const VIEW_KEY = storageKey('gameblog.tuningEditor.view');
/** 원점 그리드를 껐는지 (이 브라우저에 기억, 처음에는 켜져 있다) */
const GRID_KEY = storageKey('gameblog.tuningEditor.grid');
const TOGGLE_KEY = 'Backquote';
const PAGE_KEYS: Record<string, number> = { BracketLeft: -1, BracketRight: 1, PageUp: -1, PageDown: 1 };

/** 설정 버튼의 톱니 그림 */
const GEAR_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="12" cy="12" r="3.2"/>' +
  '<path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>' +
  '<circle cx="12" cy="12" r="6.6"/></svg>';

const PLACE_KEYS: Readonly<Record<string, PlaceTool>> = { KeyW: 'move', KeyE: 'turn', KeyR: 'scale' };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** 실행 취소(-1)·다시 하기(1) 단축키인지. 글 입력칸에서는 브라우저의 실행 취소에 맡긴다. */
function undoKey(event: KeyboardEvent): -1 | 1 | 0 {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return 0;
  if (event.code === 'KeyZ') return event.shiftKey ? 1 : -1;
  if (event.code === 'KeyY' && !event.shiftKey) return 1;
  return 0;
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장소를 못 쓰면 다음에 기본값으로 연다.
  }
}

/** 추상화 화면 (`src/layout/index.ts`). 만든 뒤에는 숨기기만 해서 다시 켤 때 바로 나온다 */
export interface AbstractScreen {
  show(): void;
  hide(): void;
  /** 이 화면을 그리는 창구 (원점 그리드를 더한다) */
  readonly render: RenderContext;
}

export interface EditorOptions {
  /** 추상화 화면을 만든다 (처음 켤 때 한 번). 없는 콘텐츠면 전환 단추를 숨긴다 */
  readonly abstract?: () => Promise<AbstractScreen>;
  /** 패널 맨 위 씬 메뉴에 보일 콘텐츠. 없으면 메뉴를 숨긴다 */
  readonly scenes?: readonly SceneChoice[];
  /** 콘텐츠를 그리는 창구 (원점 그리드를 더한다). 없거나 `null`이면 그리드 단추를 숨긴다 */
  readonly render?: () => RenderContext | null;
}

/** 편집기를 설치한다. 주소에 `&edit`가 있으면 바로 연다. `contentId`를 안 주면 주소에서 읽는다. */
export function installEditor(contentId: string | null = contentIdOf(location.search), options: EditorOptions = {}): void {
  let panel: EditorPanel | null = null;
  let width = clampPanelWidth(Number(readStored(WIDTH_KEY) ?? NaN), window.innerWidth);
  /** 패널을 좁은 띠로 접었는지. 접어도 패널은 열려 있고 값·단축키는 그대로다 */
  let collapsed = readStored(COLLAPSED_KEY) === '1';
  let hierarchyWidth = clampHierarchyWidth(Number(readStored(HIERARCHY_WIDTH_KEY) ?? NaN), window.innerWidth);
  let hierarchyCollapsed = readStored(HIERARCHY_COLLAPSED_KEY) === '1';
  /** 하이라키 창이 나와 있는지 (오브젝트 편집이 켜진 동안) */
  let hierarchyShown = false;
  let stopRegistry: (() => void) | null = null;
  let stopScenes: (() => void) | null = null;
  /** 패널에서 누른 채 끄는 중인지 (끄는 동안 엔진의 마우스 시점 돌리기를 막는다) */
  let dragging = false;
  /** 닫을 때 보던 페이지. ` 키로 다시 열면 그 페이지부터 */
  let lastPage: string | null = null;
  /** 패널 모듈을 내려받는 중 */
  let opening = false;
  /** 바라는 그리는 방식. 편집기를 닫았다 열어도 남는다 */
  let view: EditorView = options.abstract && readStored(VIEW_KEY) === 'abstract' ? 'abstract' : 'graphics';
  let screen: Promise<AbstractScreen> | null = null;
  /** 화면에 나와 있는 추상화 화면 */
  let shown: AbstractScreen | null = null;

  const originGrid = new OriginGrid();
  let gridOn = readStored(GRID_KEY) !== '0';
  let gridPaused = false;

  /** 지금 보이는 화면(콘텐츠나 추상화)에 원점 그리드를 맞춘다. 패널이 닫혀 있으면 걷는다 */
  const applyGrid = () => {
    const render = panel ? (shown?.render ?? options.render?.() ?? null) : null;
    // 책상처럼 기울어진 장면은 자유 카메라가 위로 삼는 쪽을 평면의 위로 쓴다
    const up = contentId ? findEditScene(contentId)?.camera?.up?.([0, 0, 0]) : undefined;
    originGrid.show(gridOn && !gridPaused ? render : null, up);
    panel?.viewBar.setGrid(render ? gridOn : null);
  };
  const grid = {
    toggle: () => {
      gridOn = !gridOn;
      store(GRID_KEY, gridOn ? '1' : '0');
      applyGrid();
    },
    pause: (paused: boolean) => {
      gridPaused = paused;
      applyGrid();
    },
  };

  /** 바라는 방식(`view`)으로 화면을 맞춘다. 패널이 닫혀 있으면 늘 실제 화면이다 */
  const applyView = async () => {
    if (!panel || view === 'graphics' || !options.abstract) {
      shown?.hide();
      shown = null;
      panel?.setView('graphics');
      applyGrid();
      return;
    }
    if (shown) {
      panel.setView('abstract');
      return;
    }
    panel.setView('abstract', true);
    panel.setStatus('추상화 화면을 여는 중…');
    try {
      screen ??= options.abstract();
      const ready = await screen;
      // 만드는 동안 편집기를 닫았거나, 닫았다 열어 먼저 나왔을 수 있다
      if (!panel || shown || view !== 'abstract') return;
      ready.show();
      shown = ready;
      applyGrid();
      panel.setView('abstract');
      panel.setStatus('');
    } catch (error) {
      screen = null;
      view = 'graphics';
      panel?.setView('graphics');
      panel?.setStatus(`추상화 화면을 열지 못했다: ${(error as Error).message}`, true);
      applyGrid();
      updateUrl();
    }
  };
  const chooseView = (next: EditorView) => {
    if (next === view) return;
    view = next;
    store(VIEW_KEY, next);
    updateUrl();
    void applyView();
  };
  // 씬은 페이지를 새로 열어 바꾼다 (실행 틀은 한 페이지에 콘텐츠 하나). 메인 페이지가 띄운 틀 안이면 틀이 아니라 바깥 페이지를 옮긴다
  const goTo = (href: string) => {
    const target = isInContentFrame() ? window.parent : window;
    target.location.assign(new URL(href, location.href));
  };
  const goToScene = (id: string) => goTo(sceneEditHref(location.pathname, id));
  const goToList = () => goTo(SCENE_LIST_HREF);
  const launcher = createLauncher(() => (panel ? close() : void open(lastPage)));

  const updateUrl = () => {
    const state: EditorUrlState = { open: panel !== null, shader: panel?.page ?? null };
    if (panel?.mode === 'objects' || panel?.mode === 'split' || panel?.mode === 'sculpt') state.mode = panel.mode;
    if (panel?.object) state.object = panel.object;
    state.view = view;
    if (panel && panel.render !== 'lit') state.render = panel.render;
    history.replaceState(history.state, '', writeEditorState(location.href, state));
  };

  const applyWidth = () => {
    const { left, right } = editorWidths({ width, collapsed }, hierarchyShown ? { width: hierarchyWidth, collapsed: hierarchyCollapsed } : null, window.innerWidth);
    document.documentElement.style.setProperty('--te-width', `${right}px`);
    document.documentElement.style.setProperty('--te-left', `${left}px`);
  };

  /** 패널을 접거나 편다 (위 줄의 ⇥ 단추, Shift+`). 화면 크기가 바뀌므로 콘텐츠에 알린다 */
  const toggleCollapsed = () => {
    if (!panel) return;
    collapsed = !collapsed;
    store(COLLAPSED_KEY, collapsed ? '1' : '0');
    panel.setCollapsed(collapsed);
    applyWidth();
    window.dispatchEvent(new Event('resize'));
  };

  /** 하이라키 창이 나오고 들어가거나 접히면 콘텐츠 화면의 왼쪽 끝이 바뀐다 */
  const hierarchy = {
    shown: (shown: boolean) => {
      hierarchyShown = shown;
      applyWidth();
      window.dispatchEvent(new Event('resize'));
    },
    collapse: () => {
      hierarchyCollapsed = !hierarchyCollapsed;
      store(HIERARCHY_COLLAPSED_KEY, hierarchyCollapsed ? '1' : '0');
      panel?.hierarchy.setCollapsed(hierarchyCollapsed);
      applyWidth();
      window.dispatchEvent(new Event('resize'));
    },
  };

  const open = async (wantedPage: string | null, initial: Pick<EditorUrlState, 'mode' | 'object' | 'render'> & { look?: string | null } = {}) => {
    if (panel || opening) return;
    opening = true;
    const { EditorPanel } = await import('./panel').finally(() => (opening = false));
    if (panel) return;
    panel = new EditorPanel(contentId, () => updateUrl(), options.abstract ? chooseView : null, options.scenes ?? [], goToScene, toggleCollapsed, goToList, hierarchy, grid);
    if (contentId) rememberScene(contentId);
    panel.setCollapsed(collapsed);
    launcher.setAttribute('aria-pressed', 'true');
    panel.hierarchy.setCollapsed(hierarchyCollapsed);
    // 설정 단추는 편집하는 동안 보기 막대 끝에 붙는다
    panel.viewBar.root.append(launcher);
    const surfaces = [panel.root, panel.hierarchy.root, panel.viewBar.root];
    // 패널 안의 입력이 게임(창·문서에 건 키·마우스 듣기)으로 가지 않게 막는다.
    for (const surface of surfaces) {
      for (const type of ['keydown', 'keyup', 'wheel', 'mousemove', 'pointerdown', 'click', 'contextmenu']) {
        surface.addEventListener(type, (event) => {
          if (type === 'keydown') onPanelKey(event as KeyboardEvent);
          if (type === 'pointerdown') dragging = true;
          event.stopPropagation();
        });
      }
    }
    setupResizer(panel.root.querySelector('.te-resizer') as HTMLElement, {
      drag: (x) => !collapsed && (width = clampPanelWidth(window.innerWidth - x, window.innerWidth)),
      done: () => store(WIDTH_KEY, String(width)),
    });
    setupResizer(panel.hierarchy.resizer, {
      drag: (x) => !hierarchyCollapsed && (hierarchyWidth = clampHierarchyWidth(x, window.innerWidth)),
      done: () => store(HIERARCHY_WIDTH_KEY, String(hierarchyWidth)),
    });
    document.body.append(...surfaces);
    document.documentElement.classList.add('is-editing');
    // 콘텐츠가 숨긴 마우스(엔진의 포인터 잠금)를 풀어 패널과 화면을 누를 수 있게 한다.
    setEditorOpen(true);
    applyWidth();
    if (initial.look) panel.receiveLook(initial.look);
    panel.attach(contentId ? (findTuning(contentId) ?? null) : null, wantedPage);
    panel.start();
    stopRegistry = onTuningsChanged(() => {
      if (panel && contentId) panel.attach(findTuning(contentId) ?? null, panel.page);
    });
    // 오브젝트 모드: 콘텐츠가 올린 편집 장면 (메인 페이지는 보기를 바꾸면 내려가고 다시 올라온다)
    panel.attachScene(contentId ? (findEditScene(contentId) ?? null) : null, initial.object ?? null);
    if (initial.mode) panel.setMode(initial.mode);
    else panel.restoreMode();
    if (initial.render) panel.setRenderMode(initial.render);
    stopScenes = onEditScenesChanged(() => {
      if (panel && contentId) panel.attachScene(findEditScene(contentId) ?? null);
      applyGrid();
    });
    updateUrl();
    window.dispatchEvent(new Event('resize'));
    void applyView();
  };

  const close = () => {
    if (!panel) return;
    stopRegistry?.();
    stopRegistry = null;
    stopScenes?.();
    stopScenes = null;
    lastPage = panel.page;
    document.body.append(launcher);
    panel.dispose();
    panel = null;
    void applyView();
    launcher.setAttribute('aria-pressed', 'false');
    document.documentElement.classList.remove('is-editing');
    setEditorOpen(false);
    updateUrl();
    window.dispatchEvent(new Event('resize'));
  };

  /** 편집기 단축키 (패널 안팎 공통). 처리했으면 `true` */
  const editorKey = (event: KeyboardEvent): boolean => {
    if (!panel) return false;
    const undo = undoKey(event);
    if (undo) {
      event.preventDefault();
      if (undo < 0) panel.undo();
      else panel.redo();
      return true;
    }
    // Ctrl+S (맥은 Cmd+S): 저장 단추와 같다. 자동 저장이 없으므로 입력 칸에 있어도 받는다 (docs/tools/editor/decisions.md D16)
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === 'KeyS') {
      event.preventDefault();
      if (!event.repeat) void panel.save();
      return true;
    }
    // `/`: 셰이더·소리 탭의 검색 칸으로 (docs/tools/editor/panel.md "패널 배치")
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target) && panel.focusSearch()) {
      event.preventDefault();
      return true;
    }
    if (event.code === 'Escape' && !isTyping(event.target) && panel.clearSelection()) {
      event.preventDefault();
      return true;
    }
    // 오브젝트 모드의 카메라: F 고른 것 보기, 자유 카메라 날기 (오른쪽 버튼을 누른 채 WASD·Q·E)
    if (!isTyping(event.target) && panel.cameraKey(event, true)) {
      event.preventDefault();
      return true;
    }
    // 오브젝트 모드의 복제(Ctrl+D)·지우기(Delete): 오브젝트를 더하고 빼는 장면(편집기에서 만든 씬)에서만
    if (!isTyping(event.target) && !event.altKey && !event.repeat) {
      const copy = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyD';
      const remove = !event.ctrlKey && !event.metaKey && (event.code === 'Delete' || event.code === 'Backspace');
      if ((copy || remove) && panel.editObject(copy ? 'duplicate' : 'remove')) {
        event.preventDefault();
        return true;
      }
    }
    // 오브젝트 모드의 끌기 도구: W 옮기기, E 돌리기, R 크기 (콘텐츠의 WASD로 가지 않는다)
    const tool = PLACE_KEYS[event.code];
    if (tool && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target) && panel.setPlaceTool(tool)) {
      event.preventDefault();
      return true;
    }
    return false;
  };

  const onPanelKey = (event: KeyboardEvent) => {
    if (editorKey(event)) return;
    if (event.code === TOGGLE_KEY && !isTyping(event.target)) {
      event.preventDefault();
      if (event.shiftKey) toggleCollapsed();
      else close();
      return;
    }
    const step = PAGE_KEYS[event.code];
    if (step !== undefined && !isTyping(event.target)) {
      event.preventDefault();
      panel?.step(step);
    }
  };

  /** 창 가장자리 끌기. `drag`는 마우스의 가로 자리로 폭을 바꾸고, `done`은 놓을 때 기억한다 */
  const setupResizer = (handle: HTMLElement, { drag, done }: { drag(x: number): void; done(): void }) => {
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const move = (e: PointerEvent) => {
        drag(e.clientX);
        applyWidth();
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        done();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
  };

  window.addEventListener(
    'keydown',
    (event) => {
      // 콘텐츠가 같은 키(Esc는 일시 정지)를 받기 전에 편집기가 먼저 받는다.
      if (editorKey(event)) event.stopImmediatePropagation();
    },
    true,
  );
  // 자유 카메라 날기 키를 뗀다 (누를 때 받은 키는 콘텐츠로 보내지 않는다)
  window.addEventListener(
    'keyup',
    (event) => {
      if (panel?.cameraKey(event, false)) event.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener('keydown', (event) => {
    if (event.code !== TOGGLE_KEY || isTyping(event.target) || event.repeat) return;
    // Shift+`는 패널을 닫지 않고 접거나 편다
    if (panel && event.shiftKey) toggleCollapsed();
    else if (panel) close();
    else void open(lastPage);
  });
  // 패널에서 누른 채 밖으로 끌어도 엔진이 마우스 끌기를 시점 돌리기로 받지 않게 한다 (lil-gui는 pointermove를 쓴다).
  window.addEventListener('mousemove', (event) => dragging && event.stopPropagation(), true);
  window.addEventListener('pointerup', () => (dragging = false), true);
  window.addEventListener('resize', () => {
    width = clampPanelWidth(width, window.innerWidth);
    hierarchyWidth = clampHierarchyWidth(hierarchyWidth, window.innerWidth);
    applyWidth();
  });

  // 설정 버튼은 셰이더 페이지가 있는 콘텐츠에만 보인다 (2048처럼 없으면 숨김). 튜닝이 늦게 등록돼도 따라간다.
  const showLauncher = () => (launcher.hidden = !(contentId && findTuning(contentId)));
  showLauncher();
  onTuningsChanged(showLauncher);
  document.body.append(launcher);

  const state = readEditorState(location.search);
  if (state.view && options.abstract) view = state.view;
  // 배포 사이트 룩 패널의 "편집기로 보내기"가 넘긴 룩 값 (docs/tools/lookPanel.md): 한 번 넣고 주소에서 지운다
  const look = lookValuesOf(location.search);
  if (look) history.replaceState(history.state, '', withoutLookValues(location.href));
  if (state.open) void open(state.shader, { mode: state.mode, object: state.object, render: state.render, look });
}

/** 콘텐츠 위쪽의 설정 버튼(⚙). 누르면 편집기를 열고 닫는다. */
function createLauncher(onClick: () => void): HTMLButtonElement {
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'te-launch';
  launcher.title = '설정 (` 키)';
  launcher.setAttribute('aria-label', '설정');
  launcher.setAttribute('aria-pressed', 'false');
  launcher.innerHTML = GEAR_ICON;
  launcher.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  // 누르는 것이 게임 조작(끌기·시점 돌리기)으로 가지 않게 한다.
  for (const type of ['pointerdown', 'mousedown']) launcher.addEventListener(type, (event) => event.stopPropagation());
  return launcher;
}
