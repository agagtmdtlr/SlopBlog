/**
 * 배포 사이트 룩 패널 (docs/tools/lookPanel.md, 2026-12-21 사용자 요청: "룩탭은 편집기가 아니라 배포 버전에서 나오도록 해줘").
 * 디버그 패널의 `look` 단추나 주소 `?look`으로 연다. 콘텐츠 튜닝의 룩 목록(`lib/tuning/look.ts`)만 보이고,
 * 바꾼 값은 이 브라우저에 기억해 다음에 열 때도 넣는다. 패널(DOM)은 처음 열 때 내려받는다.
 * 개발 서버는 셰이더 편집기가 같은 값을 다루고 파일에 저장하므로 `main.ts`가 배포 빌드에서만 부른다 (2026-12-21 사용자 결정: 편집 환경에는 룩 패널을 두지 않는다).
 */
import { debugControls } from '../profiler/debugControls';
import { findTuning } from '../tuning';
import { applyLookValues, lookStoreKey, parseStored } from './overrides';

export {
  applyLookValues,
  changedLookValues,
  colorToHex,
  editorLookHref,
  formatLookCopy,
  hexToColor,
  LOCAL_EDITOR_ORIGIN,
  LOOK_VALUES_PARAM,
  lookStoreKey,
  lookValuesOf,
  parseLookCopy,
  parseStored,
  withoutLookValues,
  type LookCopy,
} from './overrides';

const readStore = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * 이 브라우저에 기억한 룩 값을 콘텐츠 튜닝에 넣는다. 콘텐츠가 값을 처음 읽기 전(실행 틀을 만들기 전)에 불러야
 * 다시 불러와야 보이는 값(`reload`)도 따른다.
 */
export function restoreLook(contentId: string): void {
  const tuning = findTuning(contentId);
  if (!tuning || tuning.look.length === 0) return;
  applyLookValues(tuning, parseStored(readStore(lookStoreKey(contentId))));
}

/** 디버그 패널에 `look` 단추를 올린다. 룩 목록이 없는 콘텐츠면 아무것도 하지 않는다 */
export function installLookPanel(contentId: string): void {
  const tuning = findTuning(contentId);
  if (!tuning || tuning.look.length === 0) return;
  let open = false;
  let panel: { close(): void } | null = null;
  let loading = false;
  const setOpen = (next: boolean) => {
    open = next;
    if (!next) {
      panel?.close();
      panel = null;
      return;
    }
    if (panel || loading) return;
    loading = true;
    void import('./panel')
      .then(({ openLookPanel }) => {
        loading = false;
        // 내려받는 사이에 닫았으면 열지 않는다
        if (open) panel = openLookPanel(tuning, () => setOpen(false));
      })
      .catch(() => {
        loading = false;
        open = false;
      });
  };
  debugControls.toggle('look', () => open, setOpen);
  if (new URLSearchParams(window.location.search).has('look')) setOpen(true);
}
