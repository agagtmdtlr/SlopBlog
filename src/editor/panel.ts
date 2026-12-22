import { GUI } from 'lil-gui';
import { assetEntryOf, findAssetUrl } from '../lib/assets/assetUrl';
import {
  applyOf,
  groupPages,
  listProblem,
  sectionOf,
  onSoundPreviewsChanged,
  soundPreviewsOf,
  type ListParam,
  type Param,
  type SoundPreview,
  type Tuning,
  type TuningFile,
  type Value,
} from '../lib/tuning';
import { renderModePages, type EditAction, type EditRenderModes, type EditScene, type PlaceTool, type RenderMode } from '../lib/editable';
import { applyLookValues, parseLookCopy } from '../lib/lookPanel/overrides';
import { storageKey } from '../lib/storage/namespace';
import { AssetSection, putLocalAsset } from './assetsSection';
import { NewSceneForm } from './newScene';
import type { HierarchyHost, HierarchyView } from './hierarchyView';
import { ObjectsView } from './objectsView';
import { SculptView } from './sculptView';
import { UndoHistory, type UndoChange } from './undo';
import { ViewBar } from './viewBar';
import { autoStep, clampSplitRatio, displayColor, initialPage, insertWhereValid, matchesAll, moveItem, searchTokens, SPLIT_RATIO, stepPage, storedColor, type SceneChoice } from './state';
import {
  applySnapshot,
  coverCrop,
  DEFAULT_SHOT,
  FLASH_COLOR,
  flashableColors,
  openInEditorUrl,
  previewImageOf,
  readPresets,
  savedSnapshot,
  shotName,
  sourcePath,
  writePresets,
  type KeyValueStore,
} from './tools';

/** 편집기가 쓰는 lil-gui 칸의 기능만 (lil-gui 타입은 값 종류마다 달라 한데 다루기 어렵다) */
interface Ctl {
  onChange(callback: () => void): unknown;
  onFinishChange(callback: () => void): unknown;
  updateDisplay(): unknown;
  name(name: string): unknown;
  domElement: HTMLElement;
}

interface LooseGui {
  add(object: object, property: string, ...rest: unknown[]): Ctl;
  addColor(object: object, property: string): Ctl;
}

const loose = (gui: GUI): LooseGui => gui as unknown as LooseGui;

/** "저장된 값"(콘텐츠의 tuning.json)을 이르는 말 */
const SAVED = '저장된 값';

const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** 깜빡이기 한 번의 길이 (ms) */
const FLASH_MS = 180;

const SAVE_URL = '/__tuning/save';
const INFO_URL = '/__tuning/info';
const PENDING_URL = '/__tuning/pending';
const PUBLISH_URL = '/__tuning/publish';
const SYNC_URL = '/__tuning/sync';
/** 소리 값을 고치다 이만큼(ms) 멈추면 들려준다 */
const AUTO_PLAY_MS = 180;
/** 열려 있는 동안 main이 움직였는지 보는 간격 */
const MAIN_CHECK_MS = 60_000;
/** 폴더를 최신으로 맞춘 뒤 다시 불러온 화면에 보일 말 */
const NOTICE_KEY = storageKey('gameblog.tuningEditor.notice');

/** 같은 값이 main에서도 다르게 바뀌어 골라야 하는 것 (tools/tuning/publish.mjs) */
interface ValueConflict {
  file: string;
  path: string;
  mine: unknown;
  theirs: unknown;
}
/** 고른 쪽: 파일 → 값 경로 → 고른 것. `theirs`는 고를 때 본 main 값이다 (그사이 또 바뀌면 다시 묻는다) */
type ValueChoices = Record<string, Record<string, { take: 'mine' | 'theirs'; theirs: unknown }>>;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className: string, text: string, title: string, onClick: () => void): HTMLButtonElement => {
  const node = el('button', className, text);
  node.type = 'button';
  node.title = title;
  node.addEventListener('click', onClick);
  return node;
};

/** 편집기 모드: 셰이더 값(지금까지의 패널), 오브젝트 고르기, 소리, 지형 붓 (docs/tools/editor.md) */
export type EditorMode = 'split' | 'shader' | 'objects' | 'sound' | 'sculpt';
/** 셰이더 페이지를 넘기지 않는 모드 (오브젝트·지형) */
/** 마지막에 고른 탭이 함께 탭이었는지 (이 브라우저에 기억) */
const SPLIT_KEY = storageKey('gameblog.tuningEditor.split');
/** 함께 탭에서 위 칸의 몫 (이 브라우저에 기억) */
const SPLIT_RATIO_KEY = storageKey('gameblog.tuningEditor.splitRatio');

const isPageless = (mode: EditorMode) => mode === 'objects' || mode === 'sculpt';

/**
 * 왼쪽 화면을 어떻게 그려 볼지 (docs/tools/abstractView.md, 2026-12-15 사용자 결정으로 배치 앱을 합침).
 * `graphics`는 콘텐츠의 실제 화면, `abstract`는 빛·재질 없이 단색과 외곽선으로 그린 화면. 고칠 수 있는 값은 둘이 같다.
 */
export type EditorView = 'graphics' | 'abstract';

const copyValue = (value: Value): Value => (Array.isArray(value) ? ([...value] as Value) : value);

/** 화면에 그린 값 하나: 패널 값(sRGB 색 등)과 튜닝 값 사이를 옮긴다. */
interface Row {
  /** 값이 든 페이지 (행마다 자기 페이지를 안다) */
  page: string;
  key: string;
  param: Param;
  /** 행의 DOM (바뀐 값 표시와 되돌리기 단추를 붙인다) */
  element: HTMLElement;
  /** 검색으로 숨길 때 숨기는 DOM (없으면 `element`, 목록 값은 목록 전체) */
  box?: HTMLElement;
  /** 튜닝 값을 패널에 다시 그린다. */
  refresh(): void;
}

/** 원점 그리드를 다루는 창구 (`index.ts`) */
export interface GridHost {
  toggle(): void;
  pause(paused: boolean): void;
}

/** 씬 대신 씬 목록으로 옮길 때 쓰는 표시 (씬 id는 빈 글이 될 수 없다) */
const LIST_TARGET = '';

/**
 * 오른쪽 패널. 한 번에 셰이더 페이지 하나를 보여 주고 넘긴다 (docs/tools/editor.md "편집기 쓰는 법").
 * 머리줄(넘기기·번호·바로 가기), 원문 파일, 공용 값 링크, 값 칸(lil-gui), 저장 줄로 되어 있다.
 */
export class EditorPanel {
  readonly root = el('aside', 'te');
  private readonly head = el('header', 'te-head');
  private readonly meta = el('div', 'te-meta');
  private readonly body = el('div', 'te-body');
  private readonly foot = el('footer', 'te-foot');
  private readonly status = el('p', 'te-status');
  /** 바닥 줄 (늘 보인다): 실행 취소·다시 하기, 저장, main에 반영, 더 보기(⋯) */
  private readonly footBar = el('div', 'te-actions te-foot-bar');
  /** 더 보기 서랍: 잘 안 쓰는 단추와 접이 (바닥 줄의 ⋯로 연다) */
  private readonly drawer = el('div', 'te-drawer');
  private readonly moreButton: HTMLButtonElement;
  /** main에 반영 단추 (원래 폴더 main 서버에서만 보인다, M22). 글에 반영 안 한 값 파일 수를 붙인다 */
  private readonly publishButton = button('te-action te-save te-publish', 'main에 반영', '저장한 값 파일(tuning.json·layout.json·terrain.json)만 main에 커밋하고 push한다', () => void this.withMain(PUBLISH_URL));
  /** 원래 폴더 main 서버라 반영할 수 있는지 */
  private canPublish = false;
  /** 반영 안 한 값 파일 */
  private pendingFiles: string[] = [];
  /** main이 앞서 있을 때만 보이는 줄: 앞선 커밋 수와 최신 받기 */
  private readonly behindRow = el('div', 'te-actions te-publish');
  private readonly behindInfo = el('span', 'te-publish-info');
  private readonly syncButton = button('te-action', '최신 받기', '원래 폴더를 최신 main에 맞추고 다시 불러온다. 고친 값은 합쳐 남긴다', () => void this.withMain(SYNC_URL));
  /** 같은 값이 양쪽에서 바뀌었을 때 고르는 칸 */
  private readonly conflictBox = el('div', 'te-leave');
  private mainTimer = 0;
  private readonly saveButton: HTMLButtonElement;
  /** 마지막 저장이 실패했는지 */
  private saveFailed = false;
  /** 저장은 한 번에 하나씩 차례로 한다 */
  private saving: Promise<void> = Promise.resolve();
  /** main에 반영하는 중 (단추를 다시 켜지 않는다) */
  private publishing = false;
  private readonly reloadButton: HTMLButtonElement;
  /** 검색 칸과 ★ 룩 값만 보기 (셰이더·소리 탭, docs/tools/editor/panel.md "패널 배치") */
  private readonly find = el('div', 'te-find');
  private readonly searchInput = el('input', 'te-search');
  private readonly lookOnlyButton: HTMLButtonElement;
  private lookOnly = false;
  /** 묶음별 페이지 목록 (바로 가기 메뉴 대신) */
  private readonly pageList = el('nav', 'te-page-list');
  private readonly pageItems = new Map<string, HTMLButtonElement>();
  /** 손으로 펴거나 접은 묶음. 없으면 지금 페이지가 든 묶음만 펴진다 */
  private readonly sectionOpen = new Map<string, boolean>();
  /** 지금 페이지 값 칸의 lil-gui 무리 (검색으로 빈 무리를 숨긴다) */
  private folders = new Map<string, GUI>();
  private readonly title = el('strong', 'te-title');
  private readonly count = el('span', 'te-count');

  private tuning: Tuning | null = null;
  private pageId: string | null = null;
  /** 보이고 싶은 페이지 (주소의 `&shader=`). 튜닝이 아직 등록되지 않았어도 기억해 둔다. */
  private wanted: string | null = null;
  private gui: GUI | null = null;
  private rows: Row[] = [];
  private unsubscribe: (() => void) | null = null;
  /** 저장해야 보이는(`reload`) 값을 바꿨는지 */
  private reloadPending = false;
  private timer = 0;

  // 단계 6 편의 기능 (docs/tools/editor.md "편의 기능")
  private readonly flashButton: HTMLButtonElement;
  private readonly compareButton: HTMLButtonElement;
  private readonly presetSelect = el('select', 'te-preset-list');
  private readonly presetName = el('input', 'te-preset-name');
  private readonly presetSummary = el('summary', undefined, '프리셋');
  private readonly presetDelete: HTMLButtonElement;
  private readonly presetLoad: HTMLButtonElement;
  /** 색을 깜빡이는 중이면 원래 색 */
  private flash: { pageId: string; original: Map<string, Value>; timer: number } | null = null;
  /** 저장된 값을 보는 중(A/B의 B)이면 그동안 치워 둔 고친 값 */
  private compare: TuningFile | null = null;
  /** 편집기가 스스로 값을 바꾸는 중 (깜빡이기·A/B). 이때 바뀐 것은 손으로 고친 것이 아니다. */
  private applying = false;
  private unsubscribeAll: (() => void) | null = null;
  private deleteArmed = 0;
  /** 배포 사이트 룩 패널에서 복사한 값을 넣는 칸 (docs/tools/lookPanel.md) */
  private readonly lookPaste = el('details', 'te-presets te-look-paste te-paged-only');
  private readonly lookPasteText = el('textarea', 'te-look-text');
  /** 주소로 넘겨받았지만 튜닝이 아직 없어 넣지 못한 룩 값 글 */
  private pendingLook: string | null = null;
  /** 리소스 칸 (개발 서버에서만) */
  private readonly assets: AssetSection | null;

