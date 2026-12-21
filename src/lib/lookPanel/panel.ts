/**
 * 배포 사이트 룩 패널의 화면 (docs/tools/lookPanel.md). `index.ts`가 처음 열 때 내려받는다.
 * 룩 값마다 칸 하나를 무리(빛·둘레 빛·색·그림자·후처리)별로 늘어놓고, 바꾸면 튜닝에 넣고 이 브라우저에 기억한다.
 * 편집기(`src/editor/`)와 달리 lil-gui 없이 DOM만 쓴다 (편집기 코드는 배포 번들에 들지 않는다, 결정 D2).
 */
import { setEditorOpen } from '../editable';
import { currentVersion, versionName } from '../profiler/version';
import { applyOf, lookByGroup, splitLookRef, type Param, type Tuning, type Value } from '../tuning';
import { changedLookValues, colorToHex, editorLookHref, formatLookCopy, hexToColor, lookStoreKey } from './overrides';
import './lookPanel.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (text: string, title: string, onClick: () => void): HTMLButtonElement => {
  const item = el('button', 'look-button', text);
  item.type = 'button';
  item.title = title;
  item.addEventListener('click', onClick);
  return item;
};

/** 수 칸의 걸음: 범위의 1/200쯤을 보기 좋은 수로 */
const stepOf = (param: Param): number => {
  if ('step' in param && param.step) return param.step;
  if (param.type === 'int') return 1;
  if ('min' in param && 'max' in param && typeof param.min === 'number' && typeof param.max === 'number') {
    const raw = (param.max - param.min) / 200;
    return Number(raw.toPrecision(1)) || 0.01;
  }
  return 0.01;
};

const shown = (value: number, step: number): string => {
  const digits = Math.max(0, Math.min(4, Math.ceil(-Math.log10(step))));
  return value.toFixed(digits);
};

interface Row {
  readonly page: string;
  readonly key: string;
  refresh(): void;
}

/** 수 하나의 막대와 숫자 */
function numberControl(min: number, max: number, step: number, read: () => number, write: (value: number) => void): { root: HTMLElement; refresh(): void } {
  const root = el('span', 'look-number');
  const range = el('input');
  range.type = 'range';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  const out = el('output');
  const refresh = () => {
    range.value = String(read());
    out.textContent = shown(read(), step);
  };
  range.addEventListener('input', () => {
    write(Number(range.value));
    out.textContent = shown(read(), step);
  });
  root.append(range, out);
  refresh();
  return { root, refresh };
}

/** 값 하나의 칸 */
function control(tuning: Tuning, page: string, key: string, param: Param, onChange: () => void): { root: HTMLElement; refresh(): void } {
  const read = () => tuning.get(page as never, key as never) as Value;
  const write = (value: unknown) => {
    tuning.set(page, key, value);
    onChange();
  };
  if (param.type === 'number' || param.type === 'int') {
    return numberControl(param.min, param.max, stepOf(param), () => read() as number, write);
  }
  if (param.type === 'bool') {
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => write(box.checked));
    const refresh = () => (box.checked = read() as boolean);
    refresh();
    return { root: box, refresh };
  }
  if (param.type === 'select') {
    const select = el('select');
    for (const option of param.options) select.append(Object.assign(el('option', undefined, option), { value: option }));
    select.addEventListener('change', () => write(select.value));
    const refresh = () => (select.value = read() as string);
    refresh();
    return { root: select, refresh };
  }
  if (param.type === 'color' && (read() as number[]).every((c) => c <= 1)) {
    const picker = el('input');
    picker.type = 'color';
    picker.addEventListener('input', () => write(hexToColor(picker.value, param.space)));
    const refresh = () => (picker.value = colorToHex(read() as number[], param.space));
    refresh();
    return { root: picker, refresh };
  }
  if (param.type === 'color' || param.type === 'vec2' || param.type === 'vec3' || param.type === 'vec4') {
    // 벡터와 1을 넘는 밝은 색은 성분마다 막대
    const root = el('span', 'look-vector');
    const size = (read() as number[]).length;
    const min = param.type === 'color' ? 0 : (param.min ?? -1);
    const max = param.type === 'color' ? Math.max(2, ...(read() as number[])) * 1.5 : (param.max ?? 1);
    const step = param.type === 'color' ? 0.01 : (param.step ?? stepOf({ ...param, min, max } as Param));
    const parts = Array.from({ length: size }, (_, i) =>
      numberControl(
        min,
        max,
        step,
        () => (read() as number[])[i],
        (value) => {
          const next = [...(read() as number[])];
          next[i] = value;
          write(next);
        },
      ),
    );
    root.append(...parts.map((part) => part.root));
    return { root, refresh: () => parts.forEach((part) => part.refresh()) };
  }
  return { root: el('span', undefined, String(read())), refresh: () => {} };
}

