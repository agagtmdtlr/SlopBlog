/**
 * 튜닝: 콘텐츠(씬·메인 페이지)의 셰이더 값을 셰이더 페이지별로 모은 공용 모듈 (docs/tools/editor.md).
 * 값은 콘텐츠 폴더의 `tuning.json`에, 종류·범위는 콘텐츠의 `tuning.ts` 스키마에 둔다.
 * 배포 빌드에서는 그냥 JSON을 읽은 값이고, 개발 서버의 편집기(`src/editor/`)가 등록부로 찾아 값을 바꾸고 저장한다.
 * 보는 사람이 바꾼 값은 없다 (2026-12-04 사용자 결정: 편집 환경은 개발 서버 전용).
 */
import type { ShaderPages } from './schema';
import type { LookEntry } from './look';
import type { PageSection } from './sections';
import { Tuning } from './tuning';

export * from './schema';
export { Tuning, type TuningChange, type TuningFile, type TuningListener, type TuningParamsChange } from './tuning';
export { applyValues } from './apply';
export { LOOK_GROUPS, LOOK_MAX, lookByGroup, lookProblems, splitLookRef, type LookEntry, type LookGroup } from './look';
export { OTHER_SECTION, groupPages, sectionOf, sectionProblems, type PageSection } from './sections';
export { onSoundPreviewsChanged, registerSoundPreviews, soundPreviewsOf, type SoundPreview, type SoundPreviews } from './soundPreview';

const registry = new Map<string, Tuning>();
const registryListeners = new Set<() => void>();

/**
 * 콘텐츠의 튜닝을 만들고 등록부에 올린다. 같은 콘텐츠 id로 다시 만들면 바꾼다 (모듈 다시 불러오기).
 *
 * ```ts
 * import saved from './tuning.json';
 * export const TUNING = defineTuning('meadow', 'src/content/meadow/tuning.json', {
 *   grass: { label: '잔디', files: ['shaders/grass.ts'], params: {
 *     saturation: { type: 'number', default: 0.7, min: 0, max: 1, group: '잎' },
 *   } },
 * }, saved);
 * TUNING.values.grass.saturation; // 0.7
 * ```
 *
 * `options.look`는 룩을 좌우하는 값 몇 개를 가리키는 목록이다 (docs/tools/lookPanel.md). 틀린 참조는 만들 때 멈춘다.
 * `options.sections`는 편집기 페이지 목록의 묶음이다 (`sections.ts`). 모르는 페이지나 두 번 든 페이지는 만들 때 멈춘다.
 */
export function defineTuning<const P extends ShaderPages>(
  content: string,
  file: string,
  pages: P,
  saved: unknown,
  options: { look?: readonly LookEntry[]; sections?: readonly PageSection[] } = {},
): Tuning<P> {
  const tuning = new Tuning(content, file, pages, saved, options.look, options.sections);
  if (tuning.problems.length > 0) {
    console.warn(`튜닝 ${content} (${file}):\n  ${tuning.problems.join('\n  ')}`);
  }
  registry.set(content, tuning as unknown as Tuning);
  for (const listener of registryListeners) listener();
  return tuning;
}

/** 콘텐츠 id(`?content=` 값, 메인 페이지는 `home`)로 튜닝을 찾는다. */
export const findTuning = (content: string): Tuning | undefined => registry.get(content);

/** 등록된 튜닝 전부 (등록한 순서) */
export const listTunings = (): Tuning[] => [...registry.values()];

/** 등록부가 바뀌면 부른다. 끊는 함수를 돌려준다. */
export function onTuningsChanged(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}