  // 모드, 오브젝트 고르기, 실행 취소 (docs/tools/editor.md)
  /** 맨 위 한 줄: 씬, 패널 접기 */
  private readonly bar = el('div', 'te-bar');
  private readonly sceneRow = el('span', 'te-scenes');
  private readonly sceneSelect = el('select', 'te-scene');
  /** 새 씬 만들기 (docs/content/scenes.md). 씬 메뉴가 있을 때만 */
  private newScene: NewSceneForm | null = null;
  /** 저장 안 한 셰이더 값이 있을 때 씬을 바꾸면 어떻게 할지 묻는 줄 */
  private readonly leaveRow = el('div', 'te-leave');
  /** 씬을 바꾸느라 페이지를 떠나는 중 (반영 안 한 파일은 그대로 남으므로 묻지 않는다) */
  private leaving = false;
  /** 옮기려는 씬 id (`LIST_TARGET`이면 씬 목록). 저장을 기다리는 동안 다른 곳을 고르면 바뀐다 */
  private target: string | null = null;
  /** 씬 화면 위의 보기 막대: 그리는 방식(그래픽스·추상화)과 렌더 모드 */
  readonly viewBar: ViewBar;
  private readonly viewNote = el('p', 'te-view-note', '추상화는 단색으로 그려 셰이더·재질을 바꿔도 이 화면에는 보이지 않습니다. 그래픽스에서 확인하세요.');
  private viewValue: EditorView = 'graphics';
  /** 패널 접기·펴기 (index.ts가 폭을 바꾼다). 접는 일을 받지 않으면 숨긴다 */
  private readonly collapseButton: HTMLButtonElement;
  /** 렌더 모드 (docs/tools/editor/renderModes.md): 그래픽스 화면을 광원·와이어프레임·노멀로 그린다 */
  private renderValue: RenderMode = 'lit';
  /** 지금 편집 장면이 콘텐츠 화면을 덮는 것(추상화 보기)인지 */
  private covered = false;
  /** 렌더 모드를 받는 콘텐츠 장면. 추상화 보기가 덮어도 잊지 않는다 (돌아오면 같은 모드로 그린다) */
  private renderScene: EditRenderModes | null = null;
  private readonly shotButtons: HTMLButtonElement[] = [];
  private readonly modes = el('nav', 'te-modes');
  private readonly splitTab: HTMLButtonElement;
  private readonly shaderTab: HTMLButtonElement;
  private readonly objectTab: HTMLButtonElement;
  private readonly soundTab: HTMLButtonElement;
  private readonly sculptTab: HTMLButtonElement;
  /** 지형 탭 (붓으로 땅 높낮이 고치기) */
  private readonly sculpt: SculptView;
  /** 소리 페이지의 미리 듣기 줄 */
  private readonly soundRow = el('div', 'te-actions te-sound');
  private readonly autoPlay = el('input');
  private autoPlayTimer = 0;
  /** 켜 둔 이어지는 소리를 끈다 */
  private stopHold: (() => void) | null = null;
  private readonly stopPreviews: () => void;
  private readonly objects: ObjectsView;
  private modeValue: EditorMode = 'shader';
  /** 마지막에 보던 셰이더 페이지와 소리 페이지 */
  private readonly lastPages: { shader?: string; sound?: string } = {};
  /** 패널 가운데: 고른 오브젝트, 경계, 값 페이지, 지형 붓. 함께 탭에서는 앞의 셋이 위아래로 나온다 */
  private readonly main = el('div', 'te-main');
  private readonly pages = el('div', 'te-pages');
  private readonly divider = el('div', 'te-divider');
  private splitRatio = clampSplitRatio(Number.parseFloat(storage()?.getItem(SPLIT_RATIO_KEY) ?? ''));
  /** 주소로 열 때 바란 모드·오브젝트. 편집 장면이 나중에 올라와도(메인 페이지) 그때 맞춘다. */
  private wantedMode: EditorMode | null = null;
  private wantedObject: string | null = null;
  private readonly history = new UndoHistory<Value>();
  /** 값이 아닌 편집의 번호 (실행 취소 기록의 키) */
  private edits = 0;
  /** 값마다 바로 앞 값 (바뀜 알림에는 새 값만 오므로) */
  private previous: TuningFile = {};
  /** 이번 차례에 바뀐 값 (차례가 끝나면 한 묶음으로 남긴다) */
  private burst: UndoChange<Value>[] = [];
  /** 끌기처럼 오래 걸리는 한 동작의 번호 (그동안 바뀐 값은 한 묶음). 없으면 `undefined` */
  private action: number | undefined;
  private actions = 0;
  /** 실행 취소·다시 하기가 값을 넣는 중 (남기지 않는다) */
  private replaying = false;
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;

