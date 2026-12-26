import { isFiniteNumber, isRecord, openRecordBook, type RecordBook, type RecordSpec } from '../../lib/save';
import { MAX_HOUSES, type House } from './village';

/**
 * 누르면 선 집을 이 기기의 브라우저에 남긴다 (docs/content/planet/objects.md "누르면 서는 집", 2026-12-22 사용자 요청).
 * 공용 기록장(`lib/save`)의 "하다 만 판" 자리에 집 목록 하나를 둔다. 끝나는 판은 없어 누적 수치·판 기록은 쓰지 않는다. DOM에 의존하지 않는다.
 */
export interface VillageProgress {
  readonly houses: readonly House[];
}

const isUnit = (value: unknown): boolean => Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber) && Math.abs(Math.hypot(...value) - 1) < 1e-3;

/** 저장소에서 꺼낸 값이 쓸 수 있는 집인지 */
const isHouse = (value: unknown): value is House =>
  isRecord(value) &&
  isUnit(value.direction) &&
  isUnit(value.front) &&
  isFiniteNumber(value.size) && value.size > 0 && value.size <= 4 &&
  isFiniteNumber(value.roof) && value.roof >= 0 && value.roof < 1;

export const VILLAGE_SPEC: RecordSpec<null, never> = {
  game: 'planet',
  version: 1,
  emptyStats: () => null,
  accumulate: () => null,
  migrate(kind, version, data) {
    if (kind !== 'progress' || version !== 1 || !isRecord(data) || !Array.isArray(data.houses)) return undefined;
    return { houses: data.houses.filter(isHouse).slice(0, MAX_HOUSES) } satisfies VillageProgress;
  },
};

export type VillageBook = RecordBook<null, never, VillageProgress>;

export const openVillageBook = (): Promise<VillageBook> => openRecordBook<null, never, VillageProgress>(VILLAGE_SPEC);
