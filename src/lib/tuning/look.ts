/**
 * 핵심 룩 목록: 콘텐츠의 튜닝 값 중 룩을 좌우하는 몇 개만 가리키는 목록 (docs/tools/lookPanel.md).
 * 새 값을 만들지 않고 이미 있는 셰이더 페이지의 값(`<페이지>.<키>`)을 가리킨다. 배포 사이트 룩 패널(`lib/lookPanel`)이 무리별로 모아 보인다.
 * 값은 원래 페이지의 값 그대로라 저장·반영·되돌리기가 같다.
 */
import type { Param, ShaderPages } from './schema';

/** 룩 패널의 무리. 모든 콘텐츠가 같은 이름과 차례를 쓴다 */
export const LOOK_GROUPS = ['빛', '둘레 빛', '색', '그림자', '후처리'] as const;
export type LookGroup = (typeof LOOK_GROUPS)[number];

/** 룩 목록이 가질 수 있는 가장 많은 값 수 ("모든 변수를 노출하기 보단, 룩에 핵심이 되는 요소", 2026-12-21 사용자 요청) */
export const LOOK_MAX = 10;

export interface LookEntry {
  /** 가리키는 값 `<페이지>.<키>` (예: `toneMapping.exposure`) */
  readonly ref: string;
  readonly group: LookGroup;
  /** 룩 패널에 보일 이름. 없으면 값의 `label` */
  readonly label?: string;
}

/** 룩 목록에 넣을 수 없는 값 종류: 순서 목록과 오브젝트 값은 각자의 칸에서 바꾼다 */
const NOT_LOOK: readonly Param['type'][] = ['list', 'transform', 'pose', 'material', 'text'];

/** `<페이지>.<키>`를 나눈다. 키에는 점이 없다 */
export function splitLookRef(ref: string): [page: string, key: string] {
  const at = ref.lastIndexOf('.');
  return at < 0 ? [ref, ''] : [ref.slice(0, at), ref.slice(at + 1)];
}

/** 룩 목록의 문제. 괜찮으면 빈 배열 */
export function lookProblems(pages: ShaderPages, look: readonly LookEntry[]): string[] {
  const problems: string[] = [];
  if (look.length > LOOK_MAX) problems.push(`값이 ${look.length}개다 (${LOOK_MAX}개까지)`);
  const seen = new Set<string>();
  for (const { ref, group } of look) {
    if (seen.has(ref)) problems.push(`${ref}: 두 번 들었다`);
    seen.add(ref);
    if (!LOOK_GROUPS.includes(group)) problems.push(`${ref}: 모르는 무리 ${group}`);
    const [pageId, key] = splitLookRef(ref);
    const page = pages[pageId];
    if (!page) {
      problems.push(`${ref}: 모르는 페이지 ${pageId}`);
      continue;
    }
    if (page.kind !== undefined) problems.push(`${ref}: 셰이더 페이지가 아니다 (${page.kind})`);
    const param = page.params[key];
    if (!param) problems.push(`${ref}: 모르는 키 ${key}`);
    else if (NOT_LOOK.includes(param.type)) problems.push(`${ref}: ${param.type} 값은 룩에 넣지 않는다`);
  }
  return problems;
}

/** 룩 목록을 무리 차례대로 나눈다. 빈 무리는 뺀다 */
export function lookByGroup(look: readonly LookEntry[]): [LookGroup, LookEntry[]][] {
  return LOOK_GROUPS.map((group) => [group, look.filter((entry) => entry.group === group)] as [LookGroup, LookEntry[]]).filter(
    ([, entries]) => entries.length > 0,
  );
}