  /** 저장 안 한 값을 남긴 채 창을 닫으려 하면 브라우저가 한 번 묻게 한다 (자동 저장이 없으므로) */
  private readonly onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!this.leaving && this.hasUnsaved()) event.preventDefault();
  };

  constructor(
    private readonly contentId: string | null,
    private readonly onPageChange: (pageId: string | null) => void,
    /** 그리는 방식을 바꾼다. 추상화 보기가 없는 콘텐츠면 `null` (전환 단추를 숨긴다) */
    onView: ((view: EditorView) => void) | null = null,
    /** 씬 메뉴에 보일 콘텐츠와, 고른 씬의 편집기를 여는 일 */
    scenes: readonly SceneChoice[] = [],
    private readonly onScene: (id: string) => void = () => {},
    /** 패널을 접거나 편다. 없으면 접기 단추를 숨긴다 */
    private readonly onCollapse: (() => void) | null = null,
    /** 편집기 시작 화면(씬 목록)으로 간다 */
    private readonly onList: () => void = () => {},
    /** 하이라키 창이 나오고 들어갈 때, 그 창을 접거나 펼 때 (`index.ts`가 폭을 맞춘다) */
    hierarchy: HierarchyHost = { shown: () => {}, collapse: () => {} },
    /** 원점 그리드를 켜고 끄는 일과, 화면을 찍는 동안 잠깐 걷는 일 */
    private readonly grid: GridHost = { toggle: () => {}, pause: () => {} },
  ) {
    this.root.setAttribute('aria-label', '편집기');
    this.buildScenes(scenes);
    this.splitTab = button('te-mode', '함께', '', () => this.chooseMode('split'));
    this.splitTab.disabled = true;
    this.shaderTab = button('te-mode', '셰이더', '셰이더 값 페이지', () => this.chooseMode('shader'));
    this.objectTab = button('te-mode', '오브젝트', '화면이나 목록에서 오브젝트를 고른다', () => this.chooseMode('objects'));
    this.soundTab = button('te-mode', '소리', '소리 값 페이지', () => this.chooseMode('sound'));
    this.sculptTab = button('te-mode', '지형', '붓으로 땅 높낮이를 고친다', () => this.chooseMode('sculpt'));
    this.sculptTab.disabled = true;
    this.modes.append(this.splitTab, this.shaderTab, this.objectTab, this.soundTab, this.sculptTab);
    this.autoPlay.type = 'checkbox';
    this.autoPlay.checked = true;
    this.soundRow.hidden = true;
    this.stopPreviews = onSoundPreviewsChanged(() => this.renderSound());
    this.viewBar = new ViewBar(onView, (mode) => this.setRenderMode(mode), () => this.grid.toggle());
    this.collapseButton = button('te-collapse', '⇥', '패널 접기 (Shift+`)', () => this.onCollapse?.());
    this.collapseButton.hidden = !this.onCollapse;
    this.bar.append(this.sceneRow, this.collapseButton);
    this.objects = new ObjectsView(
      () => this.onPageChange(this.page),
      (text, error) => this.setStatus(text, error),
      () => this.tuning,
      (dragging) => (this.action = dragging ? ++this.actions : undefined),
      (page) => {
        if (this.modeValue !== 'split') this.setMode('shader');
        this.show(page);
      },
      (action) => this.recordEdit(action),
      hierarchy,
    );
    this.sculpt = new SculptView(
      (text, error) => this.setStatus(text, error),
      () => void this.refreshPending(),
    );
    const prev = button('te-step', '◀', '앞 페이지 ([, PageUp)', () => this.step(-1));
    const next = button('te-step', '▶', '다음 페이지 (], PageDown)', () => this.step(1));
    const label = el('div', 'te-label');
    label.append(this.title, this.count);
    this.searchInput.type = 'search';
    this.searchInput.placeholder = '값·페이지 찾기 ( / )';
    this.searchInput.title = '페이지 이름·묶음·값 이름·키에서 찾는다. 띄어 쓴 낱말이 모두 든 것만 남는다. Enter는 첫 페이지, Esc는 지우기';
    this.searchInput.addEventListener('input', () => this.applySearch());
    this.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.searchInput.value = '';
        this.applySearch();
        this.searchInput.blur();
      } else if (event.key === 'Enter') {
        const first = this.visiblePageIds()[0];
        if (first) this.show(first);
      }
    });
    this.lookOnlyButton = button('te-look-only', '★', '룩 값만 보기: 배포 사이트 룩 패널에 나오는 값과 그 페이지만 남긴다', () => {
      this.lookOnly = !this.lookOnly;
      this.lookOnlyButton.classList.toggle('te-on', this.lookOnly);
      this.lookOnlyButton.setAttribute('aria-pressed', String(this.lookOnly));
      this.applySearch();
    });
    this.lookOnlyButton.setAttribute('aria-pressed', 'false');
    this.find.append(this.searchInput, this.lookOnlyButton);
    this.flashButton = button('te-step te-flash', '◉', '누르고 있는 동안 이 셰이더의 색을 깜빡여 무엇을 그리는지 보인다', () => {});
    const stopFlash = () => this.stopFlash();
    this.flashButton.addEventListener('pointerdown', () => this.startFlash());
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) this.flashButton.addEventListener(type, stopFlash);
    this.head.append(prev, label, next, this.flashButton);

    const revert = button('te-action', '되돌리기', '모든 페이지를 저장된 값으로', () => this.tuning?.resetToSaved());
    const defaults = button('te-action', '기본값', '이 페이지를 코드 기본값으로', () => {
      if (this.tuning && this.pageId) this.tuning.resetToDefault(this.pageId);
    });
    this.saveButton = button(
      'te-action te-save',
      '저장',
      '저장 안 한 값(셰이더·재질·소리·자리·카메라·지형)을 파일에 쓴다 (Ctrl+S). 자동 저장은 없다',
      () => void this.save(),
    );
    this.reloadButton = button('te-action', '다시 불러오기', '다시 불러와야 보이는 값을 적용한다', () => location.reload());
    this.reloadButton.hidden = true;
    this.undoButton = button('te-action te-undo', '↶', '실행 취소 (Ctrl+Z)', () => this.undo());
    this.redoButton = button('te-action te-undo', '↷', '다시 하기 (Ctrl+Shift+Z, Ctrl+Y)', () => this.redo());
    // 기본값은 지금 페이지만 고치므로 페이지가 없는 탭(오브젝트·지형)에서는 숨는다
    defaults.classList.add('te-paged-only');
    const resets = el('div', 'te-actions');
    resets.append(revert, defaults);
    this.compareButton = button('te-action te-compare te-paged-only', 'A/B 비교', '고친 값과 저장된 값을 번갈아 본다', () => this.toggleCompare());
    this.compareButton.title = `고친 값과 ${SAVED}을 번갈아 본다`;
    const shot = button('te-action', '화면 찍기', '왼쪽 화면을 메인 페이지 미리 보기 크기의 JPEG로 내려받는다', () => void this.capture('download'));
    const shotLocal = button(
      'te-action',
      '미리 보기 자리에',
      '왼쪽 화면을 찍어 이 콘텐츠의 미리 보기 리소스로 로컬 시험 자리에 넣는다. 메인 페이지에서 보고 리소스 칸에서 확정한다',
      () => void this.capture('local'),
    );
    this.shotButtons.push(shot, shotLocal);
    const tools = el('div', 'te-actions te-tools');
    tools.append(this.compareButton, shot, shotLocal);

    const presets = el('details', 'te-presets te-paged-only');
    this.presetSelect.title = '저장해 둔 프리셋 (이 브라우저에만 있다)';
    this.presetLoad = button('te-action', '불러오기', '고른 프리셋의 값을 넣는다 (tuning.json에 쓰려면 저장)', () => this.loadPreset());
    this.presetDelete = button('te-action', '지우기', '고른 프리셋을 지운다 (두 번 누른다)', () => this.deletePreset());
    this.presetName.type = 'text';
    this.presetName.placeholder = '새 프리셋 이름';
    this.presetName.addEventListener('keydown', (event) => event.key === 'Enter' && this.savePreset());
    const add = button('te-action', '지금 값 담기', '지금 값을 프리셋으로 담는다', () => this.savePreset());
    const pick = el('div', 'te-actions');
    pick.append(this.presetSelect, this.presetLoad, this.presetDelete);
    const make = el('div', 'te-actions');
    make.append(this.presetName, add);
    presets.append(this.presetSummary, pick, make);

    this.lookPasteText.rows = 3;
    this.lookPasteText.placeholder = '배포 사이트 룩 패널의 "값 복사" 글';
    const pasteRow = el('div', 'te-actions');
    pasteRow.append(button('te-action', '넣기', '붙여 넣은 룩 값을 넣는다 (tuning.json에 쓰려면 저장)', () => this.pasteLook()));
    this.lookPaste.append(el('summary', undefined, '룩 값 붙여넣기'), this.lookPasteText, pasteRow);
    this.lookPaste.hidden = true;

    this.assets = new AssetSection(
      (text, error) => this.setStatus(text, error),
      () => {
        this.reloadButton.hidden = false;
      },
    );
    this.publishButton.hidden = true;
    this.behindRow.hidden = true;
    this.behindRow.append(this.behindInfo, this.syncButton);
    this.conflictBox.hidden = true;
    this.moreButton = button('te-action te-more', '⋯', '더 보기: 되돌리기·기본값, A/B 비교, 화면 찍기, 프리셋, 룩 값 붙여넣기, 리소스', () => this.toggleDrawer());
    this.moreButton.setAttribute('aria-expanded', 'false');
    this.footBar.append(this.undoButton, this.redoButton, this.saveButton, this.publishButton, this.reloadButton, this.moreButton);
    this.drawer.hidden = true;
    this.drawer.append(resets, tools, presets, this.lookPaste, this.assets.root);
    // 바닥은 늘 보이는 한 줄과 상태 글뿐이다. 부딪힘·최신 받기는 생길 때만, 서랍은 ⋯로 연다 (docs/tools/editor.md "패널 배치")
    this.foot.append(this.conflictBox, this.behindRow, this.drawer, this.footBar, this.status);

    this.root.append(el('div', 'te-resizer'), this.bar, ...(this.newScene ? [this.newScene.root] : []), this.leaveRow, this.modes, this.main, this.foot);
    this.pages.append(this.viewNote, this.find, this.pageList, this.head, this.meta, this.soundRow, this.body);
    this.main.append(this.objects.root, this.divider, this.pages, this.sculpt.root);
    this.setupDivider();
    this.renderModes();
    this.setView('graphics');
    window.addEventListener('beforeunload', this.onBeforeUnload);
    void this.loadInfo();
  }

  /** 파일에 쓰지 않은 값이 있는지 (튜닝 값이나 지형) */
  hasUnsaved(): boolean {
    return (this.tuning?.dirtyPages().length ?? 0) > 0 || this.sculpt.hasUnsaved;
  }

  /** 씬 메뉴: 메인 페이지에 보이는 것이 먼저, 아직 목록에 없는 것은 따로 묶는다 */
  private buildScenes(scenes: readonly SceneChoice[]): void {
    this.sceneRow.hidden = scenes.length === 0;
    this.sceneRow.title = '편집할 씬';
    this.leaveRow.hidden = true;
    const option = ({ id, title }: SceneChoice) => {
      const item = el('option', undefined, title);
      item.value = id;
      return item;
    };
    this.sceneSelect.append(...scenes.filter((scene) => !scene.unlisted).map(option));
    const unlisted = scenes.filter((scene) => scene.unlisted);
    if (unlisted.length > 0) {
      const group = el('optgroup');
      group.label = '메인 페이지 목록에 없음';
      group.append(...unlisted.map(option));
      this.sceneSelect.append(group);
    }
    this.sceneSelect.title = '편집할 씬을 바꾼다';
    this.sceneSelect.value = this.contentId ?? '';
    this.sceneSelect.addEventListener('change', () => void this.leaveFor(this.sceneSelect.value));
    const list = button('te-action te-scene-list', '☰', '씬 목록으로 돌아간다', () => void this.leaveFor(LIST_TARGET));
    list.setAttribute('aria-label', '씬 목록으로');
    this.sceneRow.append(list, this.sceneSelect);
    if (scenes.length === 0) return;
    // 새 씬: 만들면 메뉴에 넣고 그 씬으로 옮긴다 (저장 안 한 값이 있으면 옮기기 전에 묻는다)
    const form = new NewSceneForm(
      scenes.map((scene) => scene.id),
      (id) => {
        form.close();
        this.sceneSelect.append(option({ id, title: id }));
        this.sceneSelect.value = id;
        void this.leaveFor(id);
      },
    );
    this.newScene = form;
    const add = button('te-action te-new-scene-open', '＋ 새 씬', '이 편집기에서 빈 씬을 새로 만든다 (씬 파일 하나, main에 반영으로 올린다)', () => (form.isOpen ? form.close() : form.open()));
    this.sceneRow.append(add);
  }

  /** 더 보기 서랍을 열고 닫는다 */
  private toggleDrawer(open = this.drawer.hidden === true): void {
    this.drawer.hidden = !open;
    this.moreButton.classList.toggle('te-on', open);
    this.moreButton.setAttribute('aria-expanded', String(open));
  }

  /** 접힌 상태를 패널에 보인다. 접고 펴는 일은 `index.ts`가 한다 */
  setCollapsed(collapsed: boolean): void {
    this.root.classList.toggle('te-collapsed', collapsed);
    this.collapseButton.textContent = collapsed ? '⇤' : '⇥';
    this.collapseButton.title = collapsed ? '패널 펴기 (Shift+`)' : '패널 접기 (Shift+`)';
    this.collapseButton.setAttribute('aria-expanded', String(!collapsed));
  }

  /** 고른 씬이나 씬 목록(`LIST_TARGET`)으로 옮긴다. 저장 안 한 값(자리·카메라·지형 포함)이 있으면 먼저 묻는다 */
  private async leaveFor(id: string): Promise<void> {
    this.leaveRow.hidden = true;
    this.target = id;
    if (id === this.contentId) return;
    this.stopFlash();
    if (this.compare) this.toggleCompare();
    await this.saving;
    // 저장을 기다리는 동안 다른 곳을 골랐으면 그쪽이 옮긴다
    if (this.target !== id) return;
    const pages = this.tuning?.dirtyPages() ?? [];
    if (pages.length === 0 && !this.sculpt.hasUnsaved) {
      this.leaveTo(id);
      return;
    }
    const names = [...pages.map((page) => this.tuning?.page(page).label ?? page), ...(this.sculpt.hasUnsaved ? ['지형'] : [])].join(', ');
    const stay = () => {
      this.leaveRow.hidden = true;
      this.sceneSelect.value = this.contentId ?? '';
    };
    const saveAndGo = async () => {
      await this.save();
      if (this.saveFailed) stay();
      else this.leaveTo(id);
    };
    const actions = el('div', 'te-actions');
    actions.append(
      button('te-action te-save', '저장하고 이동', '저장 안 한 값을 파일에 쓰고 옮긴다', () => void saveAndGo()),
      button('te-action', '버리고 이동', '저장 안 한 값을 버리고 옮긴다', () => this.leaveTo(id)),
      button('te-action', '취소', '이 씬에 남는다', stay),
    );
    this.leaveRow.replaceChildren(el('p', undefined, `저장 안 한 값이 있습니다: ${names}`), actions);
    this.leaveRow.hidden = false;
  }

  private leaveTo(id: string): void {
    this.leaving = true;
    this.setStatus(id === LIST_TARGET ? '씬 목록으로 가는 중…' : '씬을 여는 중…');
    if (id === LIST_TARGET) this.onList();
    else this.onScene(id);
  }

  /** 콘텐츠의 튜닝을 붙인다 (없으면 빈 패널) */
  attach(tuning: Tuning | null, wantedPage: string | null): void {
    this.stopFlash();
    this.unsubscribeAll?.();
    this.unsubscribeAll = null;
    this.compare = null;
    this.tuning = tuning;
    this.reloadPending = false;
    this.history.clear();
    this.burst = [];
    this.previous = tuning?.toJSON() ?? {};
    if (tuning) {
      const stopValues = tuning.onChange((change) => {
        this.recordChange(change.page, change.key, change.value);
        if (this.applying) return;
        // 저장된 값을 보다가 손으로 고치면 그 값이 새 편집이다.
        if (this.compare) {
          this.compare = null;
          this.setStatus(`${SAVED}을 보다가 고쳐 A/B 비교를 끝냈다. 앞서 고친 값은 버렸다.`);
        }
      });
      // 값 칸이 더해지거나 빠지면 (편집기에서 만든 씬의 오브젝트): 앞 값을 맞춘다 (파일에는 저장 단추로 쓴다)
      const stopParams = tuning.onParamsChanged(({ page, key, added, value }) => {
        this.previous[page] ??= {};
        if (added) this.previous[page][key] = copyValue(value);
        else delete this.previous[page][key];
      });
      this.unsubscribeAll = () => {
        stopValues();
        stopParams();
      };
    }
    this.renderPresets();
    this.wanted = wantedPage ?? this.pageId ?? this.wanted;
    const sounds = soundPageIds(tuning);
    this.soundTab.disabled = sounds.length === 0;
    this.soundTab.title = sounds.length > 0 ? '소리 값 페이지' : '이 콘텐츠에는 편집할 소리가 없다';
    // 주소나 앞에 보던 페이지가 소리 페이지면 소리 탭으로 연다
    if (!isPageless(this.modeValue) && this.modeValue !== 'split') this.modeValue = this.wanted !== null && sounds.includes(this.wanted) ? 'sound' : 'shader';
    this.renderModes();
    this.renderJump();
    this.renderLookPaste();
    this.show(initialPage(this.pageIds(), this.wanted));
    this.flushPendingLook();
  }

  /** 지금 보이는 페이지 */
  get page(): string | null {
    return this.pageId ?? this.wanted;
  }

  get view(): EditorView {
    return this.viewValue;
  }

  /** 지금 그리는 방식을 패널에 보인다. 여는 중(`busy`)이면 단추를 막는다. 바꾸는 일은 `index.ts`가 한다 */
  setView(view: EditorView, busy = false): void {
    this.viewValue = view;
    this.viewBar.setView(view, busy);
    const abstract = view === 'abstract';
    this.root.classList.toggle('te-view-abstract', abstract);
    this.showRenderModes();
    // 화면 찍기는 실제 화면을 찍는다. 추상화로 보는 동안은 그 화면이 멈춰 있다
    for (const item of this.shotButtons) item.disabled = abstract;
  }

  get mode(): EditorMode {
    return this.modeValue;
  }

  /** 오브젝트 모드에서 고른 것 */
  get object(): string | null {
    return this.objects.selection;
  }

  /** 콘텐츠의 편집 장면(`lib/editable`)을 붙인다. 없으면 오브젝트 탭이 꺼진다. */
  attachScene(scene: EditScene | null, wantedObject: string | null = null): void {
    this.covered = !!scene?.cover;
    // 추상화 보기(덮는 장면)는 렌더 모드가 없다: 그동안 단추만 숨기고 콘텐츠 장면은 기억한다
    if (!scene?.cover) {
      const modes = scene?.renderModes ?? null;
      if (this.renderScene && this.renderScene !== modes) this.renderScene.set('lit');
      this.renderScene = modes;
      this.applyRenderMode();
    }
    this.showRenderModes();
    if (wantedObject) this.wantedObject = wantedObject;
    this.objects.attach(scene, this.wantedObject ?? this.objects.selection);
    if (scene && this.objects.selection) this.wantedObject = null;
    this.objectTab.disabled = !scene;
    this.objectTab.title = scene ? '화면이나 목록에서 오브젝트를 고른다' : '이 콘텐츠는 아직 오브젝트를 올리지 않았다';
    this.splitTab.disabled = !scene;
    this.splitTab.title = scene ? '고른 오브젝트와 셰이더 값을 위아래로 함께 본다' : '이 콘텐츠는 아직 오브젝트를 올리지 않았다';
    const wanted = this.wantedMode;
    if (!scene && this.editsObjects) {
      const left = this.modeValue;
      this.setMode('shader');
      this.wantedMode = left;
    } else if (scene && (wanted === 'objects' || wanted === 'split') && this.modeValue !== wanted) {
      this.setMode(wanted);
    }
    // 지형 탭: 덮는 장면(추상화 보기)에는 땅이 없다
    const sculpt = scene?.sculpt ?? null;
    this.sculpt.attach(sculpt ? scene : null);
    this.sculptTab.disabled = !sculpt;
    this.sculptTab.title = sculpt ? `붓으로 ${sculpt.label} 높낮이를 고친다` : '이 콘텐츠에는 붓으로 고칠 땅이 없다';
    if (!sculpt && this.modeValue === 'sculpt') {
      this.setMode('shader');
      this.wantedMode = 'sculpt';
    } else if (sculpt && this.wantedMode === 'sculpt' && this.modeValue !== 'sculpt') {
      this.setMode('sculpt');
    }
  }

  /** 지금 렌더 모드 (`lit`이면 실제 화면) */
  get render(): RenderMode {
    return this.renderValue;
  }

  /** 렌더 모드를 바꾼다. 콘텐츠가 받지 않는 모드면 실제 화면이다 */
  setRenderMode(mode: RenderMode): void {
    this.renderValue = mode;
    this.applyRenderMode();
    // 광원 보기는 광원 페이지만 넘긴다: 지금 페이지가 빠지면 첫 광원 페이지로 간다
    this.renderJump();
    const ids = this.pageIds();
    if (this.tuning && (!this.pageId || !ids.includes(this.pageId))) this.show(initialPage(ids, this.pageId));
    else if (this.pageId) this.count.textContent = `${ids.indexOf(this.pageId) + 1} / ${ids.length}`;
    this.onPageChange(this.page);
  }

  private applyRenderMode(): void {
    const supported = this.renderScene?.supported ?? [];
    const mode = supported.includes(this.renderValue) ? this.renderValue : 'lit';
    this.renderScene?.set(mode);
    this.root.classList.toggle('te-render-debug', mode !== 'lit');
    this.showRenderModes();
  }

  /** 보기 막대의 렌더 모드 단추를 맞춘다. 추상화 보기와 렌더 모드를 받지 않는 콘텐츠에서는 숨긴다 */
  private showRenderModes(): void {
    const supported = this.viewValue === 'abstract' || this.covered ? [] : (this.renderScene?.supported ?? []);
    this.viewBar.setRender(supported.includes(this.renderValue) ? this.renderValue : 'lit', supported);
  }

  /** 왼쪽 하이라키 창 */
  get hierarchy(): HierarchyView {
    return this.objects.hierarchy;
  }

  /** 넘겨 볼 셰이더 페이지 (렌더 모드가 광원 보기면 광원 페이지만) */
  private pageIds(): string[] {
    if (this.modeValue === 'sound') return soundPageIds(this.tuning);
    const mode = this.renderScene?.supported.includes(this.renderValue) ? this.renderValue : 'lit';
    return renderModePages(shaderPageIds(this.tuning), mode, this.renderScene?.lightPages);
  }

  /** 오브젝트 편집이 켜져 있는지: 겹 캔버스·하이라키·자유 카메라와 그 단축키가 돈다 (오브젝트 탭과 함께 탭) */
  private get editsObjects(): boolean {
    return this.modeValue === 'objects' || this.modeValue === 'split';
  }

  /** 탭을 눌러 고른다. 함께 탭을 골랐는지를 기억해 다음에 그 탭으로 연다 */
  private chooseMode(mode: EditorMode): void {
    storage()?.setItem(SPLIT_KEY, mode === 'split' ? '1' : '0');
    this.setMode(mode);
  }

  /** 주소에 탭이 없을 때: 마지막에 함께 탭을 골랐으면 그 탭으로 연다. 소리 페이지로 연 주소는 그대로 둔다 */
  restoreMode(): void {
    if (this.modeValue === 'shader' && storage()?.getItem(SPLIT_KEY) === '1') this.setMode('split');
  }

  /** 함께 탭의 두 칸 사이 경계: 끌거나 위아래 화살표로 몫을 바꾼다 */
  private setupDivider(): void {
    const { divider } = this;
    const apply = (ratio: number) => {
      this.splitRatio = clampSplitRatio(ratio);
      this.main.style.setProperty('--te-split', `${this.splitRatio * 100}%`);
      divider.setAttribute('aria-valuenow', String(Math.round(this.splitRatio * 100)));
    };
    const keep = () => storage()?.setItem(SPLIT_RATIO_KEY, String(this.splitRatio));
    divider.tabIndex = 0;
    divider.title = '끌어서 두 칸의 높이를 바꾼다';
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', 'horizontal');
    divider.setAttribute('aria-label', '오브젝트와 셰이더 칸의 경계');
    divider.setAttribute('aria-valuemin', String(SPLIT_RATIO.min * 100));
    divider.setAttribute('aria-valuemax', String(SPLIT_RATIO.max * 100));
    divider.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      divider.setPointerCapture(event.pointerId);
    });
    divider.addEventListener('pointermove', (event) => {
      if (!divider.hasPointerCapture(event.pointerId)) return;
      const box = this.main.getBoundingClientRect();
      apply((event.clientY - box.top) / box.height);
    });
    divider.addEventListener('lostpointercapture', keep);
    divider.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowUp' ? -0.05 : event.key === 'ArrowDown' ? 0.05 : 0;
      if (step === 0) return;
      event.preventDefault();
      apply(this.splitRatio + step);
      keep();
    });
    apply(this.splitRatio);
  }

  setMode(mode: EditorMode): void {
    this.wantedMode = mode;
    if ((mode === 'objects' || mode === 'split') && this.objectTab.disabled) mode = 'shader';
    if (mode === 'sound' && this.soundTab.disabled) mode = 'shader';
    if (mode === 'sculpt' && this.sculptTab.disabled) mode = 'shader';
    const last = this.pageId;
    if (last && !isPageless(this.modeValue)) this.lastPages[this.modeValue === 'sound' ? 'sound' : 'shader'] = last;
    this.modeValue = mode;
    this.renderModes();
    // 셰이더(함께 탭도)와 소리는 넘기는 페이지가 다르다: 그 탭에서 마지막에 보던 페이지로 간다
    const ids = this.pageIds();
    if (!isPageless(mode) && this.tuning && (!last || !ids.includes(last))) {
      this.renderJump();
      this.show(initialPage(ids, this.lastPages[mode === 'sound' ? 'sound' : 'shader'] ?? null));
    } else this.renderSound();
    // 오브젝트 탭과 함께 탭 사이에서는 켜진 채라 자유 카메라가 그대로다
    this.objects.setActive(this.editsObjects);
    this.sculpt.setActive(mode === 'sculpt');
    this.onPageChange(this.page);
  }

  /** 오브젝트 모드에서 끌어 바꿀 것 (W·E·R). 오브젝트 모드가 아니면 `false` */
  setPlaceTool(tool: PlaceTool): boolean {
    if (!this.editsObjects) return false;
    this.objects.setTool(tool);
    return true;
  }

  /** 오브젝트 모드에서 고른 것을 복제(Ctrl+D)하거나 지운다(Delete). 장면이 받지 않으면 `false` */
  editObject(what: 'duplicate' | 'remove'): boolean {
    if (!this.editsObjects) return false;
    return this.objects.editSelected(what);
  }

  /** 오브젝트 모드의 카메라 키 (F 고른 것 보기, 자유 카메라 날기)와 지형 탭의 붓 키 (1~4, [ ]). 받았으면 `true` */
  cameraKey(event: KeyboardEvent, down: boolean): boolean {
    if (this.modeValue === 'sculpt') return this.sculpt.key(event, down);
    return this.editsObjects && this.objects.cameraKey(event, down);
  }

  /** 오브젝트 모드에서 고르기를 푼다 (Esc). 풀 것이 있었으면 `true` */
  clearSelection(): boolean {
    if (!this.editsObjects || this.objects.selection === null) return false;
    this.objects.select(null);
    return true;
  }

  private renderModes(): void {
    this.root.classList.toggle('te-mode-split', this.modeValue === 'split');
    this.splitTab.classList.toggle('te-on', this.modeValue === 'split');
    this.root.classList.toggle('te-mode-objects', this.modeValue === 'objects');
    this.shaderTab.classList.toggle('te-on', this.modeValue === 'shader');
    this.objectTab.classList.toggle('te-on', this.modeValue === 'objects');
    this.root.classList.toggle('te-mode-sound', this.modeValue === 'sound');
    this.soundTab.classList.toggle('te-on', this.modeValue === 'sound');
    this.root.classList.toggle('te-mode-sculpt', this.modeValue === 'sculpt');
    this.sculptTab.classList.toggle('te-on', this.modeValue === 'sculpt');
  }

  /** 값 하나가 바뀌었다: 앞 값을 이번 차례 묶음에 넣는다 (편집기가 스스로 바꾼 깜빡이기·A/B와 실행 취소는 빼고). */
  private recordChange(page: string, key: string, value: Value): void {
    const before = this.previous[page]?.[key];
    this.previous[page] ??= {};
    this.previous[page][key] = copyValue(value);
    if (this.applying || this.replaying || before === undefined) return;
    this.pushBurst({ page, key, before, after: copyValue(value) });
  }

  /** 값이 아닌 편집 (오브젝트 더하기·복제·빼기)을 실행 취소 기록에 넣는다. 이미 한 일이다 */
  private recordEdit(action: EditAction): void {
    this.pushBurst({ page: '', key: `#edit-${++this.edits}`, before: 0, after: 0, edit: action });
    this.setStatus(`${action.label}. 실행 취소(Ctrl+Z)로 되돌린다.`);
  }

  /** 이번 차례 묶음에 넣는다 (차례가 끝나면 한 묶음으로 남긴다) */
  private pushBurst(change: UndoChange<Value>): void {
    if (this.burst.length === 0) {
      const action = this.action;
      queueMicrotask(() => {
        this.history.push(this.burst, performance.now(), action);
        this.burst = [];
        this.refreshMarks();
      });
    }
    this.burst.push(change);
  }

  undo(): void {
    // 지형 탭에서는 붓 획을 되돌린다 (값 바뀜과 따로 기억한다)
    if (this.modeValue === 'sculpt' && this.sculpt.undo()) return;
    this.replay(this.history.undo(), 'before', '실행 취소');
  }

  redo(): void {
    if (this.modeValue === 'sculpt' && this.sculpt.redo()) return;
    this.replay(this.history.redo(), 'after', '다시 하기');
  }

  private replay(group: readonly UndoChange<Value>[] | null, side: 'before' | 'after', name: string): void {
    const tuning = this.tuning;
    if (!tuning || !group) return;
    this.stopFlash();
    const changes = side === 'before' ? [...group].reverse() : group;
    this.replaying = true;
    let skipped = 0;
    for (const change of changes) {
      try {
        if (change.edit) {
          if (side === 'before') change.edit.undo();
          else change.edit.redo();
          continue;
        }
        tuning.set(change.page, change.key, change[side]);
        if (applyOf(tuning.param(change.page, change.key)) === 'reload') this.reloadPending = true;
      } catch {
        skipped++;
      }
    }
    this.replaying = false;
    const edit = group.find((change) => change.edit)?.edit;
    const where = edit ? edit.label : group.length === 1 ? `${group[0].page}.${group[0].key}` : `값 ${group.length}개`;
    this.setStatus(`${name}: ${where}${skipped ? ` (${skipped}개는 넣지 못했다)` : ''}`);
    this.refreshMarks();
  }

  step(direction: number): void {
    if (!this.tuning) return;
    // 검색 중이면 맞는 페이지만 넘긴다
    this.show(stepPage(this.visiblePageIds(), this.pageId, direction));
  }

  /** 꺼진 셰이더·바뀐 값 표시처럼 저절로 바뀌는 것을 다시 그린다. */
  start(): void {
    this.timer = window.setInterval(() => this.refreshMarks(), 500);
  }

  dispose(): void {
    // 편집기를 닫으면 실제 화면으로 돌린다
    this.renderScene?.set('lit');
    this.renderScene = null;
    this.objects.dispose();
    this.sculpt.dispose();
    window.clearInterval(this.timer);
    window.clearInterval(this.mainTimer);
    window.clearTimeout(this.autoPlayTimer);
    this.stopPreviews();
    this.stopHold?.();
    this.stopFlash();
    if (this.compare) this.toggleCompare();
    // 저장하지 않은 값은 쓰지 않는다 (자동 저장 없음). 값은 이 페이지에 남아 다시 열면 그대로다
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    this.unsubscribeAll?.();
    this.unsubscribe?.();
    this.gui?.destroy();
    this.viewBar.root.remove();
    this.root.remove();
  }

  /** 보이던 값 칸을 내린다 */
  private clearPage(): void {
    this.stopFlash();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.gui?.destroy();
    this.gui = null;
    this.rows = [];
    this.meta.replaceChildren();
    this.body.replaceChildren();
  }

  private show(pageId: string | null): void {
    this.clearPage();
    this.pageId = pageId;
    if (pageId !== null) this.wanted = pageId;
    this.onPageChange(this.page);
    this.renderSound();

    const tuning = this.tuning;
    if (!tuning || pageId === null) {
      this.title.textContent = '페이지 없음';
      this.count.textContent = '';
      this.body.append(
        el('p', 'te-empty', this.contentId ? `${this.contentId}에는 셰이더 페이지가 아직 없다.` : '콘텐츠를 연 주소가 아니다.'),
      );
      this.refreshMarks();
      return;
    }

    const page = tuning.page(pageId);
    const ids = this.pageIds();
    this.title.textContent = page.label;
    this.count.textContent = `${ids.indexOf(pageId) + 1} / ${ids.length}`;
    this.markCurrentPage();
    if (page.files?.length) {
      const files = el('p', 'te-files');
      for (const file of page.files) {
        const path = sourcePath(tuning.file, file);
        if (path) files.append(button('te-file', file, `${path}을(를) 코드 편집기로 연다`, () => void this.openSource(path)));
        else files.append(el('span', undefined, file));
      }
      this.meta.append(files);
    }
    if (page.shared?.length) {
      const shared = el('p', 'te-shared', '함께 쓰는 값 ');
      for (const ref of page.shared) {
        const target = ref.split('.')[0];
        shared.append(button('te-link', ref, `${target} 페이지로`, () => this.show(target)));
      }
      this.meta.append(shared);
    }

    // 목록 값(스크린 패스 순서)은 lil-gui 칸 대신 직접 그린 목록이다.
    for (const [key, param] of Object.entries(page.params)) {
      if (param.type === 'list') this.rows.push(this.addListRow(tuning, pageId, key, param));
    }
    const others = Object.entries(page.params).filter(([, param]) => param.type !== 'list');
    const gui = others.length > 0 ? new GUI({ container: this.body, title: page.label, autoPlace: false }) : null;
    gui?.domElement.classList.add('te-gui');
    const folders = new Map<string, GUI>();
    this.folders = folders;
    for (const [key, param] of others) {
      if (!gui) break;
      let parent = gui;
      if (param.group) {
        let folder = folders.get(param.group);
        if (!folder) {
          folder = gui.addFolder(param.group);
          folders.set(param.group, folder);
        }
        parent = folder;
      }
      // 룩 목록에 든 값(배포 사이트 룩 패널에 나오는 값)은 ★로 보인다
      this.rows.push(this.addRow(parent, tuning, pageId, key, param, tuning.isLook(pageId, key) ? `★ ${param.label ?? key}` : undefined));
    }
    this.gui = gui;
    this.unsubscribe = tuning.onChange((change) => {
      if (change.page === pageId) {
        this.rows.find((row) => row.key === change.key)?.refresh();
        this.playSoon();
      }
      // 목록은 다른 페이지의 값(모듈의 켜기)도 보이므로 늘 다시 그린다.
      for (const row of this.rows) if (row.param.type === 'list' && row.key !== change.key) row.refresh();
      this.refreshMarks();
    });
    this.filterRows();
    this.refreshMarks();
  }

  /** 소리 페이지의 미리 듣기 줄을 다시 그린다. 페이지나 탭을 바꾸면 켜 둔 소리를 끈다 */
  private renderSound(): void {
    this.stopHold?.();
    window.clearTimeout(this.autoPlayTimer);
    const previews = this.soundPreviews();
    this.soundRow.hidden = previews.length === 0;
    this.soundRow.replaceChildren();
    for (const preview of previews) {
      const { label, help } = preview;
      if (!preview.hold) {
        this.soundRow.append(button('te-action', `▶ ${label}`, help ?? '한 번 듣는다', () => preview.play?.()));
        continue;
      }
      const item = button('te-action', `▶ ${label}`, help ?? '켜 두고 값을 바꾼다', () => {
        if (this.stopHold) {
          this.stopHold();
          return;
        }
        preview.hold?.(true);
        item.textContent = '■ 멈추기';
        item.setAttribute('aria-pressed', 'true');
        this.stopHold = () => {
          this.stopHold = null;
          preview.hold?.(false);
          item.textContent = `▶ ${label}`;
          item.setAttribute('aria-pressed', 'false');
        };
      });
      this.soundRow.append(item);
    }
    if (previews.some((preview) => preview.play)) {
      const label = el('label', 'te-autoplay');
      label.title = '값을 고치고 손을 멈추면 저절로 한 번 들려준다';
      label.append(this.autoPlay, '고칠 때 듣기');
      this.soundRow.append(label);
    }
  }

  private soundPreviews(): readonly SoundPreview[] {
    return this.modeValue === 'sound' && this.contentId && this.pageId ? soundPreviewsOf(this.contentId, this.pageId) : [];
  }

  /** 값을 고치다 손을 멈추면 한 번 나는 소리를 들려준다 */
  private playSoon(): void {
    if (!this.autoPlay.checked) return;
    const preview = this.soundPreviews().find((item) => item.play);
    if (!preview) return;
    window.clearTimeout(this.autoPlayTimer);
    this.autoPlayTimer = window.setTimeout(() => preview.play?.(), AUTO_PLAY_MS);
  }

  /** 값 하나의 칸. live는 끄는 동안, rebuild·reload는 손을 뗄 때 튜닝에 넣는다. `label`은 보일 이름(없으면 값의 이름) */
  private addRow(gui: GUI, tuning: Tuning, pageId: string, key: string, param: Param, label = param.label ?? key): Row {
    const help = tuning.isLook(pageId, key) ? `★ 배포 사이트 룩 패널에 나오는 값${param.help ? `. ${param.help}` : ''}` : param.help;
    const live = applyOf(param) === 'live';
    const commit = (value: unknown) => {
      tuning.set(pageId, key, value);
      if (applyOf(param) === 'reload') this.reloadPending = true;
      this.refreshMarks();
    };
    const bind = (controller: Ctl, toValue: () => unknown): Ctl => {
      if (live) controller.onChange(() => commit(toValue()));
      else controller.onFinishChange(() => commit(toValue()));
      if (help) controller.domElement.title = help;
      return controller;
    };
    const current = () => tuning.get(pageId, key) as Value;

    if (param.type === 'vec2' || param.type === 'vec3' || param.type === 'vec4' || (param.type === 'color' && isBright(current()))) {
      // 벡터와 1을 넘는 밝은 색은 성분마다 수 칸
      const folder = gui.addFolder(label);
      const proxy: Record<string, number> = {};
      const names = ['x', 'y', 'z', 'w'].slice(0, (current() as number[]).length);
      const read = () => names.map((name) => proxy[name]);
      const controllers = names.map((name, i) => {
        proxy[name] = (current() as number[])[i];
        const c =
          param.type === 'color'
            ? loose(folder).add(proxy, name, 0, undefined, 0.001)
            : loose(folder).add(proxy, name, param.min, param.max, numberStep(param));
        return bind(c, read);
      });
      if (help) folder.domElement.title = help;
      return {
        page: pageId,
        key,
        param,
        element: folder.domElement.querySelector('.title') as HTMLElement,
        refresh: () => {
          names.forEach((name, i) => (proxy[name] = (current() as number[])[i]));
          controllers.forEach((c) => c.updateDisplay());
        },
      };
    }

    const proxy: Record<string, unknown> = {};
    let controller: Ctl;
    let read: () => unknown;
    let write: () => void;
    switch (param.type) {
      case 'color':
        write = () => (proxy[key] = displayColor(current() as number[], param.space));
        write();
        controller = loose(gui).addColor(proxy, key);
        read = () => storedColor(proxy[key] as number[], param.space);
        break;
      case 'select':
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key, [...param.options]);
        read = () => proxy[key];
        break;
      case 'bool':
      case 'text':
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key);
        read = () => proxy[key];
        break;
      case 'list':
        throw new Error(`목록 값 ${pageId}.${key}는 addListRow로 그린다`);
      case 'transform':
      case 'pose':
      case 'material':
        throw new Error(`오브젝트 값 ${pageId}.${key}는 오브젝트 모드에서 바꾼다`);
      default:
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key, param.min, param.max, param.type === 'int' ? 1 : numberStep(param));
        read = () => proxy[key];
    }
    controller.name(label);
    bind(controller, read);
    return {
      page: pageId,
      key,
      param,
      element: controller.domElement,
      refresh: () => {
        write();
        controller.updateDisplay();
      },
    };
  }

  /**
   * 목록 값 하나 (스크린 패스 체인 순서, docs/tools/editor.md). 항목은 같은 이름의 튜닝 페이지(모듈)이고,
   * 끌어 놓기나 ▲▼로 순서를 바꾸고, ✕로 빼고, 아래 고르기로 더한다. 규칙(`check`)에 맞지 않는 순서는 넣지 않고 까닭을 보인다.
   * 모듈 이름을 누르면 그 페이지로 가고, 칸은 그 모듈의 `enabled` 값이다.
   */
  private addListRow(tuning: Tuning, pageId: string, key: string, param: ListParam): Row {
    const wrap = el('section', 'te-chain');
    const head = el('div', 'te-chain-head', param.label ?? key);
    if (param.help) head.title = param.help;
    const items = el('ol', 'te-chain-list');
    const add = el('select', 'te-chain-add');
    add.title = '체인에 더할 모듈';
    const addButton = button('te-action', '더하기', '고른 모듈을 규칙에 맞는 가장 뒤 자리에 더한다', () => {
      const name = add.value;
      if (!name) return;
      const next = insertWhereValid(current(), name, (list) => listProblem(param, list));
      if (!next) {
        this.setStatus(`${labelOf(name)}을(를) 넣을 자리가 없다: ${listProblem(param, [...current(), name])}`, true);
        return;
      }
      commit(next, `${labelOf(name)}을(를) 더했다.`);
    });
    const adder = el('div', 'te-actions te-chain-adder');
    adder.append(add, addButton);
    wrap.append(head, items);
    if (param.help) wrap.append(el('p', 'te-chain-help', param.help));
    wrap.append(adder);
    this.body.append(wrap);

    const current = () => tuning.get(pageId, key) as string[];
    const labelOf = (name: string) => (tuning.pageIds().includes(name) ? tuning.page(name).label : name);
    const hasEnabled = (name: string) => tuning.pageIds().includes(name) && tuning.page(name).params.enabled?.type === 'bool';
    const commit = (next: string[], done: string) => {
      const problem = listProblem(param, next);
      if (problem) {
        this.setStatus(`순서를 바꾸지 않았다: ${problem}`, true);
        return;
      }
      tuning.set(pageId, key, next);
      this.setStatus(done);
      this.refreshMarks();
    };
    let dragFrom = -1;

    const render = () => {
      const list = current();
      items.replaceChildren(
        ...list.map((name, index) => {
          const item = el('li', 'te-chain-item');
          const enabled = hasEnabled(name) ? (tuning.get(name, 'enabled') as boolean) : true;
          item.classList.toggle('te-off', !enabled);
          const toggle = el('input', 'te-chain-toggle');
          toggle.type = 'checkbox';
          toggle.checked = enabled;
          toggle.disabled = !hasEnabled(name);
          toggle.title = '켜기 (그 모듈 페이지의 켜기 값)';
          toggle.addEventListener('change', () => tuning.set(name, 'enabled', toggle.checked));
          const link = button('te-link te-chain-name', `${index + 1}. ${labelOf(name)}`, `${labelOf(name)} 페이지로`, () => {
            if (tuning.pageIds().includes(name)) this.show(name);
          });
          item.append(toggle, link);
          const grip = el('span', 'te-chain-grip', '≡');
          grip.title = '끌어서 순서를 바꾼다';
          item.prepend(grip);
          item.draggable = true;
          item.addEventListener('dragstart', (event) => {
            dragFrom = index;
            event.dataTransfer?.setData('text/plain', name);
            item.classList.add('te-dragging');
          });
          item.addEventListener('dragend', () => {
            dragFrom = -1;
            item.classList.remove('te-dragging');
          });
          item.addEventListener('dragover', (event) => {
            if (dragFrom < 0) return;
            event.preventDefault();
            item.classList.add('te-drop');
          });
          item.addEventListener('dragleave', () => item.classList.remove('te-drop'));
          item.addEventListener('drop', (event) => {
            event.preventDefault();
            item.classList.remove('te-drop');
            if (dragFrom < 0 || dragFrom === index) return;
            commit(moveItem(current(), dragFrom, index), `${labelOf(current()[dragFrom])}을(를) ${index + 1}번째로 옮겼다.`);
          });
          const up = button('te-row', '▲', '앞으로', () => commit(moveItem(current(), index, index - 1), `${labelOf(name)}을(를) 앞으로 옮겼다.`));
          const down = button('te-row', '▼', '뒤로', () => commit(moveItem(current(), index, index + 1), `${labelOf(name)}을(를) 뒤로 옮겼다.`));
          const remove = button('te-row', '✕', '체인에서 뺀다 (값은 남는다)', () =>
            commit(
              current().filter((n) => n !== name),
              `${labelOf(name)}을(를) 뺐다.`,
            ),
          );
          up.disabled = index === 0;
          down.disabled = index === list.length - 1;
          const tools = el('span', 'te-chain-tools');
          tools.append(up, down, remove);
          item.append(tools);
          return item;
        }),
      );
      if (list.length === 0) items.append(el('li', 'te-chain-empty', '비었다. 후처리 없이 그린다.'));
      const rest = param.options.filter((name) => !list.includes(name));
      add.replaceChildren(
        ...rest.map((name) => {
          const option = el('option', undefined, labelOf(name));
          option.value = name;
          return option;
        }),
      );
      add.disabled = rest.length === 0;
      addButton.disabled = rest.length === 0;
    };
    render();
    return { page: pageId, key, param, element: head, box: wrap, refresh: render };
  }

  /** 묶음별 페이지 목록을 다시 그린다 (검색 중이면 맞는 페이지만, 묶음은 모두 펴서) */
  private renderJump(): void {
    this.pageList.replaceChildren();
    this.pageItems.clear();
    const tuning = this.tuning;
    if (!tuning) return;
    const searching = this.searching();
    const ids = this.visiblePageIds();
    for (const group of groupPages(ids, tuning.sections)) {
      const holdsCurrent = this.pageId !== null && group.ids.includes(this.pageId);
      const open = searching || group.name === '' || (this.sectionOpen.get(group.name) ?? holdsCurrent);
      const section = el('div', 'te-section');
      if (group.name) {
        const head = button('te-section-head', `${open ? '▾' : '▸'} ${group.name}`, open ? '묶음 접기' : '묶음 펴기', () => {
          this.sectionOpen.set(group.name, !open);
          this.renderJump();
        });
        head.append(el('span', 'te-section-count', String(group.ids.length)));
        head.disabled = searching;
        section.append(head);
      }
      if (open) {
        for (const id of group.ids) {
          const item = button('te-page', tuning.page(id).label, '', () => this.show(id));
          this.pageItems.set(id, item);
          section.append(item);
        }
      }
      this.pageList.append(section);
    }
    if (searching && ids.length === 0) this.pageList.append(el('p', 'te-search-empty', '맞는 값이 없습니다'));
    this.markCurrentPage();
    this.markPages();
  }

  /** 검색이나 ★ 거르기가 켜져 있는지 */
  private searching(): boolean {
    return this.lookOnly || searchTokens(this.searchInput.value).length > 0;
  }

  /** 검색에 맞는 값인지: 페이지 이름·묶음·값 이름·키·무리에 낱말이 다 들었고, ★만 보기면 룩 값 */
  private rowMatches(pageId: string, key: string, tokens = searchTokens(this.searchInput.value)): boolean {
    const tuning = this.tuning;
    if (!tuning) return true;
    if (this.lookOnly && !tuning.isLook(pageId, key)) return false;
    const page = tuning.page(pageId);
    const param = page.params[key];
    return matchesAll(tokens, page.label, sectionLabel(tuning, pageId), param?.label, key, param?.group);
  }

  /** 넘기고 목록에 보일 페이지: 검색 중이면 맞는 값이 하나라도 있는 페이지만 */
  private visiblePageIds(): string[] {
    const tuning = this.tuning;
    const ids = this.pageIds();
    if (!tuning || !this.searching()) return ids;
    const tokens = searchTokens(this.searchInput.value);
    return ids.filter((id) => Object.keys(tuning.page(id).params).some((key) => this.rowMatches(id, key, tokens)));
  }

  /** 검색을 바꿨다: 목록을 다시 그리고, 지금 페이지가 빠졌으면 첫 맞는 페이지로 간다 */
  private applySearch(): void {
    const ids = this.visiblePageIds();
    this.renderJump();
    if (this.pageId !== null && !ids.includes(this.pageId) && ids.length > 0) this.show(ids[0]);
    else this.filterRows();
  }

  /** 지금 페이지 값 칸에서 검색에 맞지 않는 값과 빈 무리를 숨긴다 */
  private filterRows(): void {
    const searching = this.searching();
    const tokens = searchTokens(this.searchInput.value);
    for (const row of this.rows) (row.box ?? row.element).classList.toggle('te-filtered', searching && !this.rowMatches(row.page, row.key, tokens));
    for (const folder of this.folders.values()) {
      const shown = this.rows.some((row) => folder.domElement.contains(row.element) && !(row.box ?? row.element).classList.contains('te-filtered'));
      folder.domElement.classList.toggle('te-filtered', searching && !shown);
    }
  }

  /** 검색 칸으로 간다 (`/` 키). 페이지가 없는 탭이면 `false` */
  focusSearch(): boolean {
    if (isPageless(this.modeValue) || !this.tuning) return false;
    this.searchInput.focus();
    this.searchInput.select();
    return true;
  }

  /** 목록에서 지금 페이지를 밝히고 보이게 한다. 접힌 묶음에 있으면 다시 그린다 */
  private markCurrentPage(): void {
    if (this.pageId !== null && !this.pageItems.has(this.pageId) && this.visiblePageIds().includes(this.pageId)) {
      this.sectionOpen.delete(sectionLabel(this.tuning, this.pageId));
      this.renderJump();
      return;
    }
    for (const [id, item] of this.pageItems) {
      const on = id === this.pageId;
      item.classList.toggle('te-on', on);
      item.setAttribute('aria-current', on ? 'page' : 'false');
      if (on) item.scrollIntoView({ block: 'nearest' });
    }
  }

  /** 목록 글: 저장 안 한 페이지 •, 꺼진 셰이더, 검색 중이면 맞는 값 수 */
  private markPages(): void {
    const tuning = this.tuning;
    if (!tuning) return;
    const dirty = new Set(tuning.dirtyPages());
    const searching = this.searching();
    const tokens = searchTokens(this.searchInput.value);
    for (const [id, item] of this.pageItems) {
      const label = tuning.page(id).label;
      const off = tuning.isActive(id) ? '' : ' (꺼짐)';
      const text = `${dirty.has(id) ? '• ' : ''}${label}${off}`;
      const hits = searching ? Object.keys(tuning.page(id).params).filter((key) => this.rowMatches(id, key, tokens)).length : 0;
      const shown = searching ? `${text} · ${hits}` : text;
      if (item.textContent !== shown) item.textContent = shown;
      item.classList.toggle('te-inactive', off !== '');
      item.title = off ? '지금 화면에 쓰이지 않는 셰이더' : '';
    }
  }

  /** 바뀐 값 점, 되돌리기 단추, 꺼진 셰이더, 저장 단추 */
  private refreshMarks(): void {
    const tuning = this.tuning;
    const pageId = this.pageId;
    if (tuning) {
      for (const row of this.rows) {
        const { page } = row;
        const dirty = tuning.isDirty(page, row.key);
        row.element.classList.toggle('te-dirty', dirty);
        let actions = row.element.querySelector<HTMLElement>(':scope > .te-row-actions');
        if (!actions) {
          actions = el('span', 'te-row-actions');
          actions.append(
            button('te-row', '↺', `${SAVED}으로`, () => tuning.resetToSaved(page, row.key)),
            button('te-row', '⌂', '기본값으로', () => tuning.resetToDefault(page, row.key)),
          );
          // 벡터 무리의 제목줄에 붙은 단추를 눌러도 무리가 접히지 않게 한다.
          actions.addEventListener('click', (event) => event.stopPropagation());
          row.element.append(actions);
        }
        const [toSaved, toDefault] = Array.from(actions.children) as HTMLButtonElement[];
        toSaved.hidden = !dirty;
        toDefault.hidden = sameAsDefault(tuning, page, row.key);
      }
      const active = pageId === null || tuning.isActive(pageId);
      this.root.classList.toggle('te-inactive', !active);
      this.title.title = active ? '' : '지금 화면에 쓰이지 않는 셰이더';
    }
    const dirty = new Set(tuning?.dirtyPages() ?? []);
    this.markPages();
    // 저장 안 한 페이지 수(지형은 하나로 센다)를 단추에 붙인다 (어느 페이지인지는 페이지 목록의 •)
    const unsaved = dirty.size + (this.sculpt.hasUnsaved ? 1 : 0);
    this.saveButton.disabled = unsaved === 0;
    const saveText = unsaved > 0 ? `저장 (${unsaved})` : '저장';
    if (this.saveButton.textContent !== saveText) this.saveButton.textContent = saveText;
    // 반영은 저장까지 해 주므로 저장 안 한 값만 있어도 켠다 (반영 중에는 publish()가 끈다)
    if (!this.publishing) this.publishButton.disabled = this.pendingFiles.length === 0 && unsaved === 0;
    const sculpting = this.modeValue === 'sculpt';
    this.undoButton.disabled = !this.history.canUndo && !(sculpting && this.sculpt.canUndo);
    this.redoButton.disabled = !this.history.canRedo && !(sculpting && this.sculpt.canRedo);
    this.compareButton.disabled = !this.compare && dirty.size === 0;
    this.compareButton.classList.toggle('te-on', this.compare !== null);
    this.compareButton.textContent = this.compare ? `B: ${SAVED}` : 'A/B 비교';
    this.flashButton.disabled = !tuning || !pageId || flashableColors(tuning, pageId).length === 0;
  }

  /** 원문 파일을 코드 편집기로 연다 (Vite 개발 서버의 `/__open-in-editor`). */
  private async openSource(path: string): Promise<void> {
    try {
      const response = await fetch(openInEditorUrl(path));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.setStatus(`열기: ${path}`);
    } catch (error) {
      this.setStatus(`열기 실패: ${path} (${(error as Error).message})`, true);
    }
  }

  /** 지금 페이지의 색 칸을 자홍과 원래 색으로 번갈아 넣는다. 놓으면 원래 색으로 돌린다. */
  private startFlash(): void {
    const tuning = this.tuning;
    const pageId = this.pageId;
    if (!tuning || !pageId || this.flash) return;
    const keys = flashableColors(tuning, pageId);
    if (keys.length === 0) return;
    const original = new Map(keys.map((key) => [key, [...(tuning.get(pageId, key) as number[])]]));
    let on = false;
    const tick = () => {
      on = !on;
      this.applying = true;
      for (const key of keys) tuning.set(pageId, key, on ? FLASH_COLOR : original.get(key));
      this.applying = false;
    };
    tick();
    this.flash = { pageId, original, timer: window.setInterval(tick, FLASH_MS) };
    this.flashButton.classList.add('te-on');
  }

  private stopFlash(): void {
    const flash = this.flash;
    if (!flash) return;
    this.flash = null;
    window.clearInterval(flash.timer);
    this.flashButton.classList.remove('te-on');
    const tuning = this.tuning;
    if (!tuning) return;
    this.applying = true;
    for (const [key, value] of flash.original) tuning.set(flash.pageId, key, value);
    this.applying = false;
  }

  /** A/B: 고친 값(A)을 치워 두고 저장된 값(B)을 보이거나, 치워 둔 값을 되돌린다. */
  private toggleCompare(): void {
    const tuning = this.tuning;
    if (!tuning) return;
    this.stopFlash();
    this.applying = true;
    if (this.compare) {
      applySnapshot(tuning, this.compare);
      this.compare = null;
      this.setStatus('A: 고친 값');
    } else {
      this.compare = tuning.toJSON();
      applySnapshot(tuning, savedSnapshot(tuning));
      this.setStatus(`B: ${SAVED}을 보는 중. 다시 누르면 고친 값으로 돌아간다. 다시 불러와야 보이는 값은 바뀌지 않는다.`);
    }
    this.applying = false;
    this.refreshMarks();
  }

  /** 룩 목록이 있는 콘텐츠에만 룩 값 붙여넣기 칸을 보인다 */
  private renderLookPaste(): void {
    this.lookPaste.hidden = !this.tuning || this.tuning.look.length === 0;
  }

  /** 배포 사이트 룩 패널에서 복사한 값을 넣는다. 저장은 저장 단추로 한다 */
  private pasteLook(): void {
    if (this.applyLookText(this.lookPasteText.value, '붙여 넣은')) this.lookPasteText.value = '';
  }

  /**
   * 배포 사이트 룩 패널의 "편집기로 보내기"가 주소로 넘긴 룩 값 (docs/tools/lookPanel.md). 튜닝이 붙으면 넣는다.
   * `index.ts`가 `attach` 앞에 부른다.
   */
  receiveLook(text: string): void {
    this.pendingLook = text;
    this.flushPendingLook();
  }

  private flushPendingLook(): void {
    if (this.pendingLook === null || !this.tuning) return;
    const text = this.pendingLook;
    this.pendingLook = null;
    this.applyLookText(text, '배포 사이트에서 보낸');
  }

  /** 룩 값 글을 넣는다. 넣었으면 `true` */
  private applyLookText(text: string, from: string): boolean {
    const tuning = this.tuning;
    if (!tuning) return false;
    const parsed = parseLookCopy(text, tuning.content);
    if ('problem' in parsed) {
      this.setStatus(`룩 값을 넣지 못했다: ${parsed.problem}`, true);
      return false;
    }
    const applied = applyLookValues(tuning, parsed.values);
    this.setStatus(`${from} 룩 값 ${applied.length}개를 넣었다. 저장하면 tuning.json에 쓴다.`);
    this.refreshMarks();
    return true;
  }

  private renderPresets(): void {
    const book = this.contentId ? readPresets(storage(), this.contentId) : {};
    const names = Object.keys(book).sort((a, b) => book[b].savedAt.localeCompare(book[a].savedAt));
    const selected = this.presetSelect.value;
    this.presetSelect.replaceChildren(
      ...names.map((name) => {
        const option = el('option', undefined, name);
        option.value = name;
        option.title = book[name].savedAt ? new Date(book[name].savedAt).toLocaleString() : '';
        return option;
      }),
    );
    if (names.includes(selected)) this.presetSelect.value = selected;
    this.presetSummary.textContent = `프리셋 (${names.length})`;
    const none = names.length === 0 || !this.tuning;
    this.presetSelect.disabled = none;
    this.presetLoad.disabled = none;
    this.presetDelete.disabled = none;
    this.presetDelete.textContent = '지우기';
    this.deleteArmed = 0;
  }

  private savePreset(): void {
    const tuning = this.tuning;
    if (!tuning || !this.contentId) return;
    const name = this.presetName.value.trim() || new Date().toLocaleString();
    const book = readPresets(storage(), this.contentId);
    book[name] = { savedAt: new Date().toISOString(), values: tuning.toJSON() };
    if (!writePresets(storage(), this.contentId, book)) {
      this.setStatus('프리셋을 담지 못했다 (브라우저 저장소를 쓸 수 없다).', true);
      return;
    }
    this.presetName.value = '';
    this.renderPresets();
    this.presetSelect.value = name;
    this.setStatus(`프리셋 "${name}"에 지금 값을 담았다 (이 브라우저에만 있다).`);
  }

  private loadPreset(): void {
    const tuning = this.tuning;
    const name = this.presetSelect.value;
    const preset = this.contentId ? readPresets(storage(), this.contentId)[name] : undefined;
    if (!tuning || !preset) return;
    this.stopFlash();
    const skipped = applySnapshot(tuning, preset.values);
    const reload = tuning.pageIds().some((pageId) =>
      Object.keys(tuning.page(pageId).params).some((key) => applyOf(tuning.param(pageId, key)) === 'reload' && tuning.isDirty(pageId, key)),
    );
    if (reload) this.reloadPending = true;
    const note = skipped > 0 ? ` 맞지 않는 값 ${skipped}개는 건너뛰었다.` : '';
    this.setStatus(`프리셋 "${name}"을 불러왔다. tuning.json에 쓰려면 저장한다.${note}`);
    this.refreshMarks();
  }

  private deletePreset(): void {
    const name = this.presetSelect.value;
    if (!this.contentId || !name) return;
    if (Date.now() > this.deleteArmed) {
      this.deleteArmed = Date.now() + 3000;
      this.presetDelete.textContent = '정말 지우기';
      window.setTimeout(() => {
        if (Date.now() > this.deleteArmed) this.presetDelete.textContent = '지우기';
      }, 3100);
      return;
    }
    const book = readPresets(storage(), this.contentId);
    delete book[name];
    writePresets(storage(), this.contentId, book);
    this.renderPresets();
    this.setStatus(`프리셋 "${name}"을 지웠다.`);
  }

  /**
   * 왼쪽 화면을 찍어 JPEG(품질 0.85)로 만든다. 크기와 이름은 메인 페이지의 지금 미리 보기를 따르고,
   * 비율이 다르면 가운데를 자른다 (docs/content/home.md "미리 보기 최신화"). 파일을 `src/`에 바로 쓰지 않는다 (D6).
   * `download`는 내려받고, `local`은 미리 보기 리소스로 로컬 시험 자리(`.assets/local/preview/<콘텐츠>.jpg`)에 넣는다.
   */
  private async capture(mode: 'download' | 'local'): Promise<void> {
    const canvas = contentCanvas();
    if (!canvas) {
      this.setStatus('찍을 캔버스가 없다.', true);
      return;
    }
    const id = this.contentId ?? 'screen';
    const image = this.contentId ? await previewImage(this.contentId) : null;
    const name = shotName(id, image);
    // 지금 미리 보기가 JPEG면 그 크기를 따른다.
    const size = image && /\.jpe?g$/i.test(assetEntryOf(image)?.file ?? '') ? await imageSize(findAssetUrl(image)) : null;
    const { width, height } = size ?? DEFAULT_SHOT;
    // 미리 보기 그림에 안내선이 찍히지 않게 이 프레임만 그리드를 걷는다
    this.grid.pause(true);
    // three.js 캔버스는 그린 직후에만 읽을 수 있다. 지금 건 프레임 요청은 콘텐츠가 그린 뒤에 돈다.
    const blob = await new Promise<Blob | null>((resolve) =>
      requestAnimationFrame(() => {
        const out = document.createElement('canvas');
        out.width = width;
        out.height = height;
        const crop = coverCrop(canvas.width, canvas.height, width, height);
        const context = out.getContext('2d');
        if (!context) return resolve(null);
        context.drawImage(canvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
        out.toBlob(resolve, 'image/jpeg', 0.85);
      }),
    ).finally(() => this.grid.pause(false));
    if (!blob) {
      this.setStatus('화면을 찍지 못했다.', true);
      return;
    }
    if (mode === 'local') {
      const previewId = image ?? `preview/${id}`;
      if (!assetEntryOf(previewId)) {
        this.setStatus(`${previewId}가 리소스 목록에 없다. 새 미리 보기는 npm run assets:draft -- ${previewId} <파일>로 초안을 만든다.`, true);
        return;
      }
      try {
        const path = await putLocalAsset(previewId, 'jpg', blob);
        this.setStatus(
          `찍어 넣음: ${path} (${width}×${height}). 메인 페이지에서 보고, 리소스 칸에서 ${previewId}를 확정한다. 커밋할 때 contents.json의 updated를 고친다.`,
        );
        void this.assets?.refresh();
      } catch (error) {
        this.setStatus(`넣지 못했다: ${(error as Error).message}`, true);
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.setStatus(
      `찍음: ${name} (${width}×${height}). 미리 보기로 쓰려면 npm run assets:add -- ${image ?? `preview/${id}`} <내려받은 ${name}>로 올리고 커밋할 때 contents.json의 updated를 고친다.`,
    );
  }

  /** 저장 안 한 값을 모두 파일에 쓴다 (저장 단추, Ctrl+S). 자동 저장은 없다 (2026-12-21 사용자 요청, D16) */
  save(): Promise<void> {
    this.saving = this.saving.then(() => this.write());
    return this.saving;
  }

  private async write(): Promise<void> {
    const tuning = this.tuning;
    // Ctrl+S는 단추가 꺼져 있어도 온다: 쓸 것이 없으면 파일을 건드리지 않는다
    if (!this.hasUnsaved() && !this.saveFailed) {
      this.setStatus('저장할 값이 없다 (모두 저장됨).');
      return;
    }
    if (!tuning) {
      if (this.sculpt.hasUnsaved) this.saveFailed = !(await this.sculpt.save());
      this.refreshMarks();
      return;
    }
    this.saveButton.disabled = true;
    try {
      // tuning.json과, 값을 따로 두는 페이지(배치 파일 `layout.json`, 결정 C8) 중 바뀐 것. 하나라도 실패하면 저장 표시를 하지 않는다
      const saved = tuning.toJSON();
      const files = tuning.saveFiles();
      const before = new Map(tuning.savedFiles().map((f) => [f.file, f.values]));
      for (const { file, values } of files) {
        const response = await fetch(SAVE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file, values, base: before.get(file) }),
        });
        const result = (await response.json()) as { error?: string; path?: string };
        if (!response.ok) throw new Error(`${file}: ${result.error ?? `HTTP ${response.status}`}`);
      }
      tuning.markSaved(undefined, saved);
      // 지형은 값 파일과 따로 쓴다 (지형 탭의 붓, terrain.json)
      const written = files.map((f) => f.file);
      if (this.sculpt.hasUnsaved) {
        if (!(await this.sculpt.save())) throw new Error('지형을 저장하지 못했다');
        written.push('지형');
      }
      const time = new Date().toLocaleTimeString();
      this.saveFailed = false;
      this.setStatus(`${time} 저장: ${written.join(', ')}.${!this.canPublish ? ' 보이는 모습이 바뀌었으면 커밋할 때 contents.json의 updated와 미리 보기를 고친다.' : ' 다 고쳤으면 main에 반영한다.'}`);
      this.reloadButton.hidden = !this.reloadPending;
      void this.refreshPending();
    } catch (error) {
      this.setStatus(`저장 실패: ${(error as Error).message}. 저장 단추로 다시 저장한다.`, true);
      this.saveFailed = true;
    }
    this.refreshMarks();
  }

  /** 반영 안 한 값 파일과 main이 앞선 만큼을 다시 읽어 바닥 줄을 고친다. `fetch`면 원격도 새로 받는다 */
  private async refreshPending(fetchMain = false): Promise<void> {
    if (!this.canPublish) return;
    let behind = 0;
    try {
      const status = (await (await fetch(fetchMain ? `${PENDING_URL}?fetch` : PENDING_URL)).json()) as { files?: string[]; behind?: number };
      this.pendingFiles = status.files ?? [];
      behind = status.behind ?? 0;
    } catch {
      this.pendingFiles = [];
    }
    const n = this.pendingFiles.length;
    // 반영 안 한 값 파일 수는 단추 글에, 파일 목록과 main과의 차이는 단추 설명에 둔다
    this.publishButton.textContent = n > 0 ? `main에 반영 (${n})` : 'main에 반영';
    const state = n > 0 ? `반영 안 한 값 파일 ${n}개:\n${this.pendingFiles.join('\n')}` : behind > 0 ? '반영할 값 없음' : 'main과 같음';
    this.publishButton.title = `${state}\n\n저장한 값 파일(tuning.json·layout.json·terrain.json)만 main에 커밋하고 push한다`;
    this.behindRow.hidden = behind === 0;
    this.behindInfo.textContent = `main이 ${behind}커밋 앞서 있음`;
    if (!this.publishing) this.publishButton.disabled = n === 0 && !this.hasUnsaved();
  }

  /**
   * 원래 폴더 서버에서 main과 주고받는다: 저장한 값 파일을 반영하거나(`PUBLISH_URL`) 최신을 받는다(`SYNC_URL`). tools/tuning/publish.mjs.
   * 다른 곳에서 바뀐 값은 저절로 합쳐지고, 같은 값이 다르게 바뀌었으면 고르게 한 뒤 다시 한다.
   */
  private async withMain(url: string, choices: ValueChoices = {}): Promise<void> {
    // 저장 안 한 값이 있으면 먼저 저장한다. `saveFiles()`는 tuning.json을 늘 담아 바뀐 값이 없어도 비지 않으므로 바뀐 페이지로 본다.
    if (this.publishing) return;
    this.publishing = true;
    this.conflictBox.hidden = true;
    this.publishButton.disabled = true;
    this.syncButton.disabled = true;
    const name = url === SYNC_URL ? '최신 받기' : '반영';
    const finish = async () => {
      this.publishing = false;
      this.syncButton.disabled = false;
      await this.refreshPending();
    };
    this.stopFlash();
    if (this.compare) this.toggleCompare();
    // 저장 안 한 값(지형 포함)은 반영 전에 저장한다
    if (this.hasUnsaved()) {
      await this.save();
      if (this.saveFailed) return finish();
    }
    this.setStatus(url === SYNC_URL ? '최신 main을 받는 중…' : 'main에 반영하는 중…');
    try {
      const response = await fetch(url, { method: 'POST', body: JSON.stringify({ choices }) });
      const result = (await response.json()) as {
        error?: string;
        conflicts?: ValueConflict[];
        commit?: string | null;
        files?: string[];
        moved?: boolean;
        dropped?: { path: string }[];
      };
      if (result.conflicts?.length) {
        this.askConflicts(result.conflicts, choices, (next) => void this.withMain(url, next));
        this.setStatus('');
        return finish();
      }
      if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
      const said = [
        url === SYNC_URL
          ? '최신 main을 받았다. 고친 값은 그대로 있다.'
          : result.commit
            ? `${new Date().toLocaleTimeString()} 반영: ${result.commit.slice(0, 7)} (${(result.files ?? []).join(', ')}). 보이는 모습이 바뀌었으면 미리 보기 그림도 다시 찍어 확정한다.`
            : '반영할 값이 없다.',
      ];
      if (result.dropped?.length) said.push(`main에서 없어져 뺀 값: ${result.dropped.map(({ path }) => path).join(', ')}`);
      this.setStatus(said.join(' '));
      if (result.moved) {
        // 폴더의 코드와 값이 바뀌었다: 화면이 들고 있는 옛 값을 버리고 새로 연다
        sessionStorage.setItem(NOTICE_KEY, said.join(' '));
        this.leaving = true;
        location.reload();
        return;
      }
    } catch (error) {
      this.setStatus(`${name} 실패: ${(error as Error).message}`, true);
    }
    return finish();
  }

  /** 다시 불러오기 전에 남긴 말을 보인다 */
  private showNotice(): void {
    const notice = sessionStorage.getItem(NOTICE_KEY);
    if (notice === null) return;
    sessionStorage.removeItem(NOTICE_KEY);
    this.setStatus(notice);
  }

  /** 같은 값이 main에서도 다르게 바뀌었다: 값마다 쓸 쪽을 고른다 (처음은 내 값) */
  private askConflicts(conflicts: readonly ValueConflict[], before: ValueChoices, go: (choices: ValueChoices) => void): void {
    const text = (value: unknown) => (value === undefined ? '없음' : typeof value === 'object' ? JSON.stringify(value) : String(value));
    const picks = conflicts.map((conflict) => {
      const row = el('label', 'te-conflict');
      const select = el('select');
      for (const [take, label, value] of [['mine', '내 값', conflict.mine], ['theirs', 'main 값', conflict.theirs]] as const) {
        const option = el('option', undefined, `${label} ${text(value)}`);
        option.value = take;
        select.append(option);
      }
      const name = el('span', undefined, this.valueName(conflict));
      name.title = `${conflict.file}: ${conflict.path}`;
      row.append(name, select);
      return { conflict, row, select };
    });
    const actions = el('div', 'te-actions');
    actions.append(
      button('te-action te-save', '고른 값으로 계속', '고른 값으로 합치고 이어서 한다', () => {
        const choices: ValueChoices = structuredClone(before);
        for (const { conflict, select } of picks) (choices[conflict.file] ??= {})[conflict.path] = { take: select.value as 'mine' | 'theirs', theirs: conflict.theirs };
        go(choices);
      }),
      button('te-action', '취소', '아무것도 바꾸지 않는다', () => (this.conflictBox.hidden = true)),
    );
    this.conflictBox.replaceChildren(el('p', undefined, '같은 값이 main에서도 바뀌었습니다. 쓸 값을 고르세요.'), ...picks.map(({ row }) => row), actions);
    this.conflictBox.hidden = false;
  }

  /** 값 경로를 패널에 보이는 이름으로. 이 콘텐츠의 튜닝 값이 아니면 경로 그대로 */
  private valueName({ file, path }: ValueConflict): string {
    const [pageId, key] = path.split('.');
    const page = this.tuning?.file === file && this.tuning.pageIds().includes(pageId) ? this.tuning.page(pageId) : null;
    return page ? `${page.label} · ${page.params[key]?.label ?? key}` : path;
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('te-error', error);
  }

  private async loadInfo(): Promise<void> {
    try {
      const { root, publish } = (await (await fetch(INFO_URL)).json()) as { root: string; publish?: boolean };
      this.drawer.append(el('p', 'te-root', `저장 폴더: ${root}`));
      if (publish) {
        this.canPublish = true;
        this.publishButton.hidden = false;
        this.showNotice();
        void this.refreshPending(true);
        this.mainTimer = window.setInterval(() => document.visibilityState === 'visible' && !this.publishing && void this.refreshPending(true), MAIN_CHECK_MS);
        // 반영 안 한 값이 남은 채 창을 닫으면 브라우저가 한 번 묻는다
        window.addEventListener('beforeunload', (event) => {
          if (this.pendingFiles.length > 0 && !this.leaving) event.preventDefault();
        });
      }
    } catch {
      this.setStatus('저장 경로(/__tuning/)가 없다. 개발 서버(npm run dev)에서 연다.', true);
    }
  }
}

