import { storageKey } from '../storage/namespace';
import { debugControls, flagHref } from './debugControls';
import { FrameGraph } from './frameGraph';
import { FrameMeter, formatFrameStats, type FrameStats } from './meter';
import { loadTrace } from './loadTrace';
import { PanelLayout } from './panelLayout';
import { panelGroups, type PanelGroup } from './panelModel';
import { attachTips } from './panelTip';
import { PanelView } from './panelView';
import { Profiler, type ProfileStats } from './profiler';
import { compareVersion, currentVersion, describeVersion, fetchDeployedVersion, formatVersionLine, formatVersionTag, versionName, type BuildVersion, type VersionCheck } from './version';

/** 이 페이지의 공용 프로파일러. 실행 틀이 프레임마다 시간을 넣고, 프레임 표시가 간격마다 꺼낸다. */
export const profiler = new Profiler(undefined, undefined, undefined, () => !Number.isNaN(loadTrace.readyAt));

/** 자세한 표시를 끈 것을 기억하는 열쇠 (`'0'`이면 끔). 같은 출처의 콘텐츠 틀(iframe)도 같은 값을 읽는다. 옛 값 `'1'`(켬)도 켬으로 읽는다. */
const DETAIL_KEY = 'gameblog.profile';
/** 자세한 표시를 켜고 끄는 주소 쿼리: `?profile`(켜기), `?profile=0`(끄기) */
const DETAIL_PARAM = 'profile';
/** 자세한 표시를 접었는지 기억하는 열쇠 (`'1'`이면 접힘) */
const COLLAPSE_KEY = 'gameblog.profile.collapsed';
/** 사람이 접거나 편 묶음을 기억하는 열쇠 (`{"cpu":false,"draw":true}`) */
const GROUPS_KEY = 'gameblog.profile.groups';
/** 이보다 좁은 화면(CSS px)에서는 측정 묶음이 접힌 채 시작한다 */
const NARROW_WIDTH = 600;
/** 배포된 버전을 다시 받는 간격 (docs/lib/profiler/version.md "버전") */
const VERSION_CHECK_MS = 60_000;
/** 프레임 간격 그래프를 다시 그리는 가장 짧은 간격 (ms). 매 프레임 그리면 휴대폰에서 캔버스 2D와 합성이 매 프레임 든다 */
const GRAPH_REFRESH_MS = 100;

let latest: FrameStats | null = null;
let latestStats: ProfileStats | null = null;
let installed = false;

/** 공용 측정기가 마지막으로 낸 프레임 수치. 아직 없으면 null. 콘텐츠의 디버그 보기가 따로 재지 않고 이것을 읽는다. */
export function latestFrameStats(): FrameStats | null {
  return latest;
}

/**
 * 공용 프로파일러가 마지막으로 낸 CPU·GPU·메모리 수치. 아직 없으면 null.
 * GPU·메모리·그리기 호출은 `profiler.enable()`(또는 `?profile`)로 켜야 값이 든다.
 */
export function latestProfile(): ProfileStats | null {
  return latestStats;
}

/**
 * 주소 쿼리와 기억한 값으로 자세한 표시를 켤지 정한다. `store`는 기억할 값(`'0'`, 끔), 지울 것(`null`), 그대로(`undefined`).
 * 기본은 켬이다 (2026-12-21 사용자 요청: 프로파일을 기본으로). `?profile=0`(`off`)은 끄고 기억한다,
 * `?profile`·`?profile=1`은 켜고 끈 기억을 지운다, 없으면 기억한 값을 따른다.
 */
export function detailFlag(search: string, stored: string | null): { show: boolean; store: '0' | null | undefined } {
  const value = new URLSearchParams(search).get(DETAIL_PARAM);
  if (value === null) return { show: stored !== '0', store: undefined };
  if (value === '0' || value === 'off') return { show: false, store: '0' };
  return { show: true, store: null };
}

function readDetailFlag(): boolean {
  try {
    const key = storageKey(DETAIL_KEY);
    const { show, store } = detailFlag(window.location.search, window.localStorage.getItem(key));
    if (store === '0') window.localStorage.setItem(key, store);
    else if (store === null) window.localStorage.removeItem(key);
    return show;
  } catch {
    // 저장소를 막은 브라우저: 주소 쿼리만 따른다.
    return detailFlag(window.location.search, null).show;
  }
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(storageKey(COLLAPSE_KEY)) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    const key = storageKey(COLLAPSE_KEY);
    if (collapsed) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // 저장소를 막은 브라우저: 이번 방문에서만 접힌다.
  }
}

function readGroups(): Record<string, boolean> {
  try {
    return parseGroups(window.localStorage.getItem(storageKey(GROUPS_KEY)));
  } catch {
    return {};
  }
}

/** 기억한 묶음 접힘. 망가졌거나 참·거짓이 아닌 값은 버린다 */
export function parseGroups(stored: string | null): Record<string, boolean> {
  if (!stored) return {};
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  } catch {
    return {};
  }
}

function writeGroups(groups: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(storageKey(GROUPS_KEY), JSON.stringify(groups));
  } catch {
    // 저장소를 막은 브라우저: 이번 방문에서만 따른다.
  }
}

