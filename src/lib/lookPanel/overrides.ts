/**
 * 배포 사이트 룩 패널의 값 다루기 (docs/tools/lookPanel.md). DOM에 의존하지 않는다.
 * 보는 사람이 룩 패널에서 바꾼 값은 그 브라우저(localStorage)에만 남는다. 배포 사이트는 파일에 쓸 수 없으므로,
 * 값을 글로 복사해 개발 서버 편집기 바닥의 "룩 값 붙여넣기"에 넣으면 `tuning.json`에 저장할 수 있다 (2026-12-21 사용자 선택 1a).
 */
import { contentHref, HOME_CONTENT_ID } from '../contentFrame';
import { storageKey } from '../storage/namespace';
import { splitLookRef, type Tuning, type Value } from '../tuning';

/** 이 콘텐츠의 룩 값을 담는 브라우저 저장 열쇠 */
export const lookStoreKey = (content: string): string => storageKey(`gameblog.look.${content}`);

/** 복사한 글의 꼴 (편집기의 "룩 값 붙여넣기"가 받는다) */
export interface LookCopy {
  readonly kind: 'gameblog-look';
  readonly content: string;
  readonly version?: string;
  readonly values: Readonly<Record<string, Value>>;
}

/** 브라우저 저장소에서 읽은 값 (`ref` → 값). 깨진 글은 빈 객체 */
export function parseStored(text: string | null): Record<string, Value> {
  if (!text) return {};
  try {
    const raw: unknown = JSON.parse(text);
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, Value>) : {};
  } catch {
    return {};
  }
}

/** 룩 목록에 든 값만 튜닝에 넣는다. 넣은 참조를 돌려준다. 맞지 않는 값(종류가 바뀐 옛 기록)은 건너뛴다 */
export function applyLookValues(tuning: Tuning, values: Readonly<Record<string, unknown>>): string[] {
  const applied: string[] = [];
  for (const { ref } of tuning.look) {
    if (!(ref in values)) continue;
    const [page, key] = splitLookRef(ref);
    try {
      tuning.set(page, key, values[ref]);
      applied.push(ref);
    } catch {
      // 종류가 바뀐 옛 기록
    }
  }
  return applied;
}

/** 저장된 값(배포 파일)과 다른 룩 값 */
export function changedLookValues(tuning: Tuning): Record<string, Value> {
  const values: Record<string, Value> = {};
  for (const { ref } of tuning.look) {
    const [page, key] = splitLookRef(ref);
    if (tuning.isDirty(page, key)) values[ref] = tuning.get(page as never, key as never) as Value;
  }
  return values;
}

/** 룩 값 전부를 복사할 꼴로 */
function lookCopy(tuning: Tuning, version?: string): LookCopy {
  const values: Record<string, Value> = {};
  for (const { ref } of tuning.look) {
    const [page, key] = splitLookRef(ref);
    values[ref] = tuning.get(page as never, key as never) as Value;
  }
  return { kind: 'gameblog-look', content: tuning.content, ...(version ? { version } : {}), values };
}

/** 룩 값 전부를 복사할 글로 만든다 */
export function formatLookCopy(tuning: Tuning, version?: string): string {
  return JSON.stringify(lookCopy(tuning, version), null, 1);
}

/** "편집기로 보내기"가 여는 로컬 편집기: 원래 폴더 개발 서버 (`npm run edit`, 포트 25173, docs/dev/environments.md) */
export const LOCAL_EDITOR_ORIGIN = 'http://localhost:25173';
/** 편집기가 받는 룩 값 주소 쿼리 (값은 복사 글과 같은 JSON) */
export const LOOK_VALUES_PARAM = 'lookValues';

/** 로컬 편집기를 같은 씬으로 열고 룩 값을 넘기는 주소 */
export function editorLookHref(tuning: Tuning, version?: string, origin: string = LOCAL_EDITOR_ORIGIN): string {
  const scene = tuning.content === HOME_CONTENT_ID ? '?' : `${contentHref(tuning.content)}&`;
  return `${origin}/${scene}edit&${LOOK_VALUES_PARAM}=${encodeURIComponent(JSON.stringify(lookCopy(tuning, version)))}`;
}

/** 주소에서 넘겨받은 룩 값 글. 없으면 `null` */
export const lookValuesOf = (search: string): string | null => new URLSearchParams(search).get(LOOK_VALUES_PARAM);

/** 넘겨받은 룩 값 쿼리를 지운 주소 (다시 불러와도 또 넣지 않게) */
export function withoutLookValues(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(LOOK_VALUES_PARAM);
  // `URLSearchParams`는 값 없는 쿼리(`edit`)를 `edit=`로 바꾸므로 되돌린다
  url.search = url.searchParams.toString().replace(/(^|&)edit=(&|$)/, '$1edit$2');
  return url.toString();
}

/** 붙여 넣은 글을 읽는다. 다른 콘텐츠의 글이거나 꼴이 틀리면 까닭을 돌려준다 */
export function parseLookCopy(text: string, content: string): { values: Record<string, Value> } | { problem: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problem: '룩 패널에서 복사한 글이 아니다 (JSON이 아니다)' };
  }
  const copy = raw as Partial<LookCopy> | null;
  if (!copy || copy.kind !== 'gameblog-look' || !copy.values || typeof copy.values !== 'object') return { problem: '룩 패널에서 복사한 글이 아니다' };
  if (copy.content !== content) return { problem: `다른 씬(${String(copy.content)})의 값이다` };
  return { values: { ...copy.values } };
}

const linearToSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const clamp01 = (c: number) => Math.min(1, Math.max(0, c));

/** 튜닝 색(그 색공간, 0~1)을 색 고르개의 `#rrggbb`로 */
export function colorToHex(rgb: readonly number[], space: 'linear' | 'srgb'): string {
  return `#${rgb
    .slice(0, 3)
    .map((c) => Math.round(clamp01(space === 'linear' ? linearToSrgb(c) : c) * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 색 고르개의 `#rrggbb`를 튜닝 색(그 색공간)으로 */
export function hexToColor(hex: string, space: 'linear' | 'srgb'): number[] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const srgb = c / 255;
    return Number((space === 'linear' ? srgbToLinear(srgb) : srgb).toFixed(4));
  });
}
