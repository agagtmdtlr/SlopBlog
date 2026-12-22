import { SphereHeightField, unpackTerrain } from '../../../lib/heightField';
import saved from '../terrain.json';

/** 행성 땅 높이 파일 (편집기 지형 도구가 저장한다, docs/content/planet.md). 저장소 기준 경로 */
export const TERRAIN_FILE = 'src/content/planet/terrain.json';

/** 바탕 반지름 (월드 단위). 높이·해수면·붓 반지름이 이 단위로 적힌다 */
export const PLANET_RADIUS = 1;

/** 무작위 지형에서 바다가 덮는 몫 (2026-12-22 사용자 요청으로 0.55에서 줄여 땅을 늘렸다). 저장 지형도 이 몫으로 뽑았다 */
export const SEA_FRACTION = 0.4;

/** 파일이 없거나 깨졌을 때의 빈 땅 (해상도·높이 한계) */
const FALLBACK = { resolution: 128, relief: 0.25 };

/** 저장된 높이를 읽는다. 꼴이 틀리면 매끈한 구로 열고 까닭을 `problem`에 적는다 (테스트가 빈 것이기를 본다). GPU·DOM에 의존하지 않는다 */
export async function loadTerrain(data: unknown = saved): Promise<{ field: SphereHeightField; problem: string | null }> {
  const decoded = await unpackTerrain(data);
  if (decoded.field) return { field: decoded.field, problem: null };
  console.warn(`행성 지형 파일을 읽지 못해 매끈한 구로 엽니다: ${decoded.problem}`);
  return { field: new SphereHeightField(FALLBACK.resolution, FALLBACK.relief), problem: decoded.problem };
}

/** 모듈을 불러올 때 한 번 푼 저장 지형. 콘텐츠의 `create`는 동기라 여기서 미리 푼다 (형식 2는 푸는 일이 비동기) */
const SAVED = (await loadTerrain()).field;

/** 저장 지형의 새 사본 (콘텐츠를 다시 열 때마다 편집 전 높이로) */
export function savedTerrain(): SphereHeightField {
  const field = new SphereHeightField(SAVED.resolution, SAVED.relief);
  field.copyFrom(SAVED);
  return field;
}