/** 왼쪽에 보이는 콘텐츠 캔버스: 메인 페이지면 게임기 캔버스(`#home canvas`), 씬이면 엔진 캔버스(`#game`) */
function contentCanvas(): HTMLCanvasElement | null {
  const home = document.querySelector<HTMLCanvasElement>('#home .handheld-canvas');
  if (home && home.width > 0 && home.offsetParent !== null) return home;
  const game = document.getElementById('game');
  return game instanceof HTMLCanvasElement && game.width > 0 ? game : null;
}

/**
 * 메인 페이지의 콘텐츠 목록에서 미리 보기 그림 이름. 편집기는 `content/home/`을 가져오지 않으므로
 * (계층 규칙, src/layers.test.ts) 개발 서버에서 원본 파일을 읽는다.
 */
async function previewImage(contentId: string): Promise<string | null> {
  try {
    const response = await fetch('/src/content/home/contents.json');
    return response.ok ? previewImageOf(await response.json(), contentId) : null;
  } catch {
    return null;
  }
}

/** 그림 파일의 크기. 못 읽으면 null */
const imageSize = (url: string): Promise<{ width: number; height: number } | null> =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });

/** 셰이더 모드에서 넘기는 페이지. 오브젝트 배치 페이지(`kind: 'objects'`)는 오브젝트 모드에서, 소리 페이지는 소리 모드에서 바꾼다. */
const shaderPageIds = (tuning: Tuning | null): string[] => tuning?.pageIds().filter((id) => tuning.page(id).kind === undefined) ?? [];
const soundPageIds = (tuning: Tuning | null): string[] => tuning?.pageIds().filter((id) => tuning.page(id).kind === 'sound') ?? [];

const isBright = (value: Value): boolean => Array.isArray(value) && (value as unknown[]).some((c) => typeof c === 'number' && c > 1);

const numberStep = (param: Param): number | undefined => {
  if (param.type === 'number') return param.step ?? autoStep(param.min, param.max);
  if (param.type === 'vec2' || param.type === 'vec3' || param.type === 'vec4') {
    if (param.step !== undefined) return param.step;
    if (param.min !== undefined && param.max !== undefined) return autoStep(param.min, param.max);
    return 0.001;
  }
  return undefined;
};

const sameAsDefault = (tuning: Tuning, pageId: string, key: string): boolean => {
  const a = tuning.get(pageId, key) as Value;
  const b = tuning.defaultOf(pageId, key);
  return Array.isArray(a) && Array.isArray(b) ? a.every((c, i) => c === b[i]) : a === b;
};

/** 페이지가 든 묶음 이름 (묶음을 밝히지 않은 콘텐츠면 빈 글) */
function sectionLabel(tuning: Tuning | null, pageId: string): string {
  if (!tuning || tuning.sections.length === 0) return '';
  return sectionOf(pageId, tuning.sections);
}
