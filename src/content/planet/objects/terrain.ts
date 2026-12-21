import { SphereHeightField, decodeTerrain } from '../../../lib/heightField';
import saved from '../terrain.json';

/** 행성 땅 높이 파일 (편집기 지형 탭이 저장한다, docs/content/planet.md). 저장소 기준 경로 */
export const TERRAIN_FILE = 'src/content/planet/terrain.json';

/** 바탕 반지름 (월드 단위). 높이·해수면·붓 반지름이 이 단위로 적힌다 */
export const PLANET_RADIUS = 1;

/** 파일이 없거나 깨졌을 때의 빈 땅 (해상도·높이 한계) */
const FALLBACK = { resolution: 64, relief: 0.25 };

/** 저장된 높이를 읽는다. 꼴이 틀리면 매끈한 구로 열고 까닭을 `problem`에 적는다 (테스트가 빈 것이기를 본다). GPU·DOM에 의존하지 않는다 */
export function loadTerrain(data: unknown = saved): { field: SphereHeightField; problem: string | null } {
  const decoded = decodeTerrain(data);
  if (decoded.field) return { field: decoded.field, problem: null };
  console.warn(`행성 지형 파일을 읽지 못해 매끈한 구로 엽니다: ${decoded.problem}`);
  return { field: new SphereHeightField(FALLBACK.resolution, FALLBACK.relief), problem: decoded.problem };
}