/**
 * 자세한 표시를 접고 펴는 단추를 단추 줄에 둔다. 접으면 첫 줄과 단추 줄만 남아 다시 펼 수 있다.
 * 접힘은 localStorage에 기억한다 (2026-12-15 사용자 요청). 단추는 휴대폰에서도 누르기 쉽게 키웠다.
 */
function createCollapseButton(panel: HTMLElement, bar: HTMLElement, onChange: (collapsed: boolean) => void): void {
  let collapsed = readCollapsed();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'frame-counter-collapse';
  const apply = () => {
    panel.classList.toggle('is-collapsed', collapsed);
    button.textContent = collapsed ? '▸ debug' : '▾ fold';
    button.setAttribute('aria-expanded', String(!collapsed));
    onChange(collapsed);
  };
  button.addEventListener('click', () => {
    collapsed = !collapsed;
    writeCollapsed(collapsed);
    apply();
  });
  bar.append(button);
  apply();
}

/**
 * 화면 왼쪽 위에 지금 프레임 수와 디버그 패널을 띄운다 (docs/lib/profiler/debugPanel.md "디버그 패널"). 메인 페이지·씬 모두 `main.ts`가 한 번 부른다.
 * 콘텐츠의 그리기 고리와 따로 requestAnimationFrame을 돌려 브라우저가 실제로 화면을 그리는 빠르기를 재고,
 * 간격마다 공용 프로파일러의 CPU·GPU·메모리 값을 함께 모은다. 첫 줄 끝에는 이 페이지의 버전명(`2026.12.14-3`)을 늘 붙인다 (2026-12-14 사용자 요청).
 * 자세한 표시(디버그 패널)는 기본으로 켜져 있다 (2026-12-21 사용자 요청). 첫 줄 밑에 접기·트레이스 단추, 프레임 간격 그래프,
 * 접을 수 있는 측정 묶음(`panelModel.ts`), 단추 줄 둘(씬 값 `scene`, 주소 값 `url`, `debugControls.ts`), 버전 줄(PR·커밋·시각)을 둔다. `?profile=0`이면 첫 줄만 보인다.
 * 버전은 콘솔에도 한 번 적는다. 배포 사이트에서는 배포된 버전을 1분마다 다시 받아 더 새 배포가 나왔으면 `new 2026.12.14-4: reload`로 알린다.
 * 글은 누르기를 막지 않고(`pointer-events: none`, 단추·묶음 제목·구간 줄만 누를 수 있다), 캔버스 그림(`toDataURL` 미리 보기)에는 들지 않는다.
 */