/** 패널을 연다. 돌려받은 `close`로 닫는다 */
export function openLookPanel(tuning: Tuning, onClose: () => void): { close(): void } {
  const storeKey = lookStoreKey(tuning.content);
  const root = el('aside', 'look-panel');
  root.setAttribute('aria-label', '룩 패널');
  // 패널 안의 입력이 씬 조작(포인터 잠금·키)으로 가지 않게 막는다
  for (const type of ['keydown', 'keyup', 'wheel', 'mousemove', 'pointerdown', 'pointerup', 'click', 'contextmenu', 'touchstart', 'touchmove']) {
    root.addEventListener(type, (event) => event.stopPropagation());
  }
  const status = el('p', 'look-status');
  const reloadButton = button('다시 불러오기', '다시 불러와야 보이는 값을 적용한다', () => location.reload());
  reloadButton.hidden = true;

  const remember = () => {
    const changed = changedLookValues(tuning);
    try {
      if (Object.keys(changed).length > 0) window.localStorage.setItem(storeKey, JSON.stringify(changed));
      else window.localStorage.removeItem(storeKey);
    } catch {
      // 저장소를 못 쓰면 이 페이지에서만 바뀐다
    }
    status.textContent = Object.keys(changed).length > 0 ? `바꾼 값 ${Object.keys(changed).length}개 (이 브라우저에만)` : '배포된 값 그대로';
  };

  const head = el('header', 'look-head');
  head.append(
    el('strong', undefined, '룩'),
    button('✕', '닫기', () => onClose()),
  );
  const note = el('p', 'look-note', '바꾼 값은 이 브라우저에만 남는다. 값 복사로 가져가 편집기에서 저장한다.');
  const body = el('div', 'look-body');
  const rows: Row[] = [];
  for (const [group, entries] of lookByGroup(tuning.look)) {
    const section = el('section', 'look-group');
    section.append(el('h3', undefined, group));
    for (const entry of entries) {
      const [page, key] = splitLookRef(entry.ref);
      const param = tuning.param(page, key);
      const reload = applyOf(param) === 'reload';
      const label = el('label', 'look-row');
      const name = el('span', 'look-name', entry.label ?? param.label ?? key);
      name.title = `${tuning.page(page).label}${param.help ? `: ${param.help}` : ''}${reload ? ' (다시 불러와야 보인다)' : ''}`;
      const field = control(tuning, page, key, param, () => {
        if (reload) reloadButton.hidden = false;
        remember();
      });
      label.append(name, field.root);
      section.append(label);
      rows.push({ page, key, refresh: field.refresh });
    }
    body.append(section);
  }

  const copy = button('값 복사', '룩 값을 글로 복사한다. 개발 서버 편집기 바닥의 "룩 값 붙여넣기"에 넣으면 tuning.json에 저장할 수 있다', () => {
    const version = currentVersion();
    const text = formatLookCopy(tuning, version ? versionName(version) : undefined);
    void navigator.clipboard?.writeText(text).then(
      () => (status.textContent = '룩 값을 복사했다'),
      () => (status.textContent = '복사하지 못했다 (브라우저가 막았다)'),
    );
  });
  const send = button('편집기로 보내기', '로컬 편집기(npm run edit, 원래 폴더 서버)를 같은 씬으로 열고 이 룩 값을 넣는다. 편집기에서 저장하면 tuning.json에 쓴다', () => {
    const version = currentVersion();
    const opened = window.open(editorLookHref(tuning, version ? versionName(version) : undefined), '_blank');
    status.textContent = opened ? '로컬 편집기를 열었다. 안 열리면 npm run edit을 먼저 켠다' : '새 창을 열지 못했다 (브라우저가 막았다)';
  });
  const revert = button('되돌리기', '배포된 값으로 되돌리고 이 브라우저의 기억을 지운다', () => {
    for (const { ref } of tuning.look) {
      const [page, key] = splitLookRef(ref);
      if (applyOf(tuning.param(page, key)) === 'reload' && tuning.isDirty(page, key)) reloadButton.hidden = false;
      tuning.resetToSaved(page, key);
    }
    for (const row of rows) row.refresh();
    remember();
  });
  const actions = el('div', 'look-actions');
  actions.append(send, copy, revert, reloadButton);
  root.append(head, note, body, actions, status);
  document.body.append(root);
  setEditorOpen(true);
  remember();

  const stop = tuning.onChange((change) => rows.find((row) => row.page === change.page && row.key === change.key)?.refresh());
  return {
    close: () => {
      stop();
      root.remove();
      setEditorOpen(false);
    },
  };
}
