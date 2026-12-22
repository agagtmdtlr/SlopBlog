/**
 * 최근에 편집한 씬 (docs/tools/editor/sceneList.md "이어서 편집"). 편집기를 열 때 적고 씬 목록이 읽는다.
 * 브라우저 프로필에 남으므로 전용 창과 평소 브라우저의 기록은 서로 다르다.
 */
import { storageKey } from '../lib/storage/namespace';

const RECENT_KEY = storageKey('gameblog.tuningEditor.recentScenes');
const RECENT_MAX = 12;

/** `id`를 맨 앞으로 옮긴 새 목록 */
export const withRecent = (recent: readonly string[], id: string): string[] => [id, ...recent.filter((other) => other !== id)].slice(0, RECENT_MAX);

/** 저장된 글에서 최근 씬 id들. 깨졌으면 빈 목록 */
export function parseRecent(text: string | null): string[] {
  try {
    const value: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function readRecent(): string[] {
  try {
    return parseRecent(localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
}

export function rememberScene(id: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(withRecent(readRecent(), id)));
  } catch {
    // 저장소를 못 쓰면 이어서 편집 칸이 나오지 않는다.
  }
}