export function showFrameCounter(host: HTMLElement = document.body): void {
  if (installed) return;
  installed = true;
  const detailed = readDetailFlag();
  if (detailed) profiler.enable();
  const label = document.createElement('div');
  label.className = 'frame-counter';
  const head = document.createElement('div');
  head.className = 'frame-counter-head';
  head.setAttribute('aria-hidden', 'true');
  head.textContent = '-- FPS';
  label.append(head);
  host.append(label);
  const version = currentVersion();
  if (version) console.info(`GameBlog ${describeVersion(version)}`);
  let versionCheck: VersionCheck = { state: 'checking' };
  if (version && !version.dev) {
    const check = () => void fetchDeployedVersion().then((deployed) => (versionCheck = compareVersion(version, deployed)));
    check();
    window.setInterval(check, VERSION_CHECK_MS);
  }
  const panel = detailed ? createPanel(label, version) : null;
  const meter = new FrameMeter();
  let lastGraph = -Infinity;
  const loop = (now: number) => {
    const stats = meter.tick(now);
    if (panel && !panel.collapsed && now - lastGraph >= GRAPH_REFRESH_MS) {
      lastGraph = now;
      panel.graph.draw((out) => profiler.recentIntervals(out), profiler.hitchThresholdMs);
    }
    if (stats) {
      latest = stats;
      latestStats = profiler.collect(stats);
      const tag = formatVersionTag(version, versionCheck);
      head.textContent = tag ? `${formatFrameStats(stats)}  ${tag}` : formatFrameStats(stats);
      if (panel && !panel.collapsed) {
        panel.version.textContent = formatVersionLine(version, versionCheck);
        panel.refresh(latestStats);
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

interface Panel {
  readonly version: HTMLElement;
  readonly graph: FrameGraph;
  readonly collapsed: boolean;
  /** 측정 묶음을 새 값으로 고치고, 단추 줄을 지금 목록에 맞춘다 (바뀌었을 때만 다시 만든다) */
  refresh(stats: ProfileStats): void;
}

/** 디버그 패널: 단추 줄(접기·트레이스), 그래프, 측정 묶음, 단추 줄 둘, 버전 줄 */
function createPanel(label: HTMLElement, version: BuildVersion | null): Panel {
  label.classList.add('is-panel');
  const bar = document.createElement('div');
  bar.className = 'frame-counter-bar';
  label.append(bar);
  let collapsed = false;
  createCollapseButton(label, bar, (value) => (collapsed = value));
  createTraceButton(bar, version);
  // 최근 프레임 간격 막대 그래프 (튄 프레임은 빨강, docs/lib/profiler.md "튄 프레임")
  const graph = new FrameGraph(label);
  const body = document.createElement('div');
  body.className = 'profile-groups';
  label.append(body);
  const layout = new PanelLayout();
  let shown: readonly PanelGroup[] = [];
  const opened = readGroups();
  // 좁은 화면(휴대폰)은 측정 묶음을 접어 시작해 화면을 덜 덮는다. 콘텐츠가 적은 묶음(`note:`)은 그대로 펼친다
  const narrow = window.innerWidth < NARROW_WIDTH;
  const view = new PanelView(body, {
    isOpen: (id) => opened[id] ?? (narrow && !id.startsWith('note:') ? false : undefined),
    onToggle: (id, open) => {
      opened[id] = open;
      writeGroups(opened);
      view.render(shown);
    },
    // 구간을 끄고 켠다 (주소를 바꾸지 않고 비교, 2026-12-14 사용자 요청). 줄 모습은 다음 모음에서 바뀐다
    onSection: (name) => profiler.setSection(name, !profiler.sectionOn(name)),
  });
  attachTips(label, label.parentElement ?? document.body);
  const controls = createControlRows(label);
  const versionLine = document.createElement('div');
  versionLine.className = 'frame-counter-version';
  label.append(versionLine);
  return {
    version: versionLine,
    graph,
    get collapsed() {
      return collapsed;
    },
    refresh(stats) {
      shown = layout.settle(panelGroups(stats, loadTrace.formatLines()));
      view.render(shown);
      controls.refresh();
    },
  };
}

/** 단추 줄 하나. 맨 앞에 줄 이름(`scene`, `url`)을 적고, 단추가 없으면 숨는다 */
function createRow(parent: HTMLElement, name: string): { set(buttons: HTMLButtonElement[]): void } {
  const row = document.createElement('div');
  row.className = 'frame-counter-toggles';
  row.hidden = true;
  parent.append(row);
  return {
    set(buttons) {
      const tag = document.createElement('span');
      tag.className = 'frame-counter-row-name';
      tag.textContent = name;
      row.replaceChildren(tag, ...buttons);
      row.hidden = buttons.length === 0;
    },
  };
}

function toggleButton(name: string, on: boolean, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.setAttribute('aria-pressed', String(on));
  button.addEventListener('click', onClick);
  return button;
}

/** 트레이스 파일 이름: `gameblog-trace-2026.12.14-21-0829.json` (버전과 저장한 시각) */
export function traceFileName(version: BuildVersion | null, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const name = version ? versionName(version) : 'unknown';
  return `gameblog-trace-${name}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}.json`;
}

/**
 * 단추 줄에 `save trace` 단추를 둔다. 누르면 남겨 둔 최근 프레임(약 17초)을 크롬 트레이스 JSON 파일로 내려받는다
 * (docs/lib/profiler.md "튄 프레임": Perfetto에서 열거나 대화에 올려 함께 본다). 튄 직후에 누르면 그 프레임이 든다.
 */
function createTraceButton(parent: HTMLElement, version: BuildVersion | null): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'frame-counter-trace';
  button.textContent = 'save trace';
  button.addEventListener('click', () => {
    const at = new Date();
    const trace = profiler.exportTrace({
      version: version ? describeVersion(version) : 'unknown',
      savedAt: at.toISOString(),
      userAgent: navigator.userAgent,
      screen: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`,
      query: window.location.search || '(없음)',
      ...loadTrace.info,
    });
    // 로딩·초기화 단계, 힙 곡선, 내려받은 자원 (docs/lib/loadTrace.md)
    trace.traceEvents.push(...loadTrace.toTraceEvents());
    const url = URL.createObjectURL(new Blob([JSON.stringify(trace)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = traceFileName(version, at);
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  parent.append(button);
}

/**
 * 씬이 올린 단추 (`debugControls.ts`): `scene` 줄은 바로 켜고 끄는 값, `url` 줄은 주소 쿼리 값(누르면 쿼리를 바꿔 다시 불러온다).
 * 목록이 바뀌었거나 바로 단추의 값이 바뀌었을 때만 다시 만든다.
 */
function createControlRows(parent: HTMLElement): { refresh(): void } {
  const scene = createRow(parent, 'scene');
  const url = createRow(parent, 'url');
  let shownVersion = -1;
  let shownState = '';
  const refresh = () => {
    const toggles = debugControls.toggleList();
    const state = toggles.map((t) => (t.get() ? 1 : 0)).join('');
    if (shownVersion === debugControls.version && shownState === state) return;
    shownVersion = debugControls.version;
    shownState = state;
    scene.set(
      toggles.map((toggle) =>
        toggleButton(toggle.name, toggle.get(), () => {
          toggle.set(!toggle.get());
          refresh();
        }),
      ),
    );
    url.set(
      debugControls.flagList().map((flag) =>
        toggleButton(flag.param, flag.on, () => {
          window.location.assign(flagHref(window.location.href, flag));
        }),
      ),
    );
  };
  return { refresh };
}
